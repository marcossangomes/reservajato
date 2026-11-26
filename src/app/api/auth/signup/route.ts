import { publicSession } from "@/server/auth/session";
import { signup } from "@/server/auth/service";
import { handle, json, readJson } from "@/server/http";

export async function POST(request: Request) {
  return handle(async () => {
    const { session, cookie } = await signup(await readJson(request));
    return json(publicSession(session), 201, { "Set-Cookie": cookie });
  });
}
