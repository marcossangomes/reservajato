/**
 * US16: Automatic expiration of PENDING bookings (docs/user-stories.md, docs/api.md),
 * against the "reservajato_test" database, calling the route handlers directly.
 *
 * Loaded by tests/api/integration.test.ts. A skipped run is NOT an approval.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { GET as getPublicBookingRoute } from "@/app/api/public/bookings/[token]/route";
import { GET as dispatchRoute } from "@/app/api/internal/notifications/dispatch/route";
import { POST as maintenanceRoute } from "@/app/api/internal/maintenance/route";
import { createP8CarWash, insertBooking, type P8CarWash } from "./helpers/p8CarWash";
import { createOwner, listBookings, loginAs, transition } from "./helpers/ownerApi";
import {
  at,
  bookingBody,
  freezeNow,
  getSlots,
  postBooking,
  restoreClock,
  type BookingDto,
} from "./helpers/publicApi";
import { countOverlappingActiveBookings, db, isTestDatabaseConfigured, resetDatabase } from "./helpers/testDatabase";
import { addDays, upcomingWeekday } from "../helpers/time";

// Dates relative to the real clock: the outbox compares notification.send_after (database clock,
// cannot be frozen) with the frozen app "now", so "today" must never fall behind the real date.
const TODAY_TUESDAY = upcomingWeekday(2, 7);
const WEDNESDAY = addDays(TODAY_TUESDAY, 1);
const THURSDAY = addDays(TODAY_TUESDAY, 2);
const OWNER_EMAIL = "owner-us16@example.com";
const CRON_SECRET = "test-cron-secret-us16-0123456789";

function tokenContext(token: string) {
  return { params: Promise.resolve({ token }) };
}

async function getPublicBooking(token: string) {
  const response = await getPublicBookingRoute(
    new Request(`http://localhost/api/public/bookings/${token}`),
    tokenContext(token) as Parameters<typeof getPublicBookingRoute>[1],
  );
  return {
    status: response.status,
    body: (await response.json()) as {
      booking: {
        id: string;
        status: string;
        cancelledBy: string | null;
        pendingExpiresAt: string | null;
      };
    },
  };
}

async function runMaintenance() {
  const response = await maintenanceRoute(
    new Request("http://localhost/api/internal/maintenance", {
      method: "POST",
      headers: { authorization: `Bearer ${CRON_SECRET}` },
    }),
  );
  return {
    status: response.status,
    body: (await response.json()) as { expiredPendingBookings: number },
  };
}

async function runDispatch() {
  const response = await dispatchRoute(
    new Request("http://localhost/api/internal/notifications/dispatch", {
      headers: { authorization: `Bearer ${CRON_SECRET}` },
    }),
  );
  return {
    status: response.status,
    body: (await response.json()) as { dispatched: { sent: number; skipped: number } },
  };
}

describe.skipIf(!isTestDatabaseConfigured())("US16 pending booking expiration", () => {
  let p8: P8CarWash;
  let ownerCookie: string;

  beforeEach(async () => {
    await resetDatabase();
    process.env.CRON_SECRET = CRON_SECRET;
    process.env.WHATSAPP_PROVIDER = "log";
    freezeNow(TODAY_TUESDAY, "09:00");
    p8 = await createP8CarWash({ bayCount: 1 });
    await createOwner(p8, OWNER_EMAIL);
    ownerCookie = await loginAs(OWNER_EMAIL);
  });

  afterEach(() => {
    restoreClock();
    delete process.env.CRON_SECRET;
    delete process.env.WHATSAPP_PROVIDER;
  });

  it("computes pendingExpiresAt as max(createdAt+30m, min(createdAt+24h, startsAt-2h)) and null when autoConfirmBookings is true", async () => {
    // 1) Far booking (Thu 10:00, > 26h ahead) -> createdAt + 24h (Wed 09:00).
    const farRes = await postBooking(p8.slug, bookingBody(p8.simpleWashId, at(THURSDAY, "10:00")));
    expect(farRes.status).toBe(201);
    const farBooking = farRes.body.booking as BookingDto & { pendingExpiresAt: string | null };
    expect(farBooking.status).toBe("PENDING");
    expect(farBooking.pendingExpiresAt).toBe(at(WEDNESDAY, "09:00"));

    // 2) Same-day booking (Tue 15:00, 6h ahead) -> startsAt - 2h (Tue 13:00).
    const midRes = await postBooking(p8.slug, bookingBody(p8.simpleWashId, at(TODAY_TUESDAY, "15:00")));
    expect(midRes.status).toBe(201);
    const midBooking = midRes.body.booking as BookingDto & { pendingExpiresAt: string | null };
    expect(midBooking.pendingExpiresAt).toBe(at(TODAY_TUESDAY, "13:00"));

    // 3) Short-notice booking (Tue 11:00, 2h ahead, so startsAt - 2h = 09:00 < createdAt + 30m) -> createdAt + 30m (Tue 09:30).
    const shortRes = await postBooking(p8.slug, bookingBody(p8.simpleWashId, at(TODAY_TUESDAY, "11:00")));
    expect(shortRes.status).toBe(201);
    const shortBooking = shortRes.body.booking as BookingDto & { pendingExpiresAt: string | null };
    expect(shortBooking.pendingExpiresAt).toBe(at(TODAY_TUESDAY, "09:30"));

    // Verify pendingExpiresAt is exposed on GET /api/public/bookings/[token] and GET /api/owner/bookings.
    const pub = await getPublicBooking(midBooking.manageToken);
    expect(pub.status).toBe(200);
    expect(pub.body.booking.pendingExpiresAt).toBe(at(TODAY_TUESDAY, "13:00"));

    const ownerList = await listBookings(ownerCookie, TODAY_TUESDAY);
    expect(ownerList.status).toBe(200);
    const listedMid = ownerList.body.bookings.find((b) => b.id === midBooking.id) as
      | (typeof ownerList.body.bookings[number] & { pendingExpiresAt?: string | null })
      | undefined;
    expect(listedMid?.pendingExpiresAt).toBe(at(TODAY_TUESDAY, "13:00"));

    // 4) autoConfirmBookings: true -> CONFIRMED and pendingExpiresAt: null.
    await db.carWash.update({ where: { id: p8.carWashId }, data: { autoConfirmBookings: true } });
    const autoRes = await postBooking(
      p8.slug,
      bookingBody(p8.simpleWashId, at(TODAY_TUESDAY, "16:00"), {
        customer: { name: "Carlos", whatsapp: "11988886666" },
      }),
    );
    expect(autoRes.status).toBe(201);
    const autoBooking = autoRes.body.booking as BookingDto & { pendingExpiresAt: string | null };
    expect(autoBooking.status).toBe("CONFIRMED");
    expect(autoBooking.pendingExpiresAt).toBeNull();
  });

  it("lazily expires overdue PENDING bookings to CANCELLED (SYSTEM), frees the bay immediately, and rejects confirm with 409", async () => {
    const res = await postBooking(p8.slug, bookingBody(p8.simpleWashId, at(TODAY_TUESDAY, "15:00")));
    expect(res.status).toBe(201);
    const expired = res.body.booking;

    // Before deadline (12:59), 15:00 is still occupied.
    freezeNow(TODAY_TUESDAY, "12:59");
    const slotsBefore = await getSlots(p8.slug, p8.simpleWashId, TODAY_TUESDAY);
    expect(slotsBefore.status).toBe(200);
    expect(slotsBefore.body.slots.some((s) => s.localTime === "15:00")).toBe(false);

    // At deadline (13:00), slot 15:00 is freed immediately without needing cron.
    freezeNow(TODAY_TUESDAY, "13:00");
    const slotsAfter = await getSlots(p8.slug, p8.simpleWashId, TODAY_TUESDAY);
    expect(slotsAfter.status).toBe(200);
    expect(slotsAfter.body.slots.some((s) => s.localTime === "15:00")).toBe(true);

    // New booking in the exact same 15:00 slot on the 1-bay car wash succeeds immediately.
    const rebookRes = await postBooking(p8.slug, bookingBody(p8.simpleWashId, at(TODAY_TUESDAY, "15:00")));
    expect(rebookRes.status).toBe(201);
    expect(await countOverlappingActiveBookings()).toBe(0);

    // Public tracking and owner list show CANCELLED with cancelledBy: SYSTEM.
    const pub = await getPublicBooking(expired.manageToken);
    expect(pub.status).toBe(200);
    expect(pub.body.booking.status).toBe("CANCELLED");
    expect(pub.body.booking.cancelledBy).toBe("SYSTEM");

    const ownerList = await listBookings(ownerCookie, TODAY_TUESDAY);
    expect(ownerList.status).toBe(200);
    const ownerRow = ownerList.body.bookings.find((b) => b.id === expired.id) as
      | { status: string; cancelledBy?: string | null }
      | undefined;
    expect(ownerRow?.status).toBe("CANCELLED");
    expect(ownerRow?.cancelledBy).toBe("SYSTEM");

    // Trying to confirm an overdue PENDING booking returns 409 INVALID_TRANSITION and expires it to SYSTEM.
    const secondRes = await postBooking(p8.slug, bookingBody(p8.simpleWashId, at(TODAY_TUESDAY, "17:00")));
    expect(secondRes.status).toBe(201);
    const second = secondRes.body.booking;
    freezeNow(TODAY_TUESDAY, "15:05");

    const confirmRes = await transition(ownerCookie, second.id, "confirm");
    expect(confirmRes.status).toBe(409);
    expect(confirmRes.body.error?.code).toBe("INVALID_TRANSITION");

    const dbSecond = await db.booking.findUniqueOrThrow({ where: { id: second.id } });
    expect(dbSecond.status).toBe("CANCELLED");
    expect(dbSecond.cancelledBy).toBe("SYSTEM");
  });

  it("never expires bookings with pendingExpiresAt = null", async () => {
    const legacy = await insertBooking(p8, {
      bayId: p8.bayIds[0],
      serviceId: p8.simpleWashId,
      date: TODAY_TUESDAY,
      startTime: "10:00",
      endTime: "10:40",
      status: "PENDING",
    });

    freezeNow(THURSDAY, "12:00");
    const maint = await runMaintenance();
    expect(maint.status).toBe(200);
    expect(maint.body.expiredPendingBookings).toBe(0);

    const row = await db.booking.findUniqueOrThrow({ where: { id: legacy.id } });
    expect(row.status).toBe("PENDING");
    expect(row.cancelledBy).toBeNull();
  });

  it("queues and sends BOOKING_EXPIRED idempotently only when whatsappOptIn and CarWash notices are enabled", async () => {
    // 1) Opt-in true + CarWash notices enabled -> queued and sent once.
    const optedInRes = await postBooking(
      p8.slug,
      bookingBody(p8.simpleWashId, at(TODAY_TUESDAY, "15:00"), { whatsappOptIn: true }),
    );
    expect(optedInRes.status).toBe(201);
    const optedInId = optedInRes.body.booking.id;

    // 2) Opt-in false -> no BOOKING_EXPIRED queued.
    const optedOutRes = await postBooking(
      p8.slug,
      bookingBody(p8.simpleWashId, at(TODAY_TUESDAY, "16:00"), { whatsappOptIn: false }),
    );
    expect(optedOutRes.status).toBe(201);
    const optedOutId = optedOutRes.body.booking.id;

    // Advance past both deadlines (13:00 and 14:00).
    freezeNow(TODAY_TUESDAY, "14:30");

    // Trigger expiry multiple times (maintenance + owner list + public get) to verify idempotency.
    const maint1 = await runMaintenance();
    expect(maint1.status).toBe(200);
    expect(maint1.body.expiredPendingBookings).toBe(2);

    const maint2 = await runMaintenance();
    expect(maint2.status).toBe(200);
    expect(maint2.body.expiredPendingBookings).toBe(0);

    await listBookings(ownerCookie, TODAY_TUESDAY);
    await getPublicBooking(optedInRes.body.booking.manageToken);

    const optedInNotices = await db.notification.findMany({
      where: { bookingId: optedInId, kind: "BOOKING_EXPIRED" },
    });
    expect(optedInNotices).toHaveLength(1);
    expect(optedInNotices[0].status).toBe("PENDING");

    const optedOutNotices = await db.notification.findMany({
      where: { bookingId: optedOutId, kind: "BOOKING_EXPIRED" },
    });
    expect(optedOutNotices).toHaveLength(0);

    const dispatchRes = await runDispatch();
    expect(dispatchRes.status).toBe(200);
    expect(dispatchRes.body.dispatched.sent).toBeGreaterThanOrEqual(1);

    const sentRow = await db.notification.findUniqueOrThrow({ where: { id: optedInNotices[0].id } });
    expect(sentRow.status).toBe("SENT");

    // 3) CarWash with whatsappNotificationsEnabled: false -> no BOOKING_EXPIRED queued even with opt-in.
    await db.carWash.update({
      where: { id: p8.carWashId },
      data: { whatsappNotificationsEnabled: false },
    });
    const disabledCarWashRes = await postBooking(
      p8.slug,
      bookingBody(p8.simpleWashId, at(THURSDAY, "10:00"), { whatsappOptIn: true }),
    );
    expect(disabledCarWashRes.status).toBe(201);

    freezeNow(WEDNESDAY, "15:00");
    await runMaintenance();
    const disabledNotices = await db.notification.findMany({
      where: { bookingId: disabledCarWashRes.body.booking.id, kind: "BOOKING_EXPIRED" },
    });
    expect(disabledNotices).toHaveLength(0);
  });
});
