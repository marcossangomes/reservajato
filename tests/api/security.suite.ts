/**
 * Security regressions (docs/security/owasp-review.md SEC-01..05, US12, US11.4) against the
 * "reservajato_test" database, calling the route handlers directly. Contract: docs/api.md.
 *
 * Loaded by tests/api/integration.test.ts. A skipped run is NOT an approval.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as loginRoute } from "@/app/api/auth/login/route";
import { DELETE as deleteAccountRoute } from "@/app/api/owner/account/route";
import { GET as maintenanceRoute } from "@/app/api/internal/maintenance/route";
import { GET as getPublicBookingRoute } from "@/app/api/public/bookings/[token]/route";
import { POST as cancelPublicBookingRoute } from "@/app/api/public/bookings/[token]/cancel/route";
import { POST as postBookingRoute } from "@/app/api/public/car-washes/[slug]/bookings/route";
import { manageTokenFor } from "@/server/booking/manageToken";
import { ANONYMIZED_NAME, purgeExpiredData } from "@/server/maintenance/purge";
import { createP8CarWash, insertBooking, type P8CarWash } from "./helpers/p8CarWash";
import { OWNER_PASSWORD, createOwner, listBookings, loginAs, me, transition } from "./helpers/ownerApi";
import {
  MARIA,
  at,
  bookingBody,
  freezeNow,
  getCarWash,
  getSlots,
  postBooking,
  restoreClock,
  slotTimes,
} from "./helpers/publicApi";
import { db, isTestDatabaseConfigured, resetDatabase } from "./helpers/testDatabase";
import { localToUtc } from "../helpers/time";

const TUESDAY_DEC_1 = "2026-12-01"; // default "today"
const WEDNESDAY_DEC_9 = "2026-12-09";
const THURSDAY_DEC_10 = "2026-12-10";
const OWNER_EMAIL = "owner-sec@example.com";
const OTHER_OWNER_EMAIL = "owner-other@example.com";
const DAY_MS = 24 * 60 * 60 * 1000;
// Neutral on purpose (SEC-21): it does not confirm that the number already has bookings.
const TOO_MANY_ACTIVE_MESSAGE =
  "Não foi possível concluir esta reserva online. Fale com o lava-jato pelo WhatsApp para agendar.";

interface RawResponse {
  status: number;
  body: { error?: { code: string; message: string; fields?: Record<string, string> } } & Record<string, unknown>;
  headers: Headers;
}

async function toRaw(response: Response): Promise<RawResponse> {
  const text = await response.text();
  return { status: response.status, body: text ? JSON.parse(text) : {}, headers: response.headers };
}

function tokenContext(token: string) {
  return { params: Promise.resolve({ token }) };
}

async function loginFrom(email: string, password: string, forwardedFor?: string): Promise<RawResponse> {
  const headers = new Headers({ "content-type": "application/json" });
  if (forwardedFor) headers.set("x-forwarded-for", forwardedFor);
  return toRaw(
    await loginRoute(
      new Request("http://localhost/api/auth/login", {
        method: "POST",
        headers,
        body: JSON.stringify({ email, password }),
      }),
    ),
  );
}

async function deleteAccount(cookie: string | null, body: unknown): Promise<RawResponse> {
  const headers = new Headers({ "content-type": "application/json" });
  if (cookie) headers.set("cookie", cookie);
  return toRaw(
    await deleteAccountRoute(
      new Request("http://localhost/api/owner/account", { method: "DELETE", headers, body: JSON.stringify(body) }),
    ),
  );
}

async function getPublicBooking(token: string): Promise<RawResponse> {
  return toRaw(
    await getPublicBookingRoute(
      new Request(`http://localhost/api/public/bookings/${token}`),
      tokenContext(token) as Parameters<typeof getPublicBookingRoute>[1],
    ),
  );
}

async function cancelPublicBooking(token: string): Promise<RawResponse> {
  return toRaw(
    await cancelPublicBookingRoute(
      new Request(`http://localhost/api/public/bookings/${token}/cancel`, { method: "POST" }),
      tokenContext(token) as Parameters<typeof cancelPublicBookingRoute>[1],
    ),
  );
}

async function runMaintenance(authorization?: string): Promise<RawResponse> {
  const headers = new Headers();
  if (authorization) headers.set("authorization", authorization);
  return toRaw(await maintenanceRoute(new Request("http://localhost/api/internal/maintenance", { headers })));
}

function countBy(responses: { status: number }[]): Record<number, number> {
  const counts: Record<number, number> = {};
  for (const response of responses) counts[response.status] = (counts[response.status] ?? 0) + 1;
  return counts;
}

function sameWhatsappBody(serviceId: string, date: string, time: string, whatsapp: string = MARIA.whatsapp) {
  return bookingBody(serviceId, at(date, time), { customer: { name: MARIA.name, whatsapp } });
}

/** POST of a public booking with a raw body and an optional client IP (X-Forwarded-For). */
async function postRawBooking(slug: string, body: string, forwardedFor?: string): Promise<RawResponse> {
  const headers = new Headers({ "content-type": "application/json" });
  if (forwardedFor) headers.set("x-forwarded-for", forwardedFor);
  return toRaw(
    await postBookingRoute(
      new Request(`http://localhost/api/public/car-washes/${slug}/bookings`, { method: "POST", headers, body }),
      { params: Promise.resolve({ slug }) } as Parameters<typeof postBookingRoute>[1],
    ),
  );
}

