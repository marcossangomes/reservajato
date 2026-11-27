import { revalidateTag } from "next/cache";

/** Cache tag of the public car wash page (`/l/{slug}`). The frontend tags its cached lookup with it. */
export const carWashTag = (slug: string) => `car-wash:${slug}`;

/** Invalidates the cached public page after an owner mutation. Never fails the request. */
export function revalidatePublicPage(slug: string): void {
  try {
    revalidateTag(carWashTag(slug), { expire: 0 });
  } catch (error) {
    // Outside a Next request context (e.g. unit tests) there is no cache to invalidate.
    if (process.env.NODE_ENV !== "test") console.error("Cache revalidation failed", error);
  }
}
