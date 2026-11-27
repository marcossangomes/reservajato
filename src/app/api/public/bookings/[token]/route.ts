import { ApiError, handle, json } from "@/server/http";
import { getPublicBooking } from "@/server/public/booking";

export async function GET(request: Request, ctx: RouteContext<"/api/public/bookings/[token]">) {
  return handle(request, async () => {
    const { token } = await ctx.params;
    const payload = await getPublicBooking(token);
    if (!payload) throw new ApiError(404, "NOT_FOUND", "Reserva não encontrada.");
    return json(payload);
  });
}
