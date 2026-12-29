import { NextResponse } from "next/server";
import { canLaunch, driverVersion, gpuStats, leaseExec, leaseLogs, MIN_DRIVER, modelProgress, type AkashState } from "@/lib/akash";
import { IMAGE_RE, SETUPS, SSH_KEY_RE, type SetupId } from "@/lib/catalog";
import { randomBytes } from "node:crypto";
import { begin, Capacity, halt, MAX_LIVE, MAX_STARTS_PER_HOUR, step } from "@/lib/launch";
import { fetchOffers, markup } from "@/lib/prices";
import { VAST_SETUPS, vastOffers, vastOn, vastPick, type VastOffer } from "@/lib/vast";
import { caller, keyRoom, touch, usage } from "@/lib/allowances";
import { REGIONS, type RegionId } from "@/lib/places";
import { ModelError, planModel, readModel, repoOf, type ModelMode } from "@/lib/hf";
import { isAdmin } from "@/lib/access";
import { KEEP_DAYS, SAVE_FOLDER, SaveError, saveFolder } from "@/lib/saves";
import { db, guard, no } from "@/lib/server";
import { balance, capAt, createMachine, limits, machine, markRunning, moveCap, shareMachine, toMicro, toUsd, unshareMachine, renameMachine, cleanLabel } from "@/lib/store";
import { holderRate, isHolder } from "@/lib/holder";
import { loadSecrets, MAX_SECRETS, NAME_RE, seal } from "@/lib/secrets";
import { defaultFolder, makeWorkspace, MAX_WORKSPACES, myWorkspaces, restoreDone, saveWorkspace, workspaceByName, WS_NAME_RE } from "@/lib/workspaces";
import { SaveError as WsError } from "@/lib/saves";
import { tgModel } from "@/lib/telegram";

export const runtime = "nodejs";
export const maxDuration = 60;


// POST { model, count, setup } starts a machine for the signed-in wallet.
// Add capUsd or capMinutes and the machine stops itself at that limit.
// Add idleMinutes and it stops after the GPU sits idle that long.
// Add region (na, eu or asia) to only take a provider there.
// An agent key (Authorization: Bearer vk_...) can do all of this within its
// allowance, on machines it started. Every machine it starts gets a stop time.
// POST { advance: id } moves a starting machine forward and reports on it.
// POST { stop: id } stops one.
// POST { again: id } starts the same order as an earlier machine, at today's price.
// POST { share: id, minutes? } makes a share link; POST { unshare: id } ends it.
const DIAG =
  'env | grep -iE "nvidia|cuda|ollama|LD_LIB"; echo ---; nvidia-smi -L; echo ---; ls /usr/lib/ollama /usr/local/lib/ollama 2>&1 | head -40; echo ---; ls /usr/lib/x86_64-linux-gnu | grep -iE "nvidia|cuda" | head -20; echo ---; ollama --version; ollama ps; echo ---; OLLAMA_HOST=127.0.0.1:11999 OLLAMA_DEBUG=1 timeout 12 ollama serve 2>&1 | grep -iE "gpu|cuda|compute|nvidia|error|library" | cut -c1-400 | head -40';

// A few commands a second per wallet is plenty for a person at a terminal.
const execs = new Map<string, number[]>();
function allowExec(wallet: string): boolean {
  const now = Date.now(), list = (execs.get(wallet) ?? []).filter((t) => now - t < 60_000);
  if (list.length >= 40) return false;
  list.push(now);
  execs.set(wallet, list);
  return true;
}

