import { z } from "zod";
import { db } from "@/server/db";
import { ApiError, parse } from "@/server/http";
import type { OwnerSession } from "@/server/auth/session";
import { ownerBookingInclude, serializeAffectedBooking } from "./serialize";

const name = z
  .string({ error: "Informe o nome do box." })
  .trim()
  .min(1, "Informe o nome do box.")
  .max(40, "Nome muito longo.");

const createSchema = z.object({ name });
const patchSchema = z.object({
  name: name.optional(),
  active: z.boolean({ error: "Valor inválido." }).optional(),
});

function serialize(bay: { id: string; name: string; active: boolean }) {
  return { id: bay.id, name: bay.name, active: bay.active };
}

export async function listBays({ carWash }: OwnerSession) {
  const bays = await db.bay.findMany({
    where: { carWashId: carWash.id },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  });
  return { bays: bays.map(serialize) };
}

export async function createBay({ carWash }: OwnerSession, rawBody: unknown) {
  const data = parse(createSchema, rawBody);
  const bay = await db.bay.create({ data: { name: data.name, carWashId: carWash.id } });
  return { bay: serialize(bay) };
}

export async function updateBay({ carWash }: OwnerSession, id: string, rawBody: unknown) {
  const data = parse(patchSchema, rawBody);
  const bay = await db.bay.findFirst({ where: { id, carWashId: carWash.id } });
  if (!bay) throw new ApiError(404, "NOT_FOUND", "Box não encontrado.");

  if (data.active === false && bay.active) {
    const future = await db.booking.findMany({
      where: { bayId: id, status: { not: "CANCELLED" }, endsAt: { gt: new Date() } },
      include: ownerBookingInclude,
      orderBy: { startsAt: "asc" },
    });
    if (future.length > 0) {
      throw new ApiError(
        409,
        "BAY_HAS_BOOKINGS",
        "Esse box tem reservas futuras. Cancele-as antes de desativar.",
        undefined,
        { bookings: future.map((booking) => serializeAffectedBooking(booking, carWash.timezone)) },
      );
    }
    const otherActive = await db.bay.count({
      where: { carWashId: carWash.id, active: true, id: { not: id } },
    });
    if (otherActive === 0) {
      throw new ApiError(409, "LAST_ACTIVE_BAY", "O lava-jato precisa de pelo menos um box ativo.");
    }
  }

  const updated = await db.bay.update({ where: { id }, data });
  return { bay: serialize(updated) };
}
