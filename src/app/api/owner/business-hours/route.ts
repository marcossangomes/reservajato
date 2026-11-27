import { requireOwner } from "@/server/auth/session";
import { revalidatePublicPage } from "@/server/publicCache";
import { handle, json, readJson } from "@/server/http";
import { getBusinessHours, replaceBusinessHours } from "@/server/owner/businessHours";

export async function GET(request: Request) {
  return handle(request, async () => json(await getBusinessHours(await requireOwner(request))));
}

export async function PUT(request: Request) {
  return handle(request, async () => {
    const session = await requireOwner(request);
    const result = await replaceBusinessHours(session, await readJson(request));
    revalidatePublicPage(session.carWash.slug);
    return json(result);
  });
}
