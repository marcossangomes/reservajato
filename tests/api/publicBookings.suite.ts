/**
 * Integration tests of the public booking API (US06 and US08.2), calling the Next.js
 * route handlers directly against the dedicated "reservajato_test" Postgres database.
 * Contract: docs/api.md. Setup: tests/README.md.
 *
 * Loaded by tests/api/integration.test.ts (one file, so suites never truncate the database
 * concurrently). Skipped when DATABASE_URL does not point to reservajato_test; a skipped run is NOT an approval.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { addDays, weekdayOf } from "../helpers/time";
import {
  POLISHING,
  SIMPLE_WASH,
  P8_OWNER_WHATSAPP,
  createP8CarWash,
  fillDayExceptLastSlot,
  fillWholeDay,
  insertBooking,
  type P8CarWash,
} from "./helpers/p8CarWash";
import {
  MARIA,
  at,
  bookingBody,
  freezeNow,
  getCarWash,
  getDays,
  getSlots,
  postBooking,
  restoreClock,
  slotTimes,
  type ApiResponse,
} from "./helpers/publicApi";
import {
  countOverlappingActiveBookings,
  db,
  isTestDatabaseConfigured,
  resetDatabase,
} from "./helpers/testDatabase";

const TUESDAY_DEC_1 = "2026-12-01"; // default "today"
const MONDAY_DEC_7 = "2026-12-07";
const WEDNESDAY_DEC_9 = "2026-12-09";
const SUNDAY_DEC_13 = "2026-12-13";

const SLOT_TAKEN_MESSAGE = "Esse horário acabou de ser reservado. Escolha outro.";


/** Distinct WhatsApp numbers for concurrent customers. */
function customerNumber(index: number) {
  return { name: `Customer ${index}`, whatsapp: `119888800${String(index).padStart(2, "0")}` };
}

function statuses(responses: ApiResponse<unknown>[]): number[] {
  return responses.map((response) => response.status).sort((a, b) => a - b);
}

async function expectNothingCreated() {
  expect(await db.booking.count()).toBe(0);
  expect(await db.customer.count()).toBe(0);
}

function expectError(response: ApiResponse<unknown>, status: number, code: string) {
  expect(response.status).toBe(status);
  expect(response.body.error?.code).toBe(code);
  expect(typeof response.body.error?.message).toBe("string");
  expect(response.body.error?.message.length).toBeGreaterThan(0);
}

