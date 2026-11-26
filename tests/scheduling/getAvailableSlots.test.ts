/**
 * Unit tests for getAvailableSlots (pure function, contract in docs/api.md).
 * Written before the implementation (TDD). Scenario P8 and stories US03, US05 and
 * US06.4 (a-f) from docs/user-stories.md.
 */
import { describe, it, expect } from "vitest";
import { getAvailableSlots } from "@/lib/scheduling";
import type { BookingStatus } from "@/lib/scheduling/types";
import {
  BAY_1,
  BAY_2,
  FRIDAY_DEC_25,
  MONDAY_DEC_7,
  P8_BUSINESS_HOURS,
  POLISHING_MINUTES,
  SIMPLE_WASH_MINUTES,
  SUNDAY_DEC_13,
  THURSDAY_DEC_10,
  TUESDAY_DEC_1,
  TUESDAY_DEC_8,
  findSlot,
  makeBooking,
  makeBusinessHoursRule,
  makeFullDayTimeOff,
  makeInput,
  makeTimeOff,
  startTimes,
} from "../helpers/scenario";
import {
  addDays,
  localToUtc,
  timeRange,
  toLocalDate,
  toLocalMinutesOfDay,
  toLocalTime,
  weekdayOf,
} from "../helpers/time";

/** Full P8 day for the simple wash (40 min): US05.1. */
const SIMPLE_WASH_FULL_DAY = [...timeRange("08:00", "11:20", 20), ...timeRange("13:00", "17:20", 20)];

/** Full P8 day for polishing (180 min): US05.2. */
const POLISHING_FULL_DAY = [...timeRange("08:00", "09:00", 20), ...timeRange("13:00", "15:00", 20)];

describe("P1 / P8 fixture sanity (reference dates and timezone helpers)", () => {
  it("uses the expected weekdays for the 2026 reference dates", () => {
    expect(weekdayOf(TUESDAY_DEC_1)).toBe(2);
    expect(weekdayOf(MONDAY_DEC_7)).toBe(1);
    expect(weekdayOf(TUESDAY_DEC_8)).toBe(2);
    expect(weekdayOf(THURSDAY_DEC_10)).toBe(4);
    expect(weekdayOf(SUNDAY_DEC_13)).toBe(0);
    expect(weekdayOf(FRIDAY_DEC_25)).toBe(5);
  });

  it("converts Sao Paulo local time to UTC with a -03:00 offset (P1)", () => {
    expect(localToUtc(MONDAY_DEC_7, "08:00").toISOString()).toBe("2026-12-07T11:00:00.000Z");
    expect(localToUtc(MONDAY_DEC_7, "21:00").toISOString()).toBe("2026-12-08T00:00:00.000Z");
    expect(toLocalTime(new Date("2026-12-07T12:00:00.000Z"))).toBe("09:00");
    expect(toLocalDate(new Date("2026-12-08T02:50:00.000Z"))).toBe(MONDAY_DEC_7);
  });
});

describe("US05.1 closed hours and lunch break", () => {
  const slots = () => getAvailableSlots(makeInput());

  it("offers 40-min slots from 08:00 to 11:20 and from 13:00 to 17:20 on a Monday", () => {
    expect(startTimes(slots())).toEqual(SIMPLE_WASH_FULL_DAY);
  });

  it("does not offer a slot that ends inside the lunch break (11:40)", () => {
    expect(findSlot(slots(), "11:40")).toBeUndefined();
  });

  it("does not offer slots that start during the lunch break (12:00, 12:20, 12:40)", () => {
    const times = startTimes(slots());
    expect(times).not.toContain("12:00");
    expect(times).not.toContain("12:20");
    expect(times).not.toContain("12:40");
  });

  it("does not offer a slot that ends after closing time (17:40)", () => {
    expect(findSlot(slots(), "17:40")).toBeUndefined();
  });

  it("does not offer slots before opening or at closing time (07:40, 18:00)", () => {
    const times = startTimes(slots());
    expect(times).not.toContain("07:40");
    expect(times).not.toContain("18:00");
  });

  it("offers the last slot before lunch ending exactly at 12:00 and the first slot right after lunch", () => {
    const result = slots();
    const lastMorning = findSlot(result, "11:20");
    const firstAfternoon = findSlot(result, "13:00");
    expect(lastMorning).toBeDefined();
    expect(toLocalTime(lastMorning!.endsAt)).toBe("12:00");
    expect(firstAfternoon).toBeDefined();
    expect(toLocalTime(firstAfternoon!.endsAt)).toBe("13:40");
  });

  it("offers the last slot of the day ending exactly at closing time (17:20-18:00)", () => {
    const result = slots();
    const last = result[result.length - 1];
    expect(toLocalTime(last.startsAt)).toBe("17:20");
    expect(toLocalTime(last.endsAt)).toBe("18:00");
  });

  it("sets endsAt to startsAt plus the service duration and returns Date instances", () => {
    for (const slot of slots()) {
      expect(slot.startsAt).toBeInstanceOf(Date);
      expect(slot.endsAt).toBeInstanceOf(Date);
      expect(slot.endsAt.getTime() - slot.startsAt.getTime()).toBe(SIMPLE_WASH_MINUTES * 60_000);
    }
  });

  it("returns slots sorted by startsAt, all on the requested local date, each with a free bay", () => {
    const result = slots();
    for (let index = 1; index < result.length; index++) {
      expect(result[index].startsAt.getTime()).toBeGreaterThan(result[index - 1].startsAt.getTime());
    }
    for (const slot of result) {
      expect(toLocalDate(slot.startsAt)).toBe(MONDAY_DEC_7);
      expect(slot.freeBayIds.length).toBeGreaterThan(0);
    }
  });
});

