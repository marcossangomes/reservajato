/**
 * Playwright global setup: wipes the lavajato_test database and seeds the E2E CarWash
 * (scenario P8 of docs/user-stories.md) directly with Prisma.
 */
import { randomUUID } from "node:crypto";
import {
  CANCEL_TIME,
  CAR_WASH_NAME,
  CONFLICT_TIME,
  E2E_DATABASE_URL,
  OWNER_EMAIL,
  OWNER_PASSWORD,
  OWNER_WHATSAPP,
  POLISHING,
  SIMPLE_WASH,
  SLUG,
  TIME_ZONE,
  localIso,
  scenarioDays,
} from "./support/scenario";

function addMinutesIso(iso: string, minutes: number): Date {
  return new Date(new Date(iso).getTime() + minutes * 60_000);
}

export default async function globalSetup(): Promise<void> {
  process.env.DATABASE_URL = E2E_DATABASE_URL;
  // Imported after DATABASE_URL is set, so the PrismaClient points to lavajato_test.
  const { db, resetDatabase } = await import("../tests/api/helpers/testDatabase");
  const { hashPassword } = await import("../src/server/auth/password");

  try {
    await resetDatabase();
    const days = scenarioDays();

    const carWash = await db.carWash.create({
      data: {
        slug: SLUG,
        name: CAR_WASH_NAME,
        timezone: TIME_ZONE,
        ownerWhatsapp: OWNER_WHATSAPP,
        owner: { create: { email: OWNER_EMAIL, passwordHash: await hashPassword(OWNER_PASSWORD) } },
        businessHours: {
          create: [1, 2, 3, 4, 5, 6].map((weekday) => ({
            weekday,
            opensAt: "08:00",
            closesAt: "18:00",
            breakStart: "12:00",
            breakEnd: "13:00",
          })),
        },
      },
    });
    const simpleWash = await db.service.create({
      data: { carWashId: carWash.id, ...SIMPLE_WASH, createdAt: new Date(Date.UTC(2026, 0, 1)) },
    });
    await db.service.create({
      data: { carWashId: carWash.id, ...POLISHING, createdAt: new Date(Date.UTC(2026, 0, 2)) },
    });
    const box1 = await db.bay.create({
      data: { carWashId: carWash.id, name: "Box 1", createdAt: new Date(Date.UTC(2026, 0, 1)) },
    });
    await db.bay.create({
      data: { carWashId: carWash.id, name: "Box 2", createdAt: new Date(Date.UTC(2026, 0, 2)) },
    });

    const seededCustomer = await db.customer.create({
      data: { carWashId: carWash.id, name: "Seeded customer", whatsapp: "11977770000" },
    });
    for (const [date, time] of [
      [days.conflict, CONFLICT_TIME],
      [days.cancel, CANCEL_TIME],
    ]) {
      const startsAt = localIso(date, time);
      await db.booking.create({
        data: {
          carWashId: carWash.id,
          serviceId: simpleWash.id,
          bayId: box1.id,
          customerId: seededCustomer.id,
          startsAt: new Date(startsAt),
          endsAt: addMinutesIso(startsAt, SIMPLE_WASH.durationMinutes),
          durationMinutes: SIMPLE_WASH.durationMinutes,
          priceCents: SIMPLE_WASH.priceCents,
          status: "CONFIRMED",
          idempotencyKey: randomUUID(),
        },
      });
    }
  } finally {
    await db.$disconnect();
  }
}
