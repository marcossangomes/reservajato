import { clearedSessionCookie, requireOwner } from "@/server/auth/session";
import { deleteAccount } from "@/server/auth/service";
import { handle, readJson } from "@/server/http";
import { revalidatePublicPage } from "@/server/publicCache";

export async function DELETE(request: Request) {
  return handle(request, async () => {
    const session = await requireOwner(request);
    await deleteAccount(session, await readJson(request));
    revalidatePublicPage(session.carWash.slug);
    return new Response(null, { status: 204, headers: { "Set-Cookie": clearedSessionCookie() } });
  });
}
