import { after } from "next/server";
import { Prisma, type NotificationKind } from "@prisma/client";
import { toLocalDate, toLocalTime } from "@/lib/scheduling/timezone";
import { db } from "@/server/db";
import { manageTokenFor } from "@/server/booking/manageToken";
import { NotificationSendError } from "./provider";
import { safeFirstName } from "./names";
import type { CustomerNotificationKind, OwnerPushKind } from "./templates";
import { buildPushMessage, checkPushReceipts, PUSH_NOT_CONFIGURED_ERROR, sendPush } from "@/server/push";

export const MAX_ATTEMPTS = 3;
/** Wait before retry n (1-based), in minutes. */
const BACKOFF_MINUTES = [5, 30];
const LEASE_MS = 3 * 60 * 1000;
const BATCH_SIZE = 50;
const REMINDER_LEAD_MS = 60 * 60 * 1000;
/** A reminder is only worth sending when the booking was made well before the start. */
const REMINDER_MIN_BOOKING_AGE_MS = 2 * 60 * 60 * 1000;
/** Expo receipts are ready ~15 min after sending and kept ~24 h. */
const RECEIPT_MIN_AGE_MS = 15 * 60 * 1000;
const TICKET_MAX_AGE_MS = 24 * 60 * 60 * 1000;
const RECEIPT_BATCH_SIZE = 500;

type Tx = Prisma.TransactionClient;

export type { CustomerNotificationKind, OwnerPushKind };

/**
 * Queues a customer notice inside the caller's transaction.
 * Only a PUSH row, whenever the booking has an active push subscription (the OS permission is the
 * consent). Booking notices are never sent by WhatsApp (US23).
 * Anonymized bookings get nothing. UNIQUE(booking_id, kind, channel) makes repeated calls harmless.
 */
export async function enqueueNotification(tx: Tx, bookingId: string, kind: CustomerNotificationKind, now: Date = new Date()): Promise<void> {
  const booking = await tx.booking.findUnique({
    where: { id: bookingId },
    select: {
      anonymizedAt: true,
      _count: { select: { pushSubscriptions: { where: { disabledAt: null } } } },
    },
  });
  if (!booking || booking.anonymizedAt) return;
  if (booking._count.pushSubscriptions > 0) {
    await tx.notification.createMany({ data: [{ bookingId, kind, channel: "PUSH", sendAfter: now }], skipDuplicates: true });
  }
}

/** Active owner devices: tied to a live (existing, unexpired) login session. */
export function ownerDevicesWhere(carWashId: string, now: Date): Prisma.PushSubscriptionWhereInput {
  return { carWashId, disabledAt: null, session: { is: { expiresAt: { gt: now } } } };
}

/**
 * Queues an owner push alert (new booking / customer cancellation) with ONE cheap insert, meant to run inside
 * the booking transaction (no extra reads while locks are held). The row is always created; the dispatch marks
 * it SKIPPED when the car wash has no active owner device. `scheduleDispatch()` then sends it.
 */
export async function enqueueOwnerPush(tx: Tx, bookingId: string, kind: OwnerPushKind, now: Date = new Date()): Promise<void> {
  await tx.notification.createMany({ data: [{ bookingId, kind, channel: "PUSH", sendAfter: now }], skipDuplicates: true });
}

/** Best-effort immediate dispatch after the response; the cron endpoint is the safety net. */
export function scheduleDispatch(): void {
  try {
    after(async () => {
      try {
        await dispatchNotifications(new Date());
      } catch (error) {
        console.error("[notifications] dispatch failed", error instanceof Error ? error.name : "unknown");
      }
    });
  } catch {
    // Outside a request scope (scripts, tests): the cron endpoint will pick it up.
  }
}

/** Is the notice still true for the booking's current state? */
function isStillRelevant(kind: NotificationKind, status: string, startsAt: Date, now: Date): boolean {
  switch (kind) {
    case "BOOKING_RECEIVED":
      return status === "PENDING";
    case "BOOKING_CONFIRMED":
      return status === "CONFIRMED";
    case "BOOKING_CANCELLED_BY_OWNER":
    case "BOOKING_EXPIRED":
      return status === "CANCELLED";
    case "CAR_READY":
      return status === "READY";
    case "REMINDER":
      return status === "CONFIRMED" && startsAt.getTime() > now.getTime();
    case "OWNER_NEW_BOOKING":
      return status === "PENDING" || status === "CONFIRMED";
    case "OWNER_BOOKING_CANCELLED":
      return status === "CANCELLED";
  }
}

export interface DispatchResult {
  remindersQueued: number;
  sent: number;
  failed: number;
  retried: number;
  skipped: number;
}

/**
 * Queues reminders that are due: CONFIRMED, starting within 1 h, booked more than 2 h ahead.
 * PUSH needs an active subscription on the booking (no WhatsApp reminders, US23).
 */
