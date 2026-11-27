import { requireOwner } from "@/server/auth/session";
import { handle, json } from "@/server/http";
import { listDayBookings } from "@/server/owner/bookings";

export async function GET(request: Request) {
  return handle(request, async () => {
    const session = await requireOwner(request);
    return json(await listDayBookings(session, new URL(request.url).searchParams.get("date")));
  });
}
