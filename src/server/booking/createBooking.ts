import { Prisma } from "@prisma/client";
import { z } from "zod";
import { toLocalDate, toLocalTime } from "@/lib/scheduling/timezone";
import { db } from "@/server/db";
import { ApiError, validationError } from "@/server/http";
import { slotsForDate } from "@/server/public/availability";
import { findActiveService, findCarWashBySlug } from "@/server/public/carWash";

// Plates are normalized (uppercase, no hyphen or spaces) before validation: ABC1234 or ABC1D23.
const PLATE_PATTERN = /^[A-Z]{3}\d{4}$|^[A-Z]{3}\d[A-Z]\d{2}$/;

export const createBookingSchema = z.object({
  serviceId: z.string({ error: "Escolha um serviço." }).min(1, "Escolha um serviço."),
  startsAt: z.iso.datetime({ error: "Horário inválido." }),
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
  idempotencyKey: z
    .string({ error: "Chave de envio inválida." })
    .min(8, "Chave de envio inválida.")
    .max(100, "Chave de envio inválida."),
});

export type CreateBookingInput = z.infer<typeof createBookingSchema>;

const bookingInclude = { bay: true, service: true } as const;
type BookingWithRelations = Prisma.BookingGetPayload<{ include: typeof bookingInclude }>;

function serialize(booking: BookingWithRelations, timezone: string) {
  return {
    id: booking.id,
    status: booking.status,
    startsAt: booking.startsAt.toISOString(),
    endsAt: booking.endsAt.toISOString(),
    localDate: toLocalDate(booking.startsAt, timezone),
    localTime: toLocalTime(booking.startsAt, timezone),
    bayName: booking.bay.name,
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

export async function createPublicBooking(slug: string, rawBody: unknown, now: Date) {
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
    return { status: 200, booking: serialize(existing, carWash.timezone) };
  }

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
          const customer = await tx.customer.upsert({
            where: { carWashId_whatsapp: { carWashId: carWash.id, whatsapp: input.customer.whatsapp } },
            create: { carWashId: carWash.id, name: input.customer.name, whatsapp: input.customer.whatsapp },
            update: { name: input.customer.name },
          });
          return tx.booking.create({
            data: {
              carWashId: carWash.id,
              serviceId: service.id,
              bayId,
              customerId: customer.id,
              startsAt: slot.startsAt,
              endsAt: slot.endsAt,
              durationMinutes: service.durationMinutes,
              priceCents: service.priceCents,
              status: "PENDING",
              idempotencyKey: input.idempotencyKey,
              plate: input.plate ?? null,
              carModel: input.carModel ?? null,
            },
            include: bookingInclude,
          });
        });
        return { status: 201, booking: serialize(created, carWash.timezone) };
      } catch (error) {
        if (isExclusionViolation(error)) break; // bay taken, try the next one
        if (isUniqueViolation(error)) {
          // Same idempotency key raced in, or concurrent customer upsert: look again, else retry once.
          const raced = await findExisting();
          if (raced) return { status: 200, booking: serialize(raced, carWash.timezone) };
          continue;
        }
        throw error;
      }
    }
  }
  throw taken();
}

