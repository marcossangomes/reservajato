import { publicSession, requireOwner } from "@/server/auth/session";
import { handle, json } from "@/server/http";

export async function GET(request: Request) {
  return handle(async () => json(publicSession(await requireOwner(request))));
}
