/**
 * US23: booking notices only by push in the app, no more WhatsApp notices (docs/user-stories.md,
 * criteria 1, 3, 4, 7, 8 and the API part of 9), against the "reservajato_test" database.
 *
 * Every test runs with the WhatsApp provider in "meta" mode and a stubbed fetch, so any call the
 * code makes to the WhatsApp Cloud API (customer notices through the outbox, owner alerts, the
 * verification sender) is recorded here and nothing leaves the machine. Push uses the log provider.
 * Post-response work (next/server after()) is captured and run explicitly, so an alert scheduled
 * after the response cannot hide from the assertions.
 *
 * Loaded by tests/api/integration.test.ts. A skipped run is NOT an approval.
 */
import { existsSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as postPushRoute } from "@/app/api/push/subscriptions/route";
import { GET as dispatchRoute } from "@/app/api/internal/notifications/dispatch/route";
import { POST as maintenanceRoute } from "@/app/api/internal/maintenance/route";
import { GET as getPublicBookingRoute } from "@/app/api/public/bookings/[token]/route";
import { POST as cancelPublicBookingRoute } from "@/app/api/public/bookings/[token]/cancel/route";
import { GET as getOwnerCarWashRoute, PUT as putOwnerCarWashRoute } from "@/app/api/owner/car-wash/route";
import { POST as startClaimRoute } from "@/app/api/public/claims/route";
import { POST as verifyClaimRoute } from "@/app/api/public/claims/[claimId]/verify/route";
import { POST as removalRequestRoute } from "@/app/api/public/car-washes/[slug]/removal-request/route";
import { captureAfterTasks, stopCapturingAfterTasks, type CapturedAfterTasks } from "./helpers/afterTasks";
import { createOwner, listBookings, loginAs, transition } from "./helpers/ownerApi";
import { createP8CarWash, insertBooking, P8_OWNER_WHATSAPP, type P8CarWash } from "./helpers/p8CarWash";
import { at, bookingBody, freezeNow, getCarWash, postBooking, restoreClock } from "./helpers/publicApi";
import { db, isTestDatabaseConfigured, resetDatabase } from "./helpers/testDatabase";
import { addDays, localToUtc, upcomingWeekday } from "../helpers/time";

// Same convention as the other notification suites: the outbox compares send_after with the frozen
// app "now", so "today" is always ahead of the real date.
const TODAY_TUESDAY = upcomingWeekday(2, 7);
const NEXT_WEDNESDAY = addDays(TODAY_TUESDAY, 8);
const CRON_SECRET = "test-cron-secret-us23-0123456789abcdef";
const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;
const OWNER_EMAIL = "owner-us23@example.com";
const CUSTOMER = { name: "Maria Silva", whatsapp: "11977773333" };
const OWNER_DEVICE = "ExponentPushToken[qaUs23OwnerDevice]";
const CUSTOMER_DEVICE = "ExponentPushToken[qaUs23CustomerDevice]";
const META_HOST = "graph.facebook.com";

// US18 fixtures (criterion 4): two imported profiles with distinct official contacts.
const CLAIM_CNPJ = "12345678000195";
const REMOVAL_CNPJ = "98765432000110";
const CLAIM_PHONE = "31987654325";
const REMOVAL_PHONE = "31987650011";

interface RawResponse {
  status: number;
  body: { error?: { code: string; message: string; fields?: Record<string, string> } } & Record<string, unknown>;
  text: string;
}

async function toRaw(response: Response): Promise<RawResponse> {
  const text = await response.text();
  return { status: response.status, body: text ? JSON.parse(text) : {}, text };
}

interface MetaCall {
  url: string;
  payload: { to?: string; type?: string; text?: { body: string }; template?: { name: string } };
}

/**
 * WhatsApp Cloud API stand-in: every request to graph.facebook.com is recorded and answered with
 * success, so a call that should not happen is never hidden by a provider error.
 */
