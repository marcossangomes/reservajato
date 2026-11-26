import { cookies } from "next/headers";
import { findOwnerSession, SESSION_COOKIE, type OwnerSession } from "./session";

/**
 * For server components: the logged-in owner and car wash from the session cookie, or null.
 * Reading cookies() makes the calling page dynamic.
 */
export async function getCurrentOwner(): Promise<OwnerSession | null> {
  const store = await cookies();
  return findOwnerSession(store.get(SESSION_COOKIE)?.value);
}
