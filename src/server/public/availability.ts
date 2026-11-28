import { getAvailableSlots } from "@/lib/scheduling";
import type { AvailableSlot, BusinessHoursRule, Weekday } from "@/lib/scheduling";
import { addDays, localToUtc, toLocalDate, weekdayOf } from "@/lib/scheduling/timezone";
import { expirePendingBookings } from "@/server/booking/expirePending";
import { db } from "@/server/db";

/** Minimum notice: no slot starting before `now + MIN_LEAD_MINUTES` is offered or accepted. */
export const MIN_LEAD_MINUTES = 60;

const earliestStartFor = (now: Date) => new Date(now.getTime() + MIN_LEAD_MINUTES * 60_000);

export interface CarWashContext {
  id: string;
  timezone: string;
}

export interface AvailabilityData {
  bayIds: string[];
  businessHours: BusinessHoursRule[];
  timeOff: { startsAt: Date; endsAt: Date }[];
  bookings: { bayId: string; startsAt: Date; endsAt: Date; status: "PENDING" | "CONFIRMED" | "READY" | "CANCELLED" }[];
}

/** Loads everything the pure scheduling function needs for the UTC range [from, to). */
export async function loadAvailabilityData(
  carWashId: string,
  from: Date,
  to: Date,
): Promise<AvailabilityData> {
  const [bays, hours, timeOff, bookings] = await Promise.all([
    db.bay.findMany({ where: { carWashId, active: true }, orderBy: [{ createdAt: "asc" }, { id: "asc" }] }),
    db.businessHours.findMany({ where: { carWashId } }),
    db.timeOff.findMany({ where: { carWashId, startsAt: { lt: to }, endsAt: { gt: from } } }),
    db.booking.findMany({
      where: { carWashId, status: { not: "CANCELLED" }, startsAt: { lt: to }, endsAt: { gt: from } },
    }),
  ]);
  return {
    bayIds: bays.map((bay) => bay.id),
    businessHours: hours.map((rule) => ({
      weekday: rule.weekday as Weekday,
      opensAt: rule.opensAt,
      closesAt: rule.closesAt,
      breakStart: rule.breakStart,
      breakEnd: rule.breakEnd,
    })),
    timeOff: timeOff.map((range) => ({ startsAt: range.startsAt, endsAt: range.endsAt })),
    bookings: bookings.map((b) => ({ bayId: b.bayId, startsAt: b.startsAt, endsAt: b.endsAt, status: b.status })),
  };
}

/** Available slots for one local date. Pass `ignoreBookings` to check slot validity alone. */
export async function slotsForDate(
  carWash: CarWashContext,
  durationMinutes: number,
  date: string,
  now: Date,
  options: { ignoreBookings?: boolean } = {},
): Promise<AvailableSlot[]> {
  if (!options.ignoreBookings) await expirePendingBookings(now, carWash.id);
  const from = localToUtc(date, 0, carWash.timezone);
  const to = localToUtc(addDays(date, 1), 0, carWash.timezone);
  const data = await loadAvailabilityData(carWash.id, from, to);
  return getAvailableSlots({
    timezone: carWash.timezone,
    date,
    now,
    earliestStart: earliestStartFor(now),
    serviceDurationMinutes: durationMinutes,
    bayIds: data.bayIds,
    businessHours: data.businessHours,
    timeOff: data.timeOff,
    bookings: options.ignoreBookings ? [] : data.bookings,
  });
}

export type DayStatus = "available" | "closed" | "full";

/** Today plus 14 days with their status for the given service duration. */
export async function listDays(carWash: CarWashContext, durationMinutes: number, now: Date) {
  await expirePendingBookings(now, carWash.id);
  const today = toLocalDate(now, carWash.timezone);
  const dates = Array.from({ length: 15 }, (_, index) => addDays(today, index));
  const from = localToUtc(dates[0], 0, carWash.timezone);
  const to = localToUtc(addDays(dates[14], 1), 0, carWash.timezone);
  const data = await loadAvailabilityData(carWash.id, from, to);

  return dates.map((date) => {
    const weekday = weekdayOf(date);
    const dayStart = localToUtc(date, 0, carWash.timezone);
    const dayEnd = localToUtc(addDays(date, 1), 0, carWash.timezone);
    const hasRule = data.businessHours.some((rule) => rule.weekday === weekday);
    const fullDayTimeOff = data.timeOff.some((r) => r.startsAt <= dayStart && r.endsAt >= dayEnd);
    let status: DayStatus;
    if (!hasRule || fullDayTimeOff || data.bayIds.length === 0) {
      status = "closed";
    } else {
      const slots = getAvailableSlots({
        timezone: carWash.timezone,
        date,
        now,
        earliestStart: earliestStartFor(now),
        serviceDurationMinutes: durationMinutes,
        bayIds: data.bayIds,
        businessHours: data.businessHours,
        timeOff: data.timeOff,
        bookings: data.bookings,
      });
      status = slots.length > 0 ? "available" : "full";
    }
    return { date, weekday, status };
  });
}
