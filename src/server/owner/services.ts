import { refreshCarWashSearch } from "@/server/public/carWashSearch";
import { z } from "zod";
import { db } from "@/server/db";
import { ApiError, parse } from "@/server/http";
import type { OwnerSession } from "@/server/auth/session";

const name = z
  .string({ error: "Informe o nome do serviço." })
  .trim()
  .min(1, "Informe o nome do serviço.")
  .max(80, "Nome muito longo.");
const durationMinutes = z
  .number({ error: "Informe a duração em minutos." })
  .int("A duração deve ser um número inteiro de minutos.")
  .min(5, "A duração mínima é 5 minutos.")
  .max(480, "A duração máxima é 480 minutos (8 horas).")
  .refine((value) => value % 5 === 0, "A duração deve ser múltipla de 5 minutos.");
const priceCents = z
  .number({ error: "Informe o preço." })
  .int("O preço deve ser em centavos, número inteiro.")
  .min(0, "O preço não pode ser negativo.")
  .max(10_000_000, "Preço muito alto.");

const createSchema = z.object({ name, durationMinutes, priceCents });
const patchSchema = z.object({
  name: name.optional(),
  durationMinutes: durationMinutes.optional(),
  priceCents: priceCents.optional(),
  active: z.boolean({ error: "Valor inválido." }).optional(),
});

function serialize(service: { id: string; name: string; durationMinutes: number; priceCents: number; active: boolean }) {
  return {
    id: service.id,
    name: service.name,
    durationMinutes: service.durationMinutes,
    priceCents: service.priceCents,
    active: service.active,
  };
}

export async function listServices({ carWash }: OwnerSession) {
  const services = await db.service.findMany({
    where: { carWashId: carWash.id },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  });
  return { services: services.map(serialize) };
}

export async function createService({ carWash }: OwnerSession, rawBody: unknown) {
  const data = parse(createSchema, rawBody);
  const service = await db.service.create({ data: { ...data, carWashId: carWash.id } });
  await refreshCarWashSearch(carWash.id);
  return { service: serialize(service) };
}

export async function updateService({ carWash }: OwnerSession, id: string, rawBody: unknown) {
  const data = parse(patchSchema, rawBody);
  const result = await db.service.updateMany({ where: { id, carWashId: carWash.id }, data });
  if (result.count === 0) throw new ApiError(404, "NOT_FOUND", "Serviço não encontrado.");
  await refreshCarWashSearch(carWash.id);
  const service = await db.service.findUniqueOrThrow({ where: { id } });
  return { service: serialize(service) };
}
