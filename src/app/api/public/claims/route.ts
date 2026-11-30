import { startClaimFromBody } from "@/server/claims/service";
import { handle, json, readJson } from "@/server/http";
import { clientKey } from "@/server/rateLimit";

export async function POST(request: Request) {
  return handle(request, async () => json(await startClaimFromBody(await readJson(request), await clientKey(request)), 201));
}
