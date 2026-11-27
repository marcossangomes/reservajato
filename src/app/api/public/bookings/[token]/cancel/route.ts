import { handle, json } from "@/server/http";
import { cancelPublicBooking } from "@/server/public/booking";
import { clientKey } from "@/server/rateLimit";

export async function POST(request: Request, ctx: RouteContext<"/api/public/bookings/[token]/cancel">) {
  return handle(request, async () => {
    const { token } = await ctx.params;
    return json(await cancelPublicBooking(token, await clientKey(request)));
  });
}
