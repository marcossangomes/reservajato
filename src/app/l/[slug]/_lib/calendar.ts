interface CalendarEvent {
  uid: string;
  title: string;
  /** ISO 8601 UTC */
  startsAt: string;
  endsAt: string;
  location: string;
}

/** "2026-12-07T12:00:00.000Z" -> "20261207T120000Z" */
function toIcsDate(iso: string): string {
  return iso.replace(/[-:]/g, "").replace(/\.\d+/, "");
}

function escapeText(text: string): string {
  return text.replace(/([,;\\])/g, "\\$1").replace(/\n/g, "\\n");
}

/** Builds the content of an .ics file for one event. */
export function buildCalendarFile(event: CalendarEvent): string {
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Lavajato.app//Booking//PT",
    "BEGIN:VEVENT",
    `UID:${event.uid}@lavajato.app`,
    `DTSTAMP:${toIcsDate(new Date().toISOString())}`,
    `DTSTART:${toIcsDate(event.startsAt)}`,
    `DTEND:${toIcsDate(event.endsAt)}`,
    `SUMMARY:${escapeText(event.title)}`,
    `LOCATION:${escapeText(event.location)}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n");
}
