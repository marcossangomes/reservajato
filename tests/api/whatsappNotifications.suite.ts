/**
 * US14 WhatsApp notices (docs/user-stories.md, contract in docs/api.md "Avisos por WhatsApp"),
 * against the "reservajato_test" database, calling the route handlers directly.
 *
 * Runs with WHATSAPP_PROVIDER=log, except the provider-failure tests, which switch to "meta"
 * with a mocked fetch (nothing leaves the machine).
 *
 * Loaded by tests/api/integration.test.ts. A skipped run is NOT an approval.
 */
import { createHmac } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { NotificationKind } from "@prisma/client";
import { GET as dispatchRoute, POST as dispatchPostRoute } from "@/app/api/internal/notifications/dispatch/route";
import { GET as getPublicBookingRoute } from "@/app/api/public/bookings/[token]/route";
import { POST as cancelPublicBookingRoute } from "@/app/api/public/bookings/[token]/cancel/route";
import { PUT as putNotificationsRoute } from "@/app/api/public/bookings/[token]/notifications/route";
import {
  GET as whatsappWebhookGetRoute,
  POST as whatsappWebhookPostRoute,
} from "@/app/api/webhooks/whatsapp/route";
import { manageTokenFor } from "@/server/booking/manageToken";
import { purgeExpiredData } from "@/server/maintenance/purge";
import { createP8CarWash, insertBooking, type P8CarWash } from "./helpers/p8CarWash";
import { createOwner, loginAs, transition } from "./helpers/ownerApi";
import { MARIA, at, bookingBody, freezeNow, postBooking, restoreClock } from "./helpers/publicApi";
import { db, isTestDatabaseConfigured, resetDatabase } from "./helpers/testDatabase";
import { addDays, localToUtc, upcomingWeekday } from "../helpers/time";

// Dates relative to the real clock: the outbox compares notification.send_after (database clock,
// cannot be frozen) with the frozen app "now", so "today" must never fall behind the real date.
const TODAY_TUESDAY = upcomingWeekday(2, 7); // default "today"
const NEXT_WEDNESDAY = addDays(TODAY_TUESDAY, 8);
/** "DD/MM" of NEXT_WEDNESDAY, as the notice text shows it. */
const NEXT_WEDNESDAY_DAY_MONTH = NEXT_WEDNESDAY.slice(8, 10) + "/" + NEXT_WEDNESDAY.slice(5, 7);
const OWNER_EMAIL = "owner-whatsapp@example.com";
const CRON_SECRET = "test-cron-secret-whatsapp-0123456789";
const MINUTE_MS = 60 * 1000;
const DAY_MS = 24 * 60 * MINUTE_MS;
const TEST_PLATE = "QAZ1W23";

interface RawResponse {
  status: number;
  body: { error?: { code: string; message: string; fields?: Record<string, string> } } & Record<string, unknown>;
}

async function toRaw(response: Response): Promise<RawResponse> {
  const text = await response.text();
  return { status: response.status, body: text ? JSON.parse(text) : {} };
}

function tokenContext(token: string) {
  return { params: Promise.resolve({ token }) };
}

async function dispatch(authorization: string | null = `Bearer ${CRON_SECRET}`): Promise<RawResponse> {
  const headers = new Headers();
  if (authorization) headers.set("authorization", authorization);
  return toRaw(await dispatchRoute(new Request("http://localhost/api/internal/notifications/dispatch", { headers })));
}

async function dispatchOk() {
  const response = await dispatch();
  expect(response.status).toBe(200);
  return response.body.dispatched as { remindersQueued: number; sent: number; failed: number; retried: number; skipped: number };
}

async function setOptIn(token: string, body: unknown): Promise<RawResponse> {
  return toRaw(
    await putNotificationsRoute(
      new Request(`http://localhost/api/public/bookings/${token}/notifications`, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      }),
      tokenContext(token) as Parameters<typeof putNotificationsRoute>[1],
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

async function cancelByCustomer(token: string): Promise<RawResponse> {
  return toRaw(
    await cancelPublicBookingRoute(
      new Request(`http://localhost/api/public/bookings/${token}/cancel`, { method: "POST" }),
      tokenContext(token) as Parameters<typeof cancelPublicBookingRoute>[1],
    ),
  );
}

async function notificationsOf(bookingId: string) {
  return db.notification.findMany({ where: { bookingId }, orderBy: { createdAt: "asc" } });
}

async function kindsWithStatus(bookingId: string): Promise<Record<string, string>> {
  const rows = await notificationsOf(bookingId);
  return Object.fromEntries(rows.map((row) => [row.kind, row.status]));
}

/** Meta Cloud API stand-in: records every call and answers with the given status. */
function mockMetaFetch(status = 200) {
  const calls: { url: string; body: string }[] = [];
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ url: String(input), body: String(init?.body ?? "") });
    if (status === 200) {
      return new Response(JSON.stringify({ messages: [{ id: `wamid.test-${calls.length}` }] }), { status: 200 });
    }
    return new Response(JSON.stringify({ error: { code: 131000, message: "Something went wrong" } }), { status });
  });
  vi.stubGlobal("fetch", fetchMock);
  vi.stubEnv("WHATSAPP_PROVIDER", "meta");
  vi.stubEnv("WHATSAPP_ACCESS_TOKEN", "test-meta-token");
  vi.stubEnv("WHATSAPP_PHONE_NUMBER_ID", "1234567890");
  return calls;
}

