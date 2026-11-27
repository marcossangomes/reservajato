import { z } from "zod";
import { handle, json, validationError } from "@/server/http";
import { listDays } from "@/server/public/availability";
import { findActiveService, findCarWashBySlug } from "@/server/public/carWash";

const querySchema = z.object({ serviceId: z.string({ error: "Escolha um serviço." }).min(1, "Escolha um serviço.") });

export async function GET(
  request: Request,
  ctx: RouteContext<"/api/public/car-washes/[slug]/days">,
) {
  return handle(request, async () => {
    const { slug } = await ctx.params;
    const query = querySchema.safeParse(Object.fromEntries(new URL(request.url).searchParams));
    if (!query.success) throw validationError(query.error);
    const carWash = await findCarWashBySlug(slug);
    const service = await findActiveService(carWash.id, query.data.serviceId);
    const days = await listDays(carWash, service.durationMinutes, new Date());
    return json({ days });
  });
}
