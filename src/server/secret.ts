import { createHmac, randomBytes } from "node:crypto";
import { db } from "@/server/db";

/**
 * Application secret used for HMACs (booking manage tokens, hashed client IPs).
 * Production requires BOOKING_TOKEN_SECRET (at least 32 characters) and never falls back to the
 * database. In development and tests, a random key is generated once and kept in `app_secret`.
 */
const SECRET_NAME = "booking_token";
const MIN_SECRET_LENGTH = 32;
let cachedKey: Buffer | undefined;

export async function getAppKey(): Promise<Buffer> {
  if (cachedKey) return cachedKey;
  const fromEnv = process.env.BOOKING_TOKEN_SECRET;
  if (process.env.NODE_ENV === "production") {
    if (!fromEnv || fromEnv.length < MIN_SECRET_LENGTH) {
      throw new Error(`BOOKING_TOKEN_SECRET is required in production (at least ${MIN_SECRET_LENGTH} characters)`);
    }
    cachedKey = Buffer.from(fromEnv);
    return cachedKey;
  }
  if (fromEnv) {
    cachedKey = Buffer.from(fromEnv);
    return cachedKey;
  }
  await db.appSecret.createMany({
    data: [{ name: SECRET_NAME, value: randomBytes(32).toString("hex") }],
    skipDuplicates: true,
  });
  const row = await db.appSecret.findUniqueOrThrow({ where: { name: SECRET_NAME } });
  cachedKey = Buffer.from(row.value, "hex");
  return cachedKey;
}

/** HMAC-SHA256 of `value` under a purpose-specific subkey, so one purpose cannot forge another. */
export async function hmac(purpose: string, value: string): Promise<Buffer> {
  const subkey = createHmac("sha256", await getAppKey()).update(`purpose:${purpose}`).digest();
  return createHmac("sha256", subkey).update(value).digest();
}
