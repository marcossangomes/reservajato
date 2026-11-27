import { publicSession } from "@/server/auth/session";
import { login } from "@/server/auth/service";
import { clientKey } from "@/server/rateLimit";
import { handle, json, readJson } from "@/server/http";

export async function POST(request: Request) {
  return handle(request, async () => {
    const { session, cookie } = await login(await readJson(request), await clientKey(request));
    return json(publicSession(session), 200, { "Set-Cookie": cookie });
  });
}
