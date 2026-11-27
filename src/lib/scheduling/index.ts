import type { AvailabilityInput, AvailableSlot, BusinessHoursRule } from "./types";
import {
  addDays,
  localToUtc,
  parseLocalDate,
  parseTimeOfDay,
  toLocalDate,
  weekdayOf,
} from "./timezone";

export type * from "./types";

const DEFAULT_STEP_MINUTES = 20;
const DEFAULT_WINDOW_DAYS = 14;
const MINUTE_MS = 60_000;

/** Returns the bookable [start, end) windows in minutes of the local day for one rule. */
function getOpenSegments(rule: BusinessHoursRule): Array<[number, number]> {
  const opensAt = parseTimeOfDay(rule.opensAt);
  const closesAt = parseTimeOfDay(rule.closesAt);
  if (closesAt <= opensAt) return [];

  const hasStart = rule.breakStart != null;
  const hasEnd = rule.breakEnd != null;
  // A break with only one end is ambiguous: treat the day as closed.
  if (hasStart !== hasEnd) return [];
  if (!hasStart) return [[opensAt, closesAt]];

  const breakStart = parseTimeOfDay(rule.breakStart as string);
  const breakEnd = parseTimeOfDay(rule.breakEnd as string);
  if (breakEnd <= breakStart || breakStart < opensAt || breakEnd > closesAt) {
    // Invalid break: fall back to the safe side and ignore the part we cannot trust.
    return [];
  }

  const segments: Array<[number, number]> = [];
  if (breakStart > opensAt) segments.push([opensAt, breakStart]);
  if (closesAt > breakEnd) segments.push([breakEnd, closesAt]);
  return segments;
}

/**
 * Pure availability calculation: no database access and no clock reads.
 * Throws RangeError for invalid input (duration, date format, timezone, step, window).
 */
export function getAvailableSlots(input: AvailabilityInput): AvailableSlot[] {
  const {
    timezone,
    date,
    now,
    serviceDurationMinutes,
    bayIds,
    businessHours,
    timeOff,
    bookings,
  } = input;
  const step = input.slotStepMinutes ?? DEFAULT_STEP_MINUTES;
  const windowDays = input.bookingWindowDays ?? DEFAULT_WINDOW_DAYS;

  if (!Number.isInteger(serviceDurationMinutes) || serviceDurationMinutes <= 0) {
    throw new RangeError("serviceDurationMinutes must be a positive integer");
  }
  if (!Number.isInteger(step) || step <= 0) {
    throw new RangeError("slotStepMinutes must be a positive integer");
  }
  if (!Number.isFinite(windowDays) || windowDays < 0) {
    throw new RangeError("bookingWindowDays must be a non-negative number");
  }
  if (!(now instanceof Date) || Number.isNaN(now.getTime())) {
    throw new RangeError("now must be a valid Date");
  }
  if (input.earliestStart !== undefined && Number.isNaN(input.earliestStart.getTime())) {
    throw new RangeError("earliestStart must be a valid Date");
  }
  const seenWeekdays = new Set<number>();
  for (const item of businessHours) {
    if (seenWeekdays.has(item.weekday)) {
      throw new RangeError(`Duplicate business hours rule for weekday ${item.weekday}`);
    }
    seenWeekdays.add(item.weekday);
  }
  parseLocalDate(date);
  // Validates the timezone (throws RangeError) as a side effect.
  const today = toLocalDate(now, timezone);

  if (bayIds.length === 0) return [];
  if (date < today || date > addDays(today, windowDays)) return [];

  const weekday = weekdayOf(date);
  const rule = businessHours.find((item) => item.weekday === weekday);
  if (!rule) return [];

  const durationMs = serviceDurationMinutes * MINUTE_MS;
  const activeBookings = bookings.filter((booking) => booking.status !== "CANCELLED");
  const slots: AvailableSlot[] = [];

  for (const [segmentStart, segmentEnd] of getOpenSegments(rule)) {
    const firstStart = Math.ceil(segmentStart / step) * step;
    for (let minutes = firstStart; minutes + serviceDurationMinutes <= segmentEnd; minutes += step) {
      const startsAt = localToUtc(date, minutes, timezone);
      if (startsAt.getTime() <= now.getTime()) continue;
      if (input.earliestStart && startsAt.getTime() < input.earliestStart.getTime()) continue;
      const endsAt = new Date(startsAt.getTime() + durationMs);

      const blocked = timeOff.some(
        (range) => startsAt < range.endsAt && endsAt > range.startsAt,
      );
      if (blocked) continue;

      const freeBayIds = bayIds.filter(
        (bayId) =>
          !activeBookings.some(
            (booking) =>
              booking.bayId === bayId && startsAt < booking.endsAt && endsAt > booking.startsAt,
          ),
      );
      if (freeBayIds.length > 0) slots.push({ startsAt, endsAt, freeBayIds });
    }
  }

  return slots.sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
}
