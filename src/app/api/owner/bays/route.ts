import { requireOwner } from "@/server/auth/session";
import { handle, json, readJson } from "@/server/http";
import { createBay, listBays } from "@/server/owner/bays";

export async function GET(request: Request) {
  return handle(async () => json(await listBays(await requireOwner(request))));
}

export async function POST(request: Request) {
  return handle(async () => {
    const session = await requireOwner(request);
    return json(await createBay(session, await readJson(request)), 201);
  });
}
