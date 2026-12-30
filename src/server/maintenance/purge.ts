import { expirePendingBookings } from "@/server/booking/expirePending";
import { db } from "@/server/db";
import { LINK_VALID_AFTER_END_MS } from "@/server/public/booking";

const DAY_MS = 24 * 60 * 60 * 1000;
/** Personal data in a booking is anonymized this long after the booking started (12 months). */
const BOOKING_RETENTION_DAYS = 365;
const CLAIM_IP_RETENTION_DAYS = 90;
const RATE_LIMIT_RETENTION_MS = DAY_MS;

export const ANONYMIZED_NAME = "Cliente anonimizado";

export interface PurgeResult {
  anonymizedBookings: number;
  deletedNotifications: number;
  deletedCustomers: number;
  deletedSessions: number;
  deletedRateLimitHits: number;
  clearedClaimIpHashes: number;
}

/**
 * Retention job (LGPD) and pending-booking expiry sweep. Idempotent and safe to run concurrently:
 * - overdue PENDING bookings are expired to CANCELLED (`cancelledBy: SYSTEM`);
 * - bookings that started more than 12 months ago lose name, WhatsApp, plate, car model and cancel reason (status
 *   and times stay for metrics);
 * - customers without any booking left are deleted (a one-day grace protects a customer that is
 *   being created together with its first booking);
 * - expired sessions and rate-limit rows older than 24 h are deleted.
 */
export async function purgeExpiredData(now: Date): Promise<PurgeResult> {
  await expirePendingBookings(now);
  const bookingCutoff = new Date(now.getTime() - BOOKING_RETENTION_DAYS * DAY_MS);
  // Notices of bookings about to be anonymized go first (they reference a phone number indirectly).
  const notifications = await db.notification.deleteMany({
    where: { booking: { startsAt: { lt: bookingCutoff }, anonymizedAt: null } },
  });
  // Devices subscribed to those bookings go too (the booking row itself stays, anonymized).
  await db.pushSubscription.deleteMany({
    where: { booking: { startsAt: { lt: bookingCutoff }, anonymizedAt: null } },
  });
  // Customer devices also go when the booking page link expires (same window as the link).
  await db.pushSubscription.deleteMany({
    where: { booking: { endsAt: { lt: new Date(now.getTime() - LINK_VALID_AFTER_END_MS) } } },
  });
  // Owner devices go with their session (ON DELETE CASCADE), deleted below when expired.
  const anonymized = await db.booking.updateMany({
    where: { startsAt: { lt: bookingCutoff }, anonymizedAt: null },
    data: {
      customerName: ANONYMIZED_NAME,
      customerWhatsapp: "",
      plate: null,
      carModel: null,
      cancelReason: null,
      whatsappOptIn: false,
      whatsappOptInAt: null,
      whatsappOptOutAt: null,
      customerId: null,
      anonymizedAt: now,
    },
  });
  const customers = await db.customer.deleteMany({
    where: { bookings: { none: {} }, createdAt: { lt: new Date(now.getTime() - DAY_MS) } },
  });
  const sessions = await db.session.deleteMany({ where: { expiresAt: { lt: now } } });
  const hits = await db.rateLimitHit.deleteMany({
    where: { createdAt: { lt: new Date(now.getTime() - RATE_LIMIT_RETENTION_MS) } },
  });
  const claimIpCutoff = new Date(now.getTime() - CLAIM_IP_RETENTION_DAYS * DAY_MS);
  const clearedClaims = await db.carWashClaim.updateMany({
    where: { createdAt: { lt: claimIpCutoff }, ipHash: { not: null } },
    data: { ipHash: null },
  });
  return {
    anonymizedBookings: anonymized.count,
    deletedNotifications: notifications.count,
    deletedCustomers: customers.count,
    deletedSessions: sessions.count,
    deletedRateLimitHits: hits.count,
    clearedClaimIpHashes: clearedClaims.count,
  };
}
