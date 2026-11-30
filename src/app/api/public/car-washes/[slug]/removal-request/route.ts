import { startRemovalRequest } from "@/server/claims/service";
import { handle, json, readJson } from "@/server/http";
import { clientKey } from "@/server/rateLimit";

export async function POST(request: Request, ctx: RouteContext<"/api/public/car-washes/[slug]/removal-request">) {
  return handle(request, async () => {
    const { slug } = await ctx.params;
    return json(await startRemovalRequest(slug, await readJson(request), await clientKey(request)), 201);
  });
}