describe.skipIf(!isTestDatabaseConfigured())("public booking API (reservajato_test database)", () => {
  let p8: P8CarWash;

  beforeEach(async () => {
    await resetDatabase();
    freezeNow(TUESDAY_DEC_1, "09:00");
  });

  afterEach(() => {
    restoreClock();
  });

  it("uses the expected weekdays for the reference dates", () => {
    expect(weekdayOf(TUESDAY_DEC_1)).toBe(2);
    expect(weekdayOf(MONDAY_DEC_7)).toBe(1);
    expect(weekdayOf(WEDNESDAY_DEC_9)).toBe(3);
    expect(weekdayOf(SUNDAY_DEC_13)).toBe(0);
  });

  describe("US06.1 booking is created as PENDING with a summary", () => {
    beforeEach(async () => {
      p8 = await createP8CarWash();
    });

    it("creates a PENDING simple wash on Box 1 on 2026-12-09 09:00 ending at 09:40", async () => {
      const response = await postBooking(p8.slug, bookingBody(p8.simpleWashId, at(WEDNESDAY_DEC_9, "09:00")));

      expect(response.status).toBe(201);
      expect(response.body.booking).toMatchObject({
        status: "PENDING",
        startsAt: "2026-12-09T12:00:00.000Z",
        endsAt: "2026-12-09T12:40:00.000Z",
        localDate: WEDNESDAY_DEC_9,
        localTime: "09:00",
        bayName: "Box 1",
        service: { ...SIMPLE_WASH },
      });
      expect(typeof response.body.booking?.id).toBe("string");
    });

    it("stores the booking with the customer, the first bay and the service duration and price", async () => {
      const response = await postBooking(p8.slug, bookingBody(p8.simpleWashId, at(WEDNESDAY_DEC_9, "09:00")));
      const stored = await db.booking.findUniqueOrThrow({
        where: { id: response.body.booking!.id },
        include: { customer: true },
      });

      expect(stored.status).toBe("PENDING");
      expect(stored.bayId).toBe(p8.bayIds[0]);
      expect(stored.carWashId).toBe(p8.carWashId);
      expect(stored.serviceId).toBe(p8.simpleWashId);
      expect(stored.startsAt.toISOString()).toBe("2026-12-09T12:00:00.000Z");
      expect(stored.endsAt.toISOString()).toBe("2026-12-09T12:40:00.000Z");
      expect(stored.durationMinutes).toBe(SIMPLE_WASH.durationMinutes);
      expect(stored.priceCents).toBe(SIMPLE_WASH.priceCents);
      expect(stored.customer).toMatchObject({ name: MARIA.name, whatsapp: MARIA.whatsapp, carWashId: p8.carWashId });
    });

    it("uses the first free bay (Box 2) when Box 1 is already taken at that time", async () => {
      await insertBooking(p8, {
        bayId: p8.bayIds[0],
        serviceId: p8.simpleWashId,
        date: WEDNESDAY_DEC_9,
        startTime: "09:00",
        endTime: "09:40",
      });
      const response = await postBooking(p8.slug, bookingBody(p8.simpleWashId, at(WEDNESDAY_DEC_9, "09:00")));
      expect(response.status).toBe(201);
      expect(response.body.booking?.bayName).toBe("Box 2");
    });

    it("exposes the owner WhatsApp for the link on the confirmation screen", async () => {
      const response = await getCarWash(p8.slug);
      expect(response.status).toBe(200);
      expect(response.body.carWash.ownerWhatsapp).toBe(P8_OWNER_WHATSAPP);
    });
  });

  describe("US06.2 customer data validation", () => {
    beforeEach(async () => {
      p8 = await createP8CarWash();
    });

    it.each([
      ["the name is missing", { whatsapp: MARIA.whatsapp }, "name"],
      ["the name is blank", { name: "   ", whatsapp: MARIA.whatsapp }, "name"],
      ["the WhatsApp is missing", { name: MARIA.name }, "whatsapp"],
      ["the WhatsApp is blank", { name: MARIA.name, whatsapp: "" }, "whatsapp"],
      ["the WhatsApp has 9 digits", { name: MARIA.name, whatsapp: "119888877" }, "whatsapp"],
      ["the WhatsApp has 12 digits", { name: MARIA.name, whatsapp: "119888877771" }, "whatsapp"],
      ["the WhatsApp has letters", { name: MARIA.name, whatsapp: "11abcdefghi" }, "whatsapp"],
    ])("rejects with 400 and a %s field error, creating nothing", async (_label, customer, field) => {
      const response = await postBooking(
        p8.slug,
        bookingBody(p8.simpleWashId, at(WEDNESDAY_DEC_9, "09:00"), { customer }),
      );
      expectError(response, 400, "VALIDATION_ERROR");
      expect(typeof response.body.error?.fields?.[field]).toBe("string");
      await expectNothingCreated();
    });

    it("rejects a body without customer data with 400", async () => {
      const response = await postBooking(
        p8.slug,
        bookingBody(p8.simpleWashId, at(WEDNESDAY_DEC_9, "09:00"), { customer: undefined }),
      );
      expectError(response, 400, "VALIDATION_ERROR");
      await expectNothingCreated();
    });

    it("accepts a booking without plate and car model", async () => {
      const response = await postBooking(p8.slug, bookingBody(p8.simpleWashId, at(WEDNESDAY_DEC_9, "09:00")));
      expect(response.status).toBe(201);
      const stored = await db.booking.findUniqueOrThrow({ where: { id: response.body.booking!.id } });
      expect(stored.plate).toBeNull();
      expect(stored.carModel).toBeNull();
    });

    it.each([
      ["ABC-1234", "ABC1234"],
      ["ABC1234", "ABC1234"],
      ["abc-1234", "ABC1234"],
      ["ABC1D23", "ABC1D23"],
      ["abc1d23", "ABC1D23"],
    ])('accepts plate "%s" and stores it normalized as %s', async (plate, normalized) => {
      const response = await postBooking(
        p8.slug,
        bookingBody(p8.simpleWashId, at(WEDNESDAY_DEC_9, "09:00"), { plate, carModel: "Onix" }),
      );
      expect(response.status).toBe(201);
      const stored = await db.booking.findUniqueOrThrow({ where: { id: response.body.booking!.id } });
      expect(stored.plate).toBe(normalized);
      expect(stored.carModel).toBe("Onix");
    });

    it.each(["AB-12345", "ABCD123", "1234ABC", "ABC12D3"])(
      'rejects invalid plate "%s" with a plate field error, creating nothing',
      async (plate) => {
        const response = await postBooking(
          p8.slug,
          bookingBody(p8.simpleWashId, at(WEDNESDAY_DEC_9, "09:00"), { plate }),
        );
        expectError(response, 400, "VALIDATION_ERROR");
        expect(typeof response.body.error?.fields?.plate).toBe("string");
        await expectNothingCreated();
      },
    );
  });

  describe("US06.3 concurrency: the database lets exactly one request win", () => {
    it.each([2, 10])(
      "creates exactly one booking out of %i simultaneous requests for the last free slot of the only bay",
      async (requestCount) => {
        p8 = await createP8CarWash({ bayCount: 1 });
        await fillDayExceptLastSlot(p8, p8.bayIds[0], WEDNESDAY_DEC_9);
        const bookingsBefore = await db.booking.count();

        const responses = await Promise.all(
          Array.from({ length: requestCount }, (_, index) =>
            postBooking(
              p8.slug,
              bookingBody(p8.simpleWashId, at(WEDNESDAY_DEC_9, "17:20"), { customer: customerNumber(index) }),
            ),
          ),
        );

        expect(statuses(responses)).toEqual([201, ...Array(requestCount - 1).fill(409)]);
        for (const loser of responses.filter((response) => response.status === 409)) {
          expect(loser.body.error?.code).toBe("SLOT_TAKEN");
          expect(loser.body.error?.message).toBe(SLOT_TAKEN_MESSAGE);
        }
        expect(await db.booking.count()).toBe(bookingsBefore + 1);
        expect(await countOverlappingActiveBookings()).toBe(0);
      },
    );

    it("no longer offers the slot after the race (updated slots for the losers)", async () => {
      p8 = await createP8CarWash({ bayCount: 1 });
      await fillDayExceptLastSlot(p8, p8.bayIds[0], WEDNESDAY_DEC_9);
      expect(slotTimes(await getSlots(p8.slug, p8.simpleWashId, WEDNESDAY_DEC_9))).toEqual(["17:20"]);

      await Promise.all(
        [0, 1].map((index) =>
          postBooking(
            p8.slug,
            bookingBody(p8.simpleWashId, at(WEDNESDAY_DEC_9, "17:20"), { customer: customerNumber(index) }),
          ),
        ),
      );

      const after = await getSlots(p8.slug, p8.simpleWashId, WEDNESDAY_DEC_9);
      expect(after.status).toBe(200);
      expect(after.body.slots).toEqual([]);
    });

    it("creates exactly one booking per bay out of 10 simultaneous requests with two bays", async () => {
      p8 = await createP8CarWash({ bayCount: 2 });

      const responses = await Promise.all(
        Array.from({ length: 10 }, (_, index) =>
          postBooking(
            p8.slug,
            bookingBody(p8.simpleWashId, at(WEDNESDAY_DEC_9, "09:00"), { customer: customerNumber(index) }),
          ),
        ),
      );

      expect(statuses(responses)).toEqual([201, 201, ...Array(8).fill(409)]);
      const bayNames = responses
        .filter((response) => response.status === 201)
        .map((response) => response.body.booking?.bayName)
        .sort();
      expect(bayNames).toEqual(["Box 1", "Box 2"]);
      expect(await countOverlappingActiveBookings()).toBe(0);
    });

    it("never overlaps on the only bay when simultaneous requests target overlapping starts (13:00 and 13:20)", async () => {
      p8 = await createP8CarWash({ bayCount: 1 });

      const responses = await Promise.all(
        Array.from({ length: 10 }, (_, index) =>
          postBooking(
            p8.slug,
            bookingBody(p8.simpleWashId, at(WEDNESDAY_DEC_9, index % 2 === 0 ? "13:00" : "13:20"), {
              customer: customerNumber(index),
            }),
          ),
        ),
      );

      expect(responses.filter((response) => response.status === 201)).toHaveLength(1);
      expect(await db.booking.count()).toBe(1);
      expect(await countOverlappingActiveBookings()).toBe(0);
    });
  });

  describe("US06.4 server-side revalidation: rejected, nothing is created", () => {
    beforeEach(async () => {
      p8 = await createP8CarWash();
    });

    it("a) rejects Sunday 2026-12-13 with 422 SLOT_UNAVAILABLE", async () => {
      const response = await postBooking(p8.slug, bookingBody(p8.simpleWashId, at(SUNDAY_DEC_13, "09:00")));
      expectError(response, 422, "SLOT_UNAVAILABLE");
      await expectNothingCreated();
    });

    it("a) rejects a day with a full-day TimeOff with 422 SLOT_UNAVAILABLE", async () => {
      await db.timeOff.create({
        data: {
          carWashId: p8.carWashId,
          startsAt: new Date(at(WEDNESDAY_DEC_9, "00:00")),
          endsAt: new Date(at(addDays(WEDNESDAY_DEC_9, 1), "00:00")),
          reason: "Holiday",
        },
      });
      const response = await postBooking(p8.slug, bookingBody(p8.simpleWashId, at(WEDNESDAY_DEC_9, "09:00")));
      expectError(response, 422, "SLOT_UNAVAILABLE");
      await expectNothingCreated();
    });

    it.each([
      ["b) 12:20 (lunch break)", "simpleWash", "12:20"],
      ["b) simple wash at 11:40 (runs into lunch)", "simpleWash", "11:40"],
      ["c) simple wash at 17:40 (past 18:00)", "simpleWash", "17:40"],
      ["c) polishing at 15:20 (past 18:00)", "polishing", "15:20"],
      ["e) 09:10 (off the 20-minute grid)", "simpleWash", "09:10"],
    ])("rejects %s with 422 SLOT_UNAVAILABLE", async (_label, service, time) => {
      const serviceId = service === "polishing" ? p8.polishingId : p8.simpleWashId;
      const response = await postBooking(p8.slug, bookingBody(serviceId, at(WEDNESDAY_DEC_9, time)));
      expectError(response, 422, "SLOT_UNAVAILABLE");
      await expectNothingCreated();
    });

    it("e) rejects a start 30 seconds off the grid with 422", async () => {
      const startsAt = new Date(new Date(at(WEDNESDAY_DEC_9, "09:00")).getTime() + 30_000).toISOString();
      const response = await postBooking(p8.slug, bookingBody(p8.simpleWashId, startsAt));
      expectError(response, 422, "SLOT_UNAVAILABLE");
      await expectNothingCreated();
    });

    it("d) rejects 09:00 when now is Monday 10:10 on the same day", async () => {
      freezeNow(MONDAY_DEC_7, "10:10");
      const response = await postBooking(p8.slug, bookingBody(p8.simpleWashId, at(MONDAY_DEC_7, "09:00")));
      expectError(response, 422, "SLOT_UNAVAILABLE");
      await expectNothingCreated();
    });

    it("d) rejects 10:00 when now is 10:07 on the same day", async () => {
      freezeNow(MONDAY_DEC_7, "10:07");
      const response = await postBooking(p8.slug, bookingBody(p8.simpleWashId, at(MONDAY_DEC_7, "10:00")));
      expectError(response, 422, "SLOT_UNAVAILABLE");
      await expectNothingCreated();
    });

    it("f) rejects a date more than 14 days ahead (today + 15) with 422", async () => {
      const response = await postBooking(
        p8.slug,
        bookingBody(p8.simpleWashId, at(addDays(TUESDAY_DEC_1, 15), "09:00")),
      );
      expectError(response, 422, "SLOT_UNAVAILABLE");
      await expectNothingCreated();
    });

    it("f) accepts the last day of the window (today + 14) as a control", async () => {
      const response = await postBooking(
        p8.slug,
        bookingBody(p8.simpleWashId, at(addDays(TUESDAY_DEC_1, 14), "09:00")),
      );
      expect(response.status).toBe(201);
    });

    it.each(["09:00", "09:20"])(
      "g) rejects %s with 409 SLOT_TAKEN when the only bay has an active booking 09:00-09:40",
      async (time) => {
        const single = await createP8CarWash({ slug: "single-bay-test", bayCount: 1 });
        await insertBooking(single, {
          bayId: single.bayIds[0],
          serviceId: single.simpleWashId,
          date: WEDNESDAY_DEC_9,
          startTime: "09:00",
          endTime: "09:40",
        });
        const bookingsBefore = await db.booking.count();
        const response = await postBooking(single.slug, bookingBody(single.simpleWashId, at(WEDNESDAY_DEC_9, time)));
        expectError(response, 409, "SLOT_TAKEN");
        expect(await db.booking.count()).toBe(bookingsBefore);
      },
    );

    it("h) rejects an inactive service with 404 NOT_FOUND", async () => {
      await db.service.update({ where: { id: p8.simpleWashId }, data: { active: false } });
      const response = await postBooking(p8.slug, bookingBody(p8.simpleWashId, at(WEDNESDAY_DEC_9, "09:00")));
      expectError(response, 404, "NOT_FOUND");
      await expectNothingCreated();
    });

    it("h) rejects a service of another CarWash with 404 NOT_FOUND", async () => {
      const other = await createP8CarWash({ slug: "other-car-wash-test" });
      const response = await postBooking(p8.slug, bookingBody(other.simpleWashId, at(WEDNESDAY_DEC_9, "09:00")));
      expectError(response, 404, "NOT_FOUND");
      await expectNothingCreated();
    });

    it("rejects a booking when the CarWash is not accepting bookings (no active bay) with 422", async () => {
      await db.bay.updateMany({ where: { carWashId: p8.carWashId }, data: { active: false } });
      expect((await getCarWash(p8.slug)).body.carWash.acceptingBookings).toBe(false);
      const response = await postBooking(p8.slug, bookingBody(p8.simpleWashId, at(WEDNESDAY_DEC_9, "09:00")));
      expectError(response, 422, "SLOT_UNAVAILABLE");
      await expectNothingCreated();
    });

    it("rejects an unknown slug with 404 NOT_FOUND", async () => {
      const response = await postBooking("xyz", bookingBody(p8.simpleWashId, at(WEDNESDAY_DEC_9, "09:00")));
      expectError(response, 404, "NOT_FOUND");
      await expectNothingCreated();
    });

    it("rejects a malformed startsAt with 400 and a startsAt field error", async () => {
      const response = await postBooking(p8.slug, bookingBody(p8.simpleWashId, "tomorrow 9am"));
      expectError(response, 400, "VALIDATION_ERROR");
      expect(typeof response.body.error?.fields?.startsAt).toBe("string");
      await expectNothingCreated();
    });
  });

  describe("US06.5 idempotency: resending does not duplicate the booking", () => {
    it("returns 201 then 200 with the same booking when the same key is sent twice (only bay)", async () => {
      p8 = await createP8CarWash({ bayCount: 1 });
      const body = bookingBody(p8.simpleWashId, at(WEDNESDAY_DEC_9, "09:00"));

      const first = await postBooking(p8.slug, body);
      const second = await postBooking(p8.slug, body);

      expect(first.status).toBe(201);
      expect(second.status).toBe(200);
      expect(second.body.booking?.id).toBe(first.body.booking?.id);
      expect(await db.booking.count()).toBe(1);
    });

    it("returns the same booking to a simultaneous double tap on the only bay (never 409 to itself)", async () => {
      p8 = await createP8CarWash({ bayCount: 1 });
      const body = bookingBody(p8.simpleWashId, at(WEDNESDAY_DEC_9, "09:00"));

      const responses = await Promise.all([postBooking(p8.slug, body), postBooking(p8.slug, body)]);

      expect(statuses(responses)).toEqual([200, 201]);
      expect(responses[0].body.booking?.id).toBe(responses[1].body.booking?.id);
      expect(await db.booking.count()).toBe(1);
    });

    it("rejects with 400 fields.idempotencyKey a key already used at another CarWash", async () => {
      p8 = await createP8CarWash();
      const other = await createP8CarWash({ slug: "other-car-wash-test" });
      const body = bookingBody(p8.simpleWashId, at(WEDNESDAY_DEC_9, "09:00"));
      expect((await postBooking(p8.slug, body)).status).toBe(201);

      const response = await postBooking(other.slug, { ...body, serviceId: other.simpleWashId });
      expectError(response, 400, "VALIDATION_ERROR");
      expect(typeof response.body.error?.fields?.idempotencyKey).toBe("string");
      expect(await db.booking.count({ where: { carWashId: other.carWashId } })).toBe(0);
    });

    it("creates a single booking out of 5 simultaneous resends with two bays", async () => {
      p8 = await createP8CarWash({ bayCount: 2 });
      const body = bookingBody(p8.simpleWashId, at(WEDNESDAY_DEC_9, "09:00"));

      const responses = await Promise.all(Array.from({ length: 5 }, () => postBooking(p8.slug, body)));

      expect(statuses(responses)).toEqual([200, 200, 200, 200, 201]);
      expect(new Set(responses.map((response) => response.body.booking?.id)).size).toBe(1);
      expect(await db.booking.count()).toBe(1);
    });
  });

  describe("US06.6 returning customer is reused, not duplicated", () => {
    // SEC-04 (docs/api.md): the public form never rewrites Customer.name; each booking keeps its
    // own name snapshot, so the customer row keeps the first name and is still not duplicated.
    it("reuses the customer with the same WhatsApp in the same CarWash and snapshots the name per booking", async () => {
      p8 = await createP8CarWash();
      const first = await postBooking(p8.slug, bookingBody(p8.simpleWashId, at(WEDNESDAY_DEC_9, "09:00")));
      const second = await postBooking(
        p8.slug,
        bookingBody(p8.simpleWashId, at(WEDNESDAY_DEC_9, "10:00"), {
          customer: { name: "Maria Silva", whatsapp: MARIA.whatsapp },
        }),
      );
      expect(first.status).toBe(201);
      expect(second.status).toBe(201);

      const customers = await db.customer.findMany({ where: { carWashId: p8.carWashId } });
      expect(customers).toHaveLength(1);
      expect(customers[0].name).toBe("Maria");
      const bookings = await db.booking.findMany({ where: { carWashId: p8.carWashId }, orderBy: { startsAt: "asc" } });
      expect(bookings.map((booking) => booking.customerId)).toEqual([customers[0].id, customers[0].id]);
      expect(bookings.map((booking) => booking.customerName)).toEqual(["Maria", "Maria Silva"]);
      expect(bookings.map((booking) => booking.customerWhatsapp)).toEqual([MARIA.whatsapp, MARIA.whatsapp]);
    });

    it("keeps customers separate between two CarWashes with the same WhatsApp", async () => {
      p8 = await createP8CarWash();
      const other = await createP8CarWash({ slug: "other-car-wash-test" });
      await postBooking(p8.slug, bookingBody(p8.simpleWashId, at(WEDNESDAY_DEC_9, "09:00")));
      await postBooking(other.slug, bookingBody(other.simpleWashId, at(WEDNESDAY_DEC_9, "09:00")));

      expect(await db.customer.count({ where: { carWashId: p8.carWashId } })).toBe(1);
      expect(await db.customer.count({ where: { carWashId: other.carWashId } })).toBe(1);
    });
  });

  describe("US08.2 cancelling frees the slot immediately", () => {
    // TODO: switch the direct status update to POST /api/owner/bookings/{id}/cancel once the
    // owner API and session helpers exist.
    async function cancelDirectly(bookingId: string) {
      await db.booking.update({ where: { id: bookingId }, data: { status: "CANCELLED", cancelledAt: new Date() } });
    }

    it("offers 09:00 again right after cancelling and accepts a new booking on the same bay", async () => {
      p8 = await createP8CarWash({ bayCount: 1 });
      const first = await postBooking(p8.slug, bookingBody(p8.simpleWashId, at(WEDNESDAY_DEC_9, "09:00")));
      expect(first.status).toBe(201);
      expect(slotTimes(await getSlots(p8.slug, p8.simpleWashId, WEDNESDAY_DEC_9))).not.toContain("09:00");

      await cancelDirectly(first.body.booking!.id);

      const slotsAfter = await getSlots(p8.slug, p8.simpleWashId, WEDNESDAY_DEC_9);
      expect(slotTimes(slotsAfter)).toContain("09:00");
      expect(slotsAfter.body.slots?.find((slot) => slot.localTime === "09:00")?.startsAt).toBe(
        "2026-12-09T12:00:00.000Z",
      );

      const second = await postBooking(
        p8.slug,
        bookingBody(p8.simpleWashId, at(WEDNESDAY_DEC_9, "09:00"), { customer: customerNumber(1) }),
      );
      expect(second.status).toBe(201);
      expect(second.body.booking?.bayName).toBe("Box 1");

      const atNine = await db.booking.findMany({
        where: { bayId: p8.bayIds[0], startsAt: new Date("2026-12-09T12:00:00.000Z") },
      });
      expect(atNine.map((booking) => booking.status).sort()).toEqual(["CANCELLED", "PENDING"]);
      expect(await countOverlappingActiveBookings()).toBe(0);
    });

    it("turns a full day back into available in the days list after a cancellation", async () => {
      p8 = await createP8CarWash({ bayCount: 1 });
      await fillWholeDay(p8, p8.bayIds[0], WEDNESDAY_DEC_9);
      const dayStatus = async () =>
        (await getDays(p8.slug, p8.simpleWashId)).body.days?.find((day) => day.date === WEDNESDAY_DEC_9)?.status;

      expect(await dayStatus()).toBe("full");

      const morning = await db.booking.findFirstOrThrow({
        where: { bayId: p8.bayIds[0], startsAt: new Date(at(WEDNESDAY_DEC_9, "08:00")) },
      });
      await cancelDirectly(morning.id);

      expect(await dayStatus()).toBe("available");
      expect(slotTimes(await getSlots(p8.slug, p8.simpleWashId, WEDNESDAY_DEC_9))).toEqual([
        "08:00",
        "08:20",
        "08:40",
        "09:00",
        "09:20",
        "09:40",
        "10:00",
        "10:20",
        "10:40",
        "11:00",
        "11:20",
      ]);
    });

    it("frees only the cancelled booking's bay time, not the polishing still on it", async () => {
      p8 = await createP8CarWash({ bayCount: 1 });
      await fillWholeDay(p8, p8.bayIds[0], WEDNESDAY_DEC_9);
      const afternoon = await db.booking.findFirstOrThrow({
        where: { bayId: p8.bayIds[0], startsAt: new Date(at(WEDNESDAY_DEC_9, "13:00")) },
      });
      await cancelDirectly(afternoon.id);

      const polishing = await getSlots(p8.slug, p8.polishingId, WEDNESDAY_DEC_9);
      expect(slotTimes(polishing)).toEqual(["13:00", "13:20", "13:40", "14:00", "14:20", "14:40", "15:00"]);
      expect(POLISHING.durationMinutes).toBe(180);
    });
  });
});
