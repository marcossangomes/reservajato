import { handle, json } from "@/server/http";
import { requireCronSecret } from "@/server/internalAuth";
import { purgeExpiredData } from "@/server/maintenance/purge";

async function run(request: Request) {
  return handle(request, async () => {
    requireCronSecret(request, "maintenance_unauthorized");
    return json({ purged: await purgeExpiredData(new Date()) });
  });
}

// Vercel Cron calls with GET; POST is accepted for other schedulers.
export const GET = run;
export const POST = run;