describe("US05.2 service duration defines the slot", () => {
  const polishingSlots = () => getAvailableSlots(makeInput({ serviceDurationMinutes: POLISHING_MINUTES }));

  it("offers polishing (180 min) at 08:00-09:00 and 13:00-15:00 only", () => {
    expect(startTimes(polishingSlots())).toEqual(POLISHING_FULL_DAY);
  });

  it("ends the last morning polishing at 12:00 and the last afternoon polishing at 18:00", () => {
    const result = polishingSlots();
    expect(toLocalTime(findSlot(result, "09:00")!.endsAt)).toBe("12:00");
    expect(toLocalTime(findSlot(result, "15:00")!.endsAt)).toBe("18:00");
  });

  it("does not offer polishing that would cross the lunch break (09:20 ends 12:20)", () => {
    expect(findSlot(polishingSlots(), "09:20")).toBeUndefined();
  });

  it("does not offer polishing that starts before closing but ends after it (15:20, 16:00)", () => {
    const times = startTimes(polishingSlots());
    expect(times).not.toContain("15:20");
    expect(times).not.toContain("16:00");
  });

  it("does not round the end of a service whose duration is not a multiple of 20 (45 min)", () => {
    const result = getAvailableSlots(makeInput({ serviceDurationMinutes: 45 }));
    expect(startTimes(result)).toEqual([
      ...timeRange("08:00", "11:00", 20),
      ...timeRange("13:00", "17:00", 20),
    ]);
    expect(toLocalTime(result[0].endsAt)).toBe("08:45");
    for (const slot of result) {
      expect(slot.endsAt.getTime() - slot.startsAt.getTime()).toBe(45 * 60_000);
    }
  });
});

describe("US05.3 closed day (Sunday or full-day TimeOff)", () => {
  it("returns no slots on Sunday 2026-12-13", () => {
    expect(getAvailableSlots(makeInput({ date: SUNDAY_DEC_13 }))).toEqual([]);
  });

  it("returns no slots on a Monday covered by a full-day TimeOff", () => {
    const input = makeInput({ timeOff: [makeFullDayTimeOff(MONDAY_DEC_7)] });
    expect(getAvailableSlots(input)).toEqual([]);
  });

  it("is not affected by a full-day TimeOff on another day", () => {
    const input = makeInput({ timeOff: [makeFullDayTimeOff(TUESDAY_DEC_8)] });
    expect(startTimes(getAvailableSlots(input))).toEqual(SIMPLE_WASH_FULL_DAY);
  });
});

describe("US03.1 BusinessHours per weekday, missing weekdays are closed", () => {
  it("returns no slots on a weekday missing from businessHours", () => {
    const withoutMonday = P8_BUSINESS_HOURS.filter((rule) => rule.weekday !== 1);
    expect(getAvailableSlots(makeInput({ businessHours: withoutMonday }))).toEqual([]);
    expect(
      getAvailableSlots(makeInput({ businessHours: withoutMonday, date: TUESDAY_DEC_8 })).length,
    ).toBeGreaterThan(0);
  });

  it("returns no slots when businessHours is empty", () => {
    expect(getAvailableSlots(makeInput({ businessHours: [] }))).toEqual([]);
  });

  it("uses the rule of the requested weekday only", () => {
    const mondayShortDay = makeBusinessHoursRule(1, {
      opensAt: "09:00",
      closesAt: "11:00",
      breakStart: null,
      breakEnd: null,
    });
    const businessHours = [mondayShortDay, ...P8_BUSINESS_HOURS.filter((rule) => rule.weekday !== 1)];
    expect(startTimes(getAvailableSlots(makeInput({ businessHours })))).toEqual(
      timeRange("09:00", "10:20", 20),
    );
    expect(
      startTimes(getAvailableSlots(makeInput({ businessHours, date: TUESDAY_DEC_8 }))),
    ).toEqual(SIMPLE_WASH_FULL_DAY);
  });

  it.each([
    ["null", null],
    ["undefined", undefined],
  ])("offers a continuous day when the break is %s", (_label, breakValue) => {
    const businessHours = [
      makeBusinessHoursRule(1, { breakStart: breakValue, breakEnd: breakValue }),
    ];
    expect(startTimes(getAvailableSlots(makeInput({ businessHours })))).toEqual(
      timeRange("08:00", "17:20", 20),
    );
  });
});

