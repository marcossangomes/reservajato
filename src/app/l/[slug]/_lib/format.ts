import { copy } from "../copy";

export function formatDuration(totalMinutes: number): string {
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours === 0) return copy.duration.minutes(minutes);
  if (minutes === 0) return copy.duration.hours(hours);
  return copy.duration.hoursMinutes(hours, minutes);
}

const priceFormatter = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
});

export function formatPrice(priceCents: number): string {
  return priceFormatter.format(priceCents / 100);
}

export function digitsOnly(value: string): string {
  return value.replace(/\D/g, "");
}

/** Masks digits as (11) 98888-7777 (or (11) 3888-7777 for landlines). */
export function maskWhatsapp(value: string): string {
  const digits = digitsOnly(value).slice(0, 11);
  if (digits.length === 0) return "";
  const area = digits.slice(0, 2);
  const rest = digits.slice(2);
  if (digits.length <= 2) return `(${area}`;
  const split = digits.length > 10 ? 5 : 4;
  if (rest.length <= split) return `(${area}) ${rest}`;
  return `(${area}) ${rest.slice(0, split)}-${rest.slice(split)}`;
}

/** Keeps only letters/digits, uppercase, max 7 chars. */
export function normalizePlate(value: string): string {
  return value.replace(/[^a-zA-Z0-9]/g, "").toUpperCase().slice(0, 7);
}

/** Shows old plates as ABC-1234; Mercosul (ABC1D23) stays as is. */
export function displayPlate(normalized: string): string {
  if (/^[A-Z]{3}\d{4}$/.test(normalized)) {
    return `${normalized.slice(0, 3)}-${normalized.slice(3)}`;
  }
  return normalized;
}

/** Valid formats: old ABC1234 and Mercosul ABC1D23. */
export function isValidPlate(normalized: string): boolean {
  return /^[A-Z]{3}\d{4}$/.test(normalized) || /^[A-Z]{3}\d[A-Z]\d{2}$/.test(normalized);
}

export function isValidWhatsapp(digits: string): boolean {
  return digits.length === 10 || digits.length === 11;
}

/** Splits "YYYY-MM-DD" without going through Date (no timezone surprises). */
export function parseCalendarDate(date: string) {
  const [year, month, day] = date.split("-").map(Number);
  return { year, month, day };
}

export function formatShortDate(date: string, weekday: number | undefined): string {
  const { month, day } = parseCalendarDate(date);
  const dd = String(day).padStart(2, "0");
  const mm = String(month).padStart(2, "0");
  const prefix = weekday === undefined ? "" : `${copy.day.weekdays[weekday]}, `;
  return `${prefix}${dd}/${mm}`;
}

/** Formats an ISO UTC timestamp in the given IANA timezone (e.g. "28/11 às 14:00"). */
export function formatDateTimeInTimezone(
  iso: string,
  timezone: string,
  separator = " às ",
): string {
  const parts = new Intl.DateTimeFormat("pt-BR", {
    timeZone: timezone,
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(iso));
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  return `${get("day")}/${get("month")}${separator}${get("hour")}:${get("minute")}`;
}
