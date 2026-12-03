import { db } from "@/server/db";
import { enqueueNotification, scheduleDispatch } from "@/server/notifications/outbox";
import { revalidatePublicPage } from "@/server/publicCache";

/**
 * Expires overdue PENDING bookings (where `pendingExpiresAt <= now`), moving them to
 * CANCELLED with `cancelledBy: "SYSTEM"`, queueing `BOOKING_EXPIRED` notices, and
 * invalidating the affected public car wash pages.
 */
export async function expirePendingBookings(now: Date, carWashId?: string): Promise<number> {
  const expired = await db.$transaction(async (tx) => {
    const rows = await tx.booking.updateManyAndReturn({
      where: {
        status: "PENDING",
        pendingExpiresAt: { lte: now },
        ...(carWashId ? { carWashId } : {}),
      },
      data: {
        status: "CANCELLED",
        cancelledAt: now,
        cancelledBy: "SYSTEM",
      },
      select: {
        id: true,
        carWash: { select: { slug: true } },
      },
    });
    for (const row of rows) {
      await enqueueNotification(tx, row.id, "BOOKING_EXPIRED", now);
    }
    return rows;
  });

  if (expired.length > 0) {
    const slugs = new Set(expired.map((row) => row.carWash.slug));
    for (const slug of slugs) {
      revalidatePublicPage(slug);
    }
    scheduleDispatch();
  }

  return expired.length;
}