describe("US03.3 full-day TimeOff on 2026-12-25 (holiday)", () => {
  // Today is Sunday 2026-12-20, so 12-25 is inside the 14-day window.
  const now = localToUtc("2026-12-20", "10:00");

  it("offers slots on Friday 2026-12-25 when there is no TimeOff (control)", () => {
    const result = getAvailableSlots(makeInput({ date: FRIDAY_DEC_25, now }));
    expect(startTimes(result)).toEqual(SIMPLE_WASH_FULL_DAY);
  });

  it("returns no slots on 2026-12-25 with a full-day TimeOff", () => {
    const input = makeInput({ date: FRIDAY_DEC_25, now, timeOff: [makeFullDayTimeOff(FRIDAY_DEC_25)] });
    expect(getAvailableSlots(input)).toEqual([]);
  });

  it("handles a multi-day TimeOff (12-24 to 12-26 00:00) without blocking 12-26", () => {
    const timeOff = [makeFullDayTimeOff("2026-12-24", 2)];
    expect(getAvailableSlots(makeInput({ date: FRIDAY_DEC_25, now, timeOff }))).toEqual([]);
    expect(
      startTimes(getAvailableSlots(makeInput({ date: "2026-12-26", now, timeOff }))),
    ).toEqual(SIMPLE_WASH_FULL_DAY);
  });
});

describe("US03.4 partial TimeOff on 2026-12-10 from 14:00 to 16:00", () => {
  const maintenance = makeTimeOff(THURSDAY_DEC_10, "14:00", "16:00");
  const slotsFor = (serviceDurationMinutes: number) =>
    getAvailableSlots(
      makeInput({ date: THURSDAY_DEC_10, serviceDurationMinutes, timeOff: [maintenance] }),
    );

  it("offers the simple wash at 13:20 (ends exactly at 14:00)", () => {
    const slot = findSlot(slotsFor(SIMPLE_WASH_MINUTES), "13:20");
    expect(slot).toBeDefined();
    expect(toLocalTime(slot!.endsAt)).toBe("14:00");
  });

  it("does not offer the simple wash at 13:40 (ends inside the TimeOff)", () => {
    expect(findSlot(slotsFor(SIMPLE_WASH_MINUTES), "13:40")).toBeUndefined();
  });

  it("does not offer any slot starting inside the TimeOff", () => {
    const times = startTimes(slotsFor(SIMPLE_WASH_MINUTES));
    for (const time of timeRange("14:00", "15:40", 20)) {
      expect(times).not.toContain(time);
    }
  });

  it("offers 16:00 (starts exactly when the TimeOff ends)", () => {
    expect(findSlot(slotsFor(SIMPLE_WASH_MINUTES), "16:00")).toBeDefined();
  });

  it("offers exactly 08:00-11:20, 13:00, 13:20 and 16:00-17:20 for the simple wash, even with two bays", () => {
    expect(startTimes(slotsFor(SIMPLE_WASH_MINUTES))).toEqual([
      ...timeRange("08:00", "11:20", 20),
      "13:00",
      "13:20",
      ...timeRange("16:00", "17:20", 20),
    ]);
  });

  it("does not offer a long service that would span across the TimeOff", () => {
    expect(startTimes(slotsFor(POLISHING_MINUTES))).toEqual(timeRange("08:00", "09:00", 20));
  });

  it("blocks the morning of a TimeOff that started on the previous evening", () => {
    const overnight = {
      startsAt: localToUtc("2026-12-09", "20:00"),
      endsAt: localToUtc(THURSDAY_DEC_10, "10:00"),
    };
    const result = getAvailableSlots(makeInput({ date: THURSDAY_DEC_10, timeOff: [overnight] }));
    expect(startTimes(result)).toEqual([
      ...timeRange("10:00", "11:20", 20),
      ...timeRange("13:00", "17:20", 20),
    ]);
  });
});

