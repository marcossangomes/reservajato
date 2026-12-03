import { SITE_URL } from "@/app/site";
import { after } from "next/server";
import { Prisma, type NotificationKind } from "@prisma/client";
import { toLocalDate, toLocalTime } from "@/lib/scheduling/timezone";
import { db } from "@/server/db";
import { manageTokenFor } from "@/server/booking/manageToken";
import { getProvider, NotificationSendError } from "./provider";

export const MAX_ATTEMPTS = 3;
/** Wait before retry n (1-based), in minutes. */
const BACKOFF_MINUTES = [5, 30];
const LEASE_MS = 3 * 60 * 1000;
const BATCH_SIZE = 50;
const REMINDER_LEAD_MS = 60 * 60 * 1000;
/** A reminder is only worth sending when the booking was made well before the start. */
const REMINDER_MIN_BOOKING_AGE_MS = 2 * 60 * 60 * 1000;

type Tx = Prisma.TransactionClient;

/**
 * Queues a notice inside the caller's transaction. Does nothing unless the customer opted in and
 * the car wash has notices enabled. UNIQUE(booking_id, kind) makes repeated calls harmless.
 */
export async function enqueueNotification(tx: Tx, bookingId: string, kind: NotificationKind, now: Date = new Date()): Promise<void> {
  const booking = await tx.booking.findUnique({
    where: { id: bookingId },
    select: { whatsappOptIn: true, anonymizedAt: true, carWash: { select: { whatsappNotificationsEnabled: true } } },
  });
  if (!booking || !booking.whatsappOptIn || booking.anonymizedAt || !booking.carWash.whatsappNotificationsEnabled) return;
  await tx.notification.createMany({ data: [{ bookingId, kind, sendAfter: now }], skipDuplicates: true });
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

/** Customer turned notices off: pending ones will never go out. */
export async function skipPendingNotifications(bookingId: string): Promise<void> {
  await db.notification.updateMany({
    where: { bookingId, status: "PENDING" },
    data: { status: "SKIPPED", lastError: "opt-out" },
  });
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
  }
}

function appBaseUrl(): string {
  return (process.env.APP_BASE_URL || SITE_URL).replace(/\/+$/, "");
}

export interface DispatchResult {
  remindersQueued: number;
  sent: number;
  failed: number;
  retried: number;
  skipped: number;
}

/** Queues reminders that are due: CONFIRMED, opted in, starting within 1 h, booked more than 2 h ahead. */
async function queueDueReminders(now: Date): Promise<number> {
  const due = await db.booking.findMany({
    where: {
      status: "CONFIRMED",
      whatsappOptIn: true,
      anonymizedAt: null,
      carWash: { whatsappNotificationsEnabled: true },
      startsAt: { gt: now, lte: new Date(now.getTime() + REMINDER_LEAD_MS) },
      notifications: { none: { kind: "REMINDER" } },
    },
    select: { id: true, startsAt: true, createdAt: true },
    take: BATCH_SIZE * 4,
  });
  const eligible = due.filter((b) => b.startsAt.getTime() - b.createdAt.getTime() > REMINDER_MIN_BOOKING_AGE_MS);
  if (eligible.length === 0) return 0;
  const created = await db.notification.createMany({
    data: eligible.map((b) => ({
      bookingId: b.id,
      kind: "REMINDER" as const,
      sendAfter: new Date(b.startsAt.getTime() - REMINDER_LEAD_MS),
    })),
    skipDuplicates: true,
  });
  return created.count;
}

/** Processes due notifications once. Safe to run concurrently: each row is claimed atomically. */
export async function dispatchNotifications(now: Date): Promise<DispatchResult> {
  const result: DispatchResult = { remindersQueued: await queueDueReminders(now), sent: 0, failed: 0, retried: 0, skipped: 0 };
  const rows = await db.notification.findMany({
    where: { status: "PENDING", sendAfter: { lte: now } },
    orderBy: { sendAfter: "asc" },
    take: BATCH_SIZE,
    include: { booking: { include: { carWash: true, service: true } } },
  });
  const provider = getProvider();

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
    if (!booking.whatsappOptIn || !booking.carWash.whatsappNotificationsEnabled || booking.anonymizedAt || !booking.customerWhatsapp) {
      await skip("not allowed");
      continue;
    }
    if (!isStillRelevant(row.kind, booking.status, booking.startsAt, now)) {
      await skip("stale");
      continue;
    }

    try {
      const timezone = booking.carWash.timezone;
      const [, month, day] = toLocalDate(booking.startsAt, timezone).split("-");
      const sent = await provider.send({
        kind: row.kind,
        to: `55${booking.customerWhatsapp}`,
        variables: {
          customerFirstName: booking.customerName.trim().split(/\s+/)[0] ?? "",
          carWashName: booking.carWash.name,
          when: `${day}/${month} às ${toLocalTime(booking.startsAt, timezone)}`,
          link: `${appBaseUrl()}/reserva/${await manageTokenFor(booking.id)}`,
        },
      });
      await db.notification.update({
        where: { id: row.id },
        data: { status: "SENT", sentAt: new Date(), providerMessageId: sent.providerMessageId, lastError: null },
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
