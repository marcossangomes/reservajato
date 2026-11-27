import { ApiError, handle, json } from "@/server/http";
import { getPublicCarWash } from "@/server/public/carWash";

export async function GET(request: Request, ctx: RouteContext<"/api/public/car-washes/[slug]">) {
  return handle(request, async () => {
    const { slug } = await ctx.params;
    const payload = await getPublicCarWash(slug);
    if (!payload) throw new ApiError(404, "NOT_FOUND", "Lava-jato não encontrado.");
    return json(payload);
  });
}
