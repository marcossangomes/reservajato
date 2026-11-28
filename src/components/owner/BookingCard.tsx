import type { BookingAction, OwnerBooking } from "@/app/dashboard/_lib/api";
import { ownerCopy } from "@/app/dashboard/copy";
import { displayPlate, formatDateTimeInTimezone, maskWhatsapp } from "@/app/l/[slug]/_lib/format";
import { WhatsappIcon } from "@/components/ui/icons";
import { ErrorNotice } from "./FormField";

interface BookingCardProps {
  booking: OwnerBooking;
  timezone?: string;
  busy: boolean;
  error?: string;
  onAction: (booking: OwnerBooking, action: BookingAction) => void;
  /** Hide the bay name when the card already sits inside that bay's column. */
  hideBay?: boolean;
}

const statusStyle: Record<OwnerBooking["status"], string> = {
  PENDING: "border-l-4 border-l-warning-500",
  CONFIRMED: "border-l-4 border-l-brand-600",
  READY: "border-l-4 border-l-success-600",
  CANCELLED: "border-l-4 border-l-slate-400 bg-slate-50",
};

const badgeStyle: Record<OwnerBooking["status"], string> = {
  PENDING: "bg-warning-100 text-warning-800",
  CONFIRMED: "bg-brand-100 text-brand-800",
  READY: "bg-success-100 text-success-800",
  CANCELLED: "bg-slate-100 text-muted",
};

export function BookingCard({
  booking,
  timezone = "America/Sao_Paulo",
  busy,
  error,
  onAction,
  hideBay = false,
}: BookingCardProps) {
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
      className={`rounded-card border border-line bg-white p-4 shadow-card ${statusStyle[booking.status]}`}
    >
      <div className="flex items-start justify-between gap-2">
        <p className={`whitespace-nowrap text-lg font-bold ${cancelled ? "line-through" : ""}`}>
          {booking.localTime}&ndash;{booking.localEndTime}
        </p>
        <span className={`rounded-full px-3 py-1 text-sm font-semibold ${badgeStyle[booking.status]}`}>
          {ownerCopy.booking.status[booking.status]}
        </span>
      </div>

      <div className={cancelled ? "text-muted line-through" : ""}>
        <p className="mt-1 font-semibold">{booking.service.name}</p>
        <p>{booking.customer.name}</p>
        {vehicle && <p className="text-muted">{vehicle}</p>}
        {!hideBay && <p className="text-muted">{ownerCopy.booking.bay(booking.bay.name)}</p>}
      </div>
      {booking.status === "PENDING" && booking.pendingExpiresAt && (
        <p className="mt-1 text-sm font-semibold text-warning-800 tabular-nums">
          {ownerCopy.booking.confirmDeadline(
            formatDateTimeInTimezone(booking.pendingExpiresAt, timezone, " "),
          )}
        </p>
      )}
      {cancelled && booking.cancelledBy === "CUSTOMER" && (
        <p className="mt-1 font-semibold text-danger-800">{ownerCopy.booking.cancelledByCustomer}</p>
      )}
      {cancelled && booking.cancelledBy === "SYSTEM" && (
        <p className="mt-1 font-semibold text-muted">{ownerCopy.booking.expiredBySystem}</p>
      )}

      <a
        href={`https://wa.me/55${booking.customer.whatsapp}`}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={ownerCopy.booking.whatsappLabel(booking.customer.name)}
        className="mt-1 inline-flex min-h-11 items-center gap-2 font-semibold tabular-nums text-brand-800 underline"
      >
        <WhatsappIcon />
        {maskWhatsapp(booking.customer.whatsapp)}
      </a>
      {booking.whatsappOptIn === true && !cancelled && (
        <p
          role="img"
          aria-label={ownerCopy.booking.whatsappNoticesLabel}
          className="flex items-center gap-1 text-sm text-muted"
        >
          <WhatsappIcon className="size-4 text-muted" />
          <span aria-hidden="true">{ownerCopy.booking.whatsappNotices}</span>
        </p>
      )}

      {error && (
        <div className="mt-2">
          <ErrorNotice>{error}</ErrorNotice>
        </div>
      )}

      {(canConfirm || canReady || canCancel) && (
        <div className="mt-3 flex flex-wrap gap-2 lg:justify-end">
          {canConfirm && (
            <button
              type="button"
              disabled={busy}
              onClick={() => onAction(booking, "confirm")}
              className="min-h-12 flex-1 rounded-control lg:flex-none bg-brand-600 px-4 font-semibold text-white lg:px-5 hover:bg-brand-700 disabled:bg-slate-600"
            >
              {ownerCopy.booking.confirm}
            </button>
          )}
          {canReady && (
            <button
              type="button"
              disabled={busy}
              onClick={() => onAction(booking, "ready")}
              className="min-h-12 flex-1 rounded-control lg:flex-none bg-success-700 px-4 font-semibold text-white disabled:bg-slate-600"
            >
              {ownerCopy.booking.ready}
            </button>
          )}
          {canCancel && (
            <button
              type="button"
              disabled={busy}
              onClick={() => onAction(booking, "cancel")}
              className="min-h-12 flex-1 rounded-control lg:flex-none border border-danger-700 bg-white px-4 font-bold text-danger-700 disabled:text-muted"
            >
              {ownerCopy.booking.cancel}
            </button>
          )}
        </div>
      )}
    </li>
  );
}
