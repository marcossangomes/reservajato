"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ApiError, NetworkError } from "@/app/l/[slug]/_lib/api";
import { buildMapUrl, buildWhatsappUrl, formatAddress } from "@/app/l/[slug]/_lib/contact";
import { formatDateTimeInTimezone, formatDuration, formatPrice, formatShortDate } from "@/app/l/[slug]/_lib/format";
import { buttonClass } from "@/components/ui/buttonStyles";
import { WhatsappIcon } from "@/components/ui/icons";
import { cancelManagedBooking, setBookingNotifications, type ManagedBooking, type ManagedStatus } from "./_lib/api";
import { manageCopy as copy } from "./copy";

const badgeStyle: Record<ManagedStatus, string> = {
  PENDING: "bg-warning-100 text-warning-800",
  CONFIRMED: "bg-brand-100 text-brand-950",
  READY: "bg-success-100 text-success-800",
  CANCELLED: "bg-slate-300 text-slate-900",
};

export function ManageBooking({ token, initial }: { token: string; initial: ManagedBooking }) {
  const [booking, setBooking] = useState(initial);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [optIn, setOptIn] = useState(initial.whatsappOptIn === true);
  const [optInTouched, setOptInTouched] = useState(false);
  const [savingOptIn, setSavingOptIn] = useState(false);

  const { carWash } = booking;
  const address = formatAddress(carWash);
  const active = booking.status === "PENDING" || booking.status === "CONFIRMED";
  const weekday = new Date(`${booking.localDate}T12:00:00Z`).getUTCDay();

  async function confirmCancel() {
    if (submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      setBooking(await cancelManagedBooking(token));
      setDone(true);
      setDialogOpen(false);
    } catch (err) {
      setDialogOpen(false);
      if (err instanceof NetworkError) setError(copy.offline);
      else if (err instanceof ApiError) setError(err.message || copy.genericError);
      else setError(copy.genericError);
    } finally {
      setSubmitting(false);
    }
  }

  async function changeNotifications(value: boolean) {
    if (savingOptIn) return;
    setSavingOptIn(true);
    setError(null);
    try {
      setOptIn(await setBookingNotifications(token, value));
      setOptInTouched(true);
    } catch (err) {
      if (err instanceof NetworkError) setError(copy.offline);
      else if (err instanceof ApiError) setError(err.message || copy.genericError);
      else setError(copy.genericError);
    } finally {
      setSavingOptIn(false);
    }
  }

  const rows: [string, string][] = [
    [copy.rows.service, `${booking.service.name} (${formatDuration(booking.service.durationMinutes)})`],
    [copy.rows.day, formatShortDate(booking.localDate, weekday)],
    [copy.rows.time, booking.localTime],
    [copy.rows.bay, booking.bayName],
    [copy.rows.price, formatPrice(booking.service.priceCents)],
  ];

  return (
    <div className="mx-auto w-full max-w-2xl">
      <div className="rounded-card border border-line bg-white p-6 shadow-raised sm:p-8">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-3xl font-extrabold tracking-tight">{copy.heading}</h1>
          <span className={`whitespace-nowrap rounded-full px-3 py-1 text-sm font-bold ${badgeStyle[booking.status]}`}>
            {booking.status === "CANCELLED" && booking.cancelledBy === "SYSTEM"
              ? copy.expired
              : booking.status === "CANCELLED" && booking.cancelledBy === "CUSTOMER"
                ? copy.cancelledByCustomer
                : booking.status === "CANCELLED" && booking.cancelledBy === "OWNER"
                  ? copy.cancelledByOwner
                  : copy.status[booking.status]}
          </span>
        </div>
        <p className="mt-2 text-slate-800">{copy.hello(booking.customer.name)}</p>
        <p className="mt-1 font-semibold">
          {booking.status === "CANCELLED" && booking.cancelledBy === "SYSTEM"
            ? copy.expiredHint
            : copy.statusHint[booking.status]}
        </p>
        {booking.status === "PENDING" && booking.pendingExpiresAt && (
          <p className="mt-2 rounded-control bg-warning-50 px-3 py-2 text-sm font-semibold text-warning-800 tabular-nums">
            {copy.pendingDeadline(formatDateTimeInTimezone(booking.pendingExpiresAt, carWash.timezone))}
          </p>
        )}
        {booking.status === "CANCELLED" && booking.cancelledBy === "SYSTEM" && (
          <div className="mt-3">
            <Link href={`/l/${carWash.slug}`} className={buttonClass("primary")}>
              {copy.newBooking}
            </Link>
          </div>
        )}

        {done && (
          <p role="status" className="mt-4 rounded-control bg-success-100 px-3 py-2 font-semibold text-success-800">
            {copy.cancelled}
          </p>
        )}
        {error && (
          <p role="alert" className="mt-4 rounded-control bg-danger-50 px-3 py-2 text-danger-800">
            {error}
          </p>
        )}

        <dl className="mt-5 divide-y divide-line rounded-control border border-line-strong">
          {rows.map(([label, value]) => (
            <div key={label} className="flex justify-between gap-3 px-4 py-3">
              <dt className="text-muted">{label}</dt>
              <dd className="text-right font-semibold">{value}</dd>
            </div>
          ))}
          {address && (
            <div className="px-4 py-3">
              <dt className="text-muted">{copy.rows.address}</dt>
              <dd className="font-semibold">
                {address}
                <a
                  href={buildMapUrl(address)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex min-h-11 items-center font-bold text-brand-800 underline underline-offset-4"
                >
                  {copy.viewMap}
                </a>
              </dd>
            </div>
          )}
        </dl>

        <div className="mt-6 flex flex-col gap-3">
          <a
            href={buildWhatsappUrl(carWash.ownerWhatsapp, copy.whatsappMessage(carWash.name))}
            target="_blank"
            rel="noopener noreferrer"
            className={`${buttonClass("whatsapp", "lg")} whitespace-nowrap`}
          >
            <WhatsappIcon />
            {copy.whatsapp}
          </a>
          {active && booking.canCancel && (
            <>
              <button
                type="button"
                onClick={() => setDialogOpen(true)}
                className="min-h-12 rounded-control border border-danger-700 bg-white px-4 text-lg font-bold text-danger-700 hover:bg-danger-50"
              >
                {copy.cancel}
              </button>
              <p className="text-sm text-muted">
                {copy.cancelDeadline(formatDateTimeInTimezone(booking.cancelDeadline, carWash.timezone))}
              </p>
            </>
          )}
          {active && (
            <div className="flex flex-wrap items-center gap-x-3 text-sm" aria-live="polite">
              {optIn ? (
                <button
                  type="button"
                  disabled={savingOptIn}
                  onClick={() => void changeNotifications(false)}
                  className="inline-flex min-h-11 items-center font-semibold text-slate-800 underline underline-offset-4 disabled:text-slate-600"
                >
                  {savingOptIn ? copy.notifications.working : copy.notifications.stop}
                </button>
              ) : (
                <>
                  {optInTouched && <span className="text-muted">{copy.notifications.stopped}</span>}
                  <button
                    type="button"
                    disabled={savingOptIn}
                    onClick={() => void changeNotifications(true)}
                    className="inline-flex min-h-11 items-center font-semibold text-brand-800 underline underline-offset-4 disabled:text-slate-600"
                  >
                    {savingOptIn
                      ? copy.notifications.working
                      : optInTouched
                        ? copy.notifications.enableAgain
                        : copy.notifications.enable}
                  </button>
                </>
              )}
            </div>
          )}
          {active && !booking.canCancel && (
            <p className="rounded-control bg-slate-100 px-3 py-2 text-slate-900">{copy.cannotCancel}</p>
          )}
        </div>
      </div>

      {dialogOpen && (
        <ConfirmDialog
          time={booking.localTime}
          submitting={submitting}
          onConfirm={() => void confirmCancel()}
          onClose={() => setDialogOpen(false)}
        />
      )}
    </div>
  );
}

function ConfirmDialog({
  time,
  submitting,
  onConfirm,
  onClose,
}: {
  time: string;
  submitting: boolean;
  onConfirm: () => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (ref.current && !ref.current.open) ref.current.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onCancel={(event) => submitting && event.preventDefault()}
      aria-labelledby="manage-dialog-title"
      className="m-auto w-[calc(100%-2rem)] max-w-md rounded-card p-5 text-slate-900 backdrop:bg-black/60"
    >
      <h2 id="manage-dialog-title" className="text-lg font-bold">
        {copy.dialogTitle(time)}
      </h2>
      <p className="mt-2 text-slate-800">{copy.dialogText}</p>
      <div className="mt-5 flex flex-col gap-2">
        <button
          type="button"
          disabled={submitting}
          onClick={onConfirm}
          className="min-h-12 rounded-control bg-danger-700 px-4 font-bold text-white disabled:bg-slate-600"
        >
          {submitting ? copy.cancelling : copy.dialogConfirm}
        </button>
        <button
          type="button"
          disabled={submitting}
          onClick={onClose}
          className={buttonClass("secondary", "lg")}
        >
          {copy.dialogKeep}
        </button>
      </div>
    </dialog>
  );
}
