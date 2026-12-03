import { Prisma } from "@prisma/client";
import { z } from "zod";
import { instantSchema } from "@/server/dates";
import { toLocalDate, toLocalTime } from "@/lib/scheduling/timezone";
import { db } from "@/server/db";
import { ApiError, validationError } from "@/server/http";
import { slotsForDate } from "@/server/public/availability";
import { manageTokenFor } from "@/server/booking/manageToken";
import { enqueueNotification, scheduleDispatch } from "@/server/notifications/outbox";
import { scheduleOwnerBookingAlert } from "@/server/notifications/ownerAlert";
import { consumeHits, refundHits } from "@/server/rateLimit";
import { findActiveService, findCarWashBySlug } from "@/server/public/carWash";

// Plates are normalized (uppercase, no hyphen or spaces) before validation: ABC1234 or ABC1D23.
const PLATE_PATTERN = /^[A-Z]{3}\d{4}$|^[A-Z]{3}\d[A-Z]\d{2}$/;

export const createBookingSchema = z.object({
  serviceId: z.string({ error: "Escolha um serviço." }).min(1, "Escolha um serviço."),
  startsAt: instantSchema("Horário inválido."),
  customer: z.object(
    {
      name: z
        .string({ error: "Informe seu nome." })
        .trim()
        .min(1, "Informe seu nome.")
        .max(100, "Nome muito longo."),
      whatsapp: z
        .string({ error: "Informe seu WhatsApp com DDD." })
        .transform((value) => value.replace(/[\s()-]/g, ""))
        .pipe(z.string().regex(/^\d{10,11}$/, "Informe o WhatsApp com DDD (10 ou 11 dígitos).")),
    },
    { error: "Informe seus dados." },
  ),
  plate: z
    .string()
    .transform((value) => value.replace(/[\s-]/g, "").toUpperCase())
    .pipe(z.string().regex(PLATE_PATTERN, "Placa inválida. Use ABC-1234 ou ABC1D23."))
    .optional()
    .or(z.literal("").transform(() => undefined)),
  carModel: z
    .string()
    .trim()
    .max(80, "Modelo muito longo.")
    .optional()
    .or(z.literal("").transform(() => undefined)),
  whatsappOptIn: z.boolean({ error: "Valor inválido." }).optional().default(false),
  idempotencyKey: z
    .string({ error: "Chave de envio inválida." })
    .uuid("Chave de envio inválida."),
});

export type CreateBookingInput = z.infer<typeof createBookingSchema>;

const MIN_PENDING_EXPIRY_MS = 30 * 60 * 1000;
const MAX_PENDING_EXPIRY_MS = 24 * 60 * 60 * 1000;
const PENDING_CUTOFF_BEFORE_START_MS = 2 * 60 * 60 * 1000;

/** Confirmation deadline for PENDING bookings: max(createdAt + 30m, min(createdAt + 24h, startsAt - 2h)). */
export function computePendingExpiresAt(createdAt: Date, startsAt: Date): Date {
  const minExpiry = createdAt.getTime() + MIN_PENDING_EXPIRY_MS;
  const maxExpiry = createdAt.getTime() + MAX_PENDING_EXPIRY_MS;
  const beforeStart = startsAt.getTime() - PENDING_CUTOFF_BEFORE_START_MS;
  return new Date(Math.max(minExpiry, Math.min(maxExpiry, beforeStart)));
}

const bookingInclude = { bay: true, service: true } as const;
type BookingWithRelations = Prisma.BookingGetPayload<{ include: typeof bookingInclude }>;

async function serialize(booking: BookingWithRelations, timezone: string) {
  const manageToken = await manageTokenFor(booking.id);
  return {
    id: booking.id,
    status: booking.status,
    startsAt: booking.startsAt.toISOString(),
    endsAt: booking.endsAt.toISOString(),
    localDate: toLocalDate(booking.startsAt, timezone),
    localTime: toLocalTime(booking.startsAt, timezone),
    bayName: booking.bay.name,
    manageToken: manageToken,
    pendingExpiresAt: booking.pendingExpiresAt ? booking.pendingExpiresAt.toISOString() : null,
    service: {
      name: booking.service.name,
      durationMinutes: booking.durationMinutes,
      priceCents: booking.priceCents,
    },
  };
}

