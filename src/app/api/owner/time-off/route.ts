import { requireOwner } from "@/server/auth/session";
import { handle, json, readJson } from "@/server/http";
import { createTimeOff, listTimeOff } from "@/server/owner/timeOff";

export async function GET(request: Request) {
  return handle(async () => json(await listTimeOff(await requireOwner(request))));
}

export async function POST(request: Request) {
  return handle(async () => {
    const session = await requireOwner(request);
    return json(await createTimeOff(session, await readJson(request)), 201);
  });
}
