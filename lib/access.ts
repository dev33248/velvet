// Early access for abliterated models (models with their refusals removed).
// Anyone can request it; an admin wallet approves or declines each request.
// Admins: ADMIN_WALLETS (comma-separated), or by default the wallet that
// receives Velvet's payments.
import type { Sql } from "./store";

const ABLITERATED = /abliterat|uncensor|heretic/i;
export const isAbliterated = (repo: string) => ABLITERATED.test(repo);

export function isAdmin(wallet: string | null): boolean {
  if (!wallet) return false;
  const list = (process.env.ADMIN_WALLETS ?? "0x710C7a554f1A71b41523386261201C58B8c24A14").split(",").map((w) => w.trim().toLowerCase());
  return list.includes(wallet.toLowerCase());
}

export type AccessStatus = "none" | "requested" | "approved" | "declined";
export async function accessStatus(sql: Sql, wallet: string): Promise<AccessStatus> {
  if (isAdmin(wallet)) return "approved";
  const r = await sql(`SELECT status FROM early_access WHERE wallet = $1`, [wallet.toLowerCase()]);
  return (r[0]?.status as AccessStatus) ?? "none";
}
