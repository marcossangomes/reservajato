import { requireOwner } from "@/server/auth/session";
import { handle, json, readJson } from "@/server/http";
import { updateBay } from "@/server/owner/bays";

export async function PATCH(request: Request, ctx: RouteContext<"/api/owner/bays/[id]">) {
  return handle(async () => {
    const session = await requireOwner(request);
    const { id } = await ctx.params;
    return json(await updateBay(session, id, await readJson(request)));
  });
}
