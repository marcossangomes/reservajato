/**
 * Creates the reference scenario P8 of docs/user-stories.md directly with Prisma:
 * Monday to Saturday 08:00-18:00 with a 12:00-13:00 break, Sunday closed,
 * simple wash 40 min (4000 cents), polishing 180 min (25000 cents), Box 1 and Box 2.
 */
import { randomUUID } from "node:crypto";
import type { BookingStatus } from "@prisma/client";
import { localToUtc } from "../../helpers/time";
import { db } from "./testDatabase";

export const P8_SLUG = "p8-test";
export const P8_TIME_ZONE = "America/Sao_Paulo";
export const P8_OWNER_WHATSAPP = "11999990000";

export const SIMPLE_WASH = { name: "Simple wash", durationMinutes: 40, priceCents: 4000 } as const;
export const POLISHING = { name: "Polishing", durationMinutes: 180, priceCents: 25000 } as const;

export interface P8CarWash {
  carWashId: string;
  slug: string;
  /** Active bay ids in display order: [Box 1, Box 2] (or [Box 1] with bayCount 1). */
  bayIds: string[];
  simpleWashId: string;
  polishingId: string;
}

export interface P8Options {
  slug?: string;
  bayCount?: 1 | 2;
}

export async function createP8CarWash(options: P8Options = {}): Promise<P8CarWash> {
  const slug = options.slug ?? P8_SLUG;
  const bayCount = options.bayCount ?? 2;

  const carWash = await db.carWash.create({
    data: {
      slug,
      name: `Car wash ${slug}`,
      timezone: P8_TIME_ZONE,
      ownerWhatsapp: P8_OWNER_WHATSAPP,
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

  const simpleWash = await db.service.create({ data: { carWashId: carWash.id, ...SIMPLE_WASH } });
  const polishing = await db.service.create({ data: { carWashId: carWash.id, ...POLISHING } });

  // Explicit createdAt keeps "Box 1" before "Box 2" in the bay order used by the API.
  const bayIds: string[] = [];
  for (let index = 1; index <= bayCount; index++) {
    const bay = await db.bay.create({
      data: {
        carWashId: carWash.id,
        name: `Box ${index}`,
        createdAt: new Date(Date.UTC(2026, 0, index)),
      },
    });
    bayIds.push(bay.id);
  }

  return { carWashId: carWash.id, slug, bayIds, simpleWashId: simpleWash.id, polishingId: polishing.id };
}

export interface ExistingBookingOptions {
  bayId: string;
  serviceId: string;
  date: string; // local "YYYY-MM-DD"
  startTime: string; // local "HH:mm"
  endTime: string; // local "HH:mm"
  status?: BookingStatus;
  customerWhatsapp?: string;
  customerName?: string;
}

let existingCustomerCounter = 0;

/** Distinct, valid 11-digit WhatsApp numbers for fixture customers. */
export function nextFixtureWhatsapp(): string {
  existingCustomerCounter += 1;
  return `1197${String(existingCustomerCounter).padStart(7, "0")}`;
}

/** Inserts a booking directly in the database (bypassing the API), with its own customer. */
export async function insertBooking(fixture: P8CarWash, options: ExistingBookingOptions) {
  const whatsapp = options.customerWhatsapp ?? nextFixtureWhatsapp();
  const name = options.customerName ?? "Existing customer";
  const customer = await db.customer.upsert({
    where: { carWashId_whatsapp: { carWashId: fixture.carWashId, whatsapp } },
    create: { carWashId: fixture.carWashId, name, whatsapp },
    update: {},
  });
  const startsAt = localToUtc(options.date, options.startTime, P8_TIME_ZONE);
  const endsAt = localToUtc(options.date, options.endTime, P8_TIME_ZONE);
  return db.booking.create({
    data: {
      carWashId: fixture.carWashId,
      serviceId: options.serviceId,
      bayId: options.bayId,
      customerId: customer.id,
      // Snapshot of the customer data, as createBooking stores it (SEC-04).
      customerName: name,
      customerWhatsapp: whatsapp,
      startsAt,
      endsAt,
      durationMinutes: Math.round((endsAt.getTime() - startsAt.getTime()) / 60_000),
      priceCents: 0,
      status: options.status ?? "CONFIRMED",
      idempotencyKey: randomUUID(),
    },
  });
}

/**
 * Fills one bay for a whole P8 day except the 40-min slot at 17:20, which becomes the
 * last free slot of the day (US06.3).
 */
export async function fillDayExceptLastSlot(fixture: P8CarWash, bayId: string, date: string) {
  await insertBooking(fixture, { bayId, serviceId: fixture.polishingId, date, startTime: "08:00", endTime: "12:00" });
  await insertBooking(fixture, { bayId, serviceId: fixture.polishingId, date, startTime: "13:00", endTime: "17:20" });
}

/** Fills one bay for a whole P8 day (no slot left for any service). */
export async function fillWholeDay(fixture: P8CarWash, bayId: string, date: string) {
  await insertBooking(fixture, { bayId, serviceId: fixture.polishingId, date, startTime: "08:00", endTime: "12:00" });
  await insertBooking(fixture, { bayId, serviceId: fixture.polishingId, date, startTime: "13:00", endTime: "18:00" });
}
