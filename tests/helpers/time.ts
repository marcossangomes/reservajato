/**
 * Timezone helpers for scheduling tests.
 *
 * They rely only on Intl, never on the process timezone (process.env.TZ), so the
 * same fixtures produce the same UTC instants on a laptop in Sao Paulo and on a
 * CI server running in UTC.
 */

export const SAO_PAULO = "America/Sao_Paulo";

const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME_PATTERN = /^(\d{2}):(\d{2})$/;

function parseDate(date: string): [number, number, number] {
  const match = DATE_PATTERN.exec(date);
  if (!match) {
    throw new Error(`Test fixture error: invalid local date "${date}", expected YYYY-MM-DD`);
  }
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

function parseTime(time: string): [number, number] {
  const match = TIME_PATTERN.exec(time);
  if (!match) {
    throw new Error(`Test fixture error: invalid local time "${time}", expected HH:mm`);
  }
  return [Number(match[1]), Number(match[2])];
}

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

interface LocalParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}

function getLocalParts(instant: Date, timeZone: string): LocalParts {
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
  const parts: Record<string, string> = {};
  for (const part of formatter.formatToParts(instant)) {
    parts[part.type] = part.value;
  }
  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
    hour: Number(parts.hour),
    minute: Number(parts.minute),
    second: Number(parts.second),
  };
}

/** Offset of `timeZone` from UTC at `instant`, in minutes (Sao Paulo = -180). */
function getOffsetMinutes(instant: Date, timeZone: string): number {
  const local = getLocalParts(instant, timeZone);
  const localAsUtc = Date.UTC(
    local.year,
    local.month - 1,
    local.day,
    local.hour,
    local.minute,
    local.second,
  );
  const instantWithoutMs = Math.floor(instant.getTime() / 1000) * 1000;
  return Math.round((localAsUtc - instantWithoutMs) / 60_000);
}

/**
 * Converts a local wall-clock time in `timeZone` to the matching UTC instant.
 * Example: localToUtc("2026-12-07", "08:00") -> 2026-12-07T11:00:00.000Z.
 */
export function localToUtc(date: string, time: string, timeZone: string = SAO_PAULO): Date {
  const [year, month, day] = parseDate(date);
  const [hour, minute] = parseTime(time);
  const wallClockAsUtc = Date.UTC(year, month - 1, day, hour, minute);
  const firstOffset = getOffsetMinutes(new Date(wallClockAsUtc), timeZone);
  let candidate = wallClockAsUtc - firstOffset * 60_000;
  const secondOffset = getOffsetMinutes(new Date(candidate), timeZone);
  if (secondOffset !== firstOffset) {
    candidate = wallClockAsUtc - secondOffset * 60_000;
  }
  return new Date(candidate);
}

/** Local "HH:mm" of a UTC instant in `timeZone`. */
export function toLocalTime(instant: Date, timeZone: string = SAO_PAULO): string {
  const local = getLocalParts(instant, timeZone);
  return `${pad(local.hour)}:${pad(local.minute)}`;
}

/** Local "YYYY-MM-DD" of a UTC instant in `timeZone`. */
export function toLocalDate(instant: Date, timeZone: string = SAO_PAULO): string {
  const local = getLocalParts(instant, timeZone);
  return `${local.year}-${pad(local.month)}-${pad(local.day)}`;
}

/** Minutes since local midnight of a UTC instant in `timeZone`. */
export function toLocalMinutesOfDay(instant: Date, timeZone: string = SAO_PAULO): number {
  const local = getLocalParts(instant, timeZone);
  return local.hour * 60 + local.minute;
}

/** Calendar arithmetic on a "YYYY-MM-DD" date (timezone independent). */
export function addDays(date: string, days: number): string {
  const [year, month, day] = parseDate(date);
  const shifted = new Date(Date.UTC(year, month - 1, day + days));
  return `${shifted.getUTCFullYear()}-${pad(shifted.getUTCMonth() + 1)}-${pad(shifted.getUTCDate())}`;
}

/** Weekday of a "YYYY-MM-DD" calendar date, 0 = Sunday (same as Date#getDay()). */
export function weekdayOf(date: string): number {
  const [year, month, day] = parseDate(date);
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
}

export function addMinutes(instant: Date, minutes: number): Date {
  return new Date(instant.getTime() + minutes * 60_000);
}

/**
 * Inclusive list of "HH:mm" from `from` to `to` every `stepMinutes`.
 * Example: timeRange("08:00", "09:00", 20) -> ["08:00", "08:20", "08:40", "09:00"].
 */
export function timeRange(from: string, to: string, stepMinutes: number): string[] {
  const [fromHour, fromMinute] = parseTime(from);
  const [toHour, toMinute] = parseTime(to);
  const start = fromHour * 60 + fromMinute;
  const end = toHour * 60 + toMinute;
  const result: string[] = [];
  for (let minutes = start; minutes <= end; minutes += stepMinutes) {
    result.push(`${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`);
  }
  return result;
}

/**
 * Local "YYYY-MM-DD" of the first `weekday` (0 = Sunday) at least `minDaysAhead` days after the
 * real current date in `timeZone`.
 *
 * API suites that dispatch notifications must freeze "now" on such a date: some columns (e.g.
 * notification.send_after) default to the database clock, which fake timers cannot freeze, so a
 * frozen "now" behind the real clock makes freshly queued rows look like they are in the future.
 * Call it at module load, before any fake timers are installed.
 */
export function upcomingWeekday(weekday: number, minDaysAhead: number, timeZone: string = SAO_PAULO): string {
  const earliest = addDays(toLocalDate(new Date(), timeZone), minDaysAhead);
  return addDays(earliest, (weekday - weekdayOf(earliest) + 7) % 7);
}
