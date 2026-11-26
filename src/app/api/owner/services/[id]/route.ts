import { requireOwner } from "@/server/auth/session";
import { handle, json, readJson } from "@/server/http";
import { updateService } from "@/server/owner/services";

export async function PATCH(request: Request, ctx: RouteContext<"/api/owner/services/[id]">) {
  return handle(async () => {
    const session = await requireOwner(request);
    const { id } = await ctx.params;
    return json(await updateService(session, id, await readJson(request)));
  });
}
