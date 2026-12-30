import { handle, json } from "@/server/http";
import { requireCronSecret } from "@/server/internalAuth";
import { dispatchNotifications } from "@/server/notifications/outbox";

async function run(request: Request) {
  return handle(request, async () => {
    requireCronSecret(request, "notifications_dispatch_unauthorized");
    return json({ dispatched: await dispatchNotifications(new Date(), { maintenance: true }) });
  });
}

// Vercel Cron calls with GET; POST is accepted for other schedulers.
export const GET = run;
export const POST = run;