async function queueDueReminders(now: Date): Promise<number> {
  const window = { gt: now, lte: new Date(now.getTime() + REMINDER_LEAD_MS) };
  // Booked more than 2 h before the start (column comparison, so it runs in SQL before the batch limit).
  const eligible = (
    await db.$queryRaw<{ id: string }[]>(Prisma.sql`
      SELECT id FROM booking
      WHERE status = 'CONFIRMED' AND anonymized_at IS NULL
        AND starts_at > ${window.gt} AND starts_at <= ${window.lte}
        AND starts_at - created_at > ${`${REMINDER_MIN_BOOKING_AGE_MS / 1000} seconds`}::interval
        AND EXISTS (SELECT 1 FROM push_subscription ps WHERE ps.booking_id = booking.id AND ps.disabled_at IS NULL)
        AND NOT EXISTS (SELECT 1 FROM notification n WHERE n.booking_id = booking.id AND n.kind = 'REMINDER' AND n.channel = 'PUSH')
      ORDER BY starts_at
      LIMIT ${BATCH_SIZE * 8}`)
  ).map((b) => b.id);
  if (eligible.length === 0) return 0;
  const select = { id: true, startsAt: true } as const;
  const push = await db.booking.findMany({
    where: {
      id: { in: eligible },
      pushSubscriptions: { some: { disabledAt: null } },
      notifications: { none: { kind: "REMINDER", channel: "PUSH" } },
    },
    select,
    take: BATCH_SIZE * 4,
  });
  const data = push.map((b) => ({
    bookingId: b.id,
    kind: "REMINDER" as const,
    channel: "PUSH" as const,
    sendAfter: new Date(b.startsAt.getTime() - REMINDER_LEAD_MS),
  }));
  if (data.length === 0) return 0;
  const created = await db.notification.createMany({ data, skipDuplicates: true });
  return created.count;
}

/**
 * Reads Expo receipts for tickets older than 15 min, disables the tokens reported as DeviceNotRegistered
 * (every subscription with that token) and deletes checked tickets and any older than 24 h. Never throws.
 */
async function checkPendingReceipts(now: Date): Promise<void> {
  try {
    const tickets = await db.pushTicket.findMany({
      where: { createdAt: { lte: new Date(now.getTime() - RECEIPT_MIN_AGE_MS) } },
      orderBy: { createdAt: "asc" },
      take: RECEIPT_BATCH_SIZE,
    });
    if (tickets.length > 0) {
      const receipts = await checkPushReceipts(tickets.map((t) => t.ticketId));
      const deadIds = new Set(receipts.deviceNotRegistered);
      // Only subscriptions not refreshed since the ticket was created: a device that re-subscribed later is alive.
      for (const ticket of tickets.filter((t) => deadIds.has(t.ticketId))) {
        await db.pushSubscription.updateMany({
          where: { pushToken: ticket.pushToken, lastSeenAt: { lt: ticket.createdAt } },
          data: { disabledAt: now },
        });
      }
      const pending = new Set(receipts.pending);
      const done = tickets.filter((t) => !pending.has(t.ticketId)).map((t) => t.id);
      if (done.length > 0) await db.pushTicket.deleteMany({ where: { id: { in: done } } });
    }
    await db.pushTicket.deleteMany({ where: { createdAt: { lt: new Date(now.getTime() - TICKET_MAX_AGE_MS) } } });
  } catch (error) {
    console.error("[notifications] receipt check failed", error instanceof Error ? error.name : "unknown");
  }
}

type PushBooking = Prisma.BookingGetPayload<{ include: { carWash: true; service: true; pushSubscriptions: true } }>;

/**
 * Sends one PUSH notice. Customer kinds go to the booking's devices; owner kinds go to the car wash
 * owner's devices. Devices reported as unregistered are disabled. Throws (so the caller retries) when
 * every device failed for a temporary reason; partial failures are kept in `lastError` (no per-device retry, to avoid duplicates).
 */