describe("US05.4 slots in the past on the same day", () => {
  const todayAt = (time: string, extraMs = 0) =>
    new Date(localToUtc(MONDAY_DEC_7, time).getTime() + extraMs);

  it("starts at 10:20 when now is Monday 10:10 local", () => {
    const result = getAvailableSlots(makeInput({ now: todayAt("10:10") }));
    expect(startTimes(result)).toEqual([
      ...timeRange("10:20", "11:20", 20),
      ...timeRange("13:00", "17:20", 20),
    ]);
  });

  it("never offers a slot starting at or before now (10:10)", () => {
    const now = todayAt("10:10");
    for (const slot of getAvailableSlots(makeInput({ now }))) {
      expect(slot.startsAt.getTime()).toBeGreaterThan(now.getTime());
    }
  });

  it("does not offer 10:00 when now is 10:07", () => {
    const result = getAvailableSlots(makeInput({ now: todayAt("10:07") }));
    expect(findSlot(result, "10:00")).toBeUndefined();
    expect(startTimes(result)[0]).toBe("10:20");
  });

  it("does not offer a slot starting exactly at now (strictly after)", () => {
    const result = getAvailableSlots(makeInput({ now: todayAt("10:20") }));
    expect(findSlot(result, "10:20")).toBeUndefined();
    expect(startTimes(result)[0]).toBe("10:40");
  });

  it("offers a slot starting one millisecond after now", () => {
    const result = getAvailableSlots(makeInput({ now: todayAt("10:20", -1) }));
    expect(startTimes(result)[0]).toBe("10:20");
  });

  it("offers only the afternoon when now is during the last morning slot (11:50)", () => {
    const result = getAvailableSlots(makeInput({ now: todayAt("11:50") }));
    expect(startTimes(result)).toEqual(timeRange("13:00", "17:20", 20));
  });

  it("returns no slots for today when now is after closing (Monday 19:00, US04.3)", () => {
    expect(getAvailableSlots(makeInput({ now: todayAt("19:00") }))).toEqual([]);
  });
});

describe("US05.5 overlap with a single bay", () => {
  const result = () =>
    getAvailableSlots(
      makeInput({
        bayIds: [BAY_1],
        bookings: [makeBooking(BAY_1, MONDAY_DEC_7, "09:00", "09:40")],
      }),
    );

  it("offers 08:20 (ends exactly when the booking starts)", () => {
    expect(findSlot(result(), "08:20")).toBeDefined();
  });

  it("offers 09:40 (starts exactly when the booking ends)", () => {
    expect(findSlot(result(), "09:40")).toBeDefined();
  });

  it("does not offer 08:40, 09:00 or 09:20 (overlap the booking)", () => {
    const times = startTimes(result());
    expect(times).not.toContain("08:40");
    expect(times).not.toContain("09:00");
    expect(times).not.toContain("09:20");
  });

  it("removes only the overlapping slots from the full day", () => {
    const expected = SIMPLE_WASH_FULL_DAY.filter((time) => !["08:40", "09:00", "09:20"].includes(time));
    expect(startTimes(result())).toEqual(expected);
  });
});

describe("US05.6 overlap with two bays", () => {
  it("keeps 09:00 available on Box 2 when only Box 1 is booked", () => {
    const result = getAvailableSlots(
      makeInput({ bookings: [makeBooking(BAY_1, MONDAY_DEC_7, "09:00", "09:40")] }),
    );
    expect(findSlot(result, "09:00")?.freeBayIds).toEqual([BAY_2]);
    expect(findSlot(result, "08:00")?.freeBayIds).toEqual([BAY_1, BAY_2]);
    expect(startTimes(result)).toEqual(SIMPLE_WASH_FULL_DAY);
  });

  it("removes 09:00 when both bays are booked 09:00-09:40", () => {
    const result = getAvailableSlots(
      makeInput({
        bookings: [
          makeBooking(BAY_1, MONDAY_DEC_7, "09:00", "09:40"),
          makeBooking(BAY_2, MONDAY_DEC_7, "09:00", "09:40"),
        ],
      }),
    );
    const times = startTimes(result);
    expect(times).not.toContain("08:40");
    expect(times).not.toContain("09:00");
    expect(times).not.toContain("09:20");
    expect(times).toContain("08:20");
    expect(times).toContain("09:40");
  });

  it("does not split one service across two bays (each bay must be free for the whole interval)", () => {
    // Box 1 busy 09:00-09:40, Box 2 busy 09:40-10:20: 09:20-10:00 fits in neither bay alone.
    const result = getAvailableSlots(
      makeInput({
        bookings: [
          makeBooking(BAY_1, MONDAY_DEC_7, "09:00", "09:40"),
          makeBooking(BAY_2, MONDAY_DEC_7, "09:40", "10:20"),
        ],
      }),
    );
    expect(findSlot(result, "09:00")?.freeBayIds).toEqual([BAY_2]);
    expect(findSlot(result, "09:20")).toBeUndefined();
    expect(findSlot(result, "09:40")?.freeBayIds).toEqual([BAY_1]);
  });

  it("lists freeBayIds in the order given by bayIds", () => {
    const result = getAvailableSlots(makeInput({ bayIds: [BAY_2, BAY_1] }));
    expect(findSlot(result, "08:00")?.freeBayIds).toEqual([BAY_2, BAY_1]);
  });

  it("does not let a booking on one day affect the same time on another day", () => {
    const result = getAvailableSlots(
      makeInput({
        bayIds: [BAY_1],
        bookings: [makeBooking(BAY_1, TUESDAY_DEC_8, "09:00", "09:40")],
      }),
    );
    expect(startTimes(result)).toEqual(SIMPLE_WASH_FULL_DAY);
  });
});