/** True when the error is a Postgres exclusion violation (SQLSTATE 23P01). */
export function isExclusionViolation(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  const meta = (error as { meta?: { code?: string; message?: string } }).meta;
  if (meta?.code === "23P01") return true;
  return /23P01|booking_no_overlap|exclusion constraint/i.test(error.message);
}

function isUniqueViolation(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";
}

const BOOKING_WINDOW_MS = 60 * 60 * 1000;
const BOOKING_MAX_PER_IP = 20; // generous: mobile carriers share IPs (CGNAT)

const MAX_ACTIVE_BOOKINGS_PER_WHATSAPP = 3;
/** Ceiling of new public bookings per car wash per hour, across all clients (SEC-03). */
export const MAX_PUBLIC_BOOKINGS_PER_CAR_WASH_PER_HOUR = 30;

/** `ipKey` (hashed client IP) enables the per-IP limit of new bookings per car wash; omit it to skip the limit. */
export async function createPublicBooking(slug: string, rawBody: unknown, now: Date, ipKey?: string) {
  const parsed = createBookingSchema.safeParse(rawBody);
  if (!parsed.success) throw validationError(parsed.error);
  const input = parsed.data;

  const carWash = await findCarWashBySlug(slug);

  const findExisting = () =>
    db.booking.findUnique({ where: { idempotencyKey: input.idempotencyKey }, include: bookingInclude });
  const existing = await findExisting();
  if (existing) {
    if (existing.carWashId !== carWash.id) {
      throw new ApiError(400, "VALIDATION_ERROR", "Chave de envio inválida.", {
        idempotencyKey: "Chave de envio inválida.",
      });
    }
    // Only hand the manage token back when the replay matches the original request.
    const sameRequest =
      existing.customerWhatsapp === input.customer.whatsapp &&
      existing.serviceId === input.serviceId &&
      existing.startsAt.getTime() === new Date(input.startsAt).getTime();
    if (!sameRequest) {
      throw new ApiError(400, "VALIDATION_ERROR", "Chave de envio inválida.", {
        idempotencyKey: "Chave de envio inválida.",
      });
    }
    return { status: 200, booking: await serialize(existing, carWash.timezone) };
  }

  // Idempotent replays returned above and do not count; only new bookings do. The hit is charged
  // atomically before the work and given back when no new booking comes out of it.
  const hitIds = await consumeHits([
    {
      bucket: `booking:${carWash.id}:total`,
      limit: MAX_PUBLIC_BOOKINGS_PER_CAR_WASH_PER_HOUR,
      windowMs: BOOKING_WINDOW_MS,
    },
    ...(ipKey
      ? [{ bucket: `booking:${carWash.id}:ip:${ipKey}`, limit: BOOKING_MAX_PER_IP, windowMs: BOOKING_WINDOW_MS }]
      : []),
  ]);
  try {
    const result = await placeBooking(carWash, input, now, findExisting);
    if (result.status !== 201) await refundHits(hitIds);
    return result;
  } catch (error) {
    await refundHits(hitIds);
    throw error;
  }
}

type CarWashRow = NonNullable<Awaited<ReturnType<typeof findCarWashBySlug>>>;

