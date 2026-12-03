import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { toLocalDate, toLocalTime } from "@/lib/scheduling/timezone";
import { db } from "@/server/db";
import { ApiError, parse } from "@/server/http";
import { verifyManageToken } from "@/server/booking/manageToken";
import { expirePendingBookings } from "@/server/booking/expirePending";
import { scheduleOwnerBookingAlert } from "@/server/notifications/ownerAlert";
import { skipPendingNotifications } from "@/server/notifications/outbox";
import { consumeHit } from "@/server/rateLimit";

const CANCEL_DEADLINE_MS = 2 * 60 * 60 * 1000;
const CANCEL_WINDOW_MS = 60 * 60 * 1000;
const CANCEL_MAX_PER_IP = 20;
const CANCELLABLE = ["PENDING", "CONFIRMED"] as const;

/** The private link stops working 30 days after the booking ends. */
export const LINK_VALID_AFTER_END_MS = 30 * 24 * 60 * 60 * 1000;

const include = { bay: true, service: true, carWash: true } as const;
type Row = Prisma.BookingGetPayload<{ include: typeof include }>;

function serialize(booking: Row, now: Date) {
  const deadline = new Date(booking.startsAt.getTime() - CANCEL_DEADLINE_MS);
  const timezone = booking.carWash.timezone;
  return {
    id: booking.id,
    status: booking.status,
    startsAt: booking.startsAt.toISOString(),
    endsAt: booking.endsAt.toISOString(),
    localDate: toLocalDate(booking.startsAt, timezone),
    localTime: toLocalTime(booking.startsAt, timezone),
    bayName: booking.bay.name,
    service: {
      name: booking.service.name,
      durationMinutes: booking.durationMinutes,
      priceCents: booking.priceCents,
    },
    customer: { name: booking.customerName },
    carWash: {
      slug: booking.carWash.slug,
      name: booking.carWash.name,
      ownerWhatsapp: booking.carWash.ownerWhatsapp,
      timezone,
      addressLine: booking.carWash.addressLine,
      neighborhood: booking.carWash.neighborhood,
      city: booking.carWash.city,
      state: booking.carWash.state,
    },
    cancelledBy: booking.cancelledBy,
    pendingExpiresAt: booking.pendingExpiresAt ? booking.pendingExpiresAt.toISOString() : null,
    whatsappOptIn: booking.whatsappOptIn,
    canCancel: (CANCELLABLE as readonly string[]).includes(booking.status) && now < deadline,
    cancelDeadline: deadline.toISOString(),
  };
}

async function findByToken(token: string, now: Date): Promise<Row | null> {
  const id = await verifyManageToken(token);
  if (!id) return null;
  let booking = await db.booking.findUnique({ where: { id }, include });
  if (!booking || now.getTime() > booking.endsAt.getTime() + LINK_VALID_AFTER_END_MS) return null;
  if (booking.status === "PENDING" && booking.pendingExpiresAt && booking.pendingExpiresAt <= now) {
    await expirePendingBookings(now, booking.carWashId);
    booking = (await db.booking.findUnique({ where: { id }, include })) ?? booking;
  }
  return booking;
}

/** Cheap check for the proxy: does this token point to a live (non-expired) booking? */
export async function isBookingLinkLive(token: string, now = new Date()): Promise<boolean> {
  return (await findByToken(token, now)) !== null;
}

/** Public view of a booking by its manage token, or null when the token is invalid. */
export async function getPublicBooking(token: string, now = new Date()) {
  const booking = await findByToken(token, now);
  return booking ? { booking: serialize(booking, now) } : null;
}

/** Customer cancellation: only PENDING/CONFIRMED and at least 2 h before the start. Frees the slot at once. */
export async function cancelPublicBooking(token: string, ipKey: string, now = new Date()) {
  await consumeHit(`public-cancel:ip:${ipKey}`, CANCEL_MAX_PER_IP, CANCEL_WINDOW_MS, now);
  const booking = await findByToken(token, now);
  if (!booking) throw new ApiError(404, "NOT_FOUND", "Reserva não encontrada.");

  // Conditional UPDATE: status and deadline are checked atomically, so races cannot cancel twice.
  const result = await db.booking.updateMany({
    where: {
      id: booking.id,
      status: { in: [...CANCELLABLE] },
      startsAt: { gt: new Date(now.getTime() + CANCEL_DEADLINE_MS) },
    },
    data: { status: "CANCELLED", cancelledAt: now, cancelledBy: "CUSTOMER" },
  });
  const fresh = (await db.booking.findUnique({ where: { id: booking.id }, include })) ?? booking;
  if (result.count === 0) {
    if (!(CANCELLABLE as readonly string[]).includes(fresh.status)) {
      throw new ApiError(409, "INVALID_TRANSITION", "Essa reserva não pode mais ser cancelada.");
    }
    throw new ApiError(
      422,
      "CANCEL_WINDOW_CLOSED",
      "Não é mais possível cancelar pela internet (menos de 2 horas para o horário). Fale com o lava-jato.",
    );
  }
  scheduleOwnerBookingAlert(fresh.id, "CUSTOMER_CANCELLED");
  return { booking: serialize(fresh, now) };
}

const notificationsBodySchema = z.object({
  whatsappOptIn: z.boolean({ error: "Informe true ou false." }),
});

/** Customer consent toggle for WhatsApp notices. Turning it off cancels notices still pending. */
export async function setPublicBookingNotifications(token: string, rawBody: unknown, ipKey: string, now = new Date()) {
  const input = parse(notificationsBodySchema, rawBody);
  await consumeHit(`public-notifications:ip:${ipKey}`, CANCEL_MAX_PER_IP, CANCEL_WINDOW_MS, now);
  const booking = await findByToken(token, now);
  if (!booking) throw new ApiError(404, "NOT_FOUND", "Reserva não encontrada.");
  if (booking.anonymizedAt) throw new ApiError(404, "NOT_FOUND", "Reserva não encontrada.");
  await db.booking.update({ where: { id: booking.id }, data: input.whatsappOptIn ? { whatsappOptIn: true, whatsappOptInAt: now } : { whatsappOptIn: false, whatsappOptOutAt: now } });
  if (!input.whatsappOptIn) await skipPendingNotifications(booking.id);
  return { whatsappOptIn: input.whatsappOptIn };
}
