import { clearedSessionCookie, destroySession } from "@/server/auth/session";
import { handle } from "@/server/http";

export async function POST(request: Request) {
  return handle(request, async () => {
    await destroySession(request);
    return new Response(null, { status: 204, headers: { "Set-Cookie": clearedSessionCookie() } });
  });
}
