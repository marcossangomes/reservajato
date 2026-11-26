import type { Booking, CarWash } from "@/app/l/[slug]/_lib/api";
import { buildCalendarFile } from "@/app/l/[slug]/_lib/calendar";
import {
  formatDuration,
  formatPrice,
  formatShortDate,
} from "@/app/l/[slug]/_lib/format";
import { copy } from "@/app/l/[slug]/copy";
import { StepHeading } from "./StepHeading";

interface BookingSummaryProps {
  booking: Booking;
  carWash: CarWash;
  customerName: string;
  /** Weekday (0 = Sunday) of the booked day, taken from the days list. */
  weekday?: number;
}

function buildWhatsappUrl(ownerWhatsapp: string, text: string): string {
  // API phones are digits with area code, no country code.
  return `https://wa.me/55${ownerWhatsapp}?text=${encodeURIComponent(text)}`;
}

export function BookingSummary({
  booking,
  carWash,
  customerName,
  weekday,
}: BookingSummaryProps) {
  const dateLabel = formatShortDate(booking.localDate, weekday);
  const whatsappUrl = buildWhatsappUrl(
    carWash.ownerWhatsapp,
    copy.summary.whatsappMessage(
      customerName,
      booking.service.name,
      `${dateLabel} às ${booking.localTime}`,
    ),
  );

  function downloadCalendar() {
    const file = buildCalendarFile({
      uid: booking.id,
      title: copy.summary.calendarTitle(booking.service.name, carWash.name),
      startsAt: booking.startsAt,
      endsAt: booking.endsAt,
      location: carWash.name,
    });
    const url = URL.createObjectURL(new Blob([file], { type: "text/calendar" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "reserva.ics";
    link.click();
    URL.revokeObjectURL(url);
  }

  const rows: [string, string][] = [
    [copy.summary.service, `${booking.service.name} (${formatDuration(booking.service.durationMinutes)})`],
    [copy.summary.day, dateLabel],
    [copy.summary.time, booking.localTime],
    [copy.summary.price, formatPrice(booking.service.priceCents)],
    [copy.summary.bay, booking.bayName],
  ];

  return (
    <section>
      <StepHeading>{copy.summary.title}</StepHeading>
      <p className="mb-4 rounded-lg bg-amber-100 px-3 py-2 font-semibold text-amber-950">
        {copy.summary.status}
      </p>
      <dl className="divide-y divide-slate-200 rounded-xl border-2 border-slate-300">
        {rows.map(([label, value]) => (
          <div key={label} className="flex justify-between gap-3 px-4 py-3">
            <dt className="text-slate-700">{label}</dt>
            <dd className="text-right font-semibold">{value}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-5 flex flex-col gap-3">
        <a
          href={whatsappUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="flex min-h-12 items-center justify-center rounded-xl bg-green-800 px-4 text-center text-base font-bold text-white"
        >
          {copy.summary.talkToOwner}
        </a>
        <button
          type="button"
          onClick={downloadCalendar}
          className="min-h-12 rounded-xl border-2 border-blue-700 px-4 text-base font-bold text-blue-800"
        >
          {copy.summary.addToCalendar}
        </button>
      </div>
    </section>
  );
}
