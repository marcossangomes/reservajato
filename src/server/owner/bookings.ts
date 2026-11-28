import { z } from "zod";
import { localDateSchema } from "@/server/dates";
import { addDays, localToUtc } from "@/lib/scheduling/timezone";
import { db } from "@/server/db";
import { expirePendingBookings } from "@/server/booking/expirePending";
import { enqueueNotification, scheduleDispatch } from "@/server/notifications/outbox";
import { ApiError, parse } from "@/server/http";
import type { OwnerSession } from "@/server/auth/session";
import { ownerBookingInclude, serializeOwnerBooking } from "./serialize";

const dateSchema = localDateSchema();

export async function listDayBookings(session: OwnerSession, rawDate: string | null) {
  const date = parse(z.object({ date: dateSchema }), { date: rawDate ?? undefined }).date;
  const { carWash } = session;
  await expirePendingBookings(new Date(), carWash.id);
  const from = localToUtc(date, 0, carWash.timezone);
  const to = localToUtc(addDays(date, 1), 0, carWash.timezone);
  const bookings = await db.booking.findMany({
    where: { carWashId: carWash.id, startsAt: { gte: from, lt: to } },
    include: ownerBookingInclude,
    orderBy: [{ startsAt: "asc" }, { id: "asc" }],
  });
  return {
    date,
    pendingCount: bookings.filter((booking) => booking.status === "PENDING").length,
    bookings: bookings.map((booking) => serializeOwnerBooking(booking, carWash.timezone)),
  };
}

export type BookingAction = "confirm" | "ready" | "cancel";

const TRANSITIONS = {
  confirm: { from: ["PENDING"], to: "CONFIRMED", stamp: "confirmedAt" },
  ready: { from: ["CONFIRMED"], to: "READY", stamp: "readyAt" },
  cancel: { from: ["PENDING", "CONFIRMED"], to: "CANCELLED", stamp: "cancelledAt" },
} as const;

const cancelBodySchema = z
  .object({ reason: z.string().trim().max(200, "Motivo muito longo.").optional() })
  .optional();

/**
 * Moves a booking to the next status. The UPDATE is conditional on the expected current
 * status, so two simultaneous requests cannot both succeed.
 */
export async function transitionBooking(
  session: OwnerSession,
  id: string,
  action: BookingAction,
  rawBody?: unknown,
) {
  const { carWash } = session;
  const rule = TRANSITIONS[action];
  const body = action === "cancel" ? parse(cancelBodySchema, rawBody) : undefined;
  await expirePendingBookings(new Date(), carWash.id);

  const NOTICE_KIND = { confirm: "BOOKING_CONFIRMED", ready: "CAR_READY", cancel: "BOOKING_CANCELLED_BY_OWNER" } as const;
  // The status change and its notice are queued together; a failed notice never undoes the change.
  const result = await db.$transaction(async (tx) => {
    const updated = await tx.booking.updateMany({
      where: { id, carWashId: carWash.id, status: { in: [...rule.from] } },
      data: {
        status: rule.to,
        [rule.stamp]: new Date(),
        ...(action === "cancel" && { cancelReason: body?.reason || null, cancelledBy: "OWNER" as const }),
      },
    });
    if (updated.count > 0) await enqueueNotification(tx, id, NOTICE_KIND[action]);
    return updated;
  });
  if (result.count > 0) scheduleDispatch();

  const booking = await db.booking.findFirst({
    where: { id, carWashId: carWash.id },
    include: ownerBookingInclude,
  });
  if (!booking) throw new ApiError(404, "NOT_FOUND", "Reserva não encontrada.");
  if (result.count === 0) {
    throw new ApiError(409, "INVALID_TRANSITION", "Essa reserva não pode mudar para esse status.");
  }
  return { booking: serializeOwnerBooking(booking, carWash.timezone) };
}
