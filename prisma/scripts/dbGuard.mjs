// Shared safety guard for operational scripts: refuses a non-local database unless --allow-remote.
// The effective DATABASE_URL is resolved like Prisma does (process env first, then the `.env` file in
// the project root), kept in memory only and never printed.
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

function readEnvFileUrl() {
  const file = resolve(process.cwd(), ".env");
  if (!existsSync(file)) return "";
  const match = /^\s*DATABASE_URL\s*=\s*(.*)$/m.exec(readFileSync(file, "utf8"));
  if (!match) return "";
  return match[1].trim().replace(/^(["'])(.*)\1$/, "$2");
}

export function effectiveDatabaseUrl() {
  return process.env.DATABASE_URL?.trim() || readEnvFileUrl();
}

/** Host of the effective URL ("" when unparseable). */
function hostOf(url) {
  try {
    return new URL(url).hostname.toLowerCase();
  } catch {
    return "";
  }
}

export function assertSafeDatabase(allowRemote, action) {
  if (allowRemote) return;
  const host = hostOf(effectiveDatabaseUrl());
  const isLocalHost = ["localhost", "127.0.0.1", "::1", "[::1]", "postgres", "db"].includes(host);
  if (process.env.NODE_ENV === "production" || !isLocalHost) {
    throw new Error(`Refusing to ${action} a non-local/production (or unresolved) database without --allow-remote.`);
  }
}
