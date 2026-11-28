/**
 * Integration tests of owner sign-up and settings rules: US01.1-3 and US01.6 (API), US02.2,
 * US02.3, US02.6, US03.2, US03.7 and US07.8. Loaded by tests/api/integration.test.ts.
 * Contract: docs/api.md. Skipped when DATABASE_URL does not point to reservajato_test.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createP8CarWash, insertBooking, type P8CarWash } from "./helpers/p8CarWash";
import {
  createOwner,
  createService,
  getBusinessHours,
  listBookings,
  loginAs,
  me,
  patchService,
  putBusinessHours,
  signup,
  type BusinessHoursRuleDto,
} from "./helpers/ownerApi";
import { at, bookingBody, freezeNow, getCarWash, getDays, getSlots, postBooking, restoreClock, slotTimes } from "./helpers/publicApi";
import { db, isTestDatabaseConfigured, resetDatabase } from "./helpers/testDatabase";

const TUESDAY_DEC_1 = "2026-12-01"; // default "today"
const WEDNESDAY_DEC_9 = "2026-12-09";
const OWNER_EMAIL = "settings-owner@example.com";

const P8_RULES: BusinessHoursRuleDto[] = [1, 2, 3, 4, 5, 6].map((weekday) => ({
  weekday,
  opensAt: "08:00",
  closesAt: "18:00",
  breakStart: "12:00",
  breakEnd: "13:00",
}));

function validSignup(overrides: Record<string, unknown> = {}) {
  return {
    carWashName: "Lava-jato do Joao",
    slug: "joao",
    email: "joao@example.com",
    password: "12345678",
    ownerWhatsapp: "11999998888",
    ...overrides,
  };
}

describe.skipIf(!isTestDatabaseConfigured())("owner sign-up and settings (reservajato_test database)", () => {
  beforeEach(async () => {
    await resetDatabase();
    freezeNow(TUESDAY_DEC_1, "09:00");
  });

  afterEach(() => {
    restoreClock();
  });

  describe("US01.1 / US01.6 sign-up creates the CarWash and its public page", () => {
    it("creates owner and CarWash, logs in, and the public page exists but is not accepting bookings", async () => {
      const response = await signup(validSignup());
      expect(response.status).toBe(201);
      expect(response.body.carWash?.slug).toBe("joao");
      expect(response.setCookie).toMatch(/HttpOnly/i);
      expect((await me(response.cookie)).status).toBe(200);

      const publicPage = await getCarWash("joao");
      expect(publicPage.status).toBe(200);
      expect(publicPage.body.carWash.acceptingBookings).toBe(false);
      expect(publicPage.body.services).toEqual([]);
      expect(await db.owner.count({ where: { email: "joao@example.com" } })).toBe(1);
    });
  });

  describe("US01.2 slug rules", () => {
    it("rejects a slug already in use with 409 SLUG_TAKEN and creates nothing", async () => {
      expect((await signup(validSignup())).status).toBe(201);
      const response = await signup(validSignup({ email: "other@example.com" }));
      expect(response.status).toBe(409);
      expect(response.body.error?.code).toBe("SLUG_TAKEN");
      expect(response.body.error?.message).toBe("Esse endereço já está em uso.");
      expect(typeof response.body.error?.fields?.slug).toBe("string");
      expect(await db.carWash.count()).toBe(1);
      expect(await db.owner.count()).toBe(1);
    });

    it.each(["Joao", "jo ao", "jo_ao", "joão", "-joao", "joao-"])(
      'rejects slug "%s" (only lowercase letters, digits and hyphen)',
      async (slug) => {
        const response = await signup(validSignup({ slug }));
        expect(response.status).toBe(400);
        expect(typeof response.body.error?.fields?.slug).toBe("string");
        expect(await db.carWash.count()).toBe(0);
      },
    );

    it("accepts lowercase letters, digits and hyphen", async () => {
      expect((await signup(validSignup({ slug: "lava-jato-2" }))).status).toBe(201);
    });
  });

  describe("US01.3 password and e-mail", () => {
    it("rejects a 7-character password with a password field error and creates nothing", async () => {
      const response = await signup(validSignup({ password: "1234567" }));
      expect(response.status).toBe(400);
      expect(typeof response.body.error?.fields?.password).toBe("string");
      expect(await db.carWash.count()).toBe(0);
      expect(await db.owner.count()).toBe(0);
    });

    it.each(["joao@example.com", "JOAO@EXAMPLE.COM"])(
      "rejects an e-mail already registered (%s) with 409 EMAIL_TAKEN and creates nothing",
      async (email) => {
        expect((await signup(validSignup())).status).toBe(201);
        const response = await signup(validSignup({ slug: "joao-2", email }));
        expect(response.status).toBe(409);
        expect(response.body.error?.code).toBe("EMAIL_TAKEN");
        expect(typeof response.body.error?.fields?.email).toBe("string");
        expect(await db.carWash.count()).toBe(1);
      },
    );
  });

  describe("with the P8 CarWash and a logged-in owner", () => {
    let p8: P8CarWash;
    let cookie: string;

    beforeEach(async () => {
      p8 = await createP8CarWash();
      await createOwner(p8, OWNER_EMAIL);
      cookie = await loginAs(OWNER_EMAIL);
    });

    describe("US02.2 service validation", () => {
      it.each([
        ["duration 0", { durationMinutes: 0 }, "durationMinutes"],
        ["negative duration", { durationMinutes: -40 }, "durationMinutes"],
        ["duration above 480", { durationMinutes: 485 }, "durationMinutes"],
        ["negative price", { priceCents: -1 }, "priceCents"],
        ["blank name", { name: "  " }, "name"],
      ])("rejects %s with a field error and creates nothing", async (_label, override, field) => {
        const before = await db.service.count();
        const response = await createService(cookie, { name: "Wax", durationMinutes: 60, priceCents: 8000, ...override });
        expect(response.status).toBe(400);
        expect(response.body.error?.code).toBe("VALIDATION_ERROR");
        expect(typeof response.body.error?.fields?.[field]).toBe("string");
        expect(await db.service.count()).toBe(before);
      });

      it.each([
        ["price 0", { priceCents: 0 }],
        ["duration 480", { durationMinutes: 480 }],
      ])("accepts %s", async (_label, override) => {
        const response = await createService(cookie, { name: "Wax", durationMinutes: 60, priceCents: 8000, ...override });
        expect(response.status).toBe(201);
      });

      it("shows a new service on the public page (US02.1)", async () => {
        await createService(cookie, { name: "Wax", durationMinutes: 60, priceCents: 8000 });
        const names = (await getCarWash(p8.slug)).body.services.map((service) => service.name);
        expect(names).toContain("Wax");
      });
    });

    describe("US02.3 deactivating a service with a future booking", () => {
      it("hides it from the public page but keeps the existing booking intact in the agenda", async () => {
        const booking = await postBooking(p8.slug, bookingBody(p8.simpleWashId, at(WEDNESDAY_DEC_9, "09:00")));
        expect(booking.status).toBe(201);

        const response = await patchService(cookie, p8.simpleWashId, { active: false });
        expect(response.status).toBe(200);
        expect(response.body.service?.active).toBe(false);

        const publicNames = (await getCarWash(p8.slug)).body.services.map((service) => service.id);
        expect(publicNames).not.toContain(p8.simpleWashId);
        expect((await getSlots(p8.slug, p8.simpleWashId, WEDNESDAY_DEC_9)).status).toBe(404);

        const agenda = await listBookings(cookie, WEDNESDAY_DEC_9);
        expect(agenda.body.bookings?.map((item) => [item.id, item.status, item.service.name])).toEqual([
          [booking.body.booking!.id, "PENDING", "Simple wash"],
        ]);
        expect(await db.service.count({ where: { id: p8.simpleWashId } })).toBe(1); // no physical delete
      });
    });

    describe("US02.6 changing a service duration keeps existing bookings", () => {
      it("keeps 09:00-09:40 for the existing booking and uses the new 60 min for new ones", async () => {
        const first = await postBooking(p8.slug, bookingBody(p8.simpleWashId, at(WEDNESDAY_DEC_9, "09:00")));
        expect(first.status).toBe(201);

        expect((await patchService(cookie, p8.simpleWashId, { durationMinutes: 60 })).status).toBe(200);

        const stored = await db.booking.findUniqueOrThrow({ where: { id: first.body.booking!.id } });
        expect(stored.durationMinutes).toBe(40);
        expect(stored.endsAt.toISOString()).toBe(at(WEDNESDAY_DEC_9, "09:40"));
        const agenda = await listBookings(cookie, WEDNESDAY_DEC_9);
        expect(agenda.body.bookings?.[0]).toMatchObject({ localTime: "09:00", localEndTime: "09:40" });

        const second = await postBooking(
          p8.slug,
          bookingBody(p8.simpleWashId, at(WEDNESDAY_DEC_9, "10:00"), { customer: { name: "Ana", whatsapp: "11977776666" } }),
        );
        expect(second.status).toBe(201);
        expect(second.body.booking?.endsAt).toBe(at(WEDNESDAY_DEC_9, "11:00"));
        expect(second.body.booking?.service.durationMinutes).toBe(60);
      });
    });

    describe("US03.2 invalid business hours are rejected and nothing changes", () => {
      it.each<[string, BusinessHoursRuleDto, string]>([
        ["closing before opening", { weekday: 1, opensAt: "18:00", closesAt: "08:00" }, "rules.0.closesAt"],
        ["closing equal to opening", { weekday: 1, opensAt: "08:00", closesAt: "08:00" }, "rules.0.closesAt"],
        ["a break outside business hours", { weekday: 1, opensAt: "08:00", closesAt: "18:00", breakStart: "19:00", breakEnd: "20:00" }, "rules.0.breakStart"],
        ["an inverted break", { weekday: 1, opensAt: "08:00", closesAt: "18:00", breakStart: "13:00", breakEnd: "12:00" }, "rules.0.breakEnd"],
        ["a break with only its start", { weekday: 1, opensAt: "08:00", closesAt: "18:00", breakStart: "12:00", breakEnd: null }, "rules.0.breakEnd"],
        ["a malformed time", { weekday: 1, opensAt: "8:00", closesAt: "18:00" }, "rules.0.opensAt"],
      ])("rejects %s with 400 and fields.%s", async (_label, rule, fieldKey) => {
        const response = await putBusinessHours(cookie, [rule]);
        expect(response.status).toBe(400);
        expect(response.body.error?.code).toBe("VALIDATION_ERROR");
        expect(typeof response.body.error?.fields?.[fieldKey]).toBe("string");
        expect((await getBusinessHours(cookie)).body.rules).toHaveLength(6);
      });

      it("rejects the same weekday twice", async () => {
        const response = await putBusinessHours(cookie, [P8_RULES[0], P8_RULES[0]]);
        expect(response.status).toBe(400);
        expect(typeof response.body.error?.fields?.["rules.1.weekday"]).toBe("string");
        expect((await getBusinessHours(cookie)).body.rules).toHaveLength(6);
      });
    });

    describe("US03.7 changing business hours keeps existing bookings and changes only the offer", () => {
      it("keeps an 08:00 booking when the day starts opening at 09:00 without a break", async () => {
        const booking = await insertBooking(p8, {
          bayId: p8.bayIds[0],
          serviceId: p8.simpleWashId,
          date: WEDNESDAY_DEC_9,
          startTime: "08:00",
          endTime: "08:40",
          status: "CONFIRMED",
        });
        const newRules = P8_RULES.map((rule) => ({ ...rule, opensAt: "09:00", closesAt: "17:00", breakStart: null, breakEnd: null }));
        expect((await putBusinessHours(cookie, newRules)).status).toBe(200);

        const stored = await db.booking.findUniqueOrThrow({ where: { id: booking.id } });
        expect(stored.status).toBe("CONFIRMED");
        expect(stored.startsAt.toISOString()).toBe(at(WEDNESDAY_DEC_9, "08:00"));
        expect((await listBookings(cookie, WEDNESDAY_DEC_9)).body.bookings?.map((item) => item.id)).toEqual([booking.id]);

        const times = slotTimes(await getSlots(p8.slug, p8.simpleWashId, WEDNESDAY_DEC_9));
        expect(times[0]).toBe("09:00");
        expect(times).toContain("12:20"); // no break any more
        expect(times[times.length - 1]).toBe("16:20");
      });

      it("closes a weekday left out of the week without touching its bookings", async () => {
        const booking = await insertBooking(p8, {
          bayId: p8.bayIds[0],
          serviceId: p8.simpleWashId,
          date: WEDNESDAY_DEC_9,
          startTime: "09:00",
          endTime: "09:40",
        });
        expect((await putBusinessHours(cookie, P8_RULES.filter((rule) => rule.weekday !== 3))).status).toBe(200);
        const day = (await getDays(p8.slug, p8.simpleWashId)).body.days?.find((item) => item.date === WEDNESDAY_DEC_9);
        expect(day?.status).toBe("closed");
        expect((await db.booking.findUniqueOrThrow({ where: { id: booking.id } })).status).toBe("CONFIRMED");
      });
    });

    describe("US07.8 the owner sees past days and days beyond the booking window", () => {
      it.each([
        ["a past day", "2026-11-23"],
        ["a day beyond the 14-day window", "2026-12-28"],
      ])("lists the bookings of %s", async (_label, date) => {
        const booking = await insertBooking(p8, {
          bayId: p8.bayIds[0],
          serviceId: p8.simpleWashId,
          date,
          startTime: "09:00",
          endTime: "09:40",
          status: "READY",
        });
        const response = await listBookings(cookie, date);
        expect(response.status).toBe(200);
        expect(response.body.bookings?.map((item) => item.id)).toEqual([booking.id]);
      });

      it("returns an empty list for a day without bookings (US07.7)", async () => {
        const response = await listBookings(cookie, "2026-11-24");
        expect(response.status).toBe(200);
        expect(response.body.bookings).toEqual([]);
        expect(response.body.pendingCount).toBe(0);
      });
    });
  });
});