describe("US05.7 long service and a booking in the middle", () => {
  const result = () =>
    getAvailableSlots(
      makeInput({
        bayIds: [BAY_1],
        serviceDurationMinutes: POLISHING_MINUTES,
        bookings: [makeBooking(BAY_1, MONDAY_DEC_7, "10:00", "10:40")],
      }),
    );

  it("does not offer polishing at 08:00 (would end at 11:00, crossing the booking)", () => {
    expect(findSlot(result(), "08:00")).toBeUndefined();
  });

  it("offers polishing at 13:00", () => {
    expect(findSlot(result(), "13:00")).toBeDefined();
  });

  it("offers polishing only in the afternoon (13:00-15:00)", () => {
    expect(startTimes(result())).toEqual(timeRange("13:00", "15:00", 20));
  });
});

describe("US05.8 / US08.2 cancelled booking frees the slot, active statuses block it", () => {
  it("offers 09:00 when the only bay has a CANCELLED booking 09:00-09:40", () => {
    const result = getAvailableSlots(
      makeInput({
        bayIds: [BAY_1],
        bookings: [makeBooking(BAY_1, MONDAY_DEC_7, "09:00", "09:40", "CANCELLED")],
      }),
    );
    expect(findSlot(result, "09:00")?.freeBayIds).toEqual([BAY_1]);
    expect(startTimes(result)).toEqual(SIMPLE_WASH_FULL_DAY);
  });

  it.each<BookingStatus>(["PENDING", "CONFIRMED", "READY"])(
    "does not offer 09:00 when the only bay has a %s booking 09:00-09:40",
    (status) => {
      const result = getAvailableSlots(
        makeInput({
          bayIds: [BAY_1],
          bookings: [makeBooking(BAY_1, MONDAY_DEC_7, "09:00", "09:40", status)],
        }),
      );
      expect(findSlot(result, "09:00")).toBeUndefined();
    },
  );

  it("still blocks when an active booking overlaps a cancelled one on the same bay", () => {
    const result = getAvailableSlots(
      makeInput({
        bayIds: [BAY_1],
        bookings: [
          makeBooking(BAY_1, MONDAY_DEC_7, "09:00", "09:40", "CANCELLED"),
          makeBooking(BAY_1, MONDAY_DEC_7, "09:00", "09:40", "PENDING"),
        ],
      }),
    );
    expect(findSlot(result, "09:00")).toBeUndefined();
  });
});

describe("US05.10 timezone (stored and compared in UTC)", () => {
  it("returns the 09:00 local slot as 12:00 UTC", () => {
    const slot = findSlot(getAvailableSlots(makeInput()), "09:00");
    expect(slot?.startsAt.toISOString()).toBe("2026-12-07T12:00:00.000Z");
    expect(slot?.endsAt.toISOString()).toBe("2026-12-07T12:40:00.000Z");
  });

  it("returns the first slot (08:00 local) as 11:00 UTC", () => {
    const result = getAvailableSlots(makeInput());
    expect(result[0].startsAt.toISOString()).toBe("2026-12-07T11:00:00.000Z");
  });

  it("returns the same instants regardless of the server timezone (process.env.TZ)", () => {
    const originalTz = process.env.TZ;
    const instantsPerTz: string[][] = [];
    try {
      for (const tz of ["UTC", "Asia/Tokyo", "America/Los_Angeles", "Pacific/Kiritimati"]) {
        process.env.TZ = tz;
        instantsPerTz.push(
          getAvailableSlots(makeInput()).map((slot) => slot.startsAt.toISOString()),
        );
      }
    } finally {
      if (originalTz === undefined) {
        delete process.env.TZ;
      } else {
        process.env.TZ = originalTz;
      }
    }
    const expected = SIMPLE_WASH_FULL_DAY.map((time) => localToUtc(MONDAY_DEC_7, time).toISOString());
    for (const instants of instantsPerTz) {
      expect(instants).toEqual(expected);
    }
  });

  it("uses the CarWash timezone from the input, not a fixed -03:00 offset", () => {
    // America/Manaus is UTC-04:00, so 08:00 local is 12:00 UTC.
    const result = getAvailableSlots(makeInput({ timezone: "America/Manaus" }));
    expect(result[0].startsAt.toISOString()).toBe("2026-12-07T12:00:00.000Z");
    expect(startTimes(result, "America/Manaus")).toEqual(SIMPLE_WASH_FULL_DAY);
  });
});

