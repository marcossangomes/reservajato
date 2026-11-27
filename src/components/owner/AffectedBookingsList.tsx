import type { AffectedBooking } from "@/app/dashboard/_lib/api";
import { formatDateTime } from "@/app/dashboard/_lib/format";
import { useCarWash } from "./OwnerContext";

/** Compact list of bookings returned by 409/time-off responses. */
export function AffectedBookingsList({ bookings }: { bookings: AffectedBooking[] }) {
  const { timezone } = useCarWash();
  return (
    <ul className="mt-2 flex flex-col gap-1">
      {bookings.map((booking) => (
        <li key={booking.id} className="rounded-control bg-white px-3 py-2 text-slate-900">
          <span className="font-semibold">{formatDateTime(booking.startsAt, timezone)}</span>
          {booking.customer && ` · ${booking.customer.name}`}
          {booking.service && ` · ${booking.service.name}`}
        </li>
      ))}
    </ul>
  );
}
