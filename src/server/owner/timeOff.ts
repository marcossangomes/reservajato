import { z } from "zod";
import { addDays, localToUtc, parseLocalDate, toLocalTime } from "@/lib/scheduling/timezone";
import { db } from "@/server/db";
import { ApiError, parse } from "@/server/http";
import type { OwnerSession } from "@/server/auth/session";
import { ownerBookingInclude, serializeAffectedBooking } from "./serialize";

const reason = z.string().trim().max(200, "Motivo muito longo.").optional();

const bodySchema = z.union([
  z.object({
    date: z
      .string({ error: "Data inválida." })
      .regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida.")
      .refine((value) => {
        try {
          parseLocalDate(value);
          return true;
        } catch {
          return false;
        }
      }, "Data inválida."),
    reason,
  }),
  z.object({
    startsAt: z.iso.datetime({ error: "Início inválido." }),
    endsAt: z.iso.datetime({ error: "Fim inválido." }),
    reason,
  }),
]);

function serialize(
  timeOff: { id: string; startsAt: Date; endsAt: Date; reason: string | null },
  timezone: string,
) {
  const allDay =
    toLocalTime(timeOff.startsAt, timezone) === "00:00" &&
    toLocalTime(timeOff.endsAt, timezone) === "00:00";
  return {
    id: timeOff.id,
    startsAt: timeOff.startsAt.toISOString(),
    endsAt: timeOff.endsAt.toISOString(),
    reason: timeOff.reason,
    allDay,
  };
}

/** Upcoming and current time-off ranges, ordered by start. */
export async function listTimeOff({ carWash }: OwnerSession) {
  const rows = await db.timeOff.findMany({
    where: { carWashId: carWash.id, endsAt: { gt: new Date() } },
    orderBy: [{ startsAt: "asc" }, { id: "asc" }],
  });
  return { timeOffs: rows.map((row) => serialize(row, carWash.timezone)) };
}

/** Creates a TimeOff and lists (without cancelling) the active bookings it overlaps. */
export async function createTimeOff({ carWash }: OwnerSession, rawBody: unknown) {
  const body = parse(bodySchema, rawBody);
  let startsAt: Date;
  let endsAt: Date;
  if ("date" in body) {
    startsAt = localToUtc(body.date, 0, carWash.timezone);
    endsAt = localToUtc(addDays(body.date, 1), 0, carWash.timezone);
  } else {
    startsAt = new Date(body.startsAt);
    endsAt = new Date(body.endsAt);
    if (endsAt <= startsAt) {
      throw new ApiError(400, "VALIDATION_ERROR", "Confira os campos e tente de novo.", {
        endsAt: "O fim precisa ser depois do início.",
      });
    }
  }

  const timeOff = await db.timeOff.create({
    data: { carWashId: carWash.id, startsAt, endsAt, reason: body.reason || null },
  });
  const affected = await db.booking.findMany({
    where: {
      carWashId: carWash.id,
      status: { not: "CANCELLED" },
      startsAt: { lt: endsAt },
      endsAt: { gt: startsAt },
    },
    include: ownerBookingInclude,
    orderBy: { startsAt: "asc" },
  });
  return {
    timeOff: serialize(timeOff, carWash.timezone),
    affectedBookings: affected.map((booking) => serializeAffectedBooking(booking, carWash.timezone)),
  };
}

export async function deleteTimeOff({ carWash }: OwnerSession, id: string) {
  const result = await db.timeOff.deleteMany({ where: { id, carWashId: carWash.id } });
  if (result.count === 0) throw new ApiError(404, "NOT_FOUND", "Bloqueio não encontrado.");
}
