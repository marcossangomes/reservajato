import type { Prisma } from "@prisma/client";
import { toLocalDate, toLocalTime } from "@/lib/scheduling/timezone";

export const ownerBookingInclude = { bay: true, service: true } as const;
export type OwnerBookingRow = Prisma.BookingGetPayload<{ include: typeof ownerBookingInclude }>;

export function serializeOwnerBooking(booking: OwnerBookingRow, timezone: string) {
  return {
    id: booking.id,
    status: booking.status,
    startsAt: booking.startsAt.toISOString(),
    endsAt: booking.endsAt.toISOString(),
    localDate: toLocalDate(booking.startsAt, timezone),
    localTime: toLocalTime(booking.startsAt, timezone),
    localEndTime: toLocalTime(booking.endsAt, timezone),
    bay: { id: booking.bay.id, name: booking.bay.name },
    service: { id: booking.service.id, name: booking.service.name },
    customer: { name: booking.customerName, whatsapp: booking.customerWhatsapp },
    plate: booking.plate,
    carModel: booking.carModel,
    cancelReason: booking.cancelReason,
    cancelledBy: booking.cancelledBy,
    pendingExpiresAt: booking.pendingExpiresAt ? booking.pendingExpiresAt.toISOString() : null,
    whatsappOptIn: booking.whatsappOptIn,
  };
}

/** Short shape used in lists of bookings affected by a TimeOff or a bay deactivation. */
export function serializeAffectedBooking(booking: OwnerBookingRow, timezone: string) {
  return {
    id: booking.id,
    startsAt: booking.startsAt.toISOString(),
    status: booking.status,
    localDate: toLocalDate(booking.startsAt, timezone),
    localTime: toLocalTime(booking.startsAt, timezone),
    customer: { name: booking.customerName },
    service: { name: booking.service.name },
  };
}
