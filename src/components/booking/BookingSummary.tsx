"use client";

import { useState } from "react";
import type { ActiveCarWash, Booking } from "@/app/l/[slug]/_lib/api";
import { buildCalendarFile } from "@/app/l/[slug]/_lib/calendar";
import {
  buildMapUrl,
  buildWhatsappUrl,
  formatAddress,
} from "@/app/l/[slug]/_lib/contact";
import {
  formatDateTimeInTimezone,
  formatDuration,
  formatPrice,
  formatShortDate,
} from "@/app/l/[slug]/_lib/format";
import { copy } from "@/app/l/[slug]/copy";
import { buttonClass } from "@/components/ui/buttonStyles";
import { WhatsappIcon } from "@/components/ui/icons";
import { StepHeading } from "./StepHeading";

interface BookingSummaryProps {
  booking: Booking;
  carWash: ActiveCarWash;
  customerName: string;
  /** Weekday (0 = Sunday) of the booked day, taken from the days list. */
  weekday?: number;
}

export function BookingSummary({
  booking,
  carWash,
  customerName,
  weekday,
}: BookingSummaryProps) {
  const [copied, setCopied] = useState(false);
  const confirmed = booking.status === "CONFIRMED";
  const address = formatAddress(carWash);
  const dateLabel = formatShortDate(booking.localDate, weekday);
  const whatsappUrl = buildWhatsappUrl(
    carWash.ownerWhatsapp,
    copy.summary.whatsappMessage(
      customerName,
      booking.service.name,
      `${dateLabel} às ${booking.localTime}`,
    ),
  );
  const manageUrl = booking.manageToken
    ? `${window.location.origin}/reserva/${booking.manageToken}`
    : null;

  function downloadCalendar() {
    const file = buildCalendarFile({
      uid: booking.id,
      title: copy.summary.calendarTitle(booking.service.name, carWash.name),
      startsAt: booking.startsAt,
      endsAt: booking.endsAt,
      location: address ?? carWash.name,
    });
    const url = URL.createObjectURL(new Blob([file], { type: "text/calendar" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "reserva.ics";
    link.click();
    URL.revokeObjectURL(url);
  }

  async function copyManageLink() {
    if (!manageUrl) return;
    try {
      await navigator.clipboard.writeText(manageUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      window.prompt(copy.summary.manageLink, manageUrl);
    }
  }

  const rows: [string, string][] = [
    [copy.summary.service, `${booking.service.name} (${formatDuration(booking.service.durationMinutes)})`],
    [copy.summary.day, dateLabel],
    [copy.summary.time, booking.localTime],
    [copy.summary.bay, booking.bayName],
    [copy.summary.price, formatPrice(booking.service.priceCents)],
  ];

  return (
    <section aria-label={copy.summary.label}>
      <StepHeading>{confirmed ? copy.summary.titleConfirmed : copy.summary.titlePending}</StepHeading>
      <div
        className={`mb-4 rounded-control px-3 py-2 ${
          confirmed ? "bg-success-100 text-success-800" : "bg-warning-100 text-warning-800"
        }`}
      >
        <p className="font-semibold">
          {confirmed ? copy.summary.statusConfirmed : copy.summary.status}
        </p>
        {!confirmed && booking.pendingExpiresAt && (
          <p className="mt-1 text-sm font-medium tabular-nums">
            {copy.summary.confirmDeadline(
              formatDateTimeInTimezone(booking.pendingExpiresAt, carWash.timezone),
            )}
          </p>
        )}
      </div>
      <dl className="divide-y divide-line rounded-control border border-line-strong">
        {rows.map(([label, value]) => (
          <div key={label} className="flex justify-between gap-3 px-4 py-3">
            <dt className="text-muted">{label}</dt>
            <dd className="text-right font-semibold">{value}</dd>
          </div>
        ))}
        {address && (
          <div className="flex flex-col gap-1 px-4 py-3">
            <dt className="text-muted">{copy.summary.address}</dt>
            <dd className="font-semibold">
              {address}
              <a
                href={buildMapUrl(address)}
                target="_blank"
                rel="noopener noreferrer"
                className="flex min-h-11 items-center font-bold text-brand-800 underline underline-offset-4"
              >
                {copy.info.viewMap}
              </a>
            </dd>
          </div>
        )}
      </dl>

      {manageUrl && (
        <div className="mt-4 rounded-control bg-brand-50 p-4">
          <p className="font-semibold">{copy.summary.manageTitle}</p>
          <p className="mt-1 break-all text-sm text-slate-800">{manageUrl}</p>
          <div className="mt-3 flex flex-col gap-2 sm:flex-row">
            <button
              type="button"
              onClick={() => void copyManageLink()}
              className={`${buttonClass("secondary")} flex-1`}
            >
              {copied ? copy.summary.copied : copy.summary.copyLink}
            </button>
            <a href={`/reserva/${booking.manageToken}`} className={`${buttonClass("secondary")} flex-1`}>
              {copy.summary.openBooking}
            </a>
          </div>
          <p role="status" className="sr-only">
            {copied ? copy.summary.copied : ""}
          </p>
        </div>
      )}

      <div className="mt-5 flex flex-col gap-3">
        <a
          href={whatsappUrl}
          target="_blank"
          rel="noopener noreferrer"
          className={`${buttonClass("whatsapp", "lg")} text-center`}
        >
          <WhatsappIcon />
          {copy.summary.talkToOwner}
        </a>
        <button
          type="button"
          onClick={downloadCalendar}
          className={buttonClass("secondary", "lg")}
        >
          {copy.summary.addToCalendar}
        </button>
      </div>
    </section>
  );
}
