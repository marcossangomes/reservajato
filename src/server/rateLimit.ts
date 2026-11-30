import { Prisma } from "@prisma/client";
import { db } from "@/server/db";
import { ApiError } from "@/server/http";
import { hmac } from "@/server/secret";
import { logSecurity } from "@/server/securityLog";

/**
 * Client IP behind trusted proxies.
 * - `CLIENT_IP_HEADER` (e.g. `cf-connecting-ip`, `x-real-ip`): when set, that header wins.
 * - On Vercel (`VERCEL` set) without `TRUSTED_PROXY_HOPS`: `x-vercel-forwarded-for`, else `x-real-ip`.
 * - Otherwise `X-Forwarded-For` counted from the RIGHT, skipping `TRUSTED_PROXY_HOPS` entries
 *   (default 1): each trusted proxy appends the address it saw, so the entry just left of the
 *   trusted ones is the real client and everything further left is client-forged.
 * - Else `x-real-ip`, else "unknown".
 */
export function getClientIp(request: Request): string {
  return normalizeIp(readClientIp(request));
}

/**
 * Collapses IPv6 to its /64 prefix (one subscriber gets a whole /64, so rotating addresses inside it
 * must not dodge rate limits). IPv4 and IPv4-mapped IPv6 stay as the plain IPv4 address.
 */
export function normalizeIp(raw: string): string {
  const ip = raw.trim().split("%")[0].replace(/^\[|\]$/g, "");
  if (!ip.includes(":")) return ip;
  const mapped = /^(?:0{0,4}:){2,5}ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i.exec(ip);
  if (mapped) return mapped[1];
  const [head, tail, ...extra] = ip.split("::");
  if (extra.length > 0 || ip.includes(":::")) return ip;
  const headGroups = head ? head.split(":") : [];
  const tailGroups = tail ? tail.split(":") : [];
  const missing = 8 - headGroups.length - tailGroups.length;
  if (tail === undefined ? headGroups.length !== 8 : missing < 1) return ip;
  const groups = [...headGroups, ...Array(tail === undefined ? 0 : missing).fill("0"), ...tailGroups];
  if (groups.length !== 8 || !groups.every((g) => /^[0-9a-f]{1,4}$/i.test(g))) return ip;
  return `${groups.slice(0, 4).map((g) => g.toLowerCase().padStart(4, "0")).join(":")}::/64`;
}

function readClientIp(request: Request): string {
  const custom = process.env.CLIENT_IP_HEADER?.trim().toLowerCase();
  if (custom) {
    const value = request.headers.get(custom)?.split(",")[0]?.trim();
    if (value) return value;
  }
  // On Vercel, with no explicit proxy configuration, trust the headers the platform sets itself:
  // `x-vercel-forwarded-for` (overwritten by Vercel, never client-controlled), then `x-real-ip`.
  // Assumption (no web access to confirm): Vercel documents these as platform-set, not forwardable.
  if (process.env.VERCEL && !process.env.TRUSTED_PROXY_HOPS?.trim()) {
    const vercel = request.headers.get("x-vercel-forwarded-for")?.split(",")[0]?.trim();
    if (vercel) return vercel;
    const real = request.headers.get("x-real-ip")?.trim();
    if (real) return real;
  }
  const hops = Number.parseInt(process.env.TRUSTED_PROXY_HOPS ?? "1", 10);
  const trustedHops = Number.isInteger(hops) && hops >= 0 ? hops : 1;
  if (trustedHops > 0) {
    const entries = (request.headers.get("x-forwarded-for") ?? "")
      .split(",")
      .map((entry) => entry.trim())
      .filter(Boolean);
    if (entries.length > 0) return entries[Math.max(0, entries.length - trustedHops)];
  }
  return request.headers.get("x-real-ip")?.trim() || "unknown";
}

/** Keyed hash (HMAC) of a value, safe to store and log: raw IPs and e-mails never reach the database. */
export async function hashKey(purpose: string, value: string): Promise<string> {
  return (await hmac(`rate-limit:${purpose}`, value)).toString("hex").slice(0, 32);
}

export const clientKey = async (request: Request) => hashKey("ip", getClientIp(request));

function tooManyAttempts(bucketKind: string, retryAfterSeconds: number): ApiError {
  const seconds = Math.max(1, Math.ceil(retryAfterSeconds));
  const minutes = Math.max(1, Math.ceil(seconds / 60));
  logSecurity("rate_limited", { bucket: bucketKind, retryAfterSeconds: seconds });
  return new ApiError(
    429,
    "TOO_MANY_ATTEMPTS",
    `Muitas tentativas. Tente de novo em ${minutes} ${minutes === 1 ? "minuto" : "minutos"}.`,
    undefined,
    undefined,
    { "Retry-After": String(seconds) },
  );
}

/**
 * Atomically counts and records one attempt. A per-bucket advisory lock serializes concurrent
 * requests, so parallel calls can never pass the limit. Throws 429 (without recording) when the
 * bucket already holds `limit` hits in the window; otherwise returns the id of the new hit so the
 * caller can `refundHit` it (e.g. a successful login). Hits are charged BEFORE the guarded work.
 */
export async function consumeHit(
  bucket: string,
  limit: number,
  windowMs: number,
  now = new Date(),
): Promise<string> {
  const since = new Date(now.getTime() - windowMs);
  return db.$transaction(async (tx) => {
    await tx.$executeRaw(Prisma.sql`SELECT pg_advisory_xact_lock(hashtext(${bucket}))`);
    const recent = await tx.rateLimitHit.findMany({
      where: { bucket, createdAt: { gt: since } },
      orderBy: { createdAt: "desc" },
      take: limit,
      select: { createdAt: true },
    });
    if (recent.length >= limit) {
      const oldest = recent[recent.length - 1].createdAt.getTime();
      throw tooManyAttempts(bucket.split(":")[0], (oldest + windowMs - now.getTime()) / 1000);
    }
    const hit = await tx.rateLimitHit.create({ data: { bucket, createdAt: now }, select: { id: true } });
    return hit.id;
  });
}

/** Consumes several buckets; if one blocks, the hits already taken in this call are given back. */
export async function consumeHits(
  buckets: { bucket: string; limit: number; windowMs: number }[],
  now = new Date(),
): Promise<string[]> {
  const ids: string[] = [];
  try {
    for (const { bucket, limit, windowMs } of buckets) ids.push(await consumeHit(bucket, limit, windowMs, now));
  } catch (error) {
    await refundHits(ids);
    throw error;
  }
  return ids;
}

export async function refundHits(ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  await db.rateLimitHit.deleteMany({ where: { id: { in: ids } } }).catch((error) => {
    console.error("Rate limit refund failed", error);
  });
}

export async function clearHits(bucket: string): Promise<void> {
  await db.rateLimitHit.deleteMany({ where: { bucket } });
}