describe("US05.10 / P3 midnight rollover (server in UTC, CarWash in America/Sao_Paulo)", () => {
  // 23:50 local on Monday 12-07 is already 02:50 UTC on Tuesday 12-08.
  const mondayLateNight = localToUtc(MONDAY_DEC_7, "23:50");

  it("offers the whole next day when now is 23:50 local of the previous day", () => {
    const now = localToUtc("2026-12-06", "23:50");
    expect(now.toISOString()).toBe("2026-12-07T02:50:00.000Z");
    expect(startTimes(getAvailableSlots(makeInput({ now })))).toEqual(SIMPLE_WASH_FULL_DAY);
  });

  it("returns no slots for the local today when now is 23:50 local", () => {
    expect(getAvailableSlots(makeInput({ now: mondayLateNight }))).toEqual([]);
  });

  it("offers the whole local tomorrow when now is 23:50 local (UTC date already rolled over)", () => {
    const result = getAvailableSlots(makeInput({ now: mondayLateNight, date: TUESDAY_DEC_8 }));
    expect(startTimes(result)).toEqual(SIMPLE_WASH_FULL_DAY);
  });

  it("counts the 14-day window from the local date, not the UTC date", () => {
    // Local today is 12-07, so 12-21 (today + 14) is allowed and 12-22 (today + 15) is not,
    // even though the UTC date of now is already 12-08.
    expect(
      getAvailableSlots(makeInput({ now: mondayLateNight, date: "2026-12-21" })).length,
    ).toBeGreaterThan(0);
    expect(getAvailableSlots(makeInput({ now: mondayLateNight, date: "2026-12-22" }))).toEqual([]);
  });

  it("maps late-evening local slots to the next UTC day using the local weekday", () => {
    const businessHours = [
      makeBusinessHoursRule(1, { opensAt: "20:00", closesAt: "23:40", breakStart: null, breakEnd: null }),
    ];
    const monday = getAvailableSlots(makeInput({ businessHours }));
    expect(startTimes(monday)).toEqual(timeRange("20:00", "23:00", 20));
    expect(findSlot(monday, "21:00")?.startsAt.toISOString()).toBe("2026-12-08T00:00:00.000Z");
    expect(getAvailableSlots(makeInput({ businessHours, date: TUESDAY_DEC_8 }))).toEqual([]);
  });
});

describe("P3 booking window (today to today + 14 days) and past dates", () => {
  // DEFAULT_NOW is Tuesday 2026-12-01 09:00 local.

  it("offers today's remaining slots (strictly after now)", () => {
    const result = getAvailableSlots(makeInput({ date: TUESDAY_DEC_1 }));
    expect(startTimes(result)).toEqual([
      ...timeRange("09:20", "11:20", 20),
      ...timeRange("13:00", "17:20", 20),
    ]);
  });

  it("offers slots on the last day of the window (today + 14 = 2026-12-15)", () => {
    const lastDay = addDays(TUESDAY_DEC_1, 14);
    expect(lastDay).toBe("2026-12-15");
    expect(startTimes(getAvailableSlots(makeInput({ date: lastDay })))).toEqual(SIMPLE_WASH_FULL_DAY);
  });

  it("returns no slots for a date beyond the window (today + 15 = 2026-12-16)", () => {
    expect(getAvailableSlots(makeInput({ date: "2026-12-16" }))).toEqual([]);
  });

  it("returns no slots for a date in the past (2026-11-30, a Monday)", () => {
    expect(getAvailableSlots(makeInput({ date: "2026-11-30" }))).toEqual([]);
  });

  it("honors a custom bookingWindowDays", () => {
    expect(
      getAvailableSlots(makeInput({ date: "2026-12-08", bookingWindowDays: 7 })).length,
    ).toBeGreaterThan(0);
    expect(getAvailableSlots(makeInput({ date: "2026-12-09", bookingWindowDays: 7 }))).toEqual([]);
  });
});

describe("P2 slot granularity (starts on local multiples of 20 min)", () => {
  it.each([SIMPLE_WASH_MINUTES, 45, POLISHING_MINUTES, 35])(
    "only starts on 20-minute multiples for a %i-min service",
    (serviceDurationMinutes) => {
      const result = getAvailableSlots(makeInput({ serviceDurationMinutes }));
      expect(result.length).toBeGreaterThan(0);
      for (const slot of result) {
        expect(toLocalMinutesOfDay(slot.startsAt) % 20).toBe(0);
        expect(slot.startsAt.getUTCSeconds()).toBe(0);
        expect(slot.startsAt.getUTCMilliseconds()).toBe(0);
      }
    },
  );

  it("rounds the first slot up to the next multiple of 20 when opening is off-grid (08:10 -> 08:20)", () => {
    const businessHours = [makeBusinessHoursRule(1, { opensAt: "08:10", breakEnd: "13:10" })];
    const times = startTimes(getAvailableSlots(makeInput({ businessHours })));
    expect(times[0]).toBe("08:20");
    expect(times).not.toContain("08:10");
    expect(times).not.toContain("13:00");
    expect(times).not.toContain("13:10");
    expect(times).toContain("13:20");
  });

  it("does not snap slots to now: with now at 10:10 the first start is 10:20, not 10:10", () => {
    const result = getAvailableSlots(makeInput({ now: localToUtc(MONDAY_DEC_7, "10:10") }));
    expect(startTimes(result)).not.toContain("10:10");
    expect(startTimes(result)[0]).toBe("10:20");
  });

  it("honors a custom slotStepMinutes (30)", () => {
    const result = getAvailableSlots(makeInput({ slotStepMinutes: 30 }));
    expect(startTimes(result)).toEqual([
      ...timeRange("08:00", "11:00", 30),
      ...timeRange("13:00", "17:00", 30),
    ]);
  });
});

