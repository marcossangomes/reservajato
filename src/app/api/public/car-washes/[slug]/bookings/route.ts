import { createPublicBooking } from "@/server/booking/createBooking";
import { ApiError, handle, json } from "@/server/http";

export async function POST(
  request: Request,
  ctx: RouteContext<"/api/public/car-washes/[slug]/bookings">,
) {
  return handle(async () => {
    const { slug } = await ctx.params;
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      throw new ApiError(400, "VALIDATION_ERROR", "Corpo da requisição inválido.");
    }
    const result = await createPublicBooking(slug, body, new Date());
    return json({ booking: result.booking }, result.status);
  });
}
