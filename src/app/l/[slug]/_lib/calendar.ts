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
  // RFC 5545 TEXT: escape backslash, comma and semicolon; line breaks (CR, LF, CRLF) become "\\n",
  // so user-provided text can never inject extra lines (properties) into the file.
  return text
    .replace(/([,;\\])/g, "\\$1")
    .replace(/\r\n|\r|\n/g, "\\n");
}

/** Builds the content of an .ics file for one event. */
export function buildCalendarFile(event: CalendarEvent): string {
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Reservajato//Booking//PT",
    "BEGIN:VEVENT",
    `UID:${event.uid}@reservajato.com.br`,
    `DTSTAMP:${toIcsDate(new Date().toISOString())}`,
    `DTSTART:${toIcsDate(event.startsAt)}`,
    `DTEND:${toIcsDate(event.endsAt)}`,
    `SUMMARY:${escapeText(event.title)}`,
    `LOCATION:${escapeText(event.location)}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n");
}
