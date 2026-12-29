"use client";
// Team wallets: when a teammate picks a team in the side panel, rentals and the
// account view go through that team's budget. The choice lives in this browser
// and travels as the x-velvet-team header on Velvet's own machine and account calls.
const KEY = "velvet.team";
export const getTeam = (): string | null => {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
};
export function setTeam(id: string | null) {
  try {
    if (id) localStorage.setItem(KEY, id);
    else localStorage.removeItem(KEY);
  } catch {}
  window.dispatchEvent(new Event("velvet:refresh"));
}
let installed = false;
export function installTeamFetch() {
  if (installed || typeof window === "undefined") return;
  installed = true;
  const orig = window.fetch.bind(window);
  window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const team = getTeam();
    if (team && /^(\/|https:\/\/www\.velvet\.computer\/)api\/(machines|account)\b/.test(url.replace(location.origin, ""))) {
      const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
      headers.set("x-velvet-team", team);
      return orig(input, { ...init, headers });
    }
    return orig(input, init);
  };
}
