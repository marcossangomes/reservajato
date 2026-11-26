import { getPublicCarWash } from "@/server/public/carWash";
import type { CarWashData } from "./api";

/**
 * Car wash data for the server-rendered page (read straight from the server module,
 * not over HTTP). Null when the slug does not exist.
 * With NEXT_PUBLIC_USE_MOCK_API=1 the in-memory mock is used instead.
 */
export async function loadCarWash(slug: string): Promise<CarWashData | null> {
  if (process.env.NEXT_PUBLIC_USE_MOCK_API === "1") {
    return (await import("./mock")).mockGetCarWash(slug);
  }
  return getPublicCarWash(slug);
}
