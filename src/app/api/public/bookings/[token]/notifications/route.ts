import { handle, json, readJson } from "@/server/http";
import { setPublicBookingNotifications } from "@/server/public/booking";
import { clientKey } from "@/server/rateLimit";

export async function PUT(request: Request, ctx: RouteContext<"/api/public/bookings/[token]/notifications">) {
  return handle(request, async () => {
    const { token } = await ctx.params;
    const body = await readJson(request);
    return json(await setPublicBookingNotifications(token, body, await clientKey(request)));
  });
}
