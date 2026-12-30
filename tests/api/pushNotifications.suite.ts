/**
 * US21 push (docs/user-stories.md US21.8-18, docs/api.md "Push"), against the "reservajato_test" database:
 * POST/DELETE /api/push/subscriptions, PUSH rows in the notification queue, dispatch outcomes,
 * Expo receipts (cron only), reminders, owner push, retention. Expo is always the log provider or a
 * stubbed fetch: nothing leaves the machine.
 *
 * Loaded by tests/api/integration.test.ts. A skipped run is NOT an approval.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DELETE as deletePushRoute, POST as postPushRoute } from "@/app/api/push/subscriptions/route";
import { GET as dispatchRoute } from "@/app/api/internal/notifications/dispatch/route";
import { POST as cancelPublicBookingRoute } from "@/app/api/public/bookings/[token]/cancel/route";
import { manageTokenFor } from "@/server/booking/manageToken";
import { purgeExpiredData } from "@/server/maintenance/purge";
import { dispatchNotifications } from "@/server/notifications/outbox";
import { MAX_DEVICES_PER_BOOKING, MAX_DEVICES_PER_OWNER } from "@/server/notifications/pushSubscriptions";
import { clientKey } from "@/server/rateLimit";
import { captureAfterTasks, stopCapturingAfterTasks, type CapturedAfterTasks } from "./helpers/afterTasks";
import { createOwner, loginAs, logout, transition } from "./helpers/ownerApi";
import { createP8CarWash, insertBooking, type P8CarWash } from "./helpers/p8CarWash";
import { at, bookingBody, freezeNow, getSlots, postBooking, restoreClock, slotTimes } from "./helpers/publicApi";
import { countOverlappingActiveBookings, db, isTestDatabaseConfigured, resetDatabase } from "./helpers/testDatabase";
import { addDays, upcomingWeekday } from "../helpers/time";

// Same convention as the WhatsApp suite: "today" is always ahead of the real date.
const TODAY_TUESDAY = upcomingWeekday(2, 7);
const NEXT_WEDNESDAY = addDays(TODAY_TUESDAY, 8);
const WHEN = `${NEXT_WEDNESDAY.slice(8, 10)}/${NEXT_WEDNESDAY.slice(5, 7)} às 09:00`;
const CRON_SECRET = "test-cron-secret-push-0123456789abcdef";
const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;
const OWNER_EMAIL = "owner-push@example.com";
const OTHER_OWNER_EMAIL = "other-owner-push@example.com";
const CUSTOMER = { name: "Maria Silva", whatsapp: "11977774444" };
const TEST_PLATE = "QAZ7P65";
const DEVICE = "ExponentPushToken[qaPushDevice0001]";

function device(index: number): string {
  return `ExponentPushToken[qaPushDevice${String(index).padStart(4, "0")}]`;
}

interface RawResponse {
  status: number;
  headers: Headers;
  body: { error?: { code: string; message: string; fields?: Record<string, string> } } & Record<string, unknown>;
}

async function toRaw(response: Response): Promise<RawResponse> {
  const text = await response.text();
  return { status: response.status, headers: response.headers, body: text ? JSON.parse(text) : {} };
}

interface PushCallOptions {
  cookie?: string | null;
  origin?: string;
  ip?: string;
}

function pushRequest(method: "POST" | "DELETE", body: unknown, options: PushCallOptions = {}): Request {
  const headers = new Headers({ "content-type": "application/json" });
  if (options.cookie) headers.set("cookie", options.cookie);
  if (options.origin) headers.set("origin", options.origin);
  if (options.ip) headers.set("x-real-ip", options.ip);
  return new Request("http://localhost/api/push/subscriptions", { method, headers, body: JSON.stringify(body) });
}

async function subscribe(body: unknown, options?: PushCallOptions) {
  return toRaw(await postPushRoute(pushRequest("POST", body, options)));
}

async function unsubscribe(body: unknown, options?: PushCallOptions) {
  return toRaw(await deletePushRoute(pushRequest("DELETE", body, options)));
}

async function cancelByCustomer(token: string) {
  return toRaw(
    await cancelPublicBookingRoute(
      new Request(`http://localhost/api/public/bookings/${token}/cancel`, { method: "POST" }),
      { params: Promise.resolve({ token }) } as Parameters<typeof cancelPublicBookingRoute>[1],
    ),
  );
}

async function cronDispatch() {
  const response = await toRaw(
    await dispatchRoute(
      new Request("http://localhost/api/internal/notifications/dispatch", {
        headers: { authorization: `Bearer ${CRON_SECRET}` },
      }),
    ),
  );
  expect(response.status).toBe(200);
  return response.body.dispatched as { remindersQueued: number; sent: number; failed: number; retried: number; skipped: number };
}

/** Moves the frozen clock forward (subscriptions are refreshed at "now"; the dead-device guard compares with it). */
function advance(ms: number): Date {
  const next = new Date(Date.now() + ms);
  vi.setSystemTime(next);
  return next;
}

const OWNER_KINDS = ["OWNER_NEW_BOOKING", "OWNER_BOOKING_CANCELLED"] as const;

/**
 * Customer PUSH rows of a booking. Owner rows (OWNER_*) are queued with every booking created or
 * cancelled by the customer, with or without an owner device, so they are read apart.
 */
async function pushRows(bookingId: string) {
  return db.notification.findMany({
    where: { bookingId, channel: "PUSH", kind: { notIn: [...OWNER_KINDS] } },
    orderBy: { createdAt: "asc" },
  });
}

async function pushKinds(bookingId: string): Promise<Record<string, string>> {
  return Object.fromEntries((await pushRows(bookingId)).map((row) => [row.kind, row.status]));
}

/** Owner PUSH rows (OWNER_NEW_BOOKING / OWNER_BOOKING_CANCELLED) of a booking. */
async function ownerPushRows(bookingId: string) {
  return db.notification.findMany({
    where: { bookingId, channel: "PUSH", kind: { in: [...OWNER_KINDS] } },
    orderBy: { createdAt: "asc" },
  });
}