describe("P9 / US02.4 bays", () => {
  it("returns no slots when there are no active bays", () => {
    expect(getAvailableSlots(makeInput({ bayIds: [] }))).toEqual([]);
  });

  it("returns no slots when every bay is booked for the whole day", () => {
    const bookings = [BAY_1, BAY_2].flatMap((bayId) => [
      makeBooking(bayId, MONDAY_DEC_7, "08:00", "12:00"),
      makeBooking(bayId, MONDAY_DEC_7, "13:00", "18:00"),
    ]);
    expect(getAvailableSlots(makeInput({ bookings }))).toEqual([]);
  });
});

describe("US06.4 revalidation cases a-f: the slot is never offered", () => {
  it("a) offers nothing on Sunday or on a full-day TimeOff", () => {
    expect(getAvailableSlots(makeInput({ date: SUNDAY_DEC_13 }))).toEqual([]);
    expect(getAvailableSlots(makeInput({ timeOff: [makeFullDayTimeOff(MONDAY_DEC_7)] }))).toEqual([]);
  });

  it("b) does not offer 12:20 (lunch) nor the simple wash at 11:40 (runs into lunch)", () => {
    const times = startTimes(getAvailableSlots(makeInput()));
    expect(times).not.toContain("12:20");
    expect(times).not.toContain("11:40");
  });

  it("c) does not offer the simple wash at 17:40 nor polishing at 15:20 (past 18:00)", () => {
    expect(startTimes(getAvailableSlots(makeInput()))).not.toContain("17:40");
    expect(
      startTimes(getAvailableSlots(makeInput({ serviceDurationMinutes: POLISHING_MINUTES }))),
    ).not.toContain("15:20");
  });

  it("d) does not offer 09:00 when now is 10:10 on the same day", () => {
    const result = getAvailableSlots(makeInput({ now: localToUtc(MONDAY_DEC_7, "10:10") }));
    expect(findSlot(result, "09:00")).toBeUndefined();
  });

  it("e) does not offer 09:10 (off the 20-minute grid)", () => {
    expect(findSlot(getAvailableSlots(makeInput()), "09:10")).toBeUndefined();
  });

  it("f) offers nothing more than 14 days ahead", () => {
    expect(getAvailableSlots(makeInput({ date: addDays(TUESDAY_DEC_1, 15) }))).toEqual([]);
  });
});

describe("docs/api.md contract: invalid input throws RangeError", () => {
  it.each([0, -40])("throws RangeError for serviceDurationMinutes = %i", (serviceDurationMinutes) => {
    expect(() => getAvailableSlots(makeInput({ serviceDurationMinutes }))).toThrow(RangeError);
  });

  it.each([7.5, Number.NaN, Number.POSITIVE_INFINITY])(
    "throws RangeError for a non-integer serviceDurationMinutes = %s",
    (serviceDurationMinutes) => {
      expect(() => getAvailableSlots(makeInput({ serviceDurationMinutes }))).toThrow(RangeError);
    },
  );

  it.each(["2026-12-7", "07/12/2026", "", "2026-12-07T00:00:00Z", "not-a-date"])(
    'throws RangeError for malformed date "%s"',
    (date) => {
      expect(() => getAvailableSlots(makeInput({ date }))).toThrow(RangeError);
    },
  );

  it.each(["2026-02-30", "2026-13-01", "2026-00-10", "2026-12-32", "2026-02-29"])(
    'throws RangeError for impossible calendar date "%s"',
    (date) => {
      expect(() => getAvailableSlots(makeInput({ date }))).toThrow(RangeError);
    },
  );

  it("accepts a real leap day (2028-02-29) without throwing", () => {
    const now = localToUtc("2028-02-28", "12:00");
    expect(() => getAvailableSlots(makeInput({ date: "2028-02-29", now }))).not.toThrow();
  });

  it.each(["America/Nowhere", "Mars/Olympus_Mons"])(
    'throws RangeError for invalid timezone "%s"',
    (timezone) => {
      expect(() => getAvailableSlots(makeInput({ timezone }))).toThrow(RangeError);
    },
  );

  it("throws RangeError for an invalid now (Invalid Date)", () => {
    expect(() => getAvailableSlots(makeInput({ now: new Date(Number.NaN) }))).toThrow(RangeError);
  });

  it.each([0, -20, 7.5])("throws RangeError for slotStepMinutes = %s", (slotStepMinutes) => {
    expect(() => getAvailableSlots(makeInput({ slotStepMinutes }))).toThrow(RangeError);
  });

  it("throws RangeError for a negative bookingWindowDays", () => {
    expect(() => getAvailableSlots(makeInput({ bookingWindowDays: -1 }))).toThrow(RangeError);
  });

  it.each(["8:00", "08h00", "0800", ""])('throws RangeError for a malformed opensAt "%s"', (opensAt) => {
    const businessHours = [makeBusinessHoursRule(1, { opensAt })];
    expect(() => getAvailableSlots(makeInput({ businessHours }))).toThrow(RangeError);
  });

  it("validates before any shortcut: invalid duration with no bays still throws", () => {
    expect(() => getAvailableSlots(makeInput({ bayIds: [], serviceDurationMinutes: 0 }))).toThrow(
      RangeError,
    );
  });
});

