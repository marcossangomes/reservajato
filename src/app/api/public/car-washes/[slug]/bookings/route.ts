import { createPublicBooking } from "@/server/booking/createBooking";
import { clientKey } from "@/server/rateLimit";
import { ApiError, handle, json, readBodyText } from "@/server/http";

export async function POST(
  request: Request,
  ctx: RouteContext<"/api/public/car-washes/[slug]/bookings">,
) {
  return handle(request, async () => {
    const { slug } = await ctx.params;
    let body: unknown;
    try {
      body = JSON.parse(await readBodyText(request));
    } catch (error) {
      if (error instanceof ApiError) throw error;
      throw new ApiError(400, "VALIDATION_ERROR", "Corpo da requisição inválido.");
    }
    const result = await createPublicBooking(slug, body, new Date(), await clientKey(request));
    return json({ booking: result.booking }, result.status);
  });
}
