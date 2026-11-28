/**
 * Integration tests of the owner API: auth, CarWash isolation, booking state machine
 * (US07.3-5, US08), bay deactivation (US02.4/US02.5) and TimeOff with affected bookings
 * (US03.5/US03.6). Route handlers are called directly against the "reservajato_test" database.
 * Contract: docs/api.md. Setup: tests/README.md. A skipped run is NOT an approval.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  createP8CarWash,
  insertBooking,
  type ExistingBookingOptions,
  type P8CarWash,
} from "./helpers/p8CarWash";
import {
  OWNER_PASSWORD,
  createOwner,
  createTimeOff,
  deleteTimeOff,
  listBays,
  listBookings,
  listTimeOff,
  login,
  loginAs,
  logout,
  me,
  patchBay,
  transition,
  type BookingAction,
} from "./helpers/ownerApi";
import { at, freezeNow, getSlots, restoreClock, slotTimes } from "./helpers/publicApi";
import { countOverlappingActiveBookings, db, isTestDatabaseConfigured, resetDatabase } from "./helpers/testDatabase";

const TUESDAY_DEC_1 = "2026-12-01"; // default "today"
const WEDNESDAY_DEC_9 = "2026-12-09";
const OWNER_A_EMAIL = "owner-a@example.com";
const OWNER_B_EMAIL = "owner-b@example.com";
const WRONG_CREDENTIALS_MESSAGE = "E-mail ou senha incorretos.";


type BookingStatus = "PENDING" | "CONFIRMED" | "READY" | "CANCELLED";

describe.skipIf(!isTestDatabaseConfigured())("owner API (reservajato_test database)", () => {
  let carWashA: P8CarWash;
  let carWashB: P8CarWash;
  let cookieA: string;

  async function bookingOn(fixture: P8CarWash, overrides: Partial<ExistingBookingOptions> & { status?: BookingStatus } = {}) {
    return insertBooking(fixture, {
      bayId: fixture.bayIds[0],
      serviceId: fixture.simpleWashId,
      date: WEDNESDAY_DEC_9,
      startTime: "09:00",
      endTime: "09:40",
      status: "PENDING",
      ...overrides,
    });
  }

  async function statusOf(id: string) {
    return (await db.booking.findUniqueOrThrow({ where: { id } })).status;
  }

  beforeEach(async () => {
    await resetDatabase();
    freezeNow(TUESDAY_DEC_1, "09:00");
    carWashA = await createP8CarWash({ slug: "owner-a-test" });
    carWashB = await createP8CarWash({ slug: "owner-b-test" });
    await createOwner(carWashA, OWNER_A_EMAIL);
    await createOwner(carWashB, OWNER_B_EMAIL);
    cookieA = await loginAs(OWNER_A_EMAIL);
  });

  afterEach(() => {
    restoreClock();
  });

  describe("US01.4 / US01.5 authentication", () => {
    it("logs in with the right password, sets an HttpOnly session cookie and returns the own CarWash", async () => {
      const response = await login(OWNER_A_EMAIL, OWNER_PASSWORD);
      expect(response.status).toBe(200);
      expect(response.setCookie).toMatch(/^session=[^;]+;/);
      expect(response.setCookie).toMatch(/HttpOnly/i);
      expect(response.body.carWash?.slug).toBe(carWashA.slug);
      expect(JSON.stringify(response.body)).not.toMatch(/passwordHash|scrypt/);
    });

    it("returns the same generic 401 for a wrong password and for an unknown e-mail", async () => {
      const wrongPassword = await login(OWNER_A_EMAIL, "wrong-password");
      const unknownEmail = await login("nobody@example.com", OWNER_PASSWORD);
      for (const response of [wrongPassword, unknownEmail]) {
        expect(response.status).toBe(401);
        expect(response.body.error?.code).toBe("UNAUTHENTICATED");
        expect(response.body.error?.message).toBe(WRONG_CREDENTIALS_MESSAGE);
        expect(response.body.error?.fields).toBeUndefined();
        expect(response.setCookie).toBeNull();
      }
    });

    it("accepts the e-mail in a different case", async () => {
      const response = await login(OWNER_A_EMAIL.toUpperCase(), OWNER_PASSWORD);
      expect(response.status).toBe(200);
    });

    it("returns the logged-in owner on GET /api/auth/me", async () => {
      const response = await me(cookieA);
      expect(response.status).toBe(200);
      expect(response.body.owner?.email).toBe(OWNER_A_EMAIL);
      expect(response.body.carWash?.slug).toBe(carWashA.slug);
    });

    it.each([
      ["no cookie", null],
      ["a forged session token", "session=forged-token"],
      ["an empty session cookie", "session="],
      ["another cookie only", "theme=dark"],
    ])("rejects every owner route with 401 UNAUTHENTICATED when sending %s", async (_label, cookie) => {
      const booking = await bookingOn(carWashA);
      const responses = await Promise.all([
        me(cookie),
        listBookings(cookie, WEDNESDAY_DEC_9),
        transition(cookie, booking.id, "confirm"),
        transition(cookie, booking.id, "cancel"),
        listBays(cookie),
        patchBay(cookie, carWashA.bayIds[0], { active: false }),
        createTimeOff(cookie, { date: WEDNESDAY_DEC_9 }),
        listTimeOff(cookie),
      ]);
      for (const response of responses) {
        expect(response.status).toBe(401);
        expect(response.body.error?.code).toBe("UNAUTHENTICATED");
      }
      expect(await statusOf(booking.id)).toBe("PENDING");
      expect(await db.timeOff.count()).toBe(0);
    });

    it("invalidates the session on logout", async () => {
      const response = await logout(cookieA);
      expect(response.status).toBe(204);
      expect(response.setCookie).toMatch(/Max-Age=0/);
      expect((await me(cookieA)).status).toBe(401);
    });

    it("rejects an expired session (31 days later)", async () => {
      freezeNow("2027-01-01", "09:00");
      expect((await me(cookieA)).status).toBe(401);
    });
  });

  describe("US01.5 / US07.6 isolation between two CarWashes", () => {
    it.each<BookingAction>(["confirm", "ready", "cancel"])(
      "returns 404 NOT_FOUND when owner A tries to %s a booking of CarWash B, leaving it unchanged",
      async (action) => {
        const foreign = await bookingOn(carWashB, { status: action === "ready" ? "CONFIRMED" : "PENDING" });
        const before = await statusOf(foreign.id);
        const response = await transition(cookieA, foreign.id, action);
        expect(response.status).toBe(404);
        expect(response.body.error?.code).toBe("NOT_FOUND");
        expect(await statusOf(foreign.id)).toBe(before);
      },
    );

    it("lists only the own bookings in the day agenda", async () => {
      const own = await bookingOn(carWashA);
      await bookingOn(carWashB);
      const response = await listBookings(cookieA, WEDNESDAY_DEC_9);
      expect(response.status).toBe(200);
      expect(response.body.bookings?.map((booking) => booking.id)).toEqual([own.id]);
    });

    it("returns 404 when owner A patches a bay of CarWash B", async () => {
      const response = await patchBay(cookieA, carWashB.bayIds[0], { name: "Hijacked" });
      expect(response.status).toBe(404);
      expect((await db.bay.findUniqueOrThrow({ where: { id: carWashB.bayIds[0] } })).name).toBe("Box 1");
    });

    it("returns 404 when owner A deletes a TimeOff of CarWash B", async () => {
      const foreign = await db.timeOff.create({
        data: { carWashId: carWashB.carWashId, startsAt: new Date(at(WEDNESDAY_DEC_9, "14:00")), endsAt: new Date(at(WEDNESDAY_DEC_9, "16:00")) },
      });
      const response = await deleteTimeOff(cookieA, foreign.id);
      expect(response.status).toBe(404);
      expect(await db.timeOff.count({ where: { id: foreign.id } })).toBe(1);
    });

    it("lists only the own bays and TimeOffs", async () => {
      await db.timeOff.create({
        data: { carWashId: carWashB.carWashId, startsAt: new Date(at(WEDNESDAY_DEC_9, "14:00")), endsAt: new Date(at(WEDNESDAY_DEC_9, "16:00")) },
      });
      expect((await listBays(cookieA)).body.bays?.map((bay) => bay.id)).toEqual(carWashA.bayIds);
      expect((await listTimeOff(cookieA)).body.timeOffs).toEqual([]);
    });
  });

  describe("US07.1 / US07.2 / US08.4 day agenda", () => {
    it("lists the day in start order with pendingCount, including cancelled bookings", async () => {
      const late = await bookingOn(carWashA, { startTime: "10:00", endTime: "10:40", status: "CONFIRMED" });
      const early = await bookingOn(carWashA, { startTime: "08:00", endTime: "08:40", status: "PENDING" });
      const cancelled = await bookingOn(carWashA, { startTime: "09:00", endTime: "09:40", status: "CANCELLED" });
      const pendingOnBox2 = await bookingOn(carWashA, { bayId: carWashA.bayIds[1], status: "PENDING" });

      const response = await listBookings(cookieA, WEDNESDAY_DEC_9);
      expect(response.status).toBe(200);
      expect(response.body.date).toBe(WEDNESDAY_DEC_9);
      expect(response.body.pendingCount).toBe(2);
      const ids = response.body.bookings!.map((booking) => booking.id);
      expect(ids[0]).toBe(early.id);
      expect(ids[ids.length - 1]).toBe(late.id);
      expect(ids).toEqual(expect.arrayContaining([cancelled.id, pendingOnBox2.id]));
      const first = response.body.bookings![0];
      expect(first).toMatchObject({ localTime: "08:00", localEndTime: "08:40", bay: { name: "Box 1" }, service: { name: "Simple wash" } });
    });

    it("rejects a malformed date with 400", async () => {
      const response = await listBookings(cookieA, "09-12-2026");
      expect(response.status).toBe(400);
      expect(response.body.error?.code).toBe("VALIDATION_ERROR");
    });
  });

  describe("US07.3-5 / US08.1 / US08.3 booking state machine", () => {
    it("US07.3 confirms a PENDING booking", async () => {
      const booking = await bookingOn(carWashA, { status: "PENDING" });
      const response = await transition(cookieA, booking.id, "confirm");
      expect(response.status).toBe(200);
      expect(response.body.booking?.status).toBe("CONFIRMED");
      const stored = await db.booking.findUniqueOrThrow({ where: { id: booking.id } });
      expect(stored.status).toBe("CONFIRMED");
      expect(stored.confirmedAt).not.toBeNull();
    });

    it("US07.4 marks a CONFIRMED booking as READY and records when", async () => {
      const booking = await bookingOn(carWashA, { status: "CONFIRMED" });
      freezeNow(WEDNESDAY_DEC_9, "09:35");
      const response = await transition(cookieA, booking.id, "ready");
      expect(response.status).toBe(200);
      expect(response.body.booking?.status).toBe("READY");
      const stored = await db.booking.findUniqueOrThrow({ where: { id: booking.id } });
      expect(stored.readyAt?.toISOString()).toBe(at(WEDNESDAY_DEC_9, "09:35"));
    });

    it.each<[BookingStatus, BookingAction]>([
      ["PENDING", "ready"],
      ["CANCELLED", "ready"],
      ["CANCELLED", "confirm"],
      ["CANCELLED", "cancel"],
      ["READY", "confirm"],
      ["READY", "cancel"],
      ["READY", "ready"],
      ["CONFIRMED", "confirm"],
    ])("US07.4 / US07.5 / US08.3 rejects %s -> %s with 409 INVALID_TRANSITION and keeps the status", async (from, action) => {
      const booking = await bookingOn(carWashA, { status: from });
      const response = await transition(cookieA, booking.id, action);
      expect(response.status).toBe(409);
      expect(response.body.error?.code).toBe("INVALID_TRANSITION");
      expect(await statusOf(booking.id)).toBe(from);
    });

    it.each<BookingStatus>(["PENDING", "CONFIRMED"])("US08.1 cancels a %s booking", async (from) => {
      const booking = await bookingOn(carWashA, { status: from });
      const response = await transition(cookieA, booking.id, "cancel");
      expect(response.status).toBe(200);
      expect(response.body.booking?.status).toBe("CANCELLED");
      expect(response.body.booking?.cancelReason).toBeNull();
      expect((await db.booking.findUniqueOrThrow({ where: { id: booking.id } })).cancelledAt).not.toBeNull();
    });

    it("US08.5 stores the optional cancel reason and the cancellation time", async () => {
      const booking = await bookingOn(carWashA, { status: "CONFIRMED" });
      freezeNow(TUESDAY_DEC_1, "15:00");
      const response = await transition(cookieA, booking.id, "cancel", { reason: "Customer gave up" });
      expect(response.status).toBe(200);
      expect(response.body.booking?.cancelReason).toBe("Customer gave up");
      const stored = await db.booking.findUniqueOrThrow({ where: { id: booking.id } });
      expect(stored.cancelledAt?.toISOString()).toBe(at(TUESDAY_DEC_1, "15:00"));
    });

    it("returns 404 for an unknown booking id", async () => {
      const response = await transition(cookieA, "does-not-exist", "confirm");
      expect(response.status).toBe(404);
      expect(response.body.error?.code).toBe("NOT_FOUND");
    });

    it.each([2, 10])("lets exactly one of %i simultaneous confirms win", async (count) => {
      const booking = await bookingOn(carWashA, { status: "PENDING" });
      const responses = await Promise.all(
        Array.from({ length: count }, () => transition(cookieA, booking.id, "confirm")),
      );
      const sorted = responses.map((response) => response.status).sort((a, b) => a - b);
      expect(sorted).toEqual([200, ...Array(count - 1).fill(409)]);
      expect(await statusOf(booking.id)).toBe("CONFIRMED");
    });

    it("lets exactly one of simultaneous ready and cancel on a CONFIRMED booking win", async () => {
      const booking = await bookingOn(carWashA, { status: "CONFIRMED" });
      const [ready, cancel] = await Promise.all([
        transition(cookieA, booking.id, "ready"),
        transition(cookieA, booking.id, "cancel"),
      ]);
      expect([ready.status, cancel.status].sort()).toEqual([200, 409]);
      const final = await statusOf(booking.id);
      expect(final).toBe(ready.status === 200 ? "READY" : "CANCELLED");
    });
  });

  describe("US08.2 cancelling through the owner API frees the slot immediately", () => {
    it("offers 09:00 again on the public slots right after the owner cancels", async () => {
      const single = await createP8CarWash({ slug: "single-owner-test", bayCount: 1 });
      await createOwner(single, "single@example.com");
      const cookie = await loginAs("single@example.com");
      const booking = await bookingOn(single, { status: "CONFIRMED" });
      expect(slotTimes(await getSlots(single.slug, single.simpleWashId, WEDNESDAY_DEC_9))).not.toContain("09:00");

      expect((await transition(cookie, booking.id, "cancel")).status).toBe(200);

      expect(slotTimes(await getSlots(single.slug, single.simpleWashId, WEDNESDAY_DEC_9))).toContain("09:00");
    });
  });

  describe("US02.4 / US02.5 bay deactivation", () => {
    it("blocks deactivating a bay with a future active booking and lists it (409 BAY_HAS_BOOKINGS)", async () => {
      const future = await bookingOn(carWashA, { status: "PENDING" });
      const response = await patchBay(cookieA, carWashA.bayIds[0], { active: false });
      expect(response.status).toBe(409);
      expect(response.body.error?.code).toBe("BAY_HAS_BOOKINGS");
      expect(response.body.error?.bookings?.map((booking) => booking.id)).toEqual([future.id]);
      expect(response.body.error?.bookings?.[0]).toMatchObject({ localDate: WEDNESDAY_DEC_9, localTime: "09:00" });
      expect((await db.bay.findUniqueOrThrow({ where: { id: carWashA.bayIds[0] } })).active).toBe(true);
    });

    it.each<BookingStatus>(["CONFIRMED", "READY"])("also counts a future %s booking", async (status) => {
      await bookingOn(carWashA, { status });
      const response = await patchBay(cookieA, carWashA.bayIds[0], { active: false });
      expect(response.status).toBe(409);
      expect(response.body.error?.code).toBe("BAY_HAS_BOOKINGS");
    });

    it("allows deactivating once the future booking is cancelled", async () => {
      const future = await bookingOn(carWashA, { status: "PENDING" });
      expect((await transition(cookieA, future.id, "cancel")).status).toBe(200);
      const response = await patchBay(cookieA, carWashA.bayIds[0], { active: false });
      expect(response.status).toBe(200);
      expect(response.body.bay?.active).toBe(false);
    });

    it("allows deactivating a bay whose bookings are all in the past", async () => {
      await bookingOn(carWashA, { status: "CONFIRMED" });
      freezeNow("2026-12-10", "08:00");
      const response = await patchBay(cookieA, carWashA.bayIds[0], { active: false });
      expect(response.status).toBe(200);
    });

    it("blocks deactivating the last active bay (409 LAST_ACTIVE_BAY)", async () => {
      expect((await patchBay(cookieA, carWashA.bayIds[1], { active: false })).status).toBe(200);
      const response = await patchBay(cookieA, carWashA.bayIds[0], { active: false });
      expect(response.status).toBe(409);
      expect(response.body.error?.code).toBe("LAST_ACTIVE_BAY");
      expect((await db.bay.findUniqueOrThrow({ where: { id: carWashA.bayIds[0] } })).active).toBe(true);
    });

    it("blocks deactivating the last active bay that also has a future booking (either 409 code)", async () => {
      // The order of the two checks is not part of the contract: only "409 and nothing changes" is.
      expect((await patchBay(cookieA, carWashA.bayIds[1], { active: false })).status).toBe(200);
      await bookingOn(carWashA, { bayId: carWashA.bayIds[0], status: "PENDING" });
      const response = await patchBay(cookieA, carWashA.bayIds[0], { active: false });
      expect(response.status).toBe(409);
      expect(["BAY_HAS_BOOKINGS", "LAST_ACTIVE_BAY"]).toContain(response.body.error?.code);
      expect((await db.bay.findUniqueOrThrow({ where: { id: carWashA.bayIds[0] } })).active).toBe(true);
    });

    it("stops offering slots on a deactivated bay", async () => {
      await bookingOn(carWashA, { bayId: carWashA.bayIds[0], status: "PENDING" });
      expect((await patchBay(cookieA, carWashA.bayIds[1], { active: false })).status).toBe(200);
      expect(slotTimes(await getSlots(carWashA.slug, carWashA.simpleWashId, WEDNESDAY_DEC_9))).not.toContain("09:00");
    });
  });

  describe("US03.5 / US03.6 TimeOff lists affected bookings without cancelling them", () => {
    it("returns the overlapping active bookings, cancels none and blocks the period immediately", async () => {
      const inside = await bookingOn(carWashA, { startTime: "14:00", endTime: "14:40", status: "PENDING" });
      const crossing = await bookingOn(carWashA, { bayId: carWashA.bayIds[1], startTime: "13:40", endTime: "14:20", status: "CONFIRMED" });
      await bookingOn(carWashA, { startTime: "15:00", endTime: "15:40", status: "CANCELLED" });
      const touching = await bookingOn(carWashA, { startTime: "13:20", endTime: "14:00", status: "PENDING" });

      const response = await createTimeOff(cookieA, {
        startsAt: at(WEDNESDAY_DEC_9, "14:00"),
        endsAt: at(WEDNESDAY_DEC_9, "16:00"),
        reason: "Maintenance",
      });

      expect(response.status).toBe(201);
      expect(response.body.timeOff?.allDay).toBe(false);
      expect(response.body.affectedBookings?.map((booking) => booking.id).sort()).toEqual([inside.id, crossing.id].sort());
      expect(await statusOf(inside.id)).toBe("PENDING");
      expect(await statusOf(crossing.id)).toBe("CONFIRMED");
      expect(await statusOf(touching.id)).toBe("PENDING");

      const times = slotTimes(await getSlots(carWashA.slug, carWashA.simpleWashId, WEDNESDAY_DEC_9));
      for (const blocked of ["13:40", "14:00", "15:00", "15:40"]) expect(times).not.toContain(blocked);
      expect(times).toContain("16:00");
    });

    it("creates a full-day TimeOff from a date and lists every active booking of that day", async () => {
      const morning = await bookingOn(carWashA, { startTime: "08:00", endTime: "08:40" });
      const evening = await bookingOn(carWashA, { startTime: "17:20", endTime: "18:00", status: "CONFIRMED" });
      const response = await createTimeOff(cookieA, { date: WEDNESDAY_DEC_9, reason: "Holiday" });
      expect(response.status).toBe(201);
      expect(response.body.timeOff?.allDay).toBe(true);
      expect(response.body.timeOff?.startsAt).toBe(at(WEDNESDAY_DEC_9, "00:00"));
      expect(response.body.affectedBookings?.map((booking) => booking.id).sort()).toEqual([morning.id, evening.id].sort());
      expect(await statusOf(morning.id)).toBe("PENDING");
      expect((await getSlots(carWashA.slug, carWashA.simpleWashId, WEDNESDAY_DEC_9)).body.slots).toEqual([]);
    });

    it("US03.6 offers the slots again after the TimeOff is removed", async () => {
      const created = await createTimeOff(cookieA, { date: WEDNESDAY_DEC_9 });
      expect((await getSlots(carWashA.slug, carWashA.simpleWashId, WEDNESDAY_DEC_9)).body.slots).toEqual([]);
      const removed = await deleteTimeOff(cookieA, created.body.timeOff!.id);
      expect(removed.status).toBe(204);
      expect(slotTimes(await getSlots(carWashA.slug, carWashA.simpleWashId, WEDNESDAY_DEC_9))).toContain("08:00");
    });

    it("rejects a TimeOff whose end is not after its start", async () => {
      const response = await createTimeOff(cookieA, {
        startsAt: at(WEDNESDAY_DEC_9, "16:00"),
        endsAt: at(WEDNESDAY_DEC_9, "14:00"),
      });
      expect(response.status).toBe(400);
      expect(response.body.error?.code).toBe("VALIDATION_ERROR");
      expect(await db.timeOff.count()).toBe(0);
    });

    it("keeps the no-overlap guarantee after all owner operations", async () => {
      await bookingOn(carWashA);
      await createTimeOff(cookieA, { date: WEDNESDAY_DEC_9 });
      expect(await countOverlappingActiveBookings()).toBe(0);
    });
  });
});
