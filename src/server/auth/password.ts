import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";

const KEY_LENGTH = 64;
const SALT_BYTES = 16;

interface ScryptParams {
  N: number;
  r: number;
  p: number;
}

/** OWASP minimum for scrypt: N=2^17, r=8, p=1. */
const CURRENT: ScryptParams = { N: 131072, r: 8, p: 1 };
/** Node defaults, used by hashes created before the upgrade (format "scrypt$<salt>$<hash>"). */
const LEGACY: ScryptParams = { N: 16384, r: 8, p: 1 };
const MAX_MEMORY = 256 * 1024 * 1024;

// Each derivation uses ~128 MB: bound how many run at once so a burst cannot exhaust memory.
const MAX_CONCURRENT = 4;
let running = 0;
const waiting: (() => void)[] = [];

async function derive(password: string, salt: Buffer, params: ScryptParams): Promise<Buffer> {
  if (running >= MAX_CONCURRENT) await new Promise<void>((resolve) => waiting.push(resolve));
  running++;
  try {
    return await new Promise<Buffer>((resolve, reject) => {
      scrypt(password, salt, KEY_LENGTH, { ...params, maxmem: MAX_MEMORY }, (error, key) =>
        error ? reject(error) : resolve(key),
      );
    });
  } finally {
    running--;
    waiting.shift()?.();
  }
}

/** Hashes a password with scrypt. Format: "scrypt$N=<N>,r=<r>,p=<p>$<saltHex>$<hashHex>". */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(SALT_BYTES);
  const key = await derive(password, salt, CURRENT);
  const { N, r, p } = CURRENT;
  return `scrypt$N=${N},r=${r},p=${p}$${salt.toString("hex")}$${key.toString("hex")}`;
}

function parseStored(stored: string): { params: ScryptParams; saltHex: string; hashHex: string } | null {
  const parts = stored.split("$");
  if (parts[0] !== "scrypt") return null;
  if (parts.length === 3) return { params: LEGACY, saltHex: parts[1], hashHex: parts[2] };
  if (parts.length !== 4) return null;
  const match = /^N=(\d+),r=(\d+),p=(\d+)$/.exec(parts[1]);
  if (!match) return null;
  return {
    params: { N: Number(match[1]), r: Number(match[2]), p: Number(match[3]) },
    saltHex: parts[2],
    hashHex: parts[3],
  };
}

/** Verifies a password against a stored hash in constant time. */
export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parsed = parseStored(stored);
  if (!parsed || !parsed.saltHex || !parsed.hashHex) return false;
  const expected = Buffer.from(parsed.hashHex, "hex");
  const actual = await derive(password, Buffer.from(parsed.saltHex, "hex"), parsed.params);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

/** True when the stored hash uses weaker parameters than the current ones (rehash after a login). */
export function needsRehash(stored: string): boolean {
  const parsed = parseStored(stored);
  return !parsed || parsed.params.N < CURRENT.N || parsed.params.r < CURRENT.r || parsed.params.p < CURRENT.p;
}
