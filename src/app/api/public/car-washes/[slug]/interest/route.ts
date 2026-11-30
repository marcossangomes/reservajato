import { ApiError, handle } from "@/server/http";
import { db } from "@/server/db";
import { clientKey, consumeHit, hashKey } from "@/server/rateLimit";

const DAY_MS = 24 * 60 * 60 * 1000;

export async function POST(request: Request, ctx: RouteContext<"/api/public/car-washes/[slug]/interest">) {
  return handle(request, async () => {
    const { slug } = await ctx.params;
    const carWash = await db.carWash.findFirst({ where: { slug, status: "UNCLAIMED" }, select: { id: true } });
    if (!carWash) throw new ApiError(404, "NOT_FOUND", "Lava-jato não encontrado.");
    try {
      // One counted click per IP and profile per day; repeats still get the same 204 (thank-you) without counting.
      await consumeHit(`interest:${await clientKey(request)}:${await hashKey("interest-slug", slug)}`, 1, DAY_MS);
    } catch (error) {
      if (error instanceof ApiError && error.status === 429) return new Response(null, { status: 204 });
      throw error;
    }
    await db.carWash.update({ where: { id: carWash.id }, data: { interestCount: { increment: 1 } } });
    return new Response(null, { status: 204 });
  });
}
