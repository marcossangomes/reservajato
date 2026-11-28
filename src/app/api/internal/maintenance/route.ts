import { handle, json } from "@/server/http";
import { expirePendingBookings } from "@/server/booking/expirePending";
import { requireCronSecret } from "@/server/internalAuth";
import { purgeExpiredData } from "@/server/maintenance/purge";

async function run(request: Request) {
  return handle(request, async () => {
    requireCronSecret(request, "maintenance_unauthorized");
    const now = new Date();
    const expiredPendingBookings = await expirePendingBookings(now);
    return json({ purged: await purgeExpiredData(now), expiredPendingBookings });
  });
}

// Vercel Cron calls with GET; POST is accepted for other schedulers.
export const GET = run;
export const POST = run;
