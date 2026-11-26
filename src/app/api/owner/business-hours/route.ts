import { requireOwner } from "@/server/auth/session";
import { handle, json, readJson } from "@/server/http";
import { getBusinessHours, replaceBusinessHours } from "@/server/owner/businessHours";

export async function GET(request: Request) {
  return handle(async () => json(await getBusinessHours(await requireOwner(request))));
}

export async function PUT(request: Request) {
  return handle(async () => {
    const session = await requireOwner(request);
    return json(await replaceBusinessHours(session, await readJson(request)));
  });
}
