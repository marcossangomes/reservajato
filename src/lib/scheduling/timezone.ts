// Timezone helpers based only on Intl; never depends on the process timezone.

const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME_PATTERN = /^(\d{2}):(\d{2})$/;

const formatterCache = new Map<string, Intl.DateTimeFormat>();

function getFormatter(timeZone: string): Intl.DateTimeFormat {
  let formatter = formatterCache.get(timeZone);
  if (!formatter) {
    // Throws RangeError for an unknown IANA zone.
    formatter = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
    formatterCache.set(timeZone, formatter);
  }
  return formatter;
}

export interface LocalParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}

export function getLocalParts(instant: Date, timeZone: string): LocalParts {
  const values: Record<string, number> = {};
  for (const part of getFormatter(timeZone).formatToParts(instant)) {
    values[part.type] = Number(part.value);
  }
  return {
    year: values.year,
    month: values.month,
    day: values.day,
    hour: values.hour,
    minute: values.minute,
    second: values.second,
  };
}

/** Offset of `timeZone` from UTC at `instant`, in minutes (Sao Paulo = -180). */
export function getOffsetMinutes(instant: Date, timeZone: string): number {
  const p = getLocalParts(instant, timeZone);
  const localAsUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  const instantWithoutMs = Math.floor(instant.getTime() / 1000) * 1000;
  return Math.round((localAsUtc - instantWithoutMs) / 60_000);
}

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

/** Parses "YYYY-MM-DD" into parts; throws RangeError when malformed or not a real date. */
export function parseLocalDate(date: string): { year: number; month: number; day: number } {
  const match = DATE_PATTERN.exec(date);
  if (!match) throw new RangeError(`Invalid date "${date}", expected YYYY-MM-DD`);
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const check = new Date(Date.UTC(year, month - 1, day));
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    throw new RangeError(`Invalid calendar date "${date}"`);
  }
  return { year, month, day };
}

/** Parses "HH:mm" into minutes since local midnight; throws RangeError when malformed. */
export function parseTimeOfDay(time: string): number {
  const match = TIME_PATTERN.exec(time);
  if (!match) throw new RangeError(`Invalid time "${time}", expected HH:mm`);
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (hour > 23 || minute > 59) throw new RangeError(`Invalid time "${time}"`);
  return hour * 60 + minute;
}

/**
 * Converts local wall-clock minutes since midnight of `date` in `timeZone` to a UTC instant.
 * For a time skipped by a DST gap, the instant after the gap is returned.
 */
export function localToUtc(date: string, minutesOfDay: number, timeZone: string): Date {
  const { year, month, day } = parseLocalDate(date);
  const wallClockAsUtc = Date.UTC(year, month - 1, day, 0, minutesOfDay);
  const firstOffset = getOffsetMinutes(new Date(wallClockAsUtc), timeZone);
  let candidate = wallClockAsUtc - firstOffset * 60_000;
  const secondOffset = getOffsetMinutes(new Date(candidate), timeZone);
  if (secondOffset !== firstOffset) {
    candidate = wallClockAsUtc - secondOffset * 60_000;
  }
  return new Date(candidate);
}

/** Local calendar date "YYYY-MM-DD" of a UTC instant in `timeZone`. */
export function toLocalDate(instant: Date, timeZone: string): string {
  const p = getLocalParts(instant, timeZone);
  return `${p.year}-${pad(p.month)}-${pad(p.day)}`;
}

/** Calendar arithmetic on "YYYY-MM-DD" (timezone independent). */
export function addDays(date: string, days: number): string {
  const { year, month, day } = parseLocalDate(date);
  const shifted = new Date(Date.UTC(year, month - 1, day + days));
  return `${shifted.getUTCFullYear()}-${pad(shifted.getUTCMonth() + 1)}-${pad(shifted.getUTCDate())}`;
}

/** Weekday of a calendar date, 0 = Sunday. */
export function weekdayOf(date: string): number {
  const { year, month, day } = parseLocalDate(date);
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
}

/** Local wall-clock time "HH:mm" of a UTC instant in `timeZone`. */
export function toLocalTime(instant: Date, timeZone: string): string {
  const p = getLocalParts(instant, timeZone);
  return `${pad(p.hour)}:${pad(p.minute)}`;
}