async function ownerPushKinds(bookingId: string): Promise<Record<string, string>> {
  return Object.fromEntries((await ownerPushRows(bookingId)).map((row) => [row.kind, row.status]));
}

interface ExpoMessage {
  to: string;
  title: string;
  body: string;
  data: { url: string; kind: string };
}

type TicketBehavior = "ok" | "DeviceNotRegistered" | "MessageRateExceeded";

/**
 * Expo stand-in (PUSH_PROVIDER=expo). Send: one ticket per message, by token (default ok).
 * Receipts: `receipts[id]` (missing = not ready). `sendStatus` != 200 simulates an Expo outage.
 */
function mockExpo(options: { tickets?: Record<string, TicketBehavior>; receipts?: Record<string, unknown>; sendStatus?: number } = {}) {
  const sent: ExpoMessage[] = [];
  const receiptRequests: string[][] = [];
  vi.stubEnv("PUSH_PROVIDER", "expo");
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const body = JSON.parse(String(init?.body ?? "null"));
      if (url.endsWith("/push/send")) {
        if (options.sendStatus && options.sendStatus !== 200) {
          return new Response(JSON.stringify({ errors: [{ code: "INTERNAL_SERVER_ERROR", message: "down" }] }), { status: options.sendStatus });
        }
        const messages = body as ExpoMessage[];
        sent.push(...messages);
        const data = messages.map((message, index) => {
          const behavior = options.tickets?.[message.to] ?? "ok";
          return behavior === "ok"
            ? { status: "ok", id: `ticket-${sent.length}-${index}` }
            : { status: "error", message: "error", details: { error: behavior } };
        });
        return new Response(JSON.stringify({ data }), { status: 200 });
      }
      if (url.endsWith("/push/getReceipts")) {
        receiptRequests.push((body as { ids: string[] }).ids);
        return new Response(JSON.stringify({ data: options.receipts ?? {} }), { status: 200 });
      }
      throw new Error(`unexpected network call in test: ${url}`);
    }),
  );
  return { sent, receiptRequests };
}

function captureLogs(): string[] {
  const lines: string[] = [];
  for (const method of ["info", "log", "warn", "error", "debug"] as const) {
    vi.spyOn(console, method).mockImplementation((...args: unknown[]) => {
      lines.push(args.map((arg) => (arg instanceof Error ? `${arg.name} ${arg.message}` : String(arg))).join(" "));
    });
  }
  return lines;
}

