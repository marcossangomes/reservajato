import { timingSafeEqual } from "node:crypto";
import { hmac } from "@/server/secret";

/**
 * Booking manage tokens are `<bookingId>.<mac>` with mac = base64url(HMAC-SHA256(key, bookingId)).
 * Nothing secret is stored per booking, so an idempotent replay returns the same token and a
 * dump of the booking table cannot be used to forge links. The key comes from
 * BOOKING_TOKEN_SECRET (required in production), see src/server/secret.ts.
 */
export async function manageTokenFor(bookingId: string): Promise<string> {
  return `${bookingId}.${(await hmac("booking-manage", bookingId)).toString("base64url")}`;
}

/** Returns the booking id only when the token is exactly the canonical form we generate. */
export async function verifyManageToken(token: string): Promise<string | null> {
  const dot = token.lastIndexOf(".");
  if (dot <= 0 || token.length > 200) return null;
  const bookingId = token.slice(0, dot);
  const expected = Buffer.from(await manageTokenFor(bookingId));
  const given = Buffer.from(token);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  return bookingId;
}
