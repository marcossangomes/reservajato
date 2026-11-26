import { requireOwner } from "@/server/auth/session";
import { handle, json, readJson } from "@/server/http";
import { createService, listServices } from "@/server/owner/services";

export async function GET(request: Request) {
  return handle(async () => json(await listServices(await requireOwner(request))));
}

export async function POST(request: Request) {
  return handle(async () => {
    const session = await requireOwner(request);
    return json(await createService(session, await readJson(request)), 201);
  });
}
