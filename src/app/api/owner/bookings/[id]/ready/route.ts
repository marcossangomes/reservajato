import { requireOwner } from "@/server/auth/session";
import { handle, json } from "@/server/http";
import { transitionBooking } from "@/server/owner/bookings";

export async function POST(
  request: Request,
  ctx: RouteContext<"/api/owner/bookings/[id]/ready">,
) {
  return handle(request, async () => {
    const session = await requireOwner(request);
    const { id } = await ctx.params;
    const body = undefined;
    return json(await transitionBooking(session, id, "ready", body));
  });
}