function stubWhatsAppProvider(): MetaCall[] {
  const calls: MetaCall[] = [];
  vi.stubEnv("WHATSAPP_PROVIDER", "meta");
  vi.stubEnv("WHATSAPP_ACCESS_TOKEN", "test-meta-token-us23");
  vi.stubEnv("WHATSAPP_PHONE_NUMBER_ID", "1234567890");
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (!url.includes(META_HOST)) throw new Error(`unexpected network call in test: ${url}`);
      calls.push({ url, payload: JSON.parse(String(init?.body ?? "{}")) });
      return new Response(JSON.stringify({ messages: [{ id: `wamid.us23-${calls.length}` }] }), { status: 200 });
    }),
  );
  return calls;
}

function tokenContext(token: string) {
  return { params: Promise.resolve({ token }) };
}

async function cancelByCustomer(token: string): Promise<RawResponse> {
  return toRaw(
    await cancelPublicBookingRoute(
      new Request(`http://localhost/api/public/bookings/${token}/cancel`, { method: "POST" }),
      tokenContext(token) as Parameters<typeof cancelPublicBookingRoute>[1],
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

async function runMaintenance() {
  const response = await toRaw(
    await maintenanceRoute(
      new Request("http://localhost/api/internal/maintenance", {
        method: "POST",
        headers: { authorization: `Bearer ${CRON_SECRET}` },
      }),
    ),
  );
  expect(response.status).toBe(200);
  return response.body as { expiredPendingBookings: number };
}

async function subscribeDevice(pushToken: string, options: { bookingToken?: string; cookie?: string }) {
  const headers = new Headers({ "content-type": "application/json" });
  if (options.cookie) headers.set("cookie", options.cookie);
  const body = { pushToken, platform: "android", ...(options.bookingToken && { bookingToken: options.bookingToken }) };
  const response = await postPushRoute(
    new Request("http://localhost/api/push/subscriptions", { method: "POST", headers, body: JSON.stringify(body) }),
  );
  expect(response.status).toBe(204);
}

/** Moves the frozen clock forward. */
function advance(ms: number): void {
  vi.setSystemTime(new Date(Date.now() + ms));
}

async function whatsappRows() {
  return db.notification.findMany({ where: { channel: "WHATSAPP" }, orderBy: { createdAt: "asc" } });
}

const OWNER_KINDS = ["OWNER_NEW_BOOKING", "OWNER_BOOKING_CANCELLED"] as const;

/** Customer PUSH rows by kind (owner rows are queued with every booking, with or without a device). */
async function pushKinds(bookingId: string): Promise<Record<string, string>> {
  const rows = await db.notification.findMany({
    where: { bookingId, channel: "PUSH", kind: { notIn: [...OWNER_KINDS] } },
    orderBy: { createdAt: "asc" },
  });
  return Object.fromEntries(rows.map((row) => [row.kind, row.status]));
}

/** Owner PUSH rows by kind. */
async function ownerPushKinds(bookingId: string): Promise<Record<string, string>> {
  const rows = await db.notification.findMany({
    where: { bookingId, channel: "PUSH", kind: { in: [...OWNER_KINDS] } },
    orderBy: { createdAt: "asc" },
  });
  return Object.fromEntries(rows.map((row) => [row.kind, row.status]));
}

/**
 * PUT /api/public/bookings/{token}/notifications as Next.js would answer it: without a route file at
 * that path the answer is 404; a route file without PUT answers 405. Loaded at run time so the
 * suite keeps compiling once the route is deleted.
 */
const NOTIFICATIONS_ROUTE_DIR = join(process.cwd(), "src", "app", "api", "public", "bookings", "[token]", "notifications");

async function putBookingNotifications(token: string, body: unknown): Promise<number> {
  const routeFile = ["route.ts", "route.tsx", "route.js"].map((name) => join(NOTIFICATIONS_ROUTE_DIR, name)).find(existsSync);
  if (!routeFile) return 404;
  type RouteModule = { PUT?: (request: Request, context: unknown) => Promise<Response> };
  const routeModule = (await import(/* @vite-ignore */ routeFile)) as RouteModule;
  if (typeof routeModule.PUT !== "function") return 405;
  const response = await routeModule.PUT(
    new Request(`http://localhost/api/public/bookings/${token}/notifications`, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
    tokenContext(token),
  );
  return response.status;
}

describe.skipIf(!isTestDatabaseConfigured())("US23 booking notices only by push (reservajato_test database)", () => {
  let p8: P8CarWash;
  let meta: MetaCall[];
  let afterTasks: CapturedAfterTasks;

  beforeEach(async () => {
    await resetDatabase();
    freezeNow(TODAY_TUESDAY, "09:00");
    vi.stubEnv("PUSH_PROVIDER", "log");
    vi.stubEnv("CRON_SECRET", CRON_SECRET);
    meta = stubWhatsAppProvider();
    p8 = await createP8CarWash();
    // Worst case for US23.1: every old WhatsApp switch is on and the owner number is valid.
    const carWash = await db.carWash.findUniqueOrThrow({ where: { id: p8.carWashId } });
    expect(carWash.whatsappNotificationsEnabled).toBe(true);
    expect(carWash.ownerWhatsapp).toBe(P8_OWNER_WHATSAPP);
    afterTasks = captureAfterTasks();
  });

  afterEach(() => {
    stopCapturingAfterTasks();
    restoreClock();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  /** Public booking on NEXT_WEDNESDAY (simple wash) by Maria, opting in to the old WhatsApp notices by default. */
  async function book(time = "09:00", whatsappOptIn: unknown = true) {
    const body = bookingBody(p8.simpleWashId, at(NEXT_WEDNESDAY, time), { customer: { ...CUSTOMER } });
    const response = await postBooking(
      p8.slug,
      whatsappOptIn === undefined ? body : ({ ...body, whatsappOptIn } as unknown as typeof body),
    );
    expect(response.status).toBe(201);
    const booking = response.body.booking!;
    return { id: booking.id, token: booking.manageToken, status: booking.status, response: response.body.booking! };
  }

  async function ownerCookie(): Promise<string> {
    if (!(await db.owner.findUnique({ where: { email: OWNER_EMAIL } }))) await createOwner(p8, OWNER_EMAIL);
    return loginAs(OWNER_EMAIL);
  }

  /** Owner logged in with the app: an active owner device on the car wash. */
  async function ownerWithDevice(): Promise<string> {
    const cookie = await ownerCookie();
    await subscribeDevice(OWNER_DEVICE, { cookie });
    return cookie;
  }

  /** Customer app device on the booking; the booking is aged first so subscribing adds no "first notice". */
  async function customerDevice(booking: { id: string; token: string }) {
    await db.booking.update({ where: { id: booking.id }, data: { createdAt: new Date(Date.now() - 2 * HOUR_MS) } });
    await subscribeDevice(CUSTOMER_DEVICE, { bookingToken: booking.token });
  }

  /** Everything that would run after the response, then the cron pass. */
  async function settle() {
    advance(1000);
    await afterTasks.runAll();
    await cronDispatch();
  }

  async function expectNoWhatsApp() {
    expect(await whatsappRows()).toEqual([]);
    expect(meta.map((call) => `${call.payload.type} to ${call.payload.to}`)).toEqual([]);
  }

  describe("US23.1 no booking event sends WhatsApp for an ACTIVE car wash; push keeps going (US23.2)", () => {
    it("PENDING booking created with whatsappOptIn: no WHATSAPP notice, no owner WhatsApp alert; owner gets OWNER_NEW_BOOKING by push", async () => {
      await ownerWithDevice();
      const booking = await book("09:00");
      expect(booking.status).toBe("PENDING");

      await settle();

      await expectNoWhatsApp();
      expect(await ownerPushKinds(booking.id)).toEqual({ OWNER_NEW_BOOKING: "SENT" });
    });

    it("auto-confirmed booking: no WHATSAPP notice, no owner WhatsApp alert; owner gets OWNER_NEW_BOOKING by push", async () => {
      await db.carWash.update({ where: { id: p8.carWashId }, data: { autoConfirmBookings: true } });
      await ownerWithDevice();
      const booking = await book("09:00");
      expect(booking.status).toBe("CONFIRMED");

      await settle();

      await expectNoWhatsApp();
      expect(await ownerPushKinds(booking.id)).toEqual({ OWNER_NEW_BOOKING: "SENT" });
    });

    it("owner confirms and marks READY: no WhatsApp; the customer device gets BOOKING_CONFIRMED and CAR_READY by push", async () => {
      const cookie = await ownerCookie();
      const booking = await book("09:00");
      await customerDevice(booking);

      expect((await transition(cookie, booking.id, "confirm")).status).toBe(200);
      await settle();
      expect((await transition(cookie, booking.id, "ready")).status).toBe(200);
      await settle();

      await expectNoWhatsApp();
      expect(await pushKinds(booking.id)).toEqual({ BOOKING_CONFIRMED: "SENT", CAR_READY: "SENT" });
    });

    it("owner cancels: no WhatsApp; the customer device gets BOOKING_CANCELLED_BY_OWNER by push", async () => {
      const cookie = await ownerCookie();
      const booking = await book("09:00");
      await customerDevice(booking);

      expect((await transition(cookie, booking.id, "cancel", { reason: "Rain" })).status).toBe(200);
      await settle();

      await expectNoWhatsApp();
      expect(await pushKinds(booking.id)).toEqual({ BOOKING_CANCELLED_BY_OWNER: "SENT" });
    });

    it("reminder 1 h before a CONFIRMED booking with whatsappOptIn: no WHATSAPP REMINDER; the PUSH REMINDER is sent", async () => {
      const booking = await insertBooking(p8, {
        bayId: p8.bayIds[0],
        serviceId: p8.simpleWashId,
        date: NEXT_WEDNESDAY,
        startTime: "10:00",
        endTime: "10:40",
        status: "CONFIRMED",
        customerWhatsapp: CUSTOMER.whatsapp,
        customerName: CUSTOMER.name,
      });
      await db.booking.update({
        where: { id: booking.id },
        data: {
          whatsappOptIn: true,
          whatsappOptInAt: localToUtc(TODAY_TUESDAY, "09:00", "America/Sao_Paulo"),
          createdAt: localToUtc(TODAY_TUESDAY, "09:00", "America/Sao_Paulo"),
        },
      });
      await db.pushSubscription.create({ data: { pushToken: CUSTOMER_DEVICE, platform: "ANDROID", bookingId: booking.id } });

      freezeNow(NEXT_WEDNESDAY, "09:05");
      await cronDispatch();

      await expectNoWhatsApp();
      expect(await pushKinds(booking.id)).toEqual({ REMINDER: "SENT" });
    });

    it("PENDING booking expires (US16): no WHATSAPP BOOKING_EXPIRED; the customer device gets it by push", async () => {
      const booking = await book("09:00");
      await customerDevice(booking);
      await db.booking.update({ where: { id: booking.id }, data: { pendingExpiresAt: new Date(Date.now() - MINUTE_MS) } });

      expect((await runMaintenance()).expiredPendingBookings).toBe(1);
      await settle();

      expect(await db.booking.findUniqueOrThrow({ where: { id: booking.id } })).toMatchObject({
        status: "CANCELLED",
        cancelledBy: "SYSTEM",
      });
      await expectNoWhatsApp();
      expect(await pushKinds(booking.id)).toEqual({ BOOKING_EXPIRED: "SENT" });
    });

    it("customer cancels by the private link: no owner WhatsApp alert; owner gets OWNER_BOOKING_CANCELLED by push", async () => {
      await ownerWithDevice();
      const booking = await book("09:00");
      await settle();

      const response = await cancelByCustomer(booking.token);
      expect(response.status).toBe(200);
      await settle();

      await expectNoWhatsApp();
      expect(await ownerPushKinds(booking.id)).toEqual({ OWNER_NEW_BOOKING: "SENT", OWNER_BOOKING_CANCELLED: "SENT" });
    });
  });

  describe("US23.3 WHATSAPP notices already in the queue", () => {
    it("pending ones become SKIPPED and never go out; SENT and FAILED stay as they were; running again changes nothing", async () => {
      const cookie = await ownerCookie();
      const booking = await book("09:00");
      await customerDevice(booking);
      expect((await transition(cookie, booking.id, "confirm")).status).toBe(200);
      await db.booking.update({ where: { id: booking.id }, data: { whatsappOptIn: true, whatsappOptInAt: new Date() } });
      // Start from a known queue, as an old deploy would have left it.
      await db.notification.deleteMany({});

      const now = new Date();
      const sentAt = new Date(now.getTime() - 10 * MINUTE_MS);
      await db.notification.createMany({
        data: [
          // Due and still true for the booking: the old dispatcher would send it.
          { bookingId: booking.id, kind: "BOOKING_CONFIRMED", channel: "WHATSAPP", status: "PENDING", sendAfter: now },
          // Waiting for a retry after one failed attempt.
          {
            bookingId: booking.id,
            kind: "BOOKING_RECEIVED",
            channel: "WHATSAPP",
            status: "PENDING",
            attempts: 1,
            lastError: "meta http 500 code ? ",
            sendAfter: new Date(now.getTime() + 5 * MINUTE_MS),
          },
          // History that must not change.
          {
            bookingId: booking.id,
            kind: "CAR_READY",
            channel: "WHATSAPP",
            status: "SENT",
            attempts: 1,
            providerMessageId: "wamid.old-sent",
            sendAfter: sentAt,
            sentAt,
          },
          {
            bookingId: booking.id,
            kind: "BOOKING_CANCELLED_BY_OWNER",
            channel: "WHATSAPP",
            status: "FAILED",
            attempts: 3,
            lastError: "meta http 500 code ? ",
            sendAfter: sentAt,
          },
          // Push keeps working (US23.2).
          { bookingId: booking.id, kind: "BOOKING_CONFIRMED", channel: "PUSH", status: "PENDING", sendAfter: now },
        ],
      });
      const historyBefore = await db.notification.findMany({
        where: { channel: "WHATSAPP", status: { in: ["SENT", "FAILED"] } },
        orderBy: { kind: "asc" },
      });

      advance(1000);
      await cronDispatch();
      // Past the retry time of the second one, too.
      advance(10 * MINUTE_MS);
      await cronDispatch();

      const statusOf = async () =>
        Object.fromEntries((await whatsappRows()).map((row) => [row.kind, row.status]));
      expect(await statusOf()).toEqual({
        BOOKING_CONFIRMED: "SKIPPED",
        BOOKING_RECEIVED: "SKIPPED",
        CAR_READY: "SENT",
        BOOKING_CANCELLED_BY_OWNER: "FAILED",
      });
      expect(meta).toEqual([]);
      expect(
        await db.notification.findMany({
          where: { channel: "WHATSAPP", status: { in: ["SENT", "FAILED"] } },
          orderBy: { kind: "asc" },
        }),
      ).toEqual(historyBefore);
      expect(await pushKinds(booking.id)).toEqual({ BOOKING_CONFIRMED: "SENT" });

      // Idempotent: another pass, later, touches nothing and sends nothing.
      const snapshot = await db.notification.findMany({ orderBy: [{ channel: "asc" }, { kind: "asc" }] });
      advance(HOUR_MS);
      await cronDispatch();
      expect(await db.notification.findMany({ orderBy: [{ channel: "asc" }, { kind: "asc" }] })).toEqual(snapshot);
      expect(meta).toEqual([]);
    });
  });

  describe("US23.4 regression: profiles not activated keep the WhatsApp verification (US18.8/9/12)", () => {
    function slugContext(slug: string) {
      return { params: Promise.resolve({ slug }) } as never;
    }

    function postRequest(path: string, body: unknown, ip: string): Request {
      return new Request(`http://localhost${path}`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-forwarded-for": ip },
        body: JSON.stringify(body),
      });
    }

    async function importedProfile(slug: string, status: "UNCLAIMED" | "CLAIM_PENDING", cnpj: string, officialPhone: string) {
      return db.carWash.create({
        data: {
          slug,
          name: `Lava-jato ${slug}`,
          ownerWhatsapp: "",
          addressLine: "Rua dos Testes, 100",
          neighborhood: "Savassi",
          city: "Belo Horizonte",
          state: "MG",
          status,
          source: "receita",
          sourceId: cnpj,
          cnpj,
          officialPhone,
          officialEmail: null,
          importedAt: new Date(),
        },
      });
    }

    async function verify(claimId: string, code: string, ip: string) {
      return toRaw(
        await verifyClaimRoute(postRequest(`/api/public/claims/${claimId}/verify`, { code }, ip), {
          params: Promise.resolve({ claimId }),
        } as never),
      );
    }

    /** The 6-digit code inside the WhatsApp text sent to `phone`. */
    function codeSentTo(phone: string): string {
      const call = meta.find((entry) => entry.payload.to === `55${phone}` && /\b\d{6}\b/.test(entry.payload.text?.body ?? ""));
      expect(call, `no WhatsApp code sent to ${phone}`).toBeDefined();
      return /\b(\d{6})\b/.exec(call!.payload.text!.body)![1];
    }

    function textsTo(phone: string): string[] {
      return meta.filter((entry) => entry.payload.to === `55${phone}`).map((entry) => entry.payload.text?.body ?? "");
    }

    beforeEach(() => {
      vi.stubEnv("VERIFICATION_PROVIDER", "whatsapp");
      vi.spyOn(console, "info").mockImplementation(() => {});
    });

    it("UNCLAIMED activation: the code, the wrong-code notice and the activation notice go to the official phone by WhatsApp", async () => {
      await importedProfile("us23-claim", "UNCLAIMED", CLAIM_CNPJ, CLAIM_PHONE);

      const started = await toRaw(await startClaimRoute(postRequest("/api/public/claims", { slug: "us23-claim", cnpj: CLAIM_CNPJ }, "203.0.113.31")));
      expect(started.status).toBe(201);
      expect(started.body).toMatchObject({ channel: "PHONE" });
      const code = codeSentTo(CLAIM_PHONE);
      const claimId = started.body.claimId as string;

      const wrong = await verify(claimId, code === "000000" ? "111111" : "000000", "203.0.113.31");
      expect(wrong.status).toBe(400);
      expect((await verify(claimId, code, "203.0.113.31")).status).toBe(200);

      const texts = textsTo(CLAIM_PHONE);
      expect(texts).toHaveLength(3);
      expect(texts[1]).toContain("código incorreto");
      expect(texts[2]).toContain("verificado para ativação");
    });

    it("CLAIM_PENDING removal: the code and the removal notice go to the official phone by WhatsApp", async () => {
      const profile = await importedProfile("us23-removal", "CLAIM_PENDING", REMOVAL_CNPJ, REMOVAL_PHONE);

      const started = await toRaw(
        await removalRequestRoute(
          postRequest("/api/public/car-washes/us23-removal/removal-request", { cnpj: REMOVAL_CNPJ }, "203.0.113.32"),
          slugContext("us23-removal"),
        ),
      );
      expect(started.status).toBe(201);
      const code = codeSentTo(REMOVAL_PHONE);
      expect((await verify(started.body.claimId as string, code, "203.0.113.32")).status).toBe(204);

      expect((await db.carWash.findUniqueOrThrow({ where: { id: profile.id } })).status).toBe("REMOVED");
      const texts = textsTo(REMOVAL_PHONE);
      expect(texts).toHaveLength(2);
      expect(texts[1]).toContain("removido");
    });
  });

  describe("US23.7 POST booking accepts whatsappOptIn and ignores it", () => {
    it("with whatsappOptIn: true the booking is created like without it, no consent is stored and no WhatsApp notice exists", async () => {
      const plain = await book("09:00", undefined);
      const optedIn = await book("10:00", true);

      // Same response, apart from what identifies the booking and its time.
      const comparable = (booking: Record<string, unknown>) => {
        const { id, manageToken, startsAt, endsAt, localTime, pendingExpiresAt, ...rest } = booking;
        void [id, manageToken, startsAt, endsAt, localTime, pendingExpiresAt];
        return rest;
      };
      expect(comparable(optedIn.response as unknown as Record<string, unknown>)).toEqual(
        comparable(plain.response as unknown as Record<string, unknown>),
      );

      expect(await db.booking.findUniqueOrThrow({ where: { id: optedIn.id } })).toMatchObject({
        status: "PENDING",
        whatsappOptIn: false,
        whatsappOptInAt: null,
      });
      // The consent field left the responses (lider decision 08/12): POST and the private link.
      expect(optedIn.response).not.toHaveProperty("whatsappOptIn");
      const view = (await getPublicBooking(optedIn.token)).body.booking as Record<string, unknown>;
      expect(view).toBeDefined();
      expect(view).not.toHaveProperty("whatsappOptIn");

      await settle();
      await expectNoWhatsApp();
    });

    it("with whatsappOptIn: false the booking is created normally (201) and nothing is stored as consent", async () => {
      const booking = await book("09:00", false);
      expect(await db.booking.findUniqueOrThrow({ where: { id: booking.id } })).toMatchObject({
        whatsappOptIn: false,
        whatsappOptInAt: null,
      });
      await settle();
      await expectNoWhatsApp();
    });

    it("any whatsappOptIn value (e.g. \"yes\") is ignored: 201 and no consent stored (lider decision 08/12)", async () => {
      const booking = await book("09:00", "yes");
      expect(booking.status).toBe("PENDING");
      expect(await db.booking.findUniqueOrThrow({ where: { id: booking.id } })).toMatchObject({
        whatsappOptIn: false,
        whatsappOptInAt: null,
      });
      await settle();
      await expectNoWhatsApp();
    });
  });

  describe("security regressions (docs/security/us23-push-only-review.md, items a and b)", () => {
    it("PUT /api/owner/car-wash ignores status, slug, cnpj and officialPhone sent by the owner", async () => {
      const cookie = await ownerCookie();
      const before = await db.carWash.findUniqueOrThrow({ where: { id: p8.carWashId } });
      const response = await toRaw(
        await putOwnerCarWashRoute(
          new Request("http://localhost/api/owner/car-wash", {
            method: "PUT",
            headers: { cookie, "content-type": "application/json" },
            body: JSON.stringify({
              name: before.name,
              ownerWhatsapp: before.ownerWhatsapp,
              autoConfirmBookings: before.autoConfirmBookings,
              status: "REMOVED",
              slug: "hijacked-slug",
              cnpj: CLAIM_CNPJ,
              officialPhone: CLAIM_PHONE,
            }),
          }),
        ),
      );
      expect(response.status).toBe(200);
      const after = await db.carWash.findUniqueOrThrow({ where: { id: p8.carWashId } });
      expect(after).toMatchObject({
        status: before.status,
        slug: before.slug,
        cnpj: before.cnpj,
        officialPhone: before.officialPhone,
      });
      expect(response.body.carWash).toMatchObject({ slug: before.slug });
    });

    it("POST booking with an extra status: CONFIRMED stays PENDING when the car wash does not auto-confirm", async () => {
      const body = { ...bookingBody(p8.simpleWashId, at(NEXT_WEDNESDAY, "09:00"), { customer: { ...CUSTOMER } }), status: "CONFIRMED" };
      const response = await postBooking(p8.slug, body as unknown as Parameters<typeof postBooking>[1]);
      expect(response.status).toBe(201);
      expect(response.body.booking?.status).toBe("PENDING");
      expect((await db.booking.findUniqueOrThrow({ where: { id: response.body.booking!.id } })).status).toBe("PENDING");
    });
  });

  describe("US23.8 PUT /api/public/bookings/{token}/notifications no longer exists", () => {
    it("answers 404 for a valid booking link and changes nothing on the booking", async () => {
      const booking = await book("09:00", undefined);

      expect(await putBookingNotifications(booking.token, { whatsappOptIn: true })).toBe(404);
      expect(await putBookingNotifications(booking.token, { whatsappOptIn: false })).toBe(404);

      expect(await db.booking.findUniqueOrThrow({ where: { id: booking.id } })).toMatchObject({
        whatsappOptIn: false,
        whatsappOptInAt: null,
        whatsappOptOutAt: null,
      });
      // The private link itself keeps working (US11).
      expect((await getPublicBooking(booking.token)).status).toBe(200);
    });
  });

  describe("US23.9 (API) whatsappNotificationsEnabled (and whatsappOptIn) leave the API", () => {
    function ownerRequest(method: "GET" | "PUT", cookie: string, body?: unknown): Request {
      const headers = new Headers({ cookie });
      if (body !== undefined) headers.set("content-type", "application/json");
      return new Request("http://localhost/api/owner/car-wash", {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    }

    it("GET /api/owner/car-wash does not return it", async () => {
      const cookie = await ownerCookie();
      const response = await toRaw(await getOwnerCarWashRoute(ownerRequest("GET", cookie)));
      expect(response.status).toBe(200);
      expect(response.body.carWash).toBeDefined();
      expect(response.body.carWash).not.toHaveProperty("whatsappNotificationsEnabled");
    });

    it("PUT /api/owner/car-wash accepts it without error, ignores it and does not return it", async () => {
      const cookie = await ownerCookie();
      const response = await toRaw(
        await putOwnerCarWashRoute(
          ownerRequest("PUT", cookie, {
            name: "Car wash renamed",
            ownerWhatsapp: P8_OWNER_WHATSAPP,
            autoConfirmBookings: false,
            whatsappNotificationsEnabled: false,
          }),
        ),
      );
      expect(response.status).toBe(200);
      expect(response.body.carWash).toMatchObject({ name: "Car wash renamed" });
      expect(response.body.carWash).not.toHaveProperty("whatsappNotificationsEnabled");
      // Ignored: the old switch is not written.
      expect((await db.carWash.findUniqueOrThrow({ where: { id: p8.carWashId } })).whatsappNotificationsEnabled).toBe(true);
    });

    it("owner booking responses (agenda list and transitions) carry neither whatsappOptIn nor whatsappNotificationsEnabled", async () => {
      const cookie = await ownerCookie();
      const booking = await book("09:00", true);

      const agenda = await listBookings(cookie, NEXT_WEDNESDAY);
      expect(agenda.status).toBe(200);
      const card = agenda.body.bookings.find((entry) => entry.id === booking.id) as unknown as Record<string, unknown>;
      expect(card).toBeDefined();
      expect(card).not.toHaveProperty("whatsappOptIn");
      expect(card).not.toHaveProperty("whatsappNotificationsEnabled");

      const confirmed = await transition(cookie, booking.id, "confirm");
      expect(confirmed.status).toBe(200);
      expect(confirmed.body.booking).not.toHaveProperty("whatsappOptIn");
      expect(confirmed.body.booking).not.toHaveProperty("whatsappNotificationsEnabled");
    });

    it("the private link GET /api/public/bookings/{token} carries neither whatsappOptIn nor whatsappNotificationsEnabled", async () => {
      const booking = await book("09:00", true);
      const response = await getPublicBooking(booking.token);
      expect(response.status).toBe(200);
      expect(response.body.booking).toBeDefined();
      expect(response.body.booking).not.toHaveProperty("whatsappOptIn");
      expect(response.body.booking).not.toHaveProperty("whatsappNotificationsEnabled");
      expect(response.text).not.toContain("whatsappNotificationsEnabled");
    });

    it("GET /api/public/car-washes/{slug} does not return it", async () => {
      const response = await getCarWash(p8.slug);
      expect(response.status).toBe(200);
      expect(response.body.carWash).not.toHaveProperty("whatsappNotificationsEnabled");
    });
  });
});
