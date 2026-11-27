import { getPublicBooking } from "@/server/public/booking";
import type { ManagedBooking } from "./api";

/** Booking by private token (read straight from the server module), or null. */
export async function loadBooking(token: string): Promise<ManagedBooking | null> {
  if (process.env.NEXT_PUBLIC_USE_MOCK_API === "1" && token.startsWith("mock-")) {
    return (await import("./mock")).mockGetBooking(token);
  }
  const result = await getPublicBooking(token);
  return result ? (result.booking as ManagedBooking) : null;
}
