/**
 * Fixtures for the reference scenario P8 of docs/user-stories.md:
 * Monday to Saturday 08:00-18:00 with a 12:00-13:00 break, Sunday closed,
 * simple wash 40 min, polishing 180 min, bays "Box 1" and "Box 2",
 * timezone America/Sao_Paulo.
 *
 * Only types are imported from the scheduling module, so these helpers load
 * even before the implementation exists.
 */
import type {
  AvailabilityInput,
  AvailableSlot,
  BookingStatus,
  BusinessHoursRule,
  ExistingBooking,
  TimeOffRange,
  Weekday,
} from "@/lib/scheduling/types";
import { SAO_PAULO, addDays, localToUtc, toLocalTime } from "./time";

export const TIME_ZONE = SAO_PAULO;

export const SIMPLE_WASH_MINUTES = 40;
export const POLISHING_MINUTES = 180;

export const BAY_1 = "bay-1";
export const BAY_2 = "bay-2";

/** Reference dates in 2026 (weekdays are asserted in the fixture sanity tests). */
export const TUESDAY_DEC_1 = "2026-12-01";
export const MONDAY_DEC_7 = "2026-12-07";
export const TUESDAY_DEC_8 = "2026-12-08";
export const THURSDAY_DEC_10 = "2026-12-10";
export const SUNDAY_DEC_13 = "2026-12-13";
export const FRIDAY_DEC_25 = "2026-12-25";

/** Default "now": Tuesday 2026-12-01 09:00 in Sao Paulo, before every reference date. */
export const DEFAULT_NOW = localToUtc(TUESDAY_DEC_1, "09:00");

export function makeBusinessHoursRule(
  weekday: Weekday,
  overrides: Partial<Omit<BusinessHoursRule, "weekday">> = {},
): BusinessHoursRule {
  return {
    weekday,
    opensAt: "08:00",
    closesAt: "18:00",
    breakStart: "12:00",
    breakEnd: "13:00",
    ...overrides,
  };
}

/** Monday (1) to Saturday (6); Sunday (0) is missing, so it is closed. */
export const P8_BUSINESS_HOURS: BusinessHoursRule[] = ([1, 2, 3, 4, 5, 6] as Weekday[]).map(
  (weekday) => makeBusinessHoursRule(weekday),
);

/** Builds an AvailabilityInput for scenario P8 on Monday 2026-12-07 with no bookings. */
export function makeInput(overrides: Partial<AvailabilityInput> = {}): AvailabilityInput {
  return {
    timezone: TIME_ZONE,
    date: MONDAY_DEC_7,
    now: DEFAULT_NOW,
    serviceDurationMinutes: SIMPLE_WASH_MINUTES,
    bayIds: [BAY_1, BAY_2],
    businessHours: P8_BUSINESS_HOURS,
    timeOff: [],
    bookings: [],
    ...overrides,
  };
}

/** Booking between two local "HH:mm" times on a local date. */
export function makeBooking(
  bayId: string,
  date: string,
  startTime: string,
  endTime: string,
  status: BookingStatus = "CONFIRMED",
): ExistingBooking {
  return {
    bayId,
    startsAt: localToUtc(date, startTime, TIME_ZONE),
    endsAt: localToUtc(date, endTime, TIME_ZONE),
    status,
  };
}

/** Full-day TimeOff: local 00:00 of `date` to local 00:00 of the next day. */
export function makeFullDayTimeOff(date: string, days = 1): TimeOffRange {
  return {
    startsAt: localToUtc(date, "00:00", TIME_ZONE),
    endsAt: localToUtc(addDays(date, days), "00:00", TIME_ZONE),
  };
}

/** Partial TimeOff between two local "HH:mm" times on a local date. */
export function makeTimeOff(date: string, startTime: string, endTime: string): TimeOffRange {
  return {
    startsAt: localToUtc(date, startTime, TIME_ZONE),
    endsAt: localToUtc(date, endTime, TIME_ZONE),
  };
}

/** Slot start times as local "HH:mm", in the order returned. */
export function startTimes(slots: AvailableSlot[], timeZone: string = TIME_ZONE): string[] {
  return slots.map((slot) => toLocalTime(slot.startsAt, timeZone));
}

/** Finds the slot that starts at a local "HH:mm" (undefined when not offered). */
export function findSlot(
  slots: AvailableSlot[],
  time: string,
  timeZone: string = TIME_ZONE,
): AvailableSlot | undefined {
  return slots.find((slot) => toLocalTime(slot.startsAt, timeZone) === time);
}
