import { getCurrentOwner } from "@/server/auth/current";
import type { OwnerCarWash } from "./api";

/**
 * Current owner's car wash for server components, or null without a session.
 * Only public fields are passed on (nothing else reaches the client).
 * With NEXT_PUBLIC_USE_MOCK_API=1 the mock session is used instead of the database.
 */
export async function getOwnerCarWash(): Promise<OwnerCarWash | null> {
  if (process.env.NEXT_PUBLIC_USE_MOCK_API === "1") {
    return (await (await import("./mock")).mockMe())?.carWash ?? null;
  }
  const session = await getCurrentOwner();
  if (!session) return null;
  const { slug, name, ownerWhatsapp, timezone } = session.carWash;
  return { slug, name, ownerWhatsapp, timezone };
}
