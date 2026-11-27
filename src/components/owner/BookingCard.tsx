import type { BookingAction, OwnerBooking } from "@/app/dashboard/_lib/api";
import { ownerCopy } from "@/app/dashboard/copy";
import { displayPlate } from "@/app/l/[slug]/_lib/format";
import { ErrorNotice } from "./FormField";

interface BookingCardProps {
  booking: OwnerBooking;
  busy: boolean;
  error?: string;
  onAction: (booking: OwnerBooking, action: BookingAction) => void;
}

const statusStyle: Record<OwnerBooking["status"], string> = {
  PENDING: "border-amber-600 bg-amber-50",
  CONFIRMED: "border-blue-700 bg-white",
  READY: "border-green-800 bg-green-50",
  CANCELLED: "border-slate-300 bg-slate-100",
};

const badgeStyle: Record<OwnerBooking["status"], string> = {
  PENDING: "bg-amber-200 text-amber-950",
  CONFIRMED: "bg-blue-100 text-blue-950",
  READY: "bg-green-200 text-green-950",
  CANCELLED: "bg-slate-300 text-slate-900",
};

export function BookingCard({ booking, busy, error, onAction }: BookingCardProps) {
  const cancelled = booking.status === "CANCELLED";
  const canConfirm = booking.status === "PENDING";
  const canReady = booking.status === "CONFIRMED";
  const canCancel = booking.status === "PENDING" || booking.status === "CONFIRMED";
  const vehicle = [booking.plate ? displayPlate(booking.plate) : null, booking.carModel]
    .filter(Boolean)
    .join(" · ");

  return (
    <li
      aria-label={ownerCopy.booking.cardLabel(
        booking.localTime,
        booking.customer.name,
        booking.service.name,
        ownerCopy.booking.status[booking.status],
      )}
      className={`rounded-xl border-2 p-4 ${statusStyle[booking.status]}`}
    >
      <div className="flex items-start justify-between gap-2">
        <p className={`text-lg font-bold ${cancelled ? "line-through" : ""}`}>
          {booking.localTime}&ndash;{booking.localEndTime}
        </p>
        <span className={`rounded-full px-3 py-1 text-sm font-semibold ${badgeStyle[booking.status]}`}>
          {ownerCopy.booking.status[booking.status]}
        </span>
      </div>

      <div className={cancelled ? "text-slate-700 line-through" : ""}>
        <p className="mt-1 font-semibold">{booking.service.name}</p>
        <p>{booking.customer.name}</p>
        {vehicle && <p className="text-slate-700">{vehicle}</p>}
        <p className="text-slate-700">{ownerCopy.booking.bay(booking.bay.name)}</p>
      </div>

      <a
        href={`https://wa.me/55${booking.customer.whatsapp}`}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={ownerCopy.booking.whatsappLabel(booking.customer.name)}
        className="mt-1 inline-flex min-h-11 items-center font-semibold text-blue-800 underline"
      >
        {booking.customer.whatsapp}
      </a>

      {error && (
        <div className="mt-2">
          <ErrorNotice>{error}</ErrorNotice>
        </div>
      )}

      {(canConfirm || canReady || canCancel) && (
        <div className="mt-3 flex flex-wrap gap-2">
          {canConfirm && (
            <button
              type="button"
              disabled={busy}
              onClick={() => onAction(booking, "confirm")}
              className="min-h-12 flex-1 rounded-xl bg-blue-700 px-4 font-bold text-white disabled:bg-slate-600"
            >
              {ownerCopy.booking.confirm}
            </button>
          )}
          {canReady && (
            <button
              type="button"
              disabled={busy}
              onClick={() => onAction(booking, "ready")}
              className="min-h-12 flex-1 rounded-xl bg-green-800 px-4 font-bold text-white disabled:bg-slate-600"
            >
              {ownerCopy.booking.ready}
            </button>
          )}
          {canCancel && (
            <button
              type="button"
              disabled={busy}
              onClick={() => onAction(booking, "cancel")}
              className="min-h-12 flex-1 rounded-xl border-2 border-red-800 bg-white px-4 font-bold text-red-800 disabled:text-slate-600"
            >
              {ownerCopy.booking.cancel}
            </button>
          )}
        </div>
      )}
    </li>
  );
}
