/**
 * What is left of US14 (WhatsApp notices) after US23 (booking notices only by push): retention of
 * old WhatsApp notification rows (US23.14), the queue constraint, the dispatch endpoint auth and the
 * WhatsApp webhook. The US14/US20 sending rules were superseded by US23 and are covered, inverted,
 * by tests/api/pushOnlyNotices.suite.ts.
 *
 * Runs with WHATSAPP_PROVIDER=log, except the webhook replies, which switch to "meta" with a mocked
 * fetch (nothing leaves the machine).
 *
 * Loaded by tests/api/integration.test.ts. A skipped run is NOT an approval.
 */
import { createHmac } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { NotificationKind } from "@prisma/client";
import { GET as dispatchRoute, POST as dispatchPostRoute } from "@/app/api/internal/notifications/dispatch/route";
import {
  GET as whatsappWebhookGetRoute,
  POST as whatsappWebhookPostRoute,
} from "@/app/api/webhooks/whatsapp/route";
import { purgeExpiredData } from "@/server/maintenance/purge";
import { createP8CarWash, insertBooking, type P8CarWash } from "./helpers/p8CarWash";
import { MARIA, at, bookingBody, freezeNow, postBooking, restoreClock } from "./helpers/publicApi";
import { db, isTestDatabaseConfigured, resetDatabase } from "./helpers/testDatabase";
import { addDays, localToUtc, upcomingWeekday } from "../helpers/time";

// Dates relative to the real clock: the outbox compares notification.send_after (database clock,
// cannot be frozen) with the frozen app "now", so "today" must never fall behind the real date.
const TODAY_TUESDAY = upcomingWeekday(2, 7); // default "today"
const NEXT_WEDNESDAY = addDays(TODAY_TUESDAY, 8);
const CRON_SECRET = "test-cron-secret-whatsapp-0123456789";
const TEST_PLATE = "QAZ1W23";

interface RawResponse {
  status: number;
  body: { error?: { code: string; message: string; fields?: Record<string, string> } } & Record<string, unknown>;
}

async function toRaw(response: Response): Promise<RawResponse> {
  const text = await response.text();
  return { status: response.status, body: text ? JSON.parse(text) : {} };
}

async function dispatch(authorization: string | null = `Bearer ${CRON_SECRET}`): Promise<RawResponse> {
  const headers = new Headers();
  if (authorization) headers.set("authorization", authorization);
  return toRaw(await dispatchRoute(new Request("http://localhost/api/internal/notifications/dispatch", { headers })));
}

/** WhatsApp rows of a booking (owner PUSH rows are queued with every booking and are not this suite's concern). */
async function notificationsOf(bookingId: string) {
  return db.notification.findMany({ where: { bookingId, channel: "WHATSAPP" }, orderBy: { createdAt: "asc" } });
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

describe.skipIf(!isTestDatabaseConfigured())("US14 leftovers after US23: queue, dispatch auth, retention, webhook (reservajato_test database)", () => {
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

  /** Public booking on NEXT_WEDNESDAY (simple wash), by Maria. */
  async function book(time: string) {
    const response = await postBooking(p8.slug, bookingBody(p8.simpleWashId, at(NEXT_WEDNESDAY, time), { plate: TEST_PLATE }));
    expect(response.status).toBe(201);
    const booking = response.body.booking!;
    return { id: booking.id, token: booking.manageToken };
  }

  /**
   * A WhatsApp notice left in the queue by an old deploy (before US23 nothing new is queued), for a
   * booking whose customer had opted in.
   */
  async function legacyPendingWhatsApp(bookingId: string) {
    await db.booking.update({ where: { id: bookingId }, data: { whatsappOptIn: true, whatsappOptInAt: new Date() } });
    await db.notification.create({
      data: { bookingId, kind: "BOOKING_RECEIVED", channel: "WHATSAPP", status: "PENDING", sendAfter: new Date() },
    });
  }

  describe("US14.11 queue constraint UNIQUE(booking_id, kind, channel)", () => {
    it("the database itself rejects a second row of the same kind and channel", async () => {
      const { id } = await book("09:00");
      await legacyPendingWhatsApp(id);
      await expect(
        db.notification.create({ data: { bookingId: id, kind: "BOOKING_RECEIVED", channel: "WHATSAPP" } }),
      ).rejects.toMatchObject({ code: "P2002" });
    });
  });

  describe("dispatch endpoint auth", () => {
    it("answers 401 without or with a wrong Bearer and touches nothing", async () => {
      const { id } = await book("09:00");
      await legacyPendingWhatsApp(id);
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

    // US23 (lider decision 08/12): an incoming message no longer touches the booking: it does not
    // turn whatsappOptIn on or off and gets no reply with the booking link. GET challenge and the
    // signature check stay.
    it("US23 POST of a customer message answers 200 but does not turn whatsappOptIn on and sends no reply", async () => {
      vi.stubEnv("APP_BASE_URL", "https://reservajato.test");
      vi.stubEnv("WHATSAPP_APP_SECRET", WEBHOOK_APP_SECRET);
      const calls = mockMetaFetch(200);

      const response = await postBooking(
        p8.slug,
        bookingBody(p8.simpleWashId, at(NEXT_WEDNESDAY, "09:00"), {
          customer: { name: "Lucas Silva", whatsapp: "31988382525" },
        }),
      );
      expect(response.status).toBe(201);
      const { id } = response.body.booking!;

      // Same customer, number without the 9th digit (as Meta sends some Brazilian numbers).
      const webhookResponse = await postSignedWebhook(webhookBody("553188382525", "Oi, quero acompanhar minha reserva"));
      expect(webhookResponse.status).toBe(200);

      const after = await db.booking.findUniqueOrThrow({ where: { id } });
      expect(after).toMatchObject({ whatsappOptIn: false, whatsappOptInAt: null, whatsappOptOutAt: null });
      expect(calls).toEqual([]);
    });

    it("US23 POST with 'PARAR' (or 'parar') does not change the booking, creates no notification and sends no reply", async () => {
      vi.stubEnv("WHATSAPP_APP_SECRET", WEBHOOK_APP_SECRET);
      const calls = mockMetaFetch(200);

      const { id } = await book("09:00");
      await legacyPendingWhatsApp(id);
      const before = await db.booking.findUniqueOrThrow({ where: { id } });
      const allNotices = () => db.notification.findMany({ orderBy: [{ bookingId: "asc" }, { channel: "asc" }, { kind: "asc" }] });
      const noticesBefore = await allNotices();

      for (const text of ["PARAR", "parar"]) {
        const webhookResponse = await postSignedWebhook(webhookBody(`55${MARIA.whatsapp}`, text));
        expect(webhookResponse.status).toBe(200);
      }

      // Security regression (docs/security/us23-push-only-review.md, item c): the whole row is untouched.
      expect(await db.booking.findUniqueOrThrow({ where: { id } })).toEqual(before);
      expect(await allNotices()).toEqual(noticesBefore);
      expect(calls).toEqual([]);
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