describe.skipIf(!isTestDatabaseConfigured())("security regressions (reservajato_test database)", () => {
  let p8: P8CarWash;

  beforeEach(async () => {
    await resetDatabase();
    freezeNow(TUESDAY_DEC_1, "09:00");
    p8 = await createP8CarWash();
  });

  afterEach(() => {
    restoreClock();
  });

  describe("SEC-01 / US12.1 login rate limit is atomic", () => {
    beforeEach(async () => {
      await createOwner(p8, OWNER_EMAIL);
    });

    it("lets at most 5 of 30 parallel wrong logins reach the password check; the rest get 429", async () => {
      const responses = await Promise.all(
        Array.from({ length: 30 }, () => loginFrom(OWNER_EMAIL, "wrong-password-1", "203.0.113.7")),
      );
      const counts = countBy(responses);

      expect(counts[401] ?? 0).toBeLessThanOrEqual(5);
      expect((counts[401] ?? 0) + (counts[429] ?? 0)).toBe(30);
      for (const blocked of responses.filter((response) => response.status === 429)) {
        expect(blocked.body.error?.code).toBe("TOO_MANY_ATTEMPTS");
        expect(blocked.body.error?.message).toMatch(/^Muitas tentativas\. Tente de novo em \d+ minutos?\.$/);
        expect(Number(blocked.headers.get("retry-after"))).toBeGreaterThan(0);
      }
    }, 60_000);

    it("blocks the correct password too once the e-mail is blocked from that IP, and unblocks after 15 minutes", async () => {
      for (let attempt = 0; attempt < 5; attempt++) {
        expect((await loginFrom(OWNER_EMAIL, "wrong-password-1", "203.0.113.7")).status).toBe(401);
      }
      expect((await loginFrom(OWNER_EMAIL, OWNER_PASSWORD, "203.0.113.7")).status).toBe(429);

      vi.setSystemTime(new Date(localToUtc(TUESDAY_DEC_1, "09:16").getTime()));
      expect((await loginFrom(OWNER_EMAIL, OWNER_PASSWORD, "203.0.113.7")).status).toBe(200);
    }, 60_000);
  });

  describe("SEC-02 client IP comes from the trusted (rightmost) X-Forwarded-For entry", () => {
    beforeEach(async () => {
      await createOwner(p8, OWNER_EMAIL);
    });

    it("puts requests with forged left-hand entries and the same real IP in the same bucket", async () => {
      for (let attempt = 0; attempt < 5; attempt++) {
        const response = await loginFrom(OWNER_EMAIL, "wrong-password-1", `10.0.0.${attempt}, 203.0.113.7`);
        expect(response.status).toBe(401);
      }
      const forged = await loginFrom(OWNER_EMAIL, "wrong-password-1", "10.9.9.9, 203.0.113.7");
      expect(forged.status).toBe(429);
    }, 60_000);

    it("does not block another real IP because of the first IP's failures", async () => {
      for (let attempt = 0; attempt < 5; attempt++) {
        await loginFrom(OWNER_EMAIL, "wrong-password-1", "203.0.113.7");
      }
      expect((await loginFrom(OWNER_EMAIL, OWNER_PASSWORD, "198.51.100.9")).status).toBe(200);
    }, 60_000);

    it("never stores the raw client IP in rate_limit_hit", async () => {
      await loginFrom(OWNER_EMAIL, "wrong-password-1", "203.0.113.7");
      const buckets = (await db.rateLimitHit.findMany()).map((hit) => hit.bucket);
      expect(buckets.length).toBeGreaterThan(0);
      expect(buckets.join(" ")).not.toContain("203.0.113.7");
      expect(buckets.join(" ")).not.toContain(OWNER_EMAIL);
    }, 60_000);
  });

  describe("SEC-03 at most 3 future active bookings per WhatsApp in a CarWash", () => {
    it("rejects the 4th active booking of the same WhatsApp with 409 TOO_MANY_ACTIVE_BOOKINGS and creates nothing", async () => {
      for (const time of ["09:00", "10:00", "11:00"]) {
        expect((await postBooking(p8.slug, sameWhatsappBody(p8.simpleWashId, WEDNESDAY_DEC_9, time))).status).toBe(201);
      }
      // Same number typed with mask: normalized to the same digits.
      const fourth = await postBooking(
        p8.slug,
        sameWhatsappBody(p8.simpleWashId, THURSDAY_DEC_10, "09:00", "(11) 98888-7777"),
      );

      expect(fourth.status).toBe(409);
      expect(fourth.body.error?.code).toBe("TOO_MANY_ACTIVE_BOOKINGS");
      expect(fourth.body.error?.message).toBe(TOO_MANY_ACTIVE_MESSAGE);
      expect(await db.booking.count()).toBe(3);
      expect(slotTimes(await getSlots(p8.slug, p8.simpleWashId, THURSDAY_DEC_10))).toContain("09:00");
    });

    it("lets exactly 3 of 10 parallel bookings of the same WhatsApp through", async () => {
      const times = ["08:00", "08:40", "09:20", "10:00", "10:40", "11:20", "13:00", "13:40", "14:20", "15:00"];
      const responses = await Promise.all(
        times.map((time) => postBooking(p8.slug, sameWhatsappBody(p8.simpleWashId, WEDNESDAY_DEC_9, time))),
      );

      expect(countBy(responses)).toEqual({ 201: 3, 409: 7 });
      expect(await db.booking.count({ where: { customerWhatsapp: MARIA.whatsapp } })).toBe(3);
    });

    it("does not count cancelled, READY or past bookings, nor bookings in another CarWash", async () => {
      const other = await createP8CarWash({ slug: "other-car-wash-test" });
      const base = { bayId: p8.bayIds[0], serviceId: p8.simpleWashId, customerWhatsapp: MARIA.whatsapp };
      await insertBooking(p8, { ...base, date: WEDNESDAY_DEC_9, startTime: "08:00", endTime: "08:40", status: "CANCELLED" });
      await insertBooking(p8, { ...base, date: WEDNESDAY_DEC_9, startTime: "13:00", endTime: "13:40", status: "READY" });
      await insertBooking(p8, { ...base, date: "2026-11-30", startTime: "09:00", endTime: "09:40", status: "CONFIRMED" });
      await insertBooking(other, {
        bayId: other.bayIds[0],
        serviceId: other.simpleWashId,
        customerWhatsapp: MARIA.whatsapp,
        date: WEDNESDAY_DEC_9,
        startTime: "09:00",
        endTime: "09:40",
      });

      for (const time of ["09:00", "10:00", "11:00"]) {
        expect((await postBooking(p8.slug, sameWhatsappBody(p8.simpleWashId, WEDNESDAY_DEC_9, time))).status).toBe(201);
      }
    });

    it("frees one of the 3 places as soon as the customer cancels a booking", async () => {
      const created: string[] = [];
      for (const time of ["09:00", "10:00", "11:00"]) {
        const response = await postBooking(p8.slug, sameWhatsappBody(p8.simpleWashId, WEDNESDAY_DEC_9, time));
        created.push(response.body.booking!.manageToken);
      }
      expect((await cancelPublicBooking(created[0])).status).toBe(200);

      const fourth = await postBooking(p8.slug, sameWhatsappBody(p8.simpleWashId, THURSDAY_DEC_10, "09:00"));
      expect(fourth.status).toBe(201);
    });
  });

  describe("SEC-03 at most 30 new public bookings per CarWash per hour", () => {
    it("answers 429 TOO_MANY_ATTEMPTS to the 31st new booking of the hour, even from fresh IPs and numbers", async () => {
      const dates = ["2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05", "2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10"];
      const slots = dates.flatMap((date) => ["08:00", "09:00", "10:00", "14:00"].map((time) => ({ date, time })));
      for (let index = 0; index < 30; index++) {
        const { date, time } = slots[index];
        const body = bookingBody(p8.simpleWashId, at(date, time), {
          customer: { name: `Customer ${index}`, whatsapp: `1191111${String(index).padStart(4, "0")}` },
        });
        const response = await postRawBooking(p8.slug, JSON.stringify(body), `198.51.100.${index}`);
        expect(response.status, `booking ${index}`).toBe(201);
      }

      const { date, time } = slots[30];
      const blocked = await postRawBooking(
        p8.slug,
        JSON.stringify(
          bookingBody(p8.simpleWashId, at(date, time), { customer: { name: "Late", whatsapp: "11922229999" } }),
        ),
        "192.0.2.200",
      );
      expect(blocked.status).toBe(429);
      expect(blocked.body.error?.code).toBe("TOO_MANY_ATTEMPTS");
      expect(Number(blocked.headers.get("retry-after"))).toBeGreaterThan(0);
      expect(await db.booking.count({ where: { carWashId: p8.carWashId } })).toBe(30);

      // Another CarWash is not affected.
      const other = await createP8CarWash({ slug: "other-car-wash-test" });
      expect((await postBooking(other.slug, bookingBody(other.simpleWashId, at(date, time)))).status).toBe(201);

      // After the hour the CarWash accepts bookings again.
      vi.setSystemTime(new Date(localToUtc(TUESDAY_DEC_1, "10:01").getTime()));
      const later = await postRawBooking(
        p8.slug,
        JSON.stringify(
          bookingBody(p8.simpleWashId, at(date, time), { customer: { name: "Late", whatsapp: "11922229999" } }),
        ),
        "192.0.2.200",
      );
      expect(later.status).toBe(201);
    }, 60_000);
  });

  describe("SEC-22 idempotency key must be a UUID and a replay must match the original request", () => {
    it("rejects a key that is not a UUID with 400 and fields.idempotencyKey", async () => {
      const response = await postBooking(
        p8.slug,
        bookingBody(p8.simpleWashId, at(WEDNESDAY_DEC_9, "09:00"), { idempotencyKey: "not-a-uuid-1234" }),
      );
      expect(response.status).toBe(400);
      expect(response.body.error?.fields?.idempotencyKey).toBeTruthy();
      expect(await db.booking.count()).toBe(0);
    });

    it("does not hand the manage token to a replay with another WhatsApp, service or time", async () => {
      const original = bookingBody(p8.simpleWashId, at(WEDNESDAY_DEC_9, "09:00"));
      expect((await postBooking(p8.slug, original)).status).toBe(201);

      for (const changed of [
        { ...original, customer: { name: MARIA.name, whatsapp: "11900000001" } },
        { ...original, serviceId: p8.polishingId },
        { ...original, startsAt: at(WEDNESDAY_DEC_9, "10:00") },
      ]) {
        const replay = await postBooking(p8.slug, changed);
        expect(replay.status).toBe(400);
        expect(replay.body.error?.fields?.idempotencyKey).toBeTruthy();
        expect(replay.body.booking).toBeUndefined();
      }
      const same = await postBooking(p8.slug, original);
      expect(same.status).toBe(200);
      expect(same.body.booking?.manageToken).toBeTruthy();
      expect(await db.booking.count()).toBe(1);
    });
  });

  describe("SEC-12 request bodies are capped at 16 KB", () => {
    it("answers 413 PAYLOAD_TOO_LARGE to a 17 KB booking body and creates nothing", async () => {
      const body = bookingBody(p8.simpleWashId, at(WEDNESDAY_DEC_9, "09:00"), { carModel: "x".repeat(17 * 1024) });
      const response = await postRawBooking(p8.slug, JSON.stringify(body));
      expect(response.status).toBe(413);
      expect(response.body.error?.code).toBe("PAYLOAD_TOO_LARGE");
      expect(await db.booking.count()).toBe(0);
    });

    it("answers 413 to a 17 KB login body", async () => {
      await createOwner(p8, OWNER_EMAIL);
      const response = await loginFrom(OWNER_EMAIL, "x".repeat(17 * 1024));
      expect(response.status).toBe(413);
    }, 30_000);
  });

  describe("US11.8 the public booking shows who cancelled", () => {
    it("returns cancelledBy CUSTOMER after the customer cancels and OWNER after the owner cancels", async () => {
      await createOwner(p8, OWNER_EMAIL);
      const byCustomer = await postBooking(p8.slug, bookingBody(p8.simpleWashId, at(WEDNESDAY_DEC_9, "09:00")));
      const byOwner = await postBooking(
        p8.slug,
        bookingBody(p8.simpleWashId, at(WEDNESDAY_DEC_9, "10:00"), { customer: { name: "Other", whatsapp: "11900000002" } }),
      );
      const customerToken = byCustomer.body.booking!.manageToken;
      const ownerToken = byOwner.body.booking!.manageToken;
      expect((await getPublicBooking(customerToken)).body.booking).toMatchObject({ cancelledBy: null });

      const cancelled = await cancelPublicBooking(customerToken);
      expect(cancelled.status).toBe(200);
      expect(cancelled.body.booking).toMatchObject({ status: "CANCELLED", cancelledBy: "CUSTOMER" });
      expect((await getPublicBooking(customerToken)).body.booking).toMatchObject({ cancelledBy: "CUSTOMER" });

      const cookie = await loginAs(OWNER_EMAIL);
      expect((await transition(cookie, byOwner.body.booking!.id, "cancel")).status).toBe(200);
      expect((await getPublicBooking(ownerToken)).body.booking).toMatchObject({ status: "CANCELLED", cancelledBy: "OWNER" });
    }, 30_000);
  });

  describe("SEC-04 the customer name is a per-booking snapshot", () => {
    it("keeps the name of booking A when booking B uses the same WhatsApp with another name", async () => {
      await createOwner(p8, OWNER_EMAIL);
      const first = await postBooking(
        p8.slug,
        bookingBody(p8.simpleWashId, at(WEDNESDAY_DEC_9, "09:00"), { customer: { name: "Maria", whatsapp: MARIA.whatsapp } }),
      );
      const second = await postBooking(
        p8.slug,
        bookingBody(p8.simpleWashId, at(WEDNESDAY_DEC_9, "10:00"), {
          customer: { name: "Attacker Name", whatsapp: MARIA.whatsapp },
        }),
      );
      expect(first.status).toBe(201);
      expect(second.status).toBe(201);
      const firstToken = first.body.booking!.manageToken;

      const publicView = await getPublicBooking(firstToken);
      expect(publicView.status).toBe(200);
      expect((publicView.body.booking as { customer: { name: string } }).customer.name).toBe("Maria");

      const cookie = await loginAs(OWNER_EMAIL);
      const agenda = await listBookings(cookie, WEDNESDAY_DEC_9);
      const names = Object.fromEntries((agenda.body.bookings ?? []).map((booking) => [booking.localTime, booking.customer.name]));
      expect(names).toEqual({ "09:00": "Maria", "10:00": "Attacker Name" });
    }, 30_000);
  });

  describe("SEC-05 / LGPD DELETE /api/owner/account", () => {
    let cookie: string;
    let other: P8CarWash;

    beforeEach(async () => {
      other = await createP8CarWash({ slug: "other-car-wash-test" });
      await createOwner(p8, OWNER_EMAIL);
      await createOwner(other, OTHER_OWNER_EMAIL);
      await postBooking(p8.slug, bookingBody(p8.simpleWashId, at(WEDNESDAY_DEC_9, "09:00")));
      await postBooking(other.slug, bookingBody(other.simpleWashId, at(WEDNESDAY_DEC_9, "09:00")));
      await db.timeOff.create({
        data: { carWashId: p8.carWashId, startsAt: new Date(at("2026-12-12", "08:00")), endsAt: new Date(at("2026-12-12", "18:00")) },
      });
      cookie = await loginAs(OWNER_EMAIL);
    }, 30_000);

    it("rejects a wrong password with 401 INVALID_PASSWORD and deletes nothing", async () => {
      const response = await deleteAccount(cookie, { password: "not-my-password" });

      expect(response.status).toBe(401);
      expect(response.body.error?.code).toBe("INVALID_PASSWORD");
      expect(response.body.error?.fields?.password).toBeTruthy();
      expect(await db.carWash.count({ where: { id: p8.carWashId } })).toBe(1);
      expect(await db.booking.count({ where: { carWashId: p8.carWashId } })).toBe(1);
      expect((await me(cookie)).status).toBe(200);
    }, 30_000);

    it("requires a session", async () => {
      expect((await deleteAccount(null, { password: OWNER_PASSWORD })).status).toBe(401);
      expect(await db.carWash.count({ where: { id: p8.carWashId } })).toBe(1);
    });

    it("blocks password guessing with 429 after 5 wrong attempts", async () => {
      for (let attempt = 0; attempt < 5; attempt++) {
        expect((await deleteAccount(cookie, { password: `wrong-${attempt}` })).status).toBe(401);
      }
      const blocked = await deleteAccount(cookie, { password: OWNER_PASSWORD });
      expect(blocked.status).toBe(429);
      expect(await db.carWash.count({ where: { id: p8.carWashId } })).toBe(1);
    }, 60_000);

    it("deletes the owner, the CarWash and all its data with the right password, and only that CarWash", async () => {
      const response = await deleteAccount(cookie, { password: OWNER_PASSWORD });

      expect(response.status).toBe(204);
      expect(response.headers.get("set-cookie")).toMatch(/^session=;.*Max-Age=0/);
      const where = { carWashId: p8.carWashId };
      expect(await db.carWash.count({ where: { id: p8.carWashId } })).toBe(0);
      expect(await db.owner.count({ where: { email: OWNER_EMAIL } })).toBe(0);
      expect(await db.booking.count({ where })).toBe(0);
      expect(await db.customer.count({ where })).toBe(0);
      expect(await db.service.count({ where })).toBe(0);
      expect(await db.bay.count({ where })).toBe(0);
      expect(await db.businessHours.count({ where })).toBe(0);
      expect(await db.timeOff.count({ where })).toBe(0);
      expect(await db.session.count({ where: { owner: { email: OWNER_EMAIL } } })).toBe(0);
      expect((await me(cookie)).status).toBe(401);
      expect((await getCarWash(p8.slug)).status).toBe(404);

      // The other CarWash is untouched.
      expect(await db.carWash.count({ where: { id: other.carWashId } })).toBe(1);
      expect(await db.booking.count({ where: { carWashId: other.carWashId } })).toBe(1);
      expect((await loginAs(OTHER_OWNER_EMAIL)).length).toBeGreaterThan(0);
    }, 30_000);
  });

  describe("SEC-05 / LGPD retention job (purgeExpiredData)", () => {
    it("anonymizes bookings that started more than 12 months ago and keeps newer ones intact", async () => {
      const base = { bayId: p8.bayIds[0], serviceId: p8.simpleWashId };
      const old = await insertBooking(p8, {
        ...base,
        date: "2025-11-03",
        startTime: "09:00",
        endTime: "09:40",
        status: "READY",
        customerName: "Old Customer",
        customerWhatsapp: "11911110000",
      });
      await db.booking.update({
        where: { id: old.id },
        data: { plate: "ABC1D23", carModel: "Gol", cancelReason: "Customer asked by phone" },
      });
      const recent = await insertBooking(p8, {
        ...base,
        date: "2026-01-15",
        startTime: "09:00",
        endTime: "09:40",
        status: "READY",
        customerName: "Recent Customer",
        customerWhatsapp: "11922220000",
      });
      await db.booking.update({ where: { id: recent.id }, data: { plate: "XYZ1234" } });
      // Customer rows were created "now"; age them so the 1-day grace does not protect them.
      await db.customer.updateMany({ data: { createdAt: new Date("2025-11-01T12:00:00.000Z") } });

      const now = new Date();
      const result = await purgeExpiredData(now);

      expect(result.anonymizedBookings).toBe(1);
      expect(result.deletedCustomers).toBe(1);
      const anonymized = await db.booking.findUniqueOrThrow({ where: { id: old.id } });
      expect(anonymized).toMatchObject({
        customerName: ANONYMIZED_NAME,
        customerWhatsapp: "",
        plate: null,
        carModel: null,
        cancelReason: null, // SEC-23: free text may hold personal data
        customerId: null,
        status: "READY",
        startsAt: old.startsAt,
        endsAt: old.endsAt,
      });
      expect(anonymized.anonymizedAt).toEqual(now);
      expect(await db.customer.count({ where: { whatsapp: "11911110000" } })).toBe(0);

      const kept = await db.booking.findUniqueOrThrow({ where: { id: recent.id } });
      expect(kept).toMatchObject({ customerName: "Recent Customer", customerWhatsapp: "11922220000", plate: "XYZ1234" });
      expect(kept.anonymizedAt).toBeNull();
      expect(await db.customer.count({ where: { whatsapp: "11922220000" } })).toBe(1);

      // Idempotent: a second run changes nothing.
      expect((await purgeExpiredData(new Date())).anonymizedBookings).toBe(0);
    });

    it("deletes expired sessions and rate-limit rows older than 24 h, keeping fresh ones", async () => {
      const owner = await createOwner(p8, OWNER_EMAIL);
      const now = new Date();
      await db.session.createMany({
        data: [
          { id: "expired-session-hash", ownerId: owner.id, expiresAt: new Date(now.getTime() - 60_000) },
          { id: "live-session-hash", ownerId: owner.id, expiresAt: new Date(now.getTime() + DAY_MS) },
        ],
      });
      await db.rateLimitHit.createMany({
        data: [
          { bucket: "test:old", createdAt: new Date(now.getTime() - DAY_MS - 60_000) },
          { bucket: "test:fresh", createdAt: new Date(now.getTime() - 60_000) },
        ],
      });

      const result = await purgeExpiredData(now);

      expect(result.deletedSessions).toBe(1);
      expect(result.deletedRateLimitHits).toBe(1);
      expect((await db.session.findMany()).map((session) => session.id)).toEqual(["live-session-hash"]);
      expect((await db.rateLimitHit.findMany()).map((hit) => hit.bucket)).toEqual(["test:fresh"]);
    });

    it("anonymized bookings show the anonymized name in the owner agenda", async () => {
      await createOwner(p8, OWNER_EMAIL);
      await insertBooking(p8, {
        bayId: p8.bayIds[0],
        serviceId: p8.simpleWashId,
        date: "2025-11-03",
        startTime: "09:00",
        endTime: "09:40",
        status: "READY",
        customerName: "Old Customer",
      });
      await purgeExpiredData(new Date());

      const agenda = await listBookings(await loginAs(OWNER_EMAIL), "2025-11-03");
      expect(agenda.status).toBe(200);
      expect(agenda.body.bookings?.map((booking) => booking.customer)).toEqual([
        { name: ANONYMIZED_NAME, whatsapp: "" },
      ]);
    }, 30_000);

    describe("GET /api/internal/maintenance", () => {
      const previous = process.env.CRON_SECRET;
      afterEach(() => {
        if (previous === undefined) delete process.env.CRON_SECRET;
        else process.env.CRON_SECRET = previous;
      });

      it("does not exist (404) without CRON_SECRET", async () => {
        delete process.env.CRON_SECRET;
        expect((await runMaintenance("Bearer anything")).status).toBe(404);
      });

      it("rejects a wrong secret with 401 and runs the purge with the right one", async () => {
        process.env.CRON_SECRET = "test-cron-secret-0123456789";
        expect((await runMaintenance("Bearer wrong-secret")).status).toBe(401);
        expect((await runMaintenance()).status).toBe(401);

        const ok = await runMaintenance("Bearer test-cron-secret-0123456789");
        expect(ok.status).toBe(200);
        expect(ok.body.purged).toEqual({
          anonymizedBookings: 0,
          deletedNotifications: 0,
          deletedCustomers: 0,
          deletedSessions: 0,
          deletedRateLimitHits: 0,
          clearedClaimIpHashes: 0,
        });
      });
    });
  });

  describe("SEC-05 / US11 the private /reserva link expires 30 days after the booking ends", () => {
    async function pastBookingToken() {
      const booking = await insertBooking(p8, {
        bayId: p8.bayIds[0],
        serviceId: p8.simpleWashId,
        date: "2026-10-01",
        startTime: "09:00",
        endTime: "09:40",
        status: "CONFIRMED",
      });
      return { booking, token: await manageTokenFor(booking.id) };
    }

    it("still answers exactly 30 days after the end", async () => {
      const { booking, token } = await pastBookingToken();
      vi.setSystemTime(new Date(booking.endsAt.getTime() + 30 * DAY_MS));

      expect((await getPublicBooking(token)).status).toBe(200);
    });

    it("answers 404 to GET and cancel once the end is more than 30 days ago", async () => {
      const { booking, token } = await pastBookingToken();
      vi.setSystemTime(new Date(booking.endsAt.getTime() + 30 * DAY_MS + 60_000));

      const view = await getPublicBooking(token);
      expect(view.status).toBe(404);
      expect(view.body.error?.code).toBe("NOT_FOUND");
      const cancel = await cancelPublicBooking(token);
      expect(cancel.status).toBe(404);
      expect((await db.booking.findUniqueOrThrow({ where: { id: booking.id } })).status).toBe("CONFIRMED");
    });

    it("keeps future bookings reachable", async () => {
      const response = await postBooking(p8.slug, bookingBody(p8.simpleWashId, at(WEDNESDAY_DEC_9, "09:00")));
      expect(response.status).toBe(201);
      expect((await getPublicBooking(response.body.booking!.manageToken)).status).toBe(200);
    });
  });
});
