/** Formats a booking start time in the car wash time zone, e.g. "sáb., 13 de dez. · 14:00". */
export function formatBookingDate(startsAt: string, timezone: string): string {
  const date = new Date(startsAt);
  if (Number.isNaN(date.getTime())) return "";
  try {
    const day = new Intl.DateTimeFormat("pt-BR", {
      timeZone: timezone,
      weekday: "short",
      day: "numeric",
      month: "short",
    }).format(date);
    const time = new Intl.DateTimeFormat("pt-BR", {
      timeZone: timezone,
      hour: "2-digit",
      minute: "2-digit",
    }).format(date);
    return `${day} · ${time}`;
  } catch {
    // Unknown time zone on this engine: fall back to the device time zone.
    return date.toLocaleString("pt-BR");
  }
}