describe.skipIf(!isTestDatabaseConfigured())("US21 push notifications (reservajato_test database)", () => {
  let p8: P8CarWash;
  let afterTasks: CapturedAfterTasks | null = null;

  beforeEach(async () => {
    await resetDatabase();
    freezeNow(TODAY_TUESDAY, "09:00");
    vi.stubEnv("WHATSAPP_PROVIDER", "log");
    vi.stubEnv("PUSH_PROVIDER", "log");
    vi.stubEnv("CRON_SECRET", CRON_SECRET);
    p8 = await createP8CarWash();
  });

  afterEach(() => {
    stopCapturingAfterTasks();
    afterTasks = null;
    restoreClock();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  /** Public booking on NEXT_WEDNESDAY (simple wash) by "Maria Silva", with plate. */
  async function book(time = "09:00", overrides: Parameters<typeof bookingBody>[2] = {}) {
    const response = await postBooking(
      p8.slug,
      bookingBody(p8.simpleWashId, at(NEXT_WEDNESDAY, time), { customer: { ...CUSTOMER }, plate: TEST_PLATE, ...overrides }),
    );
    expect(response.status).toBe(201);
    const booking = response.body.booking!;
    return { id: booking.id, token: booking.manageToken, status: booking.status };
  }

  /** The booking was created `ago` before the frozen "now" (createdAt is written by the database clock). */
  async function setCreatedAgo(bookingId: string, ago: number) {
    await db.booking.update({ where: { id: bookingId }, data: { createdAt: new Date(Date.now() - ago) } });
  }

  async function ownerCookie(email = OWNER_EMAIL, fixture = p8) {
    if (!(await db.owner.findUnique({ where: { email } }))) await createOwner(fixture, email);
    return loginAs(email);
  }

  // ---------------------------------------------------------------- API

  describe("POST /api/push/subscriptions (US21.8)", () => {
    it("with a valid bookingToken registers the device on the booking (204, no body)", async () => {
      const booking = await book();
      const response = await subscribe({ pushToken: DEVICE, platform: "android", bookingToken: booking.token });
      expect(response.status).toBe(204);
      expect(response.body).toEqual({});
      const rows = await db.pushSubscription.findMany();
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ pushToken: DEVICE, platform: "ANDROID", bookingId: booking.id, carWashId: null, ownerId: null, disabledAt: null });
    });

    it("is idempotent: repeating refreshes lastSeenAt and reactivates a disabled device, never duplicates", async () => {
      const booking = await book();
      await subscribe({ pushToken: DEVICE, platform: "android", bookingToken: booking.token });
      await db.pushSubscription.updateMany({ data: { disabledAt: new Date() } });
      const later = advance(5 * MINUTE_MS);
      expect((await subscribe({ pushToken: DEVICE, platform: "ios", bookingToken: booking.token })).status).toBe(204);
      const rows = await db.pushSubscription.findMany();
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ platform: "IOS", disabledAt: null });
      expect(rows[0].lastSeenAt.getTime()).toBe(later.getTime());
    });

    it("with an owner session (no bookingToken) registers the device on the owner's car wash, tied to the session", async () => {
      const cookie = await ownerCookie();
      expect((await subscribe({ pushToken: DEVICE, platform: "android" }, { cookie })).status).toBe(204);
      const [row] = await db.pushSubscription.findMany();
      const owner = await db.owner.findUniqueOrThrow({ where: { email: OWNER_EMAIL } });
      expect(row).toMatchObject({ carWashId: p8.carWashId, ownerId: owner.id, bookingId: null });
      expect(row.sessionId).not.toBeNull();
    });

    it("401 without bookingToken and without session (also with a forged cookie); nothing is stored", async () => {
      expect((await subscribe({ pushToken: DEVICE, platform: "android" })).body.error?.code).toBe("UNAUTHENTICATED");
      const forged = await subscribe({ pushToken: DEVICE, platform: "android" }, { cookie: "session=AAAAAAAAAAAA" });
      expect(forged.status).toBe(401);
      expect((await unsubscribe({ pushToken: DEVICE })).status).toBe(401);
      expect(await db.pushSubscription.count()).toBe(0);
    });

    it("404 for a forged, tampered or anonymized booking token, and for a link past its validity window", async () => {
      const booking = await book();
      const tampered = `${booking.id}.${"A".repeat(43)}`;
      for (const bookingToken of ["abc.def", tampered, booking.id]) {
        const response = await subscribe({ pushToken: DEVICE, platform: "android", bookingToken });
        expect(response.status, bookingToken).toBe(404);
        expect(response.body.error?.code).toBe("NOT_FOUND");
      }

      await db.booking.update({ where: { id: booking.id }, data: { anonymizedAt: new Date(), customerName: "Cliente anonimizado" } });
      expect((await subscribe({ pushToken: DEVICE, platform: "android", bookingToken: booking.token })).status).toBe(404);

      const old = await insertBooking(p8, { bayId: p8.bayIds[0], serviceId: p8.simpleWashId, date: addDays(TODAY_TUESDAY, -32), startTime: "09:00", endTime: "09:40" });
      const oldToken = await manageTokenFor(old.id);
      expect((await subscribe({ pushToken: DEVICE, platform: "android", bookingToken: oldToken })).status).toBe(404);
      expect(await db.pushSubscription.count()).toBe(0);
    });

    it("400 VALIDATION_ERROR for a malformed pushToken, an unknown platform or an empty body", async () => {
      const booking = await book();
      for (const pushToken of ["abc", "ExponentPushToken[]", "ExponentPushToken[a b]", `ExponentPushToken[${"a".repeat(200)}]`]) {
        const response = await subscribe({ pushToken, platform: "android", bookingToken: booking.token });
        expect(response.status, pushToken).toBe(400);
        expect(response.body.error?.fields).toHaveProperty("pushToken");
      }
      const platform = await subscribe({ pushToken: DEVICE, platform: "web", bookingToken: booking.token });
      expect(platform.status).toBe(400);
      expect(platform.body.error?.fields).toHaveProperty("platform");
      expect((await subscribe({})).status).toBe(400);
      expect(await db.pushSubscription.count()).toBe(0);
    });

    it("403 FORBIDDEN_ORIGIN from another origin (POST and DELETE); same origin passes", async () => {
      const booking = await book();
      const body = { pushToken: DEVICE, platform: "android", bookingToken: booking.token };
      expect((await subscribe(body, { origin: "https://evil.example" })).body.error?.code).toBe("FORBIDDEN_ORIGIN");
      expect((await unsubscribe(body, { origin: "https://evil.example" })).status).toBe(403);
      expect(await db.pushSubscription.count()).toBe(0);
      expect((await subscribe(body, { origin: "http://localhost" })).status).toBe(204);
    });

    it(`keeps at most ${MAX_DEVICES_PER_BOOKING} devices per booking: the least recently seen leaves, without error (M21-03)`, async () => {
      const booking = await book();
      for (let index = 1; index <= MAX_DEVICES_PER_BOOKING + 2; index++) {
        advance(1000);
        const response = await subscribe({ pushToken: device(index), platform: "android", bookingToken: booking.token });
        expect(response.status).toBe(204);
      }
      const tokens = (await db.pushSubscription.findMany({ where: { bookingId: booking.id } })).map((row) => row.pushToken).sort();
      expect(tokens).toEqual([3, 4, 5, 6, 7].map(device));
    });

    it(`keeps at most ${MAX_DEVICES_PER_OWNER} devices per owner: the oldest leaves, no 409 (M21-04, US21.15)`, async () => {
      const cookie = await ownerCookie();
      for (let index = 1; index <= MAX_DEVICES_PER_OWNER + 1; index++) {
        advance(1000);
        expect((await subscribe({ pushToken: device(index), platform: "android" }, { cookie })).status).toBe(204);
      }
      const tokens = (await db.pushSubscription.findMany({ where: { carWashId: p8.carWashId } })).map((row) => row.pushToken);
      expect(tokens).toHaveLength(MAX_DEVICES_PER_OWNER);
      expect(tokens).not.toContain(device(1));
      expect(tokens).toContain(device(MAX_DEVICES_PER_OWNER + 1));
    });

    it("429 after 300 POSTs per hour per IP (own bucket); DELETE keeps working in its own bucket", async () => {
      const booking = await book();
      const ip = "203.0.113.9";
      const key = await clientKey(pushRequest("POST", {}, { ip }));
      const now = new Date();
      await db.rateLimitHit.createMany({
        data: Array.from({ length: 299 }, () => ({ bucket: `push-subscribe:ip:${key}`, createdAt: now })),
      });
      const body = { pushToken: DEVICE, platform: "android", bookingToken: booking.token };
      expect((await subscribe(body, { ip })).status).toBe(204);
      const blocked = await subscribe(body, { ip });
      expect(blocked.status).toBe(429);
      expect(blocked.body.error?.code).toBe("TOO_MANY_ATTEMPTS");
      expect(Number(blocked.headers.get("retry-after"))).toBeGreaterThan(0);
      // Another IP is not affected.
      expect((await subscribe(body, { ip: "198.51.100.7" })).status).toBe(204);

      // The logout path is never blocked by POSTs from the same NAT.
      expect((await unsubscribe({ pushToken: DEVICE, bookingToken: booking.token }, { ip })).status).toBe(204);
      await db.rateLimitHit.createMany({
        data: Array.from({ length: 29 }, () => ({ bucket: `push-unsubscribe:ip:${key}`, createdAt: now })),
      });
      expect((await unsubscribe({ pushToken: DEVICE, bookingToken: booking.token }, { ip })).status).toBe(429);
    });
  });

  describe("DELETE /api/push/subscriptions (US21.15)", () => {
    it("removes the booking device; repeating is still 204", async () => {
      const booking = await book();
      await subscribe({ pushToken: DEVICE, platform: "android", bookingToken: booking.token });
      expect((await unsubscribe({ pushToken: DEVICE, bookingToken: booking.token })).status).toBe(204);
      expect(await db.pushSubscription.count()).toBe(0);
      expect((await unsubscribe({ pushToken: DEVICE, bookingToken: booking.token })).status).toBe(204);
    });

    it("an owner can only remove devices of their own car wash (no IDOR)", async () => {
      const cookieA = await ownerCookie();
      await subscribe({ pushToken: DEVICE, platform: "android" }, { cookie: cookieA });
      const other = await createP8CarWash({ slug: "other-push" });
      const cookieB = await ownerCookie(OTHER_OWNER_EMAIL, other);
      expect((await unsubscribe({ pushToken: DEVICE }, { cookie: cookieB })).status).toBe(204);
      expect(await db.pushSubscription.count({ where: { carWashId: p8.carWashId } })).toBe(1);
      expect((await unsubscribe({ pushToken: DEVICE }, { cookie: cookieA })).status).toBe(204);
      expect(await db.pushSubscription.count()).toBe(0);
    });

    it("logout deletes the owner device of that session only; the owner's other device keeps it", async () => {
      const cookie1 = await ownerCookie();
      const cookie2 = await loginAs(OWNER_EMAIL);
      await subscribe({ pushToken: device(1), platform: "android" }, { cookie: cookie1 });
      await subscribe({ pushToken: device(2), platform: "ios" }, { cookie: cookie2 });
      expect((await logout(cookie1)).status).toBe(204);
      const tokens = (await db.pushSubscription.findMany()).map((row) => row.pushToken);
      expect(tokens).toEqual([device(2)]);
    });
  });

  // ---------------------------------------------------------------- queue

  describe("critical paths still correct and PUSH queued (US21.2/10/17)", () => {
    it("creating a booking: same 201 response, no overlap, slot taken; owner PUSH OWNER_NEW_BOOKING queued with the booking and SENT after the response", async () => {
      await resetDatabase();
      p8 = await createP8CarWash({ bayCount: 1 });
      const cookie = await ownerCookie();
      await subscribe({ pushToken: DEVICE, platform: "android" }, { cookie });
      afterTasks = captureAfterTasks();

      const booking = await book("10:00");
      expect(booking.status).toBe("PENDING");
      expect(await countOverlappingActiveBookings()).toBe(0);
      expect(slotTimes(await getSlots(p8.slug, p8.simpleWashId, NEXT_WEDNESDAY))).not.toContain("10:00");
      const taken = await postBooking(p8.slug, bookingBody(p8.simpleWashId, at(NEXT_WEDNESDAY, "10:00")));
      expect(taken.status).toBe(409);

      // Queued in the booking transaction (cannot get lost); only the sending is post-response work.
      expect(await ownerPushKinds(booking.id)).toEqual({ OWNER_NEW_BOOKING: "PENDING" });
      expect(afterTasks.pending()).toBeGreaterThan(0);
      advance(1000);
      await afterTasks.runAll();
      expect(await ownerPushKinds(booking.id)).toEqual({ OWNER_NEW_BOOKING: "SENT" });
    });

    it("the owner row exists as soon as POST booking answers, even if the after() tasks never run (and so does the cancellation one)", async () => {
      const cookie = await ownerCookie();
      await subscribe({ pushToken: DEVICE, platform: "android" }, { cookie });
      // Default after(): throws outside a request scope, so no post-response work runs at all.
      stopCapturingAfterTasks();

      const booking = await book("10:00");
      const rows = await ownerPushRows(booking.id);
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ kind: "OWNER_NEW_BOOKING", channel: "PUSH", status: "PENDING", attempts: 0 });

      expect((await cancelByCustomer(booking.token)).status).toBe(200);
      expect((await ownerPushKinds(booking.id)).OWNER_BOOKING_CANCELLED).toBe("PENDING");

      // The cron pass is the safety net and sends it.
      advance(1000);
      await cronDispatch();
      expect((await ownerPushKinds(booking.id)).OWNER_BOOKING_CANCELLED).toBe("SENT");
    });

    it("without any owner device the owner rows are still queued with the booking and the dispatch marks them SKIPPED", async () => {
      afterTasks = captureAfterTasks();
      const booking = await book("10:00");
      // Queued by the booking transaction, before any post-response work.
      expect(await ownerPushKinds(booking.id)).toEqual({ OWNER_NEW_BOOKING: "PENDING" });

      advance(1000);
      await afterTasks.runAll();
      const [created] = await ownerPushRows(booking.id);
      expect(created).toMatchObject({ kind: "OWNER_NEW_BOOKING", status: "SKIPPED", lastError: "no active subscription" });

      expect((await cancelByCustomer(booking.token)).status).toBe(200);
      expect((await ownerPushKinds(booking.id)).OWNER_BOOKING_CANCELLED).toBe("PENDING");
      advance(1000);
      await afterTasks.runAll();
      await cronDispatch();
      expect(await ownerPushKinds(booking.id)).toEqual({ OWNER_NEW_BOOKING: "SKIPPED", OWNER_BOOKING_CANCELLED: "SKIPPED" });
      // Skipped once, never retried.
      expect((await ownerPushRows(booking.id)).every((row) => row.attempts <= 1)).toBe(true);
    });

    it("customer cancellation: same 200 response, slot free at once; owner PUSH OWNER_BOOKING_CANCELLED queued and SENT", async () => {
      await resetDatabase();
      p8 = await createP8CarWash({ bayCount: 1 });
      const cookie = await ownerCookie();
      await subscribe({ pushToken: DEVICE, platform: "android" }, { cookie });
      const booking = await book("10:00");

      afterTasks = captureAfterTasks();
      const response = await cancelByCustomer(booking.token);
      expect(response.status).toBe(200);
      expect((response.body.booking as { status: string }).status).toBe("CANCELLED");
      expect(slotTimes(await getSlots(p8.slug, p8.simpleWashId, NEXT_WEDNESDAY))).toContain("10:00");

      advance(1000);
      await afterTasks.runAll();
      const kinds = await ownerPushKinds(booking.id);
      expect(kinds.OWNER_BOOKING_CANCELLED).toBe("SENT");
    });

    it("a push failure never changes the booking response (Expo down during the after() dispatch)", async () => {
      const cookie = await ownerCookie();
      await subscribe({ pushToken: DEVICE, platform: "android" }, { cookie });
      captureLogs();
      mockExpo({ sendStatus: 500 });
      afterTasks = captureAfterTasks();
      const booking = await book("10:00");
      expect(booking.status).toBe("PENDING");
      advance(1000);
      await expect(afterTasks.runAll()).resolves.toBeUndefined();
      const [row] = await ownerPushRows(booking.id);
      expect(row).toMatchObject({ kind: "OWNER_NEW_BOOKING", status: "PENDING", attempts: 1 });
      expect((await db.booking.findUniqueOrThrow({ where: { id: booking.id } })).status).toBe("PENDING");
    });

    it("owner push does not depend on whatsappNotificationsEnabled (US21.10)", async () => {
      await db.carWash.update({ where: { id: p8.carWashId }, data: { whatsappNotificationsEnabled: false } });
      const cookie = await ownerCookie();
      await subscribe({ pushToken: DEVICE, platform: "android" }, { cookie });
      afterTasks = captureAfterTasks();
      const booking = await book();
      advance(1000);
      await afterTasks.runAll();
      expect(await ownerPushKinds(booking.id)).toEqual({ OWNER_NEW_BOOKING: "SENT" });
    });

    it("after logout (or with an expired session) the owner device gets no new-booking push (US21.15)", async () => {
      const cookie = await ownerCookie();
      await subscribe({ pushToken: DEVICE, platform: "android" }, { cookie });
      await logout(cookie);
      afterTasks = captureAfterTasks();
      const first = await book("09:00");
      advance(1000);
      await afterTasks.runAll();
      // The row is queued anyway (single insert in the booking transaction) and skipped: no live device.
      expect(await ownerPushRows(first.id)).toMatchObject([
        { kind: "OWNER_NEW_BOOKING", status: "SKIPPED", lastError: "no active subscription" },
      ]);

      const cookie2 = await loginAs(OWNER_EMAIL);
      await subscribe({ pushToken: DEVICE, platform: "android" }, { cookie: cookie2 });
      await db.session.updateMany({ data: { expiresAt: new Date(Date.now() - 1000) } });
      const second = await book("10:00");
      advance(1000);
      await afterTasks.runAll();
      expect(await ownerPushRows(second.id)).toMatchObject([
        { kind: "OWNER_NEW_BOOKING", status: "SKIPPED", lastError: "no active subscription" },
      ]);
    });

    it("owner cancellation sends no owner push; the subscribed customer gets BOOKING_CANCELLED_BY_OWNER", async () => {
      const cookie = await ownerCookie();
      await subscribe({ pushToken: device(1), platform: "android" }, { cookie });
      const booking = await book();
      await setCreatedAgo(booking.id, 2 * HOUR_MS); // no first notice on subscribe
      await subscribe({ pushToken: device(2), platform: "android", bookingToken: booking.token });
      afterTasks = captureAfterTasks();
      expect((await transition(cookie, booking.id, "cancel")).status).toBe(200);
      await afterTasks.runAll();
      expect(await ownerPushKinds(booking.id)).not.toHaveProperty("OWNER_BOOKING_CANCELLED");
      expect(await pushKinds(booking.id)).toHaveProperty("BOOKING_CANCELLED_BY_OWNER");
    });

    it("customer push (confirmed, ready) does not depend on the WhatsApp opt-in (US21.9)", async () => {
      const cookie = await ownerCookie();
      const booking = await book("09:00", { whatsappOptIn: false });
      await setCreatedAgo(booking.id, 2 * HOUR_MS);
      await subscribe({ pushToken: DEVICE, platform: "android", bookingToken: booking.token });
      expect((await transition(cookie, booking.id, "confirm")).status).toBe(200);
      advance(1000);
      await dispatchNotifications(new Date());
      expect(await pushKinds(booking.id)).toEqual({ BOOKING_CONFIRMED: "SENT" });
      expect(await db.notification.count({ where: { bookingId: booking.id, channel: "WHATSAPP" } })).toBe(0);
    });

    it("BOOKING_EXPIRED goes by push when an unconfirmed booking expires (US16)", async () => {
      const booking = await book();
      await setCreatedAgo(booking.id, 2 * HOUR_MS);
      await subscribe({ pushToken: DEVICE, platform: "android", bookingToken: booking.token });
      await db.booking.update({ where: { id: booking.id }, data: { pendingExpiresAt: new Date(Date.now() - MINUTE_MS) } });
      await purgeExpiredData(new Date());
      expect(await pushKinds(booking.id)).toEqual({ BOOKING_EXPIRED: "PENDING" });
    });

    it("an anonymized booking gets no PUSH row, and a queued one is skipped", async () => {
      const booking = await book();
      await setCreatedAgo(booking.id, 2 * HOUR_MS);
      await subscribe({ pushToken: DEVICE, platform: "android", bookingToken: booking.token });
      await db.notification.create({ data: { bookingId: booking.id, kind: "BOOKING_RECEIVED", channel: "PUSH", sendAfter: new Date() } });
      await db.booking.update({ where: { id: booking.id }, data: { anonymizedAt: new Date() } });
      advance(1000);
      await dispatchNotifications(new Date());
      expect(await pushKinds(booking.id)).toEqual({ BOOKING_RECEIVED: "SKIPPED" });
    });
  });

  describe("first notice when the device subscribes (docs/api.md 'Primeiro aviso por push')", () => {
    it("PENDING booking created < 1 h ago: one BOOKING_RECEIVED PUSH, even after repeated subscriptions", async () => {
      const booking = await book();
      await setCreatedAgo(booking.id, 10 * MINUTE_MS);
      for (let index = 1; index <= 3; index++) {
        await subscribe({ pushToken: device(index), platform: "android", bookingToken: booking.token });
      }
      await subscribe({ pushToken: device(1), platform: "android", bookingToken: booking.token });
      const rows = await pushRows(booking.id);
      expect(rows.map((row) => row.kind)).toEqual(["BOOKING_RECEIVED"]);
    });

    it("CONFIRMED booking created < 1 h ago gets BOOKING_CONFIRMED", async () => {
      await db.carWash.update({ where: { id: p8.carWashId }, data: { autoConfirmBookings: true } });
      const booking = await book();
      expect(booking.status).toBe("CONFIRMED");
      await setCreatedAgo(booking.id, 10 * MINUTE_MS);
      await subscribe({ pushToken: DEVICE, platform: "android", bookingToken: booking.token });
      expect(Object.keys(await pushKinds(booking.id))).toEqual(["BOOKING_CONFIRMED"]);
    });

    it("no first notice for a booking created more than 1 h ago, already started, or READY/CANCELLED", async () => {
      const old = await book("09:00");
      await setCreatedAgo(old.id, 61 * MINUTE_MS);
      await subscribe({ pushToken: DEVICE, platform: "android", bookingToken: old.token });
      expect(await pushRows(old.id)).toHaveLength(0);

      const started = await insertBooking(p8, { bayId: p8.bayIds[0], serviceId: p8.simpleWashId, date: TODAY_TUESDAY, startTime: "08:40", endTime: "09:20", status: "PENDING" });
      await setCreatedAgo(started.id, 10 * MINUTE_MS);
      await subscribe({ pushToken: DEVICE, platform: "android", bookingToken: await manageTokenFor(started.id) });
      expect(await pushRows(started.id)).toHaveLength(0);

      const cancelled = await insertBooking(p8, { bayId: p8.bayIds[1], serviceId: p8.simpleWashId, date: NEXT_WEDNESDAY, startTime: "13:00", endTime: "13:40", status: "CANCELLED" });
      await setCreatedAgo(cancelled.id, 10 * MINUTE_MS);
      await subscribe({ pushToken: DEVICE, platform: "android", bookingToken: await manageTokenFor(cancelled.id) });
      expect(await pushRows(cancelled.id)).toHaveLength(0);
    });
  });

  // ---------------------------------------------------------------- dispatch

  describe("dispatching PUSH rows", () => {
    async function subscribedBooking(tokens = [DEVICE]) {
      const booking = await book();
      await setCreatedAgo(booking.id, 10 * MINUTE_MS);
      for (const pushToken of tokens) await subscribe({ pushToken, platform: "android", bookingToken: booking.token });
      advance(MINUTE_MS);
      return booking;
    }

    it("SENT: the Expo payload keeps the text private and data.url = /reserva/<token> (US21.16); logs mask the token", async () => {
      const logs = captureLogs();
      const expo = mockExpo();
      const booking = await subscribedBooking();
      const result = await dispatchNotifications(new Date());
      expect(result.sent).toBe(1);
      expect(await pushKinds(booking.id)).toEqual({ BOOKING_RECEIVED: "SENT" });

      expect(expo.sent).toHaveLength(1);
      const [message] = expo.sent;
      expect(message.to).toBe(DEVICE);
      expect(message.data).toEqual({ url: `/reserva/${booking.token}`, kind: "BOOKING_RECEIVED" });
      const text = `${message.title} ${message.body}`;
      expect(text).toContain(`Car wash ${p8.slug}`);
      expect(text).toContain("Maria");
      expect(text).toContain(WHEN);
      for (const secret of ["Silva", CUSTOMER.whatsapp, TEST_PLATE, booking.token, "/reserva/", "http"]) {
        expect(text).not.toContain(secret);
      }
      expect(logs.join("\n")).not.toContain(DEVICE);
      // A ticket is kept for the receipt check.
      expect(await db.pushTicket.count({ where: { pushToken: DEVICE } })).toBe(1);
    });

    it("owner push: first name only and data.url = /dashboard", async () => {
      captureLogs();
      const expo = mockExpo();
      const cookie = await ownerCookie();
      await subscribe({ pushToken: DEVICE, platform: "android" }, { cookie });
      afterTasks = captureAfterTasks();
      await book();
      advance(1000);
      await afterTasks.runAll();
      const owner = expo.sent.find((message) => message.data.kind === "OWNER_NEW_BOOKING");
      expect(owner?.data.url).toBe("/dashboard");
      expect(owner?.body).toContain("Maria");
      expect(owner?.body).not.toContain("Silva");
      expect(owner?.body).not.toContain(CUSTOMER.whatsapp);
      expect(owner?.body).not.toContain(TEST_PLATE);
    });

    it("SKIPPED 'no active subscription' when the device was removed before dispatch", async () => {
      const booking = await subscribedBooking();
      await db.pushSubscription.deleteMany();
      await dispatchNotifications(new Date());
      const [row] = await pushRows(booking.id);
      expect(row).toMatchObject({ status: "SKIPPED", lastError: "no active subscription" });
    });

    it("temporary Expo failure: stays PENDING, retried in 5 min, then 30 min, then FAILED after 3 attempts", async () => {
      captureLogs();
      mockExpo({ sendStatus: 503 });
      const booking = await subscribedBooking();
      await dispatchNotifications(new Date());
      let [row] = await pushRows(booking.id);
      expect(row).toMatchObject({ status: "PENDING", attempts: 1 });
      expect(row.lastError).toMatch(/expo http 503/);
      expect(row.sendAfter.getTime()).toBe(Date.now() + 5 * MINUTE_MS);

      advance(5 * MINUTE_MS);
      await dispatchNotifications(new Date());
      [row] = await pushRows(booking.id);
      expect(row).toMatchObject({ status: "PENDING", attempts: 2 });
      expect(row.sendAfter.getTime()).toBe(Date.now() + 30 * MINUTE_MS);

      advance(30 * MINUTE_MS);
      await dispatchNotifications(new Date());
      [row] = await pushRows(booking.id);
      expect(row).toMatchObject({ status: "FAILED", attempts: 3 });
      // The device is kept: a temporary failure is not a dead token.
      expect(await db.pushSubscription.count({ where: { disabledAt: null } })).toBe(1);
    });

    it("partial failure: SENT with the error recorded, no retry (would duplicate on the other device)", async () => {
      captureLogs();
      const expo = mockExpo({ tickets: { [device(2)]: "MessageRateExceeded" } });
      const booking = await subscribedBooking([device(1), device(2)]);
      await dispatchNotifications(new Date());
      const [row] = await pushRows(booking.id);
      expect(row.status).toBe("SENT");
      expect(row.lastError).toMatch(/^partial: 1 device/);
      advance(HOUR_MS);
      await dispatchNotifications(new Date());
      expect(expo.sent).toHaveLength(2);
    });

    it("DeviceNotRegistered on send disables the token, except a subscription refreshed after the send started", async () => {
      captureLogs();
      mockExpo({ tickets: { [DEVICE]: "DeviceNotRegistered" } });
      const booking = await subscribedBooking();
      // Same physical device subscribed to another booking just now (lastSeenAt not before this dispatch).
      const other = await book("11:00");
      const now = new Date();
      await db.pushSubscription.create({ data: { pushToken: DEVICE, platform: "ANDROID", bookingId: other.id, lastSeenAt: now } });

      await dispatchNotifications(now);
      const [row] = await pushRows(booking.id);
      expect(row).toMatchObject({ status: "SKIPPED", lastError: "no active subscription" });
      const subs = await db.pushSubscription.findMany({ orderBy: { lastSeenAt: "asc" } });
      expect(subs[0].bookingId).toBe(booking.id);
      expect(subs[0].disabledAt).not.toBeNull();
      expect(subs[1].bookingId).toBe(other.id);
      expect(subs[1].disabledAt).toBeNull();
    });

    it("a malformed stored token is disabled and the notice is SKIPPED at once (no 3 attempts)", async () => {
      captureLogs();
      const expo = mockExpo();
      const booking = await book();
      await db.pushSubscription.create({ data: { pushToken: "ExponentPushToken[bad token]", platform: "ANDROID", bookingId: booking.id, lastSeenAt: new Date(Date.now() - HOUR_MS) } });
      await db.notification.create({ data: { bookingId: booking.id, kind: "BOOKING_RECEIVED", channel: "PUSH", sendAfter: new Date() } });
      await dispatchNotifications(new Date());
      expect(expo.sent).toHaveLength(0);
      const [row] = await pushRows(booking.id);
      expect(row).toMatchObject({ status: "SKIPPED", attempts: 1 });
      expect((await db.pushSubscription.findFirstOrThrow()).disabledAt).not.toBeNull();
    });

    it("M21-02: production without EXPO_ACCESS_TOKEN → SKIPPED 'push not configured', device kept, no network", async () => {
      captureLogs();
      const expo = mockExpo();
      const cookie = await ownerCookie();
      await subscribe({ pushToken: DEVICE, platform: "android" }, { cookie });
      // The owner row is queued by the booking transaction itself.
      const booking = await book();
      expect(await ownerPushKinds(booking.id)).toEqual({ OWNER_NEW_BOOKING: "PENDING" });
      vi.stubEnv("NODE_ENV", "production");
      vi.stubEnv("EXPO_ACCESS_TOKEN", "");
      advance(1000);
      await dispatchNotifications(new Date());
      vi.stubEnv("NODE_ENV", "test");
      expect(expo.sent).toHaveLength(0);
      const [row] = await ownerPushRows(booking.id);
      expect(row).toMatchObject({ status: "SKIPPED", lastError: "push not configured", attempts: 1 });
      expect((await db.pushSubscription.findFirstOrThrow()).disabledAt).toBeNull();
    });

    it("a stale notice is skipped (confirmed push after the booking was cancelled)", async () => {
      const booking = await subscribedBooking();
      await db.booking.update({ where: { id: booking.id }, data: { status: "CANCELLED", cancelledAt: new Date() } });
      await dispatchNotifications(new Date());
      expect(await pushKinds(booking.id)).toEqual({ BOOKING_RECEIVED: "SKIPPED" });
    });
  });

  describe("Expo receipts are read only by the cron pass", () => {
    it("DeviceNotRegistered in a receipt disables subscriptions not refreshed since the ticket; old tickets are deleted", async () => {
      captureLogs();
      const expo = mockExpo({ receipts: { "ticket-dead": { status: "error", details: { error: "DeviceNotRegistered" } } } });
      const booking = await book();
      const other = await book("11:00");
      const now = Date.now();
      await db.pushSubscription.create({ data: { pushToken: DEVICE, platform: "ANDROID", bookingId: booking.id, lastSeenAt: new Date(now - HOUR_MS) } });
      // Re-subscribed after the ticket was created: alive.
      await db.pushSubscription.create({ data: { pushToken: DEVICE, platform: "ANDROID", bookingId: other.id, lastSeenAt: new Date(now - 5 * MINUTE_MS) } });
      await db.pushTicket.createMany({
        data: [
          { ticketId: "ticket-dead", pushToken: DEVICE, createdAt: new Date(now - 20 * MINUTE_MS) },
          { ticketId: "ticket-not-ready", pushToken: device(9), createdAt: new Date(now - 20 * MINUTE_MS) },
          { ticketId: "ticket-too-new", pushToken: device(9), createdAt: new Date(now - 5 * MINUTE_MS) },
          { ticketId: "ticket-expired", pushToken: device(9), createdAt: new Date(now - 25 * HOUR_MS) },
        ],
      });

      // The post-booking dispatch (no maintenance) never reads receipts.
      await dispatchNotifications(new Date());
      expect(expo.receiptRequests).toHaveLength(0);
      expect(await db.pushTicket.count()).toBe(4);

      await cronDispatch();
      expect(expo.receiptRequests).toHaveLength(1);
      expect(expo.receiptRequests[0].sort()).toEqual(["ticket-dead", "ticket-expired", "ticket-not-ready"]);
      const subs = await db.pushSubscription.findMany();
      expect(subs.find((s) => s.bookingId === booking.id)?.disabledAt).not.toBeNull();
      expect(subs.find((s) => s.bookingId === other.id)?.disabledAt).toBeNull();
      const left = (await db.pushTicket.findMany()).map((t) => t.ticketId).sort();
      expect(left).toEqual(["ticket-not-ready", "ticket-too-new"]);
    });
  });

  describe("REMINDER by push (cron)", () => {
    it("queues a PUSH reminder even when the WhatsApp reminder already exists (NOT EXISTS per channel), and sends it", async () => {
      const booking = await insertBooking(p8, { bayId: p8.bayIds[0], serviceId: p8.simpleWashId, date: TODAY_TUESDAY, startTime: "09:40", endTime: "10:20", status: "CONFIRMED" });
      await db.booking.update({ where: { id: booking.id }, data: { whatsappOptIn: true, createdAt: new Date(Date.now() - 3 * DAY_MS) } });
      await db.notification.create({ data: { bookingId: booking.id, kind: "REMINDER", channel: "WHATSAPP", status: "SENT", sendAfter: new Date() } });
      await db.pushSubscription.create({ data: { pushToken: DEVICE, platform: "ANDROID", bookingId: booking.id, lastSeenAt: new Date(Date.now() - HOUR_MS) } });

      // Not on the post-booking dispatch.
      expect((await dispatchNotifications(new Date())).remindersQueued).toBe(0);
      const result = await cronDispatch();
      expect(result.remindersQueued).toBe(1);
      expect(await pushKinds(booking.id)).toEqual({ REMINDER: "SENT" });
      // Second cron pass: no duplicate.
      expect((await cronDispatch()).remindersQueued).toBe(0);
    });

    it("no push reminder for a booking made less than 2 h before the start or without an active device", async () => {
      const late = await insertBooking(p8, { bayId: p8.bayIds[0], serviceId: p8.simpleWashId, date: TODAY_TUESDAY, startTime: "09:40", endTime: "10:20", status: "CONFIRMED" });
      await db.booking.update({ where: { id: late.id }, data: { createdAt: new Date(Date.now() - HOUR_MS) } });
      await db.pushSubscription.create({ data: { pushToken: DEVICE, platform: "ANDROID", bookingId: late.id } });
      const disabled = await insertBooking(p8, { bayId: p8.bayIds[1], serviceId: p8.simpleWashId, date: TODAY_TUESDAY, startTime: "09:40", endTime: "10:20", status: "CONFIRMED" });
      await db.booking.update({ where: { id: disabled.id }, data: { createdAt: new Date(Date.now() - 3 * DAY_MS) } });
      await db.pushSubscription.create({ data: { pushToken: device(2), platform: "ANDROID", bookingId: disabled.id, disabledAt: new Date() } });
      expect((await cronDispatch()).remindersQueued).toBe(0);
    });
  });

  // ---------------------------------------------------------------- retention

  describe("retention (US21.18, M21-10)", () => {
    it("purge deletes customer devices 30 days after the booking ends and keeps the younger ones", async () => {
      const ended31 = await insertBooking(p8, { bayId: p8.bayIds[0], serviceId: p8.simpleWashId, date: addDays(TODAY_TUESDAY, -31), startTime: "08:00", endTime: "08:40" });
      const ended29 = await insertBooking(p8, { bayId: p8.bayIds[0], serviceId: p8.simpleWashId, date: addDays(TODAY_TUESDAY, -29), startTime: "08:00", endTime: "08:40" });
      await db.pushSubscription.createMany({
        data: [
          { pushToken: device(1), platform: "ANDROID", bookingId: ended31.id },
          { pushToken: device(2), platform: "ANDROID", bookingId: ended29.id },
        ],
      });
      await purgeExpiredData(new Date());
      expect((await db.pushSubscription.findMany()).map((row) => row.bookingId)).toEqual([ended29.id]);
    });

    it("purge removes owner devices whose session expired (cascade)", async () => {
      const cookie = await ownerCookie();
      await subscribe({ pushToken: DEVICE, platform: "android" }, { cookie });
      await db.session.updateMany({ data: { expiresAt: new Date(Date.now() - 1000) } });
      await purgeExpiredData(new Date());
      expect(await db.pushSubscription.count()).toBe(0);
    });

    it("the database refuses a subscription without a single target or an owner device without session", async () => {
      const booking = await book();
      await expect(db.pushSubscription.create({ data: { pushToken: DEVICE, platform: "ANDROID" } })).rejects.toThrow();
      await expect(
        db.pushSubscription.create({ data: { pushToken: DEVICE, platform: "ANDROID", bookingId: booking.id, carWashId: p8.carWashId } }),
      ).rejects.toThrow();
      await expect(db.pushSubscription.create({ data: { pushToken: DEVICE, platform: "ANDROID", carWashId: p8.carWashId } })).rejects.toThrow();
    });
  });
});
