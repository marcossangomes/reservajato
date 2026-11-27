import { requireOwner } from "@/server/auth/session";
import { revalidatePublicPage } from "@/server/publicCache";
import { handle, json, readJson } from "@/server/http";
import { updateService } from "@/server/owner/services";

export async function PATCH(request: Request, ctx: RouteContext<"/api/owner/services/[id]">) {
  return handle(request, async () => {
    const session = await requireOwner(request);
    const { id } = await ctx.params;
    const result = await updateService(session, id, await readJson(request));
    revalidatePublicPage(session.carWash.slug);
    return json(result);
  });
}