export async function POST(req: Request) {
  return guard(async () => {
    const who = await caller(req, db);
    if (!who) return no(401, "Sign in with your wallet first, or send a live agent key.");
    const { wallet, key } = who;
    let body = await req.json().catch(() => ({}));
    const sql = await db();
    // A key only reaches the machines it started.
    const mine = async (id: unknown) => {
      if (typeof id !== "string" || !/^[0-9a-f-]{36}$/.test(id)) return false;
      if (!key) return true;
      return (await sql(`SELECT 1 FROM machines WHERE id = $1 AND allowance_id = $2`, [id, key.id])).length > 0;
    };
    if (key) await touch(sql, key.id);

    if (typeof body.stop === "string") {
      if (!(await mine(body.stop))) return no(404, "That machine isn't running, or isn't yours.");
      const m = await halt(sql, body.stop, wallet);
      return m ? NextResponse.json({ ok: true, status: m.status }) : no(404, "That machine isn't running, or isn't yours.");
    }

    // POST { limit: id, addMinutes } pushes a running machine's limit out, or sets one.
    // POST { limit: id, addMinutes: null } removes the limit.
    if (typeof body.limit === "string") {
      const add = body.addMinutes === null ? null : Number(body.addMinutes);
      if (add !== null && !(Number.isInteger(add) && add >= 1 && add <= 10080)) return no(400, "addMinutes must be a whole number from 1 to 10080, or null for no limit.");
      if (!(await mine(body.limit))) return no(404, "That machine isn't running, or isn't yours.");
      if (key) {
        // A key can push a stop out only as far as its allowance reaches.
        if (add === null) return no(403, "An agent key can't remove a machine's limit.");
        const [m] = await sql(`SELECT * FROM machines WHERE id = $1 AND status = 'running'`, [body.limit]);
        if (!m) return no(404, "That machine isn't running.");
        const room = keyRoom(key, await usage(sql, key), Number(m.rate_micro_per_hour));
        if (room.seconds < add * 60) return no(402, `This key only has room for about ${Math.floor(room.seconds / 60)} more minutes on this machine. Its owner can raise the budget.`);
      }
      const m = await moveCap(sql, body.limit, wallet, add === null ? null : add * 60);
      return m ? NextResponse.json({ ok: true, capAt: capAt(m)?.toISOString() ?? null }) : no(404, "That machine isn't running, or isn't yours.");
    }

    // POST { idle: id, minutes } stops a running machine after its GPU sits idle
    // that many minutes. minutes: null turns idle stop off.
    if (typeof body.idle === "string") {
      const mins = body.minutes === null ? null : Number(body.minutes);
      if (mins !== null && !(Number.isInteger(mins) && mins >= 10 && mins <= 1440)) return no(400, "Idle minutes must be a whole number from 10 to 1440, or null to turn it off.");
      if (!(await mine(body.idle))) return no(404, "That machine isn't running, or isn't yours.");
      const r = await sql(`UPDATE machines SET idle_minutes = $3, idle_since = NULL WHERE id = $1 AND wallet = $2 AND status IN ('starting','running') RETURNING id`, [body.idle, wallet, mins]);
      return r.length ? NextResponse.json({ ok: true, idleMinutes: mins }) : no(404, "That machine isn't running, or isn't yours.");
    }

    // POST { acceptPrice: id } takes the cheapest offer on a starting machine when
    // providers only offer above the listed price. The customer pays the new rate,
    // with the same markup over our cost, from the moment it's up.
    if (typeof body.acceptPrice === "string") {
      if (!(await mine(body.acceptPrice))) return no(404, "That machine isn't yours.");
      const [m] = await sql(`SELECT * FROM machines WHERE id = $1 AND wallet = $2 AND status = 'starting'`, [body.acceptPrice, wallet]);
      const st = m?.akash as AkashState | undefined;
      if (!m || !st || st.stage !== "deployed" || st.cheapestUsd == null || st.cheapestUsd <= st.spec.maxUsdPerHour) return no(409, "That offer has gone. It may start at the listed price, or try again.");
      const listed = Math.ceil(st.cheapestUsd * markup() * 100) / 100;
      const newRate = m.holder ? holderRate(listed) : listed;
      if (key?.max_rate_micro != null && toMicro(newRate) > Number(key.max_rate_micro)) return no(402, "That price is over this key's top rate.");
      const next = { ...st, spec: { ...st.spec, maxUsdPerHour: st.cheapestUsd * 1.001 } };
      await sql(`UPDATE machines SET rate_micro_per_hour = $2, akash = $3::jsonb WHERE id = $1 AND status = 'starting'`, [m.id, toMicro(newRate), JSON.stringify(next)]);
      return NextResponse.json({ ok: true, usdPerHour: newRate });
    }

    // POST { diag: id } is for an admin checking their own running machine: one
    // fixed command that reports whether the model runner can see the GPU.
    if (typeof body.diag === "string") {
      if (!isAdmin(wallet)) return no(403, "Admins only.");
      const [m] = await sql(`SELECT * FROM machines WHERE id = $1 AND wallet = $2 AND status = 'running'`, [body.diag, wallet]);
      if (!m?.akash) return no(404, "That machine isn't running.");
      const r = await leaseExec(m.akash as AkashState, ["sh", "-c", DIAG], 25000);
      const drv = await driverVersion(m.akash as AkashState).catch(() => null);
      const provider = (m.akash as AkashState).provider;
      if (drv != null && drv < MIN_DRIVER && provider) await sql(`INSERT INTO avoid (provider, reason) VALUES ($1, $2) ON CONFLICT (provider) DO UPDATE SET at = now(), reason = $2`, [provider, `driver ${drv}`]);
      return NextResponse.json({ driver: drv, provider, code: r.code, out: r.out.slice(-6000), err: r.err.slice(-3000) });
    }

    // POST { exec: id, cmd } runs one command on the machine and returns its
    // output, for the terminal on the machine card. 30 seconds at most.
    if (typeof body.exec === "string") {
      if (!(await mine(body.exec))) return no(404, "That machine isn't running, or isn't yours.");
      const cmd = typeof body.cmd === "string" ? body.cmd : "";
      if (!cmd.trim() || cmd.length > 4000) return no(400, "Type a command.");
      const [m] = await sql(`SELECT * FROM machines WHERE id = $1 AND wallet = $2 AND status = 'running'`, [body.exec, wallet]);
      if (!m?.akash || process.env.LAUNCH_MODE !== "live") return no(400, "Only a real running machine has a terminal.");
      if (!allowExec(wallet)) return no(429, "That's a lot of commands. Wait a moment.");
      // The folder the last command ended in comes back as $1, so cd carries over.
      const cwd = typeof body.cwd === "string" && /^\/[^\0\n]{0,300}$/.test(body.cwd) ? body.cwd : "";
      const script = `cd "$1" 2>/dev/null || cd "\${HOME:-/}" 2>/dev/null\n${cmd}\n__c=$?; printf '\\n\\036VPWD%s' "$(pwd)"; exit $__c`;
      const r = await leaseExec(m.akash as AkashState, ["sh", "-c", script, "sh", cwd], 30_000);
      const mark = r.out.lastIndexOf("\u001eVPWD");
      const where = mark >= 0 ? r.out.slice(mark + 5).trim() : null;
      const out = mark >= 0 ? r.out.slice(0, mark).replace(/\n$/, "") : r.out;
      const cut = (t: string) => (t.length > 60_000 ? `...\n${t.slice(-60_000)}` : t);
      return NextResponse.json({ code: r.code, out: cut(out), err: cut(r.err), cwd: where, timedOut: r.code === null });
    }

    // POST { logs: id, tail? } returns the last lines the machine's app printed.
    if (typeof body.logs === "string") {
      if (!(await mine(body.logs))) return no(404, "That machine isn't running, or isn't yours.");
      const [m] = await sql(`SELECT * FROM machines WHERE id = $1 AND wallet = $2 AND status = 'running'`, [body.logs, wallet]);
      if (!m?.akash || process.env.LAUNCH_MODE !== "live") return no(400, "Only a real running machine has logs.");
      const lines = await leaseLogs(m.akash as AkashState, Number(body.tail) || 200).catch(() => null);
      return lines ? NextResponse.json({ lines }) : no(502, "The provider didn't send the logs. Try again.");
    }

    // POST { progress: id } reads how far a chat machine's model download has
    // got. A reading less than 8 seconds old is returned as it is, and once the
    // model is ready the machine isn't asked again.
    if (typeof body.progress === "string") {
      const [m] = await sql(`SELECT * FROM machines WHERE id = $1 AND wallet = $2 AND status = 'running'`, [body.progress, wallet]);
      if (!m) return no(404, "That machine isn't running, or isn't yours.");
      const hf = (m.akash as AkashState | null)?.spec?.hf;
      if (hf?.mode !== "chat") return no(400, "That machine has no model download.");
      const fresh = m.model_ready || (m.model_checked_at && Date.now() - new Date(m.model_checked_at).getTime() < 8000);
      let ready = !!m.model_ready;
      let bytes = m.model_bytes != null ? Number(m.model_bytes) : null;
      if (!fresh && process.env.LAUNCH_MODE === "live") {
        const p = await modelProgress(m.akash as AkashState).catch(() => null);
        if (p) {
          ready = p.ready;
          bytes = p.bytes;
          await sql(`UPDATE machines SET model_checked_at = now(), model_ready = $2, model_bytes = $3 WHERE id = $1`, [m.id, ready, bytes]);
          if (ready && !m.model_ready) await tgModel(sql, m);
        } else await sql(`UPDATE machines SET model_checked_at = now() WHERE id = $1`, [m.id]);
      }
      return NextResponse.json({ ok: true, ready, gotGb: bytes != null ? bytes / 1e9 : null, sizeGb: hf.sizeGb ?? null });
    }

    // POST { stats: id } reads the GPU on a running machine: use, memory and
    // temperature. A reading less than 20 seconds old is returned as it is.
    if (typeof body.stats === "string") {
      if (!(await mine(body.stats))) return no(404, "That machine isn't running, or isn't yours.");
      const [m] = await sql(`SELECT * FROM machines WHERE id = $1 AND wallet = $2 AND status = 'running'`, [body.stats, wallet]);
      if (!m) return no(404, "That machine isn't running.");
      // A workspace still being copied in: check whether it has finished.
      if (m.workspace_state === "copying" && m.akash && process.env.LAUNCH_MODE === "live") {
        const st = await restoreDone(m.akash as AkashState).catch(() => null);
        if (st === "done" || st === "failed") await sql(`UPDATE machines SET workspace_state = $2 WHERE id = $1`, [m.id, st]);
      }
      const fresh = m.gpu_checked_at && Date.now() - new Date(m.gpu_checked_at).getTime() < 20_000;
      if (!fresh && m.akash && process.env.LAUNCH_MODE === "live") {
        const g = await gpuStats(m.akash as AkashState).catch(() => null);
        if (g) {
          await sql(`UPDATE machines SET gpu_checked_at = now(), gpu_use = $2, gpu_mem_used = $3, gpu_mem_total = $4, gpu_temp = $5 WHERE id = $1`, [m.id, g.use, g.memUsedMb, g.memTotalMb, g.tempC]);
          return NextResponse.json({ ok: true, ...g });
        }
        await sql(`UPDATE machines SET gpu_checked_at = now() WHERE id = $1`, [m.id]);
        return NextResponse.json({ ok: false, note: "We couldn't read the GPU on this machine." });
      }
      return m.gpu_use == null ? NextResponse.json({ ok: false }) : NextResponse.json({ ok: true, use: m.gpu_use, memUsedMb: m.gpu_mem_used, memTotalMb: m.gpu_mem_total, tempC: m.gpu_temp });
    }

    // POST { save: id, folder? } packs a folder on a running machine into one
    // .tar.gz and keeps it for 7 days. Returns its download link.
    if (typeof body.save === "string") {
      if (!(await mine(body.save))) return no(404, "That machine isn't running, or isn't yours.");
      const [m] = await sql(`SELECT * FROM machines WHERE id = $1 AND wallet = $2 AND status = 'running'`, [body.save, wallet]);
      if (!m) return no(404, "That machine isn't running.");
      if (!m.akash || process.env.LAUNCH_MODE !== "live") return no(400, "Only a real running machine can save files.");
      const recent = await sql(`SELECT count(*)::int AS n FROM saves WHERE wallet = $1 AND created_at > now() - interval '1 hour'`, [wallet]);
      if (recent[0].n >= 10) return no(429, "That's a lot of saves in one hour. Try again a little later.");
      try {
        const r = await saveFolder(sql, { id: m.id, wallet, akash: m.akash as AkashState }, String(body.folder || SAVE_FOLDER[m.setup] || "/root").trim());
        return NextResponse.json({ ok: true, ...r, keepDays: KEEP_DAYS });
      } catch (e) {
        if (e instanceof SaveError) return no(400, e.message);
        throw e;
      }
    }

    // POST { saveWorkspace: id, name? } packs the machine's workspace folder now.
    // A machine with no workspace yet gets one called `name`.
    if (typeof body.saveWorkspace === "string") {
      if (key) return no(403, "An agent key can't save workspaces.");
      const [m] = await sql(`SELECT * FROM machines WHERE id = $1 AND wallet = $2 AND status = 'running'`, [body.saveWorkspace, wallet]);
      if (!m) return no(404, "That machine isn't running, or isn't yours.");
      if (!m.akash || process.env.LAUNCH_MODE !== "live") return no(400, "Only a real running machine can save a workspace.");
      let ws = m.workspace_id ? (await myWorkspaces(sql, wallet)).find((x) => x.id === m.workspace_id) ?? null : null;
      if (!ws) {
        const name = String(body.name ?? "").trim();
        if (!WS_NAME_RE.test(name)) return no(400, "Give the workspace a short name.");
        const have = await myWorkspaces(sql, wallet);
        if (have.length >= MAX_WORKSPACES && !have.some((x) => x.name.toLowerCase() === name.toLowerCase())) return no(400, `You can keep up to ${MAX_WORKSPACES} workspaces.`);
        const folder = typeof body.folder === "string" && body.folder.trim() ? body.folder.trim() : defaultFolder(m.setup);
        ws = await makeWorkspace(sql, wallet, name, folder);
        await sql(`UPDATE machines SET workspace_id = $2, workspace_state = 'done' WHERE id = $1`, [m.id, ws.id]);
      }
      try {
        const saved = await saveWorkspace(sql, { id: m.id, akash: m.akash as AkashState }, ws);
        return NextResponse.json({ ok: true, workspace: { name: saved.name, folder: saved.folder, savedAt: saved.savedAt } });
      } catch (e) {
        if (e instanceof WsError) return no(400, e.message);
        throw e;
      }
    }

    // POST { share: id, minutes? } gives a running machine a link for that many
    // minutes (5 to 10080), or until it stops when minutes is left out.
    if (typeof body.share === "string") {
      if (key) return no(403, "An agent key can't share machines.");
      const mins = body.minutes == null ? null : Number(body.minutes);
      if (mins !== null && !(Number.isInteger(mins) && mins >= 5 && mins <= 10080)) return no(400, "minutes must be a whole number from 5 to 10080, or left out for until it stops.");
      if (!(await mine(body.share))) return no(404, "That machine isn't running, or isn't yours.");
      const s = await shareMachine(sql, body.share, wallet, randomBytes(8).toString("hex").slice(0, 10), mins === null ? null : mins * 60, body.withAccess === true);
      return s ? NextResponse.json({ link: `https://www.velvet.computer/go/${s.code}`, until: s.until }) : no(404, "Only a running machine with a web address can be shared.");
    }
    // POST { rename: id, label }: names a machine. An empty label clears it.
    if (typeof body.rename === "string") {
      return (await renameMachine(sql, body.rename, wallet, cleanLabel(body.label))) ? NextResponse.json({ ok: true, label: cleanLabel(body.label) || null }) : no(404, "That machine isn't yours.");
    }
    if (typeof body.unshare === "string") {
      if (key) return no(403, "An agent key can't share machines.");
      return (await unshareMachine(sql, body.unshare, wallet)) ? NextResponse.json({ ok: true }) : no(404, "That machine isn't yours.");
    }

    // POST { again: id } loads the order an earlier machine was started with and
    // starts it again below, checked exactly like a new order.
    if (typeof body.again === "string") {
      if (!(await mine(body.again))) return no(404, "That machine isn't yours.");
      const [old] = await sql(`SELECT order_spec FROM machines WHERE id = $1 AND wallet = $2`, [body.again, wallet.toLowerCase()]);
      if (!old?.order_spec) return no(404, "That rental is from before Velvet kept orders. Rent it from the marketplace instead.");
      body = { ...(old.order_spec as Record<string, unknown>) };
    }

    if (typeof body.advance === "string") {
      if (!(await mine(body.advance))) return no(404, "That machine isn't yours.");
      const own = await machine(sql, body.advance, wallet);
      if (!own) return no(404, "That machine isn't yours.");
      if (own.status === "starting" && own.akash) await step(sql, own.id);
      const m = (await machine(sql, own.id))!;
      return NextResponse.json({ status: m.status, note: m.note });
    }

    // LAUNCH_MODE: "off" (default) refuses. "dry" starts the clock without a
    // real GPU, for testing billing with test credit only. "live" rents on Akash.
    const mode = process.env.LAUNCH_MODE ?? "off";
    if (mode !== "dry" && mode !== "live") return no(503, "Starting machines opens soon.");

    const setup = body.setup as SetupId;
    const idleMinutes = body.idleMinutes == null || body.idleMinutes === "" ? null : Number(body.idleMinutes);
    if (idleMinutes !== null && !(Number.isInteger(idleMinutes) && idleMinutes >= 10 && idleMinutes <= 1440)) return no(400, "Idle minutes must be a whole number from 10 to 1440.");
    const region = body.region == null || body.region === "" || body.region === "any" ? null : (String(body.region) as RegionId);
    if (region && !REGIONS[region]) return no(400, `region must be one of ${Object.keys(REGIONS).join(", ")}, or left out for anywhere.`);
    if (key?.models && !key.models.includes(String(body.model))) return no(403, `This key can only rent ${key.models.join(", ")}.`);
    const count = Number(body.count);
    if (!SETUPS[setup] || !Number.isInteger(count) || count < 1 || count > 8) return no(400, "That order doesn't look right.");
    if (mode === "live" && !canLaunch(setup)) return no(400, `${SETUPS[setup].name} opens soon. Pick another setup for now.`);
    // Two setups need something from the customer: an image and port, or a public key.
    const extra: { custom?: { image: string; port: number }; sshKey?: string; hf?: { repo: string; tag: string | null; mode: ModelMode; sizeGb: number }; envSealed?: string } = {};
    if (setup === "custom") {
      const image = String(body.image ?? "").trim();
      const port = Number(body.port);
      if (!IMAGE_RE.test(image)) return no(400, "That image name doesn't look right. Use a public image like ghcr.io/you/app:latest.");
      if (!Number.isInteger(port) || port < 1 || port > 65535) return no(400, "Give the port your app listens on, from 1 to 65535.");
      extra.custom = { image, port };
    }
    if (setup === "ubuntu-ssh") {
      const key = String(body.sshKey ?? "").trim();
      if (!SSH_KEY_RE.test(key)) return no(400, "Paste your public SSH key. It starts with ssh-ed25519 or ssh-rsa.");
      extra.sshKey = key;
    }
    // A workspace to copy in once the machine is up, and to save again when it stops.
    // A name that doesn't exist yet starts a new, empty workspace.
    const wsName = typeof body.workspace === "string" ? body.workspace.trim() : "";
    let wsId: string | null = null, wsHasCopy = false;
    if (wsName) {
      if (!WS_NAME_RE.test(wsName)) return no(400, "That workspace name doesn't look right.");
      let ws = await workspaceByName(sql, wallet, wsName);
      if (!ws) {
        if ((await myWorkspaces(sql, wallet)).length >= MAX_WORKSPACES) return no(400, `You can keep up to ${MAX_WORKSPACES} workspaces.`);
        ws = await makeWorkspace(sql, wallet, wsName, defaultFolder(setup));
      }
      wsId = ws.id;
      wsHasCopy = !!ws.url;
    }
    // The wallet's own secrets, by name, loaded into the machine as environment variables.
    // A teammate spends the team's credit, but the owner's secrets and workspaces stay the owner's.
    if (who.member && ((Array.isArray(body.secrets) && body.secrets.length) || body.workspace)) return no(403, "Secrets and workspaces belong to the team's owner, so they can't be used from a team budget.");
    const secretNames = Array.isArray(body.secrets) ? [...new Set(body.secrets as unknown[])].filter((n): n is string => typeof n === "string") : [];
    if (secretNames.length > MAX_SECRETS || secretNames.some((n) => !NAME_RE.test(n))) return no(400, "secrets must be a list of your secret names.");
    if (secretNames.length) {
      const got = await loadSecrets(sql, wallet, secretNames);
      if ("missing" in got) return no(400, `You don't have a secret called ${got.missing}. Add it on the Secrets page.`);
      extra.envSealed = seal(got.env);
    }

    // The price always comes from the live market, never from the browser.
    // Some cards come in two sizes at different prices, so the size is part of the order.
    const sizes = (await fetchOffers()).filter((o) => o.model === body.model).sort((a, b) => a.usdPerHour - b.usdPerHour);
    const offer = sizes.length > 1 ? sizes.find((o) => o.memoryGb === Number(body.memoryGb)) : sizes[0];
    if (!offer || offer.available < count) return no(409, "That GPU just ran out. Pick another.");

    // A Hugging Face model: read it and check it fits this card before renting anything.
    if (setup === "model") {
      const repo = repoOf(String(body.hf ?? ""));
      const mode: ModelMode = body.mode === "api" ? "api" : "chat";
      if (!repo) return no(400, "Paste a Hugging Face model link, like huggingface.co/owner/model.");
      try {
        const p = planModel(repo, await readModel(repo), mode, offer.memoryGb, count);
        extra.hf = { repo: p.repo, tag: p.tag, mode, sizeGb: p.downloadGb };
      } catch (e) {
        if (e instanceof ModelError) return no(400, e.message);
        throw e;
      }
    }

    const have = await balance(sql, wallet);
    if (have <= 0) return no(402, "Add credit before starting a machine.");
    const l = await limits(sql, wallet, new Date(Date.now() - 3600_000));
    if (l.live >= MAX_LIVE) return no(429, `You can run ${MAX_LIVE} machines at a time. Stop one first.`);
    if (l.recent >= MAX_STARTS_PER_HOUR) return no(429, "That's a lot of starts in one hour. Try again a little later.");

    // $VVET holders pay less. The balance is read now and the price holds for the whole rental.
    const holder = await isHolder(wallet);
    const listRate = offer.usdPerHour * count;
    const rate = holder ? holderRate(listRate) : listRate;
    // An optional limit, in dollars or minutes. Whichever comes first wins.
    const capUsd = body.capUsd == null ? null : Number(body.capUsd);
    const capMinutes = body.capMinutes == null ? null : Number(body.capMinutes);
    if (capUsd !== null && !(capUsd >= 0.01 && capUsd <= 5000)) return no(400, "A spending limit must be between $0.01 and $5,000.");
    if (capMinutes !== null && !(capMinutes >= 1 && capMinutes <= 10080)) return no(400, "A time limit must be between 1 minute and 7 days.");
    const byUsd = capUsd === null ? Infinity : Math.floor((capUsd / rate) * 3600);
    const byTime = capMinutes === null ? Infinity : Math.round(capMinutes * 60);
    let capSeconds = Math.min(byUsd, byTime);
    let keyWhy = "";
    if (key) {
      // The key's allowance always caps the machine, whatever the agent asked for.
      const u = await usage(sql, key);
      if (key.max_rate_micro != null && u.rateMicro + toMicro(rate) > Number(key.max_rate_micro))
        return no(402, `That would put this key over its top rate of $${(Number(key.max_rate_micro) / 1e6).toFixed(2)} an hour across its machines.`);
      const room = keyRoom(key, u, toMicro(rate));
      if (room.seconds < 60) return no(402, `This key has $${(u.leftMicro / 1e6).toFixed(2)} left${key.per === "once" ? "" : ` this ${key.per}`}, not enough for a minute on this GPU. Its owner can raise the budget.`);
      if (room.seconds < capSeconds) {
        capSeconds = room.seconds;
        keyWhy = room.why;
      }
    }
    if (capSeconds !== Infinity && capSeconds < 30) return no(400, "That limit is under 30 seconds on this GPU. Set it a little higher.");
    const capLabel = keyWhy || (capSeconds === Infinity ? null : byUsd <= byTime ? `at $${capUsd!.toFixed(2)} spent` : `after ${capMinutes! >= 120 ? `${Math.round(capMinutes! / 6) / 10} hours` : `${capMinutes} minute${capMinutes === 1 ? "" : "s"}`}`);

    // Rent from Vast.ai when it has this exact machine and is the cheaper supplier,
    // or when Akash has none. Vast keeps at least 5% for Velvet at the price charged.
    let vast: VastOffer | undefined;
    if (vastOn() && VAST_SETUPS.has(setup) && !wsId && body.autoRecover !== true && !region && !extra.custom && !extra.hf) {
      const pick = vastPick(await vastOffers().catch(() => []), offer.model, count, rate / 1.05, sizes.length > 1 ? offer.memoryGb : undefined);
      if (pick && (!offer.akashUsdPerHour || pick.usdPerHour <= offer.akashUsdPerHour * count * 1.15)) vast = pick;
    }
    if (!vast && !offer.akashUsdPerHour) return no(409, "That GPU just ran out. Pick another.");

    const m = await createMachine(sql, { wallet, gpuModel: offer.model, gpuName: sizes.length > 1 ? `${offer.name} ${offer.memoryGb} GB` : offer.name, count, setup, rateMicroPerHour: toMicro(rate), capSeconds: capSeconds === Infinity ? null : capSeconds, capLabel, allowanceId: key?.id ?? null, idleMinutes, holder, orderSpec: {
      model: offer.model, memoryGb: offer.memoryGb, count, setup, capUsd, capMinutes, idleMinutes, region,
      ...(extra.custom ? { image: extra.custom.image, port: extra.custom.port } : {}),
      ...(extra.sshKey ? { sshKey: extra.sshKey } : {}),
      ...(extra.hf ? { hf: extra.hf.repo, mode: extra.hf.mode } : {}),
      ...(secretNames.length ? { secrets: secretNames } : {}),
      ...(wsName ? { workspace: wsName } : {}),
      ...(body.autoRecover === true ? { autoRecover: true } : {}),
    } });
    if (wsId) await sql(`UPDATE machines SET workspace_id = $2, workspace_state = $3 WHERE id = $1`, [m.id, wsId, wsHasCopy ? "pending" : "done"]);
    if (body.autoRecover === true) await sql(`UPDATE machines SET auto_recover = true WHERE id = $1`, [m.id]);
    if (mode === "dry") {
      await markRunning(sql, m.id, new Date());
      return NextResponse.json({ id: m.id, status: "running", dryRun: true, usdPerHour: toUsd(toMicro(rate)), holder });
    }
    try {
      await begin(sql, m, offer.akashUsdPerHour, toUsd(have), sizes.length > 1 ? offer.memoryGb : undefined, { ...extra, region: region ?? undefined }, vast);
    } catch (e) {
      return no(503, e instanceof Capacity ? e.message : "We couldn't place the order. You weren't charged. Try again.");
    }
    return NextResponse.json({ id: m.id, status: "starting", usdPerHour: toUsd(toMicro(rate)), holder });
  });
}
