import { verifyClaim } from "@/server/claims/service";
import { handle, json, readJson } from "@/server/http";
import { clientKey } from "@/server/rateLimit";

export async function POST(request: Request, ctx: RouteContext<"/api/public/claims/[claimId]/verify">) {
  return handle(request, async () => {
    const { claimId } = await ctx.params;
    const result = await verifyClaim(claimId, await readJson(request), await clientKey(request));
    return "removed" in result ? new Response(null, { status: 204 }) : json({ claimToken: result.claimToken });
  });
}
