import { z } from "zod";
import { toLocalTime } from "@/lib/scheduling/timezone";
import { handle, json, validationError } from "@/server/http";
import { slotsForDate } from "@/server/public/availability";
import { findActiveService, findCarWashBySlug } from "@/server/public/carWash";

const querySchema = z.object({
  serviceId: z.string({ error: "Escolha um serviço." }).min(1, "Escolha um serviço."),
  date: z.string({ error: "Data inválida." }).regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida."),
});

export async function GET(
  request: Request,
  ctx: RouteContext<"/api/public/car-washes/[slug]/slots">,
) {
  return handle(async () => {
    const { slug } = await ctx.params;
    const query = querySchema.safeParse(Object.fromEntries(new URL(request.url).searchParams));
    if (!query.success) throw validationError(query.error);
    const carWash = await findCarWashBySlug(slug);
    const service = await findActiveService(carWash.id, query.data.serviceId);
    let slots;
    try {
      slots = await slotsForDate(carWash, service.durationMinutes, query.data.date, new Date());
    } catch (error) {
      if (error instanceof RangeError) {
        throw validationError(new z.ZodError([{ code: "custom", path: ["date"], message: "Data inválida.", input: query.data.date }]));
      }
      throw error;
    }
    return json({
      slots: slots.map((slot) => ({
        startsAt: slot.startsAt.toISOString(),
        endsAt: slot.endsAt.toISOString(),
        localTime: toLocalTime(slot.startsAt, carWash.timezone),
      })),
    });
  });
}
