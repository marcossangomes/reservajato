import { requireOwner } from "@/server/auth/session";
import { revalidatePublicPage } from "@/server/publicCache";
import { handle, json, readJson } from "@/server/http";
import { createService, listServices } from "@/server/owner/services";

export async function GET(request: Request) {
  return handle(request, async () => json(await listServices(await requireOwner(request))));
}

export async function POST(request: Request) {
  return handle(request, async () => {
    const session = await requireOwner(request);
    const result = await createService(session, await readJson(request));
    revalidatePublicPage(session.carWash.slug);
    return json(result, 201);
  });
}