describe.skipIf(!isTestDatabaseConfigured())("US14 WhatsApp notifications (reservajato_test database)", () => {
  let p8: P8CarWash;

  beforeEach(async () => {
    await resetDatabase();
    freezeNow(TODAY_TUESDAY, "09:00");
    vi.stubEnv("WHATSAPP_PROVIDER", "log");
    vi.stubEnv("CRON_SECRET", CRON_SECRET);
    p8 = await createP8CarWash();
  });

  afterEach(() => {
    restoreClock();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  /** Public booking on NEXT_WEDNESDAY (simple wash) with the given consent. */
  async function book(time: string, whatsappOptIn?: boolean) {
    const body = bookingBody(p8.simpleWashId, at(NEXT_WEDNESDAY, time), { plate: TEST_PLATE });
    const response = await postBooking(p8.slug, whatsappOptIn === undefined ? body : { ...body, whatsappOptIn });
    expect(response.status).toBe(201);
    const booking = response.body.booking!;
    return { id: booking.id, token: booking.manageToken };
  }

  async function ownerCookie() {
    await createOwner(p8, OWNER_EMAIL);
    return loginAs(OWNER_EMAIL);
  }

  describe("US14.1/2 consent is opt-in and stored on the booking", () => {
    it("creates the booking without consent by default and queues nothing", async () => {
      const { id, token } = await book("09:00");

      expect(await db.booking.findUniqueOrThrow({ where: { id } })).toMatchObject({
        whatsappOptIn: false,
        whatsappOptInAt: null,
        whatsappOptOutAt: null,
      });
      expect((await getPublicBooking(token)).body.booking).toMatchObject({ whatsappOptIn: false, status: "PENDING" });
      expect(await notificationsOf(id)).toEqual([]);

      const cookie = await ownerCookie();
      expect((await transition(cookie, id, "confirm")).status).toBe(200);
      expect((await transition(cookie, id, "ready")).status).toBe(200);
      await dispatchOk();
      expect(await notificationsOf(id)).toEqual([]);
    }, 30_000);

    it("explicit whatsappOptIn=false behaves like no consent", async () => {
      const { id } = await book("09:00", false);
      expect(await notificationsOf(id)).toEqual([]);
    });

    it("rejects a non-boolean whatsappOptIn with 400", async () => {
      const body = { ...bookingBody(p8.simpleWashId, at(NEXT_WEDNESDAY, "09:00")), whatsappOptIn: "yes" };
      const response = await postBooking(p8.slug, body as unknown as Parameters<typeof postBooking>[1]);
      expect(response.status).toBe(400);
      expect(await db.booking.count()).toBe(0);
    });
  });

  describe("US14.3 each event sends one notice when the customer opted in", () => {
    it("BOOKING_RECEIVED is queued on creation and becomes SENT after dispatch (log provider)", async () => {
      const info = vi.spyOn(console, "info").mockImplementation(() => {});
      const { id, token } = await book("09:00", true);

      const view = (await getPublicBooking(token)).body.booking as Record<string, unknown>;
      expect(view).toMatchObject({ whatsappOptIn: true });
      // The consent timestamps stay private: not exposed by the public API.
      expect(view).not.toHaveProperty("whatsappOptInAt");
      expect(view).not.toHaveProperty("whatsappOptOutAt");
      // US14.1: consent is stored with the date and time it was given.
      const stored = await db.booking.findUniqueOrThrow({ where: { id } });
      expect(stored.whatsappOptInAt).not.toBeNull();
      // createdAt comes from the database clock; the app clock is frozen at TODAY_TUESDAY 09:00 here.
      expect(stored.whatsappOptInAt).toEqual(localToUtc(TODAY_TUESDAY, "09:00", "America/Sao_Paulo"));
      expect(stored.whatsappOptOutAt).toBeNull();
      expect(await kindsWithStatus(id)).toEqual({ BOOKING_RECEIVED: "PENDING" });

      const result = await dispatchOk();
      expect(result).toMatchObject({ sent: 1, failed: 0 });
      const [row] = await notificationsOf(id);
      expect(row).toMatchObject({ kind: "BOOKING_RECEIVED", status: "SENT", attempts: 1 });
      expect(row.sentAt).not.toBeNull();
      expect(row.providerMessageId).toMatch(/^log-/);

      // US14.12 (adjusted 27/11): the record is kind, booking and status (notification row) plus the
      // last 4 digits of the number (log line); the full number and the message text are never stored.
      expect(row.bookingId).toBe(id);
      expect(Object.keys(row)).not.toEqual(expect.arrayContaining(["text"]));
      const logged = info.mock.calls.map((call) => call.join(" ")).join("\n");
      expect(logged).toContain("BOOKING_RECEIVED");
      expect(logged).toContain(`***${MARIA.whatsapp.slice(-4)}`);
      expect(logged).not.toContain(MARIA.whatsapp);
    });

    it("auto-confirmed car wash queues BOOKING_CONFIRMED instead of BOOKING_RECEIVED", async () => {
      await db.carWash.update({ where: { id: p8.carWashId }, data: { autoConfirmBookings: true } });
      const { id } = await book("09:00", true);
      expect(await kindsWithStatus(id)).toEqual({ BOOKING_CONFIRMED: "PENDING" });
    });

    it("confirm sends BOOKING_CONFIRMED and READY sends CAR_READY", async () => {
      const { id } = await book("09:00", true);
      await dispatchOk();
      const cookie = await ownerCookie();

      expect((await transition(cookie, id, "confirm")).status).toBe(200);
      await dispatchOk();
      expect((await transition(cookie, id, "ready")).status).toBe(200);
      await dispatchOk();

      expect(await kindsWithStatus(id)).toEqual({
        BOOKING_RECEIVED: "SENT",
        BOOKING_CONFIRMED: "SENT",
        CAR_READY: "SENT",
      });
    }, 30_000);

    it("owner cancel sends BOOKING_CANCELLED_BY_OWNER", async () => {
      const { id } = await book("09:00", true);
      const cookie = await ownerCookie();
      expect((await transition(cookie, id, "cancel", { reason: "Rain" })).status).toBe(200);
      await dispatchOk();

      // The received notice was still pending when the booking got cancelled: it is no longer true.
      expect(await kindsWithStatus(id)).toEqual({
        BOOKING_RECEIVED: "SKIPPED",
        BOOKING_CANCELLED_BY_OWNER: "SENT",
      });
    }, 30_000);
  });

  describe("US14.5 a cancellation by the customer sends nothing", () => {
    it("queues no notice and the pending received notice is not sent", async () => {
      const { id, token } = await book("09:00", true);
      expect((await cancelByCustomer(token)).status).toBe(200);
      await dispatchOk();

      const rows = await notificationsOf(id);
      expect(rows.map((row) => row.kind)).toEqual(["BOOKING_RECEIVED"]);
      expect(rows[0].status).toBe("SKIPPED");
      expect(await db.notification.count({ where: { status: "SENT" } })).toBe(0);
    });
  });

  describe("US14.8 owner switch: notices disabled for the car wash", () => {
    it("queues nothing even with the customer's consent", async () => {
      await db.carWash.update({ where: { id: p8.carWashId }, data: { whatsappNotificationsEnabled: false } });
      const { id } = await book("09:00", true);
      const cookie = await ownerCookie();
      expect((await transition(cookie, id, "confirm")).status).toBe(200);
      expect((await transition(cookie, id, "ready")).status).toBe(200);
      await dispatchOk();

      expect(await notificationsOf(id)).toEqual([]);
    }, 30_000);

    it("a notice already queued is skipped if the owner turns notices off before dispatch", async () => {
      const { id } = await book("09:00", true);
      await db.carWash.update({ where: { id: p8.carWashId }, data: { whatsappNotificationsEnabled: false } });
      await dispatchOk();
      expect(await kindsWithStatus(id)).toEqual({ BOOKING_RECEIVED: "SKIPPED" });
    });
  });

  describe("US14.11 idempotency (UNIQUE(booking_id, kind))", () => {
    it("two dispatches in parallel send the notice exactly once", async () => {
      const calls = mockMetaFetch(200);
      const { id } = await book("09:00", true);

      const results = await Promise.all([dispatchOk(), dispatchOk(), dispatchOk()]);

      expect(results.reduce((sum, result) => sum + result.sent, 0)).toBe(1);
      expect(calls).toHaveLength(1);
      const [row] = await notificationsOf(id);
      expect(row).toMatchObject({ status: "SENT", attempts: 1 });
    });

    it("repeating the action does not queue the same kind twice", async () => {
      const { id } = await book("09:00", true);
      const cookie = await ownerCookie();
      expect((await transition(cookie, id, "confirm")).status).toBe(200);
      expect((await transition(cookie, id, "confirm")).status).toBe(409);
      await dispatchOk();
      await dispatchOk();

      const rows = await notificationsOf(id);
      expect(rows.filter((row) => row.kind === "BOOKING_CONFIRMED")).toHaveLength(1);
    }, 30_000);

    it("the database itself rejects a second row of the same kind", async () => {
      const { id } = await book("09:00", true);
      await expect(db.notification.create({ data: { bookingId: id, kind: "BOOKING_RECEIVED" } })).rejects.toMatchObject({
        code: "P2002",
      });
    });
  });

  describe("US14.3e/4 reminder 1 h before the start", () => {
    /** Confirmed booking on NEXT_WEDNESDAY at 10:00 with an explicit creation time. */
    async function confirmedBooking(createdAt: Date, optIn = true, status: "CONFIRMED" | "PENDING" = "CONFIRMED") {
      const booking = await insertBooking(p8, {
        bayId: p8.bayIds[0],
        serviceId: p8.simpleWashId,
        date: NEXT_WEDNESDAY,
        startTime: "10:00",
        endTime: "10:40",
        status,
      });
      await db.booking.update({ where: { id: booking.id }, data: { whatsappOptIn: optIn, createdAt } });
      return booking;
    }

    const bookedDaysAhead = () => localToUtc(TODAY_TUESDAY, "09:00", "America/Sao_Paulo");

    it("is created by dispatch for a CONFIRMED booking made >2 h before, and sent", async () => {
      const booking = await confirmedBooking(bookedDaysAhead());

      // More than 1 h before the start: nothing yet.
      freezeNow(NEXT_WEDNESDAY, "08:55");
      expect((await dispatchOk()).remindersQueued).toBe(0);
      expect(await notificationsOf(booking.id)).toEqual([]);

      freezeNow(NEXT_WEDNESDAY, "09:05");
      const result = await dispatchOk();
      expect(result).toMatchObject({ remindersQueued: 1, sent: 1 });
      expect(await kindsWithStatus(booking.id)).toEqual({ REMINDER: "SENT" });

      // The next cron run does not create a second reminder.
      freezeNow(NEXT_WEDNESDAY, "09:15");
      expect((await dispatchOk()).remindersQueued).toBe(0);
      expect(await notificationsOf(booking.id)).toHaveLength(1);
    });

    it("is not created when the booking was made 2 h or less before the start", async () => {
      const booking = await confirmedBooking(localToUtc(NEXT_WEDNESDAY, "08:00", "America/Sao_Paulo"));
      freezeNow(NEXT_WEDNESDAY, "09:05");
      expect((await dispatchOk()).remindersQueued).toBe(0);
      expect(await notificationsOf(booking.id)).toEqual([]);
    });

    it("is not created for a booking still PENDING", async () => {
      const booking = await confirmedBooking(bookedDaysAhead(), true, "PENDING");
      freezeNow(NEXT_WEDNESDAY, "09:05");
      await dispatchOk();
      expect((await notificationsOf(booking.id)).filter((row) => row.kind === "REMINDER")).toEqual([]);
    });

    it("is not created without consent", async () => {
      const booking = await confirmedBooking(bookedDaysAhead(), false);
      freezeNow(NEXT_WEDNESDAY, "09:05");
      await dispatchOk();
      expect(await notificationsOf(booking.id)).toEqual([]);
    });

    it("is not created for a cancelled booking, and a queued one becomes SKIPPED after cancel", async () => {
      const booking = await confirmedBooking(bookedDaysAhead());
      // A reminder already queued (e.g. a previous run crashed before sending it).
      await db.notification.create({
        data: { bookingId: booking.id, kind: "REMINDER", sendAfter: localToUtc(NEXT_WEDNESDAY, "09:00", "America/Sao_Paulo") },
      });
      const cookie = await ownerCookie();
      freezeNow(NEXT_WEDNESDAY, "08:30");
      expect((await transition(cookie, booking.id, "cancel")).status).toBe(200);

      freezeNow(NEXT_WEDNESDAY, "09:05");
      await dispatchOk();
      const rows = await kindsWithStatus(booking.id);
      expect(rows.REMINDER).toBe("SKIPPED");
      expect(rows.BOOKING_CANCELLED_BY_OWNER).toBe("SENT");
    }, 30_000);
  });

  describe("US14.7 PUT /api/public/bookings/{token}/notifications", () => {
    it("turns consent off and on; turning it off skips pending notices", async () => {
      const { id, token } = await book("09:00", true);
      expect(await kindsWithStatus(id)).toEqual({ BOOKING_RECEIVED: "PENDING" });

      const createdOptInAt = (await db.booking.findUniqueOrThrow({ where: { id } })).whatsappOptInAt;
      expect(createdOptInAt).not.toBeNull();

      freezeNow(TODAY_TUESDAY, "10:00");
      const off = await setOptIn(token, { whatsappOptIn: false });
      expect(off).toEqual({ status: 200, body: { whatsappOptIn: false } });
      const afterOff = await db.booking.findUniqueOrThrow({ where: { id } });
      expect(afterOff.whatsappOptIn).toBe(false);
      expect(afterOff.whatsappOptOutAt).toEqual(localToUtc(TODAY_TUESDAY, "10:00", "America/Sao_Paulo"));
      expect(afterOff.whatsappOptInAt).toEqual(createdOptInAt);
      expect(await kindsWithStatus(id)).toEqual({ BOOKING_RECEIVED: "SKIPPED" });
      expect((await getPublicBooking(token)).body.booking).toMatchObject({ whatsappOptIn: false });

      // Nothing is sent after revoking, not even for later events.
      const cookie = await ownerCookie();
      expect((await transition(cookie, id, "confirm")).status).toBe(200);
      await dispatchOk();
      expect(await db.notification.count({ where: { status: "SENT" } })).toBe(0);

      freezeNow(TODAY_TUESDAY, "11:00");
      const on = await setOptIn(token, { whatsappOptIn: true });
      expect(on).toEqual({ status: 200, body: { whatsappOptIn: true } });
      const afterOn = await db.booking.findUniqueOrThrow({ where: { id } });
      expect(afterOn.whatsappOptInAt).toEqual(localToUtc(TODAY_TUESDAY, "11:00", "America/Sao_Paulo"));
      // The last revocation stays on record.
      expect(afterOn.whatsappOptOutAt).toEqual(localToUtc(TODAY_TUESDAY, "10:00", "America/Sao_Paulo"));
      expect((await getPublicBooking(token)).body.booking).toMatchObject({ whatsappOptIn: true });
      expect((await transition(cookie, id, "ready")).status).toBe(200);
      await dispatchOk();
      expect((await kindsWithStatus(id)).CAR_READY).toBe("SENT");
    }, 30_000);

    it("rejects a body without a boolean with 400 VALIDATION_ERROR", async () => {
      const { token } = await book("09:00", true);
      const response = await setOptIn(token, { whatsappOptIn: "no" });
      expect(response.status).toBe(400);
      expect(response.body.error?.code).toBe("VALIDATION_ERROR");
      expect(response.body.error?.fields).toHaveProperty("whatsappOptIn");
    });

    it("answers 404 to an invalid token", async () => {
      expect((await setOptIn("not-a-real-token", { whatsappOptIn: false })).status).toBe(404);
    });

    it("answers 404 once the link expired (30 days after the end) and keeps the consent", async () => {
      const booking = await insertBooking(p8, {
        bayId: p8.bayIds[0],
        serviceId: p8.simpleWashId,
        date: addDays(TODAY_TUESDAY, -61),
        startTime: "09:00",
        endTime: "09:40",
        status: "READY",
      });
      await db.booking.update({ where: { id: booking.id }, data: { whatsappOptIn: true } });
      const token = await manageTokenFor(booking.id);
      vi.setSystemTime(new Date(booking.endsAt.getTime() + 30 * DAY_MS + MINUTE_MS));

      const response = await setOptIn(token, { whatsappOptIn: false });
      expect(response.status).toBe(404);
      expect(response.body.error?.code).toBe("NOT_FOUND");
      expect((await db.booking.findUniqueOrThrow({ where: { id: booking.id } })).whatsappOptIn).toBe(true);
    });
  });

  describe("US14.9/10 provider failure: retried up to 3 attempts, booking untouched", () => {
    it("records the error, retries with backoff and stops at FAILED after the 3rd attempt", async () => {
      const calls = mockMetaFetch(500);
      const { id } = await book("09:00", true);

      // The owner action works normally while the provider is down.
      const cookie = await ownerCookie();
      expect((await transition(cookie, id, "confirm")).status).toBe(200);
      await db.notification.deleteMany({ where: { bookingId: id, kind: "BOOKING_RECEIVED" } });

      expect(await dispatchOk()).toMatchObject({ sent: 0, retried: 1, failed: 0 });
      let [row] = await notificationsOf(id);
      expect(row).toMatchObject({ kind: "BOOKING_CONFIRMED", status: "PENDING", attempts: 1 });
      expect(row.lastError).toContain("500");
      expect(row.lastError).not.toContain("test-meta-token");

      // Not retried before the backoff.
      expect(await dispatchOk()).toMatchObject({ retried: 0, failed: 0 });
      expect(calls).toHaveLength(1);

      freezeNow(TODAY_TUESDAY, "09:06");
      expect(await dispatchOk()).toMatchObject({ retried: 1 });
      [row] = await notificationsOf(id);
      expect(row).toMatchObject({ status: "PENDING", attempts: 2 });

      freezeNow(TODAY_TUESDAY, "09:40");
      expect(await dispatchOk()).toMatchObject({ failed: 1 });
      [row] = await notificationsOf(id);
      expect(row).toMatchObject({ status: "FAILED", attempts: 3 });
      expect(row.sentAt).toBeNull();

      // No 4th attempt, ever.
      freezeNow(TODAY_TUESDAY, "12:00");
      await dispatchOk();
      expect(calls).toHaveLength(3);
      expect((await notificationsOf(id))[0]).toMatchObject({ status: "FAILED", attempts: 3 });

      const booking = await db.booking.findUniqueOrThrow({ where: { id } });
      expect(booking.status).toBe("CONFIRMED");
    }, 30_000);

    it("a network error (fetch rejects) is a retryable failure and the booking stays created", async () => {
      vi.stubEnv("WHATSAPP_PROVIDER", "meta");
      vi.stubEnv("WHATSAPP_ACCESS_TOKEN", "test-meta-token");
      vi.stubEnv("WHATSAPP_PHONE_NUMBER_ID", "1234567890");
      vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new TypeError("fetch failed"))));

      const { id } = await book("09:00", true);
      expect(await dispatchOk()).toMatchObject({ retried: 1 });
      expect((await notificationsOf(id))[0]).toMatchObject({ status: "PENDING", attempts: 1, lastError: "meta request failed" });
      expect((await db.booking.findUniqueOrThrow({ where: { id } })).status).toBe("PENDING");
    });

    it("US14.6 the message carries the car wash name and the /reserva link, never the plate or the phone in the text", async () => {
      vi.stubEnv("APP_BASE_URL", "https://reservajato.test");
      const calls = mockMetaFetch(200);
      const { token } = await book("09:00", true);
      await dispatchOk();

      expect(calls).toHaveLength(1);
      const textPayload = JSON.parse(calls[0].body) as {
        to: string;
        type: string;
        text: { preview_url: boolean; body: string };
      };
      expect(textPayload.type).toBe("text");
      expect(textPayload.to).toBe(`55${MARIA.whatsapp}`);
      expect(textPayload.text.preview_url).toBe(false);
      expect(textPayload.text.body).toContain(`Car wash ${p8.slug}`);
      expect(textPayload.text.body).toContain(`https://reservajato.test/reserva/${token}`);
      expect(textPayload.text.body).toContain(`${NEXT_WEDNESDAY_DAY_MONTH} às 09:00`);
      expect(textPayload.text.body).not.toContain(TEST_PLATE);
      expect(textPayload.text.body).not.toContain(MARIA.whatsapp);

      // In default "auto" mode, Meta 400 (131047) falls back to template with the same safe variables.
      const fallbackCalls: { url: string; body: string }[] = [];
      let attempt = 0;
      vi.stubGlobal(
        "fetch",
        vi.fn(async (url: string, init?: RequestInit) => {
          fallbackCalls.push({ url: String(url), body: String(init?.body ?? "") });
          attempt += 1;
          if (attempt === 1) {
            return new Response(
              JSON.stringify({ error: { code: 131047, message: "Re-engagement message" } }),
              { status: 400 },
            );
          }
          return new Response(JSON.stringify({ messages: [{ id: "wamid.fallback" }] }), {
            status: 200,
          });
        }),
      );
      const second = await book("10:00", true);
      await dispatchOk();

      expect(fallbackCalls).toHaveLength(2);
      const firstPayload = JSON.parse(fallbackCalls[0].body) as { type: string };
      const templatePayload = JSON.parse(fallbackCalls[1].body) as {
        to: string;
        type: string;
        template: { name: string; components: { parameters: { text: string }[] }[] };
      };
      expect(firstPayload.type).toBe("text");
      expect(templatePayload.type).toBe("template");
      expect(templatePayload.template.name).toBe("reservajato_reserva_recebida");
      expect(templatePayload.to).toBe(`55${MARIA.whatsapp}`);
      const texts = templatePayload.template.components.flatMap((c) => c.parameters.map((p) => p.text));
      expect(texts).toContain(`Car wash ${p8.slug}`);
      expect(texts).toContain(`https://reservajato.test/reserva/${second.token}`);
      expect(texts).toContain(`${NEXT_WEDNESDAY_DAY_MONTH} às 10:00`);
      expect(texts.join(" ")).not.toContain(TEST_PLATE);
      expect(texts.join(" ")).not.toContain(MARIA.whatsapp);
    });
  });

  describe("dispatch endpoint auth", () => {
    it("answers 401 without or with a wrong Bearer and sends nothing", async () => {
      const { id } = await book("09:00", true);
      expect((await dispatch(null)).status).toBe(401);
      expect((await dispatch("Bearer wrong")).status).toBe(401);
      const post = await toRaw(
        await dispatchPostRoute(new Request("http://localhost/api/internal/notifications/dispatch", { method: "POST" })),
      );
      expect(post.status).toBe(401);
      expect(await kindsWithStatus(id)).toEqual({ BOOKING_RECEIVED: "PENDING" });
    });

    it("does not exist (404) without CRON_SECRET", async () => {
      vi.stubEnv("CRON_SECRET", "");
      expect((await dispatch("Bearer anything")).status).toBe(404);
    });
  });

  describe("US14.13 retention: purge removes notices of anonymized bookings", () => {
    it("deletes the notification rows and clears the consent of bookings older than 12 months", async () => {
      const old = await insertBooking(p8, {
        bayId: p8.bayIds[0],
        serviceId: p8.simpleWashId,
        date: addDays(TODAY_TUESDAY, -393), // older than the 12-month retention
        startTime: "09:00",
        endTime: "09:40",
        status: "READY",
      });
      const recent = await insertBooking(p8, {
        bayId: p8.bayIds[0],
        serviceId: p8.simpleWashId,
        date: addDays(TODAY_TUESDAY, -28),
        startTime: "09:00",
        endTime: "09:40",
        status: "READY",
      });
      const consentAt = localToUtc(addDays(TODAY_TUESDAY, -426), "09:00", "America/Sao_Paulo");
      const revokedAt = localToUtc(addDays(TODAY_TUESDAY, -425), "09:00", "America/Sao_Paulo");
      await db.booking.updateMany({
        where: { id: { in: [old.id, recent.id] } },
        data: { whatsappOptIn: true, whatsappOptInAt: consentAt, whatsappOptOutAt: revokedAt },
      });
      const kinds: NotificationKind[] = ["BOOKING_RECEIVED", "CAR_READY"];
      for (const bookingId of [old.id, recent.id]) {
        await db.notification.createMany({ data: kinds.map((kind) => ({ bookingId, kind, status: "SENT" as const })) });
      }

      const result = await purgeExpiredData(new Date());

      expect(result).toMatchObject({ anonymizedBookings: 1, deletedNotifications: 2 });
      expect(await notificationsOf(old.id)).toEqual([]);
      expect(await db.booking.findUniqueOrThrow({ where: { id: old.id } })).toMatchObject({
        whatsappOptIn: false,
        whatsappOptInAt: null,
        whatsappOptOutAt: null,
      });
      expect(await notificationsOf(recent.id)).toHaveLength(2);
      expect(await db.booking.findUniqueOrThrow({ where: { id: recent.id } })).toMatchObject({
        whatsappOptIn: true,
        whatsappOptInAt: consentAt,
        whatsappOptOutAt: revokedAt,
      });
    });

    it("the private link of an anonymized booking cannot toggle notices (404)", async () => {
      const booking = await insertBooking(p8, {
        bayId: p8.bayIds[0],
        serviceId: p8.simpleWashId,
        date: NEXT_WEDNESDAY,
        startTime: "09:00",
        endTime: "09:40",
      });
      await db.booking.update({ where: { id: booking.id }, data: { anonymizedAt: new Date() } });
      const response = await setOptIn(await manageTokenFor(booking.id), { whatsappOptIn: true });
      expect(response.status).toBe(404);
    });
  });

  describe("WhatsApp webhook (GET/POST /api/webhooks/whatsapp)", () => {
    const WEBHOOK_APP_SECRET = "test-whatsapp-app-secret";

    function webhookBody(from: string, text: string) {
      return JSON.stringify({
        entry: [
          {
            changes: [
              {
                value: {
                  messages: [{ from, text: { body: text } }],
                },
              },
            ],
          },
        ],
      });
    }

    function postSignedWebhook(rawBody: string, secret = WEBHOOK_APP_SECRET) {
      const sig = `sha256=${createHmac("sha256", secret).update(rawBody).digest("hex")}`;
      return whatsappWebhookPostRoute(
        new Request("http://localhost/api/webhooks/whatsapp", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-hub-signature-256": sig,
          },
          body: rawBody,
        }),
      );
    }

    it("GET verifies hub.verify_token (200 with challenge) and rejects invalid token (403)", async () => {
      vi.stubEnv("WHATSAPP_VERIFY_TOKEN", "my-verify-token");

      const valid = await whatsappWebhookGetRoute(
        new Request(
          "http://localhost/api/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=my-verify-token&hub.challenge=123456",
        ),
      );
      expect(valid.status).toBe(200);
      expect(await valid.text()).toBe("123456");

      const invalid = await whatsappWebhookGetRoute(
        new Request(
          "http://localhost/api/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=wrong&hub.challenge=123456",
        ),
      );
      expect(invalid.status).toBe(403);
    });

    it("POST matches customer missing the 9th digit, enables whatsappOptIn, and replies with status and /reserva link", async () => {
      vi.stubEnv("APP_BASE_URL", "https://reservajato.test");
      vi.stubEnv("WHATSAPP_APP_SECRET", WEBHOOK_APP_SECRET);
      const calls = mockMetaFetch(200);

      const response = await postBooking(
        p8.slug,
        bookingBody(p8.simpleWashId, at(NEXT_WEDNESDAY, "09:00"), {
          customer: { name: "Lucas Silva", whatsapp: "31988382525" },
          whatsappOptIn: false,
        }),
      );
      expect(response.status).toBe(201);
      const { id, manageToken } = response.body.booking!;

      const webhookResponse = await postSignedWebhook(
        webhookBody("553188382525", "Oi, quero acompanhar minha reserva"),
      );
      expect(webhookResponse.status).toBe(200);
      expect(await webhookResponse.json()).toEqual({ received: true, handled: 1 });

      const updated = await db.booking.findUniqueOrThrow({ where: { id } });
      expect(updated.whatsappOptIn).toBe(true);
      expect(updated.whatsappOptInAt).not.toBeNull();

      expect(calls).toHaveLength(1);
      const reply = JSON.parse(calls[0].body) as {
        to: string;
        type: string;
        text: { body: string };
      };
      expect(reply.type).toBe("text");
      expect(reply.to).toBe("5531988382525");
      expect(reply.text.body).toContain(`https://reservajato.test/reserva/${manageToken}`);
      expect(reply.text.body).toContain(`Car wash ${p8.slug}`);
    });

    it("POST with 'PARAR' disables whatsappOptIn, skips pending notices, and sends opt-out confirmation", async () => {
      vi.stubEnv("WHATSAPP_APP_SECRET", WEBHOOK_APP_SECRET);
      const calls = mockMetaFetch(200);

      const { id } = await book("09:00", true);
      expect(await kindsWithStatus(id)).toEqual({ BOOKING_RECEIVED: "PENDING" });

      const webhookResponse = await postSignedWebhook(webhookBody(`55${MARIA.whatsapp}`, "PARAR"));
      expect(webhookResponse.status).toBe(200);
      expect(await webhookResponse.json()).toEqual({ received: true, handled: 1 });

      const updated = await db.booking.findUniqueOrThrow({ where: { id } });
      expect(updated.whatsappOptIn).toBe(false);
      expect(updated.whatsappOptOutAt).not.toBeNull();
      expect(await kindsWithStatus(id)).toEqual({ BOOKING_RECEIVED: "SKIPPED" });

      expect(calls).toHaveLength(1);
      const reply = JSON.parse(calls[0].body) as { type: string; text: { body: string } };
      expect(reply.type).toBe("text");
      expect(reply.text.body).toContain("Avisos por WhatsApp desligados");
    });

    it("POST rejects invalid x-hub-signature-256 with 401 when WHATSAPP_APP_SECRET is set", async () => {
      const secret = "test-whatsapp-app-secret";
      vi.stubEnv("WHATSAPP_APP_SECRET", secret);
      const rawBody = webhookBody("553188382525", "Oi");

      const invalid = await whatsappWebhookPostRoute(
        new Request("http://localhost/api/webhooks/whatsapp", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-hub-signature-256": "sha256=deadbeef",
          },
          body: rawBody,
        }),
      );
      expect(invalid.status).toBe(401);

      const validSig = `sha256=${createHmac("sha256", secret).update(rawBody).digest("hex")}`;
      const valid = await whatsappWebhookPostRoute(
        new Request("http://localhost/api/webhooks/whatsapp", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-hub-signature-256": validSig,
          },
          body: rawBody,
        }),
      );
      expect(valid.status).toBe(200);
    });
  });
});
