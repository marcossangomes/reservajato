import { z } from "zod";
import { db } from "@/server/db";
import { parse } from "@/server/http";
import type { OwnerSession } from "@/server/auth/session";

const DAY_NAMES = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const toMinutes = (value: string) => Number(value.slice(0, 2)) * 60 + Number(value.slice(3, 5));

const time = (message: string) => z.string({ error: message }).regex(TIME, message);
const optionalTime = z.union([z.literal(""), time("Horário inválido. Use HH:mm.")]).nullish();

const ruleSchema = z
  .object({
    weekday: z.number({ error: "Dia da semana inválido." }).int().min(0).max(6),
    opensAt: time("Informe a abertura (HH:mm)."),
    closesAt: time("Informe o fechamento (HH:mm)."),
    breakStart: optionalTime,
    breakEnd: optionalTime,
  })
  .superRefine((rule, ctx) => {
    const day = DAY_NAMES[rule.weekday];
    const fail = (path: string, message: string) =>
      ctx.addIssue({ code: "custom", path: [path], message: `${day}: ${message}` });
    const opens = toMinutes(rule.opensAt);
    const closes = toMinutes(rule.closesAt);
    if (closes <= opens) fail("closesAt", "o fechamento precisa ser depois da abertura.");
    const hasStart = Boolean(rule.breakStart);
    const hasEnd = Boolean(rule.breakEnd);
    if (hasStart !== hasEnd) {
      fail(hasStart ? "breakEnd" : "breakStart", "informe o início e o fim do intervalo.");
    } else if (hasStart && hasEnd) {
      const start = toMinutes(rule.breakStart as string);
      const end = toMinutes(rule.breakEnd as string);
      if (end <= start) fail("breakEnd", "o fim do intervalo precisa ser depois do início.");
      else if (start < opens || end > closes) fail("breakStart", "o intervalo precisa estar dentro do expediente.");
    }
  });

const putSchema = z
  .object({ rules: z.array(ruleSchema, { error: "Informe os horários." }).max(7, "Máximo de 7 dias.") })
  .superRefine((value, ctx) => {
    const seen = new Set<number>();
    value.rules.forEach((rule, index) => {
      if (seen.has(rule.weekday)) {
        ctx.addIssue({ code: "custom", path: ["rules", index, "weekday"], message: "Dia repetido." });
      }
      seen.add(rule.weekday);
    });
  });

function serialize(rule: {
  weekday: number;
  opensAt: string;
  closesAt: string;
  breakStart: string | null;
  breakEnd: string | null;
}) {
  return {
    weekday: rule.weekday,
    opensAt: rule.opensAt,
    closesAt: rule.closesAt,
    breakStart: rule.breakStart,
    breakEnd: rule.breakEnd,
  };
}

export async function getBusinessHours({ carWash }: OwnerSession) {
  const rules = await db.businessHours.findMany({
    where: { carWashId: carWash.id },
    orderBy: { weekday: "asc" },
  });
  return { rules: rules.map(serialize) };
}

/** Replaces the whole week in one transaction. Weekdays not sent become closed. */
export async function replaceBusinessHours({ carWash }: OwnerSession, rawBody: unknown) {
  const { rules } = parse(putSchema, rawBody);
  const rows = await db.$transaction(async (tx) => {
    await tx.businessHours.deleteMany({ where: { carWashId: carWash.id } });
    await tx.businessHours.createMany({
      data: rules.map((rule) => ({
        carWashId: carWash.id,
        weekday: rule.weekday,
        opensAt: rule.opensAt,
        closesAt: rule.closesAt,
        breakStart: rule.breakStart || null,
        breakEnd: rule.breakEnd || null,
      })),
    });
    return tx.businessHours.findMany({ where: { carWashId: carWash.id }, orderBy: { weekday: "asc" } });
  });
  return { rules: rows.map(serialize) };
}
