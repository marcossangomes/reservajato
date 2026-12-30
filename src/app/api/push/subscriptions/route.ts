import { handle, readJson } from "@/server/http";
import { clientKey } from "@/server/rateLimit";
import { subscribePush, unsubscribePush } from "@/server/notifications/pushSubscriptions";

export async function POST(request: Request) {
  return handle(request, async () => {
    await subscribePush(request, await readJson(request), await clientKey(request));
    return new Response(null, { status: 204 });
  });
}

export async function DELETE(request: Request) {
  return handle(request, async () => {
    await unsubscribePush(request, await readJson(request), await clientKey(request));
    return new Response(null, { status: 204 });
  });
}