async function dispatchPush(kind: NotificationKind, booking: PushBooking, now: Date): Promise<{ outcome: "SENT" | "NO_DEVICE" | "NOT_CONFIGURED"; partialError: string | null }> {
  const isOwner = kind === "OWNER_NEW_BOOKING" || kind === "OWNER_BOOKING_CANCELLED";
  const subscriptions = isOwner
    ? await db.pushSubscription.findMany({ where: ownerDevicesWhere(booking.carWashId, now) })
    : booking.pushSubscriptions;
  if (subscriptions.length === 0) return { outcome: "NO_DEVICE", partialError: null };

  const timezone = booking.carWash.timezone;
  const [, month, day] = toLocalDate(booking.startsAt, timezone).split("-");
  const message = buildPushMessage({
    kind,
    audience: isOwner ? "owner" : "customer",
    url: isOwner ? "/dashboard" : `/reserva/${await manageTokenFor(booking.id)}`,
    carWashName: booking.carWash.name,
    customerFirstName: safeFirstName(booking.customerName),
    startsAtLocal: `${day}/${month} às ${toLocalTime(booking.startsAt, timezone)}`,
  });
  const results = await sendPush(subscriptions.map((s) => s.pushToken), message);

  // Bookkeeping after the send must never make a delivered push look failed (a retry would duplicate it).
  try {
    const tickets = results.filter((r) => r.ok && r.ticketId).map((r) => ({ ticketId: r.ticketId as string, pushToken: r.token }));
    if (tickets.length > 0) await db.pushTicket.createMany({ data: tickets, skipDuplicates: true });

    // Unregistered devices and malformed tokens will never work: disable them (not a temporary failure).
    const dead = results.filter((r) => r.deviceNotRegistered || r.error === "invalid push token").map((r) => r.token).filter(Boolean);
    if (dead.length > 0) {
      await db.pushSubscription.updateMany({
        // Same guard as the receipt path: a device that re-subscribed after this send started is alive.
        where: { pushToken: { in: dead }, lastSeenAt: { lt: now } },
        data: { disabledAt: now },
      });
    }
  } catch (error) {
    console.error("[notifications] push bookkeeping failed", error instanceof Error ? error.name : "unknown");
  }
  const delivered = results.some((r) => r.ok);
  // "push not configured" (production without EXPO_ACCESS_TOKEN) is not temporary either: skip, keep the devices.
  const temporary = results.filter(
    (r) => !r.ok && !r.deviceNotRegistered && r.error !== "invalid push token" && r.error !== PUSH_NOT_CONFIGURED_ERROR,
  );
  if (!delivered && temporary.length > 0) {
    throw new NotificationSendError(temporary[0].error ?? "push send failed");
  }
  // Partial failure: retrying would duplicate the push on devices that already got it, so it is only recorded.
  const partialError = delivered && temporary.length > 0 ? `partial: ${temporary.length} device(s) failed: ${temporary[0].error ?? "push send failed"}`.slice(0, 500) : null;
  if (!delivered && results.length > 0 && results.every((r) => r.error === PUSH_NOT_CONFIGURED_ERROR)) {
    return { outcome: "NOT_CONFIGURED", partialError: null };
  }
  return { outcome: delivered ? "SENT" : "NO_DEVICE", partialError };
}

/** Processes due notifications once (`maintenance: true` also queues due reminders and reads push receipts; cron only). Safe to run concurrently: each row is claimed atomically. */
export async function dispatchNotifications(now: Date, options: { maintenance?: boolean } = {}): Promise<DispatchResult> {
  // Reminder queueing and Expo receipt checks are periodic work: only the cron pass runs them, not each booking's after().
  const remindersQueued = options.maintenance ? await queueDueReminders(now) : 0;
  const result: DispatchResult = { remindersQueued, sent: 0, failed: 0, retried: 0, skipped: 0 };
  // Booking notices are push-only (US23): any pending WHATSAPP row (including retries waiting) is dropped without calling the provider.
  const droppedWhatsapp = await db.notification.updateMany({
    where: { status: "PENDING", channel: "WHATSAPP" },
    data: { status: "SKIPPED", lastError: "whatsapp notices disabled" },
  });
  result.skipped += droppedWhatsapp.count;
  if (options.maintenance) await checkPendingReceipts(now);
  const rows = await db.notification.findMany({
    where: { status: "PENDING", channel: "PUSH", sendAfter: { lte: now } },
    orderBy: { sendAfter: "asc" },
    take: BATCH_SIZE,
    include: { booking: { include: { carWash: true, service: true, pushSubscriptions: { where: { disabledAt: null } } } } },
  });

  for (const row of rows) {
    // Claim: bumps attempts and leases the row so a parallel dispatcher skips it.
    const claim = await db.notification.updateMany({
      where: { id: row.id, status: "PENDING", attempts: row.attempts, sendAfter: { lte: now } },
      data: { attempts: { increment: 1 }, sendAfter: new Date(now.getTime() + LEASE_MS) },
    });
    if (claim.count === 0) continue;
    const attempts = row.attempts + 1;
    const { booking } = row;

    const skip = async (reason: string) => {
      await db.notification.update({ where: { id: row.id }, data: { status: "SKIPPED", lastError: reason } });
      result.skipped++;
    };
    if (booking.anonymizedAt) {
      await skip("not allowed");
      continue;
    }
    if (!isStillRelevant(row.kind, booking.status, booking.startsAt, now)) {
      await skip("stale");
      continue;
    }

    try {
      const { outcome, partialError } = await dispatchPush(row.kind, booking, now);
      if (outcome === "NO_DEVICE" || outcome === "NOT_CONFIGURED") {
        await skip(outcome === "NO_DEVICE" ? "no active subscription" : "push not configured");
        continue;
      }
      await db.notification.update({
        where: { id: row.id },
        data: { status: "SENT", sentAt: new Date(), lastError: partialError },
      });
      result.sent++;
    } catch (error) {
      const message = (error instanceof NotificationSendError ? error.message : "send failed").slice(0, 200);
      if (attempts >= MAX_ATTEMPTS) {
        await db.notification.update({ where: { id: row.id }, data: { status: "FAILED", lastError: message } });
        result.failed++;
      } else {
        const wait = BACKOFF_MINUTES[attempts - 1] ?? 30;
        await db.notification.update({
          where: { id: row.id },
          data: { status: "PENDING", lastError: message, sendAfter: new Date(now.getTime() + wait * 60 * 1000) },
        });
        result.retried++;
      }
    }
  }
  return result;
}