describe("US03.1 / docs/api.md at most one BusinessHoursRule per weekday", () => {
  it("throws RangeError when two rules exist for the requested weekday", () => {
    const businessHours = [
      makeBusinessHoursRule(1, { opensAt: "08:00", closesAt: "12:00", breakStart: null, breakEnd: null }),
      makeBusinessHoursRule(1, { opensAt: "13:00", closesAt: "18:00", breakStart: null, breakEnd: null }),
    ];
    expect(() => getAvailableSlots(makeInput({ businessHours }))).toThrow(RangeError);
  });

  it("throws RangeError even when the duplicated rules are identical", () => {
    const businessHours = [makeBusinessHoursRule(1), makeBusinessHoursRule(1)];
    expect(() => getAvailableSlots(makeInput({ businessHours }))).toThrow(RangeError);
  });
});

describe("US03.2 / docs/api.md an incoherent BusinessHoursRule closes the day", () => {
  it.each([
    ["only breakStart is set (breakEnd null)", { breakStart: "12:00", breakEnd: null }],
    ["only breakStart is set (breakEnd undefined)", { breakStart: "12:00", breakEnd: undefined }],
    ["only breakEnd is set (breakStart null)", { breakStart: null, breakEnd: "13:00" }],
    ["only breakEnd is set (breakStart undefined)", { breakStart: undefined, breakEnd: "13:00" }],
  ])("returns no slots when %s", (_label, breakOverride) => {
    const businessHours = [makeBusinessHoursRule(1, breakOverride)];
    expect(getAvailableSlots(makeInput({ businessHours }))).toEqual([]);
  });

  it.each([
    ["closing before opening (18:00-08:00)", { opensAt: "18:00", closesAt: "08:00" }],
    ["closing equal to opening (08:00-08:00)", { opensAt: "08:00", closesAt: "08:00" }],
    ["an inverted break (13:00-12:00)", { breakStart: "13:00", breakEnd: "12:00" }],
    ["a break outside business hours (19:00-20:00)", { breakStart: "19:00", breakEnd: "20:00" }],
  ])("returns no slots for %s", (_label, override) => {
    const businessHours = [makeBusinessHoursRule(1, override)];
    expect(getAvailableSlots(makeInput({ businessHours }))).toEqual([]);
  });
});

describe("US02.5 / docs/api.md bookings on bays outside bayIds are ignored", () => {
  it("does not let a booking on an inactive bay block the active bays", () => {
    const result = getAvailableSlots(
      makeInput({
        bayIds: [BAY_1],
        bookings: [makeBooking("inactive-bay", MONDAY_DEC_7, "08:00", "18:00")],
      }),
    );
    expect(startTimes(result)).toEqual(SIMPLE_WASH_FULL_DAY);
    expect(findSlot(result, "09:00")?.freeBayIds).toEqual([BAY_1]);
  });
});

describe("docs/api.md contract: purity and injected now (US05.4)", () => {
  it("does not mutate its input and returns the same result when called twice", () => {
    const input = makeInput({
      bookings: [makeBooking(BAY_1, MONDAY_DEC_7, "09:00", "09:40")],
      timeOff: [makeTimeOff(MONDAY_DEC_7, "15:00", "16:00")],
    });
    const snapshot = JSON.stringify(input);
    const first = getAvailableSlots(input);
    const second = getAvailableSlots(input);
    expect(JSON.stringify(input)).toBe(snapshot);
    expect(second).toEqual(first);
  });

  it.each([
    ["2020-12-07", "2020-12-06"],
    ["2030-01-07", "2030-01-06"],
  ])("depends on the injected now, not on the system clock (Monday %s)", (date, previousDay) => {
    // If the implementation read the real clock, these dates would be in the past or far
    // beyond the 14-day window and would return [].
    expect(weekdayOf(date)).toBe(1);
    const now = localToUtc(previousDay, "12:00");
    expect(startTimes(getAvailableSlots(makeInput({ date, now })))).toEqual(SIMPLE_WASH_FULL_DAY);
  });
});
