import { requireOwner } from "@/server/auth/session";
import { revalidatePublicPage } from "@/server/publicCache";
import { handle, json, readJson } from "@/server/http";
import { getOwnerCarWash, updateOwnerCarWash } from "@/server/owner/carWash";

export async function GET(request: Request) {
  return handle(request, async () => json(getOwnerCarWash(await requireOwner(request))));
}

export async function PUT(request: Request) {
  return handle(request, async () => {
    const session = await requireOwner(request);
    const result = await updateOwnerCarWash(session, await readJson(request));
    revalidatePublicPage(session.carWash.slug);
    return json(result);
  });
}
