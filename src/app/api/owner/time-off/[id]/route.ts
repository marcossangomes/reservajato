import { requireOwner } from "@/server/auth/session";
import { revalidatePublicPage } from "@/server/publicCache";
import { handle } from "@/server/http";
import { deleteTimeOff } from "@/server/owner/timeOff";

export async function DELETE(request: Request, ctx: RouteContext<"/api/owner/time-off/[id]">) {
  return handle(request, async () => {
    const session = await requireOwner(request);
    const { id } = await ctx.params;
    await deleteTimeOff(session, id);
    revalidatePublicPage(session.carWash.slug);
    return new Response(null, { status: 204 });
  });
}