async function placeBooking(
  carWash: CarWashRow,
  input: CreateBookingInput,
  now: Date,
  findExisting: () => Promise<BookingWithRelations | null>,
) {
  const service = await findActiveService(carWash.id, input.serviceId);
  const startsAt = new Date(input.startsAt);
  const localDate = toLocalDate(startsAt, carWash.timezone);
  const context = { id: carWash.id, timezone: carWash.timezone };

  // 1. Is the start a valid slot at all? Recomputed on the server, ignoring other bookings.
  const validSlots = await slotsForDate(context, service.durationMinutes, localDate, now, {
    ignoreBookings: true,
  });
  const isValid = validSlots.some((slot) => slot.startsAt.getTime() === startsAt.getTime());
  if (!isValid) {
    throw new ApiError(422, "SLOT_UNAVAILABLE", "Esse horário não está disponível. Escolha outro.");
  }

  // 2. Is there a free bay right now?
  const freeSlots = await slotsForDate(context, service.durationMinutes, localDate, now);
  const slot = freeSlots.find((item) => item.startsAt.getTime() === startsAt.getTime());
  const taken = () =>
    new ApiError(409, "SLOT_TAKEN", "Esse horário acabou de ser reservado. Escolha outro.");
  if (!slot) throw taken();

  // 3. Try each free bay in order; the database EXCLUDE constraint is the final arbiter.
  for (const bayId of slot.freeBayIds) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const created = await db.$transaction(async (tx) => {
          // Serialize bookings of the same phone number so the active-booking cap cannot be raced.
          await tx.$executeRaw(
            Prisma.sql`SELECT pg_advisory_xact_lock(hashtext(${`whatsapp:${carWash.id}:${input.customer.whatsapp}`}))`,
          );
          const activeCount = await tx.booking.count({
            where: {
              carWashId: carWash.id,
              customerWhatsapp: input.customer.whatsapp,
              status: { in: ["PENDING", "CONFIRMED"] },
              startsAt: { gt: now },
            },
          });
          if (activeCount >= MAX_ACTIVE_BOOKINGS_PER_WHATSAPP) {
            throw new ApiError(
              409,
              "TOO_MANY_ACTIVE_BOOKINGS",
              "Não foi possível concluir esta reserva online. Fale com o lava-jato pelo WhatsApp para agendar.",
            );
          }
          const customer = await tx.customer.upsert({
            where: { carWashId_whatsapp: { carWashId: carWash.id, whatsapp: input.customer.whatsapp } },
            create: { carWashId: carWash.id, name: input.customer.name, whatsapp: input.customer.whatsapp },
            update: {}, // never rewrite the name from the public form: bookings keep their own snapshot
          });
          const booking = await tx.booking.create({
            data: {
              carWashId: carWash.id,
              serviceId: service.id,
              bayId,
              customerId: customer.id,
              customerName: input.customer.name,
              customerWhatsapp: input.customer.whatsapp,
              startsAt: slot.startsAt,
              endsAt: slot.endsAt,
              durationMinutes: service.durationMinutes,
              priceCents: service.priceCents,
              status: carWash.autoConfirmBookings ? "CONFIRMED" : "PENDING",
              confirmedAt: carWash.autoConfirmBookings ? new Date() : null,
              pendingExpiresAt: carWash.autoConfirmBookings ? null : computePendingExpiresAt(now, slot.startsAt),
              idempotencyKey: input.idempotencyKey,
              plate: input.plate ?? null,
              carModel: input.carModel ?? null,
              whatsappOptIn: input.whatsappOptIn,
              whatsappOptInAt: input.whatsappOptIn ? new Date() : null,
            },
            include: bookingInclude,
          });
          await enqueueNotification(tx, booking.id, carWash.autoConfirmBookings ? "BOOKING_CONFIRMED" : "BOOKING_RECEIVED", now);
          return booking;
        });
        scheduleDispatch();
        scheduleOwnerBookingAlert(created.id, "NEW_BOOKING");
        return { status: 201, booking: await serialize(created, carWash.timezone) };
      } catch (error) {
        if (isExclusionViolation(error)) break; // bay taken, try the next one
        if (isUniqueViolation(error)) {
          // Same idempotency key raced in, or concurrent customer upsert: look again, else retry once.
          const raced = await findExisting();
          if (raced) return { status: 200, booking: await serialize(raced, carWash.timezone) };
          continue;
        }
        throw error;
      }
    }
  }
  throw taken();
}

