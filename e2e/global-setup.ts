/**
 * Playwright global setup: wipes the reservajato_test database and seeds the E2E CarWash
 * (scenario P8 of docs/user-stories.md) directly with Prisma.
 */
import { randomUUID } from "node:crypto";
import {
  CANCEL_TIME,
  CAR_WASH_NAME,
  CONFLICT_TIME,
  E2E_DATABASE_URL,
  EXPIRED_BOOKING_ID,
  OWNER_EMAIL,
  OWNER_PASSWORD,
  NOT_READY_SLUG,
  OVERDUE_PENDING_BOOKING_ID,
  OWNER_WHATSAPP,
  PAST_CUSTOMER,
  POLISHING,
  SECOND_CITY_CAR_WASH_NAME,
  SECOND_CITY_SLUG,
  SIMPLE_WASH,
  SLUG,
  TIME_ZONE,
  addDays as addLocalDays,
  localIso,
  scenarioDays,
} from "./support/scenario";

function addMinutesIso(iso: string, minutes: number): Date {
  return new Date(new Date(iso).getTime() + minutes * 60_000);
}

export default async function globalSetup(): Promise<() => Promise<void>> {
  process.env.DATABASE_URL = E2E_DATABASE_URL;
  // Imported after DATABASE_URL is set, so the PrismaClient points to reservajato_test.
  const { acquireTestDatabaseLock, db, releaseTestDatabaseLock, resetDatabase } = await import(
    "../tests/api/helpers/testDatabase"
  );
  const { hashPassword } = await import("../src/server/auth/password");

  // Same advisory lock as the Vitest API suites: wait for any other run on reservajato_test, then hold
  // it until the whole E2E run ends (teardown below), so nobody wipes the database under the specs.
  await acquireTestDatabaseLock();
  try {
    await resetDatabase();
    const days = scenarioDays();

    const carWash = await db.carWash.create({
      data: {
        slug: SLUG,
        name: CAR_WASH_NAME,
        timezone: TIME_ZONE,
        ownerWhatsapp: OWNER_WHATSAPP,
        addressLine: "Rua das Flores, 123",
        city: "Campinas",
        state: "SP",
        neighborhood: "Cambuí",
        latitude: -22.9056,
        longitude: -47.0608,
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
          customerName: seededCustomer.name,
          customerWhatsapp: seededCustomer.whatsapp,
          startsAt: new Date(startsAt),
          endsAt: addMinutesIso(startsAt, SIMPLE_WASH.durationMinutes),
          durationMinutes: SIMPLE_WASH.durationMinutes,
          priceCents: SIMPLE_WASH.priceCents,
          status: "CONFIRMED",
          idempotencyKey: randomUUID(),
        },
      });
    }

    // US07.8: a past booking, visible when the owner goes back one day.
    const pastCustomer = await db.customer.create({
      data: { carWashId: carWash.id, name: PAST_CUSTOMER, whatsapp: "11977770001" },
    });
    const pastStart = localIso(days.yesterday, "09:00");
    await db.booking.create({
      data: {
        carWashId: carWash.id,
        serviceId: simpleWash.id,
        bayId: box1.id,
        customerId: pastCustomer.id,
        customerName: pastCustomer.name,
        customerWhatsapp: pastCustomer.whatsapp,
        startsAt: new Date(pastStart),
        endsAt: addMinutesIso(pastStart, SIMPLE_WASH.durationMinutes),
        durationMinutes: SIMPLE_WASH.durationMinutes,
        priceCents: SIMPLE_WASH.priceCents,
        status: "READY",
        idempotencyKey: randomUUID(),
      },
    });

    // US11.4 / SEC-05: a booking that ended 31 days ago, so its private link has expired.
    const expiredCustomer = await db.customer.create({
      data: { carWashId: carWash.id, name: "Cliente Expirado", whatsapp: "11977770002" },
    });
    const expiredStart = localIso(addLocalDays(days.yesterday, -30), "09:00");
    await db.booking.create({
      data: {
        id: EXPIRED_BOOKING_ID,
        carWashId: carWash.id,
        serviceId: simpleWash.id,
        bayId: box1.id,
        customerId: expiredCustomer.id,
        customerName: expiredCustomer.name,
        customerWhatsapp: expiredCustomer.whatsapp,
        startsAt: new Date(expiredStart),
        endsAt: addMinutesIso(expiredStart, SIMPLE_WASH.durationMinutes),
        durationMinutes: SIMPLE_WASH.durationMinutes,
        priceCents: SIMPLE_WASH.priceCents,
        status: "READY",
        idempotencyKey: randomUUID(),
      },
    });

    // US16: an overdue PENDING booking whose confirmation deadline has passed.
    const overdueCustomer = await db.customer.create({
      data: { carWashId: carWash.id, name: "Cliente Pendente Vencido", whatsapp: "11977770003" },
    });
    const overdueStart = localIso(days.customer, "16:00");
    await db.booking.create({
      data: {
        id: OVERDUE_PENDING_BOOKING_ID,
        carWashId: carWash.id,
        serviceId: simpleWash.id,
        bayId: box1.id,
        customerId: overdueCustomer.id,
        customerName: overdueCustomer.name,
        customerWhatsapp: overdueCustomer.whatsapp,
        startsAt: new Date(overdueStart),
        endsAt: addMinutesIso(overdueStart, SIMPLE_WASH.durationMinutes),
        durationMinutes: SIMPLE_WASH.durationMinutes,
        priceCents: SIMPLE_WASH.priceCents,
        status: "PENDING",
        pendingExpiresAt: new Date(Date.now() - 60_000),
        idempotencyKey: randomUUID(),
      },
    });

    // Second ready CarWash in another city for the home directory city filter.
    await db.carWash.create({
      data: {
        slug: SECOND_CITY_SLUG,
        name: SECOND_CITY_CAR_WASH_NAME,
        timezone: TIME_ZONE,
        ownerWhatsapp: "11999990002",
        addressLine: "Av. Paulista, 1000",
        city: "São Paulo",
        state: "SP",
        neighborhood: "Moema",
        latitude: -23.5614,
        longitude: -46.6559,
        services: { create: { ...SIMPLE_WASH } },
        bays: { create: { name: "Box 1" } },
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

    // US01.6: a CarWash that was just created (no service, bay or business hours).
    await db.carWash.create({
      data: { slug: NOT_READY_SLUG, name: "Lava-jato Novo E2E", timezone: TIME_ZONE, ownerWhatsapp: "11999990001" },
    });
  } catch (error) {
    await releaseTestDatabaseLock();
    throw error;
  } finally {
    await db.$disconnect();
  }
  return releaseTestDatabaseLock;
}
