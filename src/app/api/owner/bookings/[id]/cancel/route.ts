import { requireOwner } from "@/server/auth/session";
import { handle, json, readJson } from "@/server/http";
import { transitionBooking } from "@/server/owner/bookings";

export async function POST(
  request: Request,
  ctx: RouteContext<"/api/owner/bookings/[id]/cancel">,
) {
  return handle(request, async () => {
    const session = await requireOwner(request);
    const { id } = await ctx.params;
    const body = await readJson(request, true);
    return json(await transitionBooking(session, id, "cancel", body));
  });
}
