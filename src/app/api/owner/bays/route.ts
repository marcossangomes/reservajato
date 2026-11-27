import { requireOwner } from "@/server/auth/session";
import { revalidatePublicPage } from "@/server/publicCache";
import { handle, json, readJson } from "@/server/http";
import { createBay, listBays } from "@/server/owner/bays";

export async function GET(request: Request) {
  return handle(request, async () => json(await listBays(await requireOwner(request))));
}

export async function POST(request: Request) {
  return handle(request, async () => {
    const session = await requireOwner(request);
    const result = await createBay(session, await readJson(request));
    revalidatePublicPage(session.carWash.slug);
    return json(result, 201);
  });
}
