import { z } from "zod";
import { db } from "@/server/db";
import { ApiError, parse } from "@/server/http";
import { verifyManageToken } from "@/server/booking/manageToken";
import { findOwnerSession, readSessionToken } from "@/server/auth/session";
import { consumeHit } from "@/server/rateLimit";
import { LINK_VALID_AFTER_END_MS } from "@/server/public/booking";
import { scheduleDispatch } from "./outbox";

/** The first-notice catch-up only applies to bookings created this recently. */
const FIRST_NOTICE_MAX_AGE_MS = 60 * 60 * 1000;

export const MAX_DEVICES_PER_OWNER = 20;
export const MAX_DEVICES_PER_BOOKING = 5;
/** High on purpose: Brazilian mobile carriers put many users behind one CGNAT address (idempotent, cheap call). */
const RATE_LIMIT_PER_IP = 300;
/** DELETE has its own bucket so a logout is never blocked by the POSTs of other devices behind the same NAT. */
const UNSUBSCRIBE_RATE_LIMIT_PER_IP = 30;
const RATE_WINDOW_MS = 60 * 60 * 1000;
const EXPO_TOKEN = /^Expo(nent)?PushToken\[[A-Za-z0-9_-]+\]$/;

const pushTokenSchema = z
  .string({ error: "Informe o token." })
  .max(200, "Token inválido.")
  .regex(EXPO_TOKEN, "Token inválido.");

const subscribeSchema = z.object({
  pushToken: pushTokenSchema,
  platform: z.enum(["ios", "android"], { error: "Plataforma inválida." }),
  bookingToken: z.string().min(1).max(500).optional(),
});

const unsubscribeSchema = z.object({
  pushToken: pushTokenSchema,
  bookingToken: z.string().min(1).max(500).optional(),
});

/** Booking id for a valid, not anonymized booking token; 404 otherwise. */
async function bookingIdFor(bookingToken: string, now: Date): Promise<string> {
  const id = await verifyManageToken(bookingToken);
  const booking = id ? await db.booking.findUnique({ where: { id }, select: { id: true, anonymizedAt: true, endsAt: true } }) : null;
  // Same link validity window as the booking page (`findByToken`).
  if (!booking || booking.anonymizedAt || now.getTime() > booking.endsAt.getTime() + LINK_VALID_AFTER_END_MS) throw new ApiError(404, "NOT_FOUND", "Reserva não encontrada.");
  return booking.id;
}

/** Idempotent: registers (or refreshes) a device for a booking (customer) or for the owner's car wash. */
export async function subscribePush(request: Request, rawBody: unknown, ipKey: string, now = new Date()): Promise<void> {
  const input = parse(subscribeSchema, rawBody);
  await consumeHit(`push-subscribe:ip:${ipKey}`, RATE_LIMIT_PER_IP, RATE_WINDOW_MS, now);
  const platform = input.platform === "ios" ? "IOS" : "ANDROID";

  if (input.bookingToken) {
    const bookingId = await bookingIdFor(input.bookingToken, now);
    await db.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`push-booking:${bookingId}`}))`;
      await tx.pushSubscription.upsert({
        where: { pushToken_bookingId: { pushToken: input.pushToken, bookingId } },
        create: { pushToken: input.pushToken, platform, bookingId, lastSeenAt: now },
        update: { platform, lastSeenAt: now, disabledAt: null },
      });
      // Over the cap: the least recently seen devices of this booking are removed (no error).
      const keep = await tx.pushSubscription.findMany({
        where: { bookingId },
        orderBy: [{ lastSeenAt: "desc" }, { id: "asc" }],
        take: MAX_DEVICES_PER_BOOKING,
        select: { id: true },
      });
      await tx.pushSubscription.deleteMany({ where: { bookingId, id: { notIn: keep.map((d) => d.id) } } });
      // The first notice must also reach the app: queue the current status' notice when it has no PUSH row yet
      // (UNIQUE(booking_id, kind, channel) keeps this idempotent; anonymized bookings get nothing).
      const booking = await tx.booking.findUnique({ where: { id: bookingId }, select: { status: true, anonymizedAt: true, startsAt: true, createdAt: true } });
      if (!booking || booking.anonymizedAt) return;
      if (booking.startsAt <= now || now.getTime() - booking.createdAt.getTime() > FIRST_NOTICE_MAX_AGE_MS) return;
      const kind = booking.status === "PENDING" ? "BOOKING_RECEIVED" : booking.status === "CONFIRMED" ? "BOOKING_CONFIRMED" : null;
      if (!kind) return;
      const exists = await tx.notification.findFirst({ where: { bookingId, kind, channel: "PUSH" }, select: { id: true } });
      if (!exists) await tx.notification.createMany({ data: [{ bookingId, kind, channel: "PUSH", sendAfter: now }], skipDuplicates: true });
    });
    scheduleDispatch();
    return;
  }

  const session = await findOwnerSession(readSessionToken(request));
  if (!session) throw new ApiError(401, "UNAUTHENTICATED", "Faça login para continuar.");
  const { owner, carWash, sessionId } = session;
  await db.$transaction(async (tx) => {
    // A device belongs to one car wash at a time (the account that signed in last).
    await tx.pushSubscription.deleteMany({
      where: { pushToken: input.pushToken, carWashId: { not: carWash.id } },
    });
    // Serialize per owner so parallel registrations cannot pass the cap.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`push-owner:${owner.id}`}))`;
    await tx.pushSubscription.upsert({
      where: { pushToken_carWashId: { pushToken: input.pushToken, carWashId: carWash.id } },
      create: { pushToken: input.pushToken, platform, carWashId: carWash.id, ownerId: owner.id, sessionId, lastSeenAt: now },
      update: { platform, ownerId: owner.id, sessionId, lastSeenAt: now, disabledAt: null },
    });
    // Over the cap: the least recently seen devices are removed (no error).
    const keep = await tx.pushSubscription.findMany({
      where: { ownerId: owner.id },
      orderBy: [{ lastSeenAt: "desc" }, { id: "asc" }],
      take: MAX_DEVICES_PER_OWNER,
      select: { id: true },
    });
    await tx.pushSubscription.deleteMany({ where: { ownerId: owner.id, id: { notIn: keep.map((d) => d.id) } } });
  });
}

/** Idempotent: removes the device from the booking, or from the owner's car wash when no booking token is sent. */
export async function unsubscribePush(request: Request, rawBody: unknown, ipKey: string, now = new Date()): Promise<void> {
  const input = parse(unsubscribeSchema, rawBody);
  await consumeHit(`push-unsubscribe:ip:${ipKey}`, UNSUBSCRIBE_RATE_LIMIT_PER_IP, RATE_WINDOW_MS, now);
  if (input.bookingToken) {
    const bookingId = await bookingIdFor(input.bookingToken, now);
    await db.pushSubscription.deleteMany({ where: { pushToken: input.pushToken, bookingId } });
    return;
  }
  const session = await findOwnerSession(readSessionToken(request));
  if (!session) throw new ApiError(401, "UNAUTHENTICATED", "Faça login para continuar.");
  await db.pushSubscription.deleteMany({ where: { pushToken: input.pushToken, carWashId: session.carWash.id } });
}
