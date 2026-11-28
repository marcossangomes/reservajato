/** Booking seen through its private link (docs: GET getPublicBooking / POST cancel). */
import { ApiError, NetworkError } from "@/app/l/[slug]/_lib/api";

export type ManagedStatus = "PENDING" | "CONFIRMED" | "READY" | "CANCELLED";

export interface ManagedBooking {
  id: string;
  status: ManagedStatus;
  startsAt: string;
  endsAt: string;
  localDate: string;
  localTime: string;
  bayName: string;
  service: { name: string; durationMinutes: number; priceCents: number };
  customer: { name: string };
  carWash: {
    slug: string;
    name: string;
    ownerWhatsapp: string;
    timezone: string;
    addressLine?: string | null;
    neighborhood?: string | null;
    city?: string | null;
    state?: string | null;
  };
  /** Who cancelled; null when the booking is not cancelled. */
  cancelledBy?: "OWNER" | "CUSTOMER" | "SYSTEM" | null;
  /** Deadline for the owner to confirm a PENDING booking (ISO UTC), or null. */
  pendingExpiresAt?: string | null;
  /** The customer accepted WhatsApp notices for this booking. */
  whatsappOptIn?: boolean;
  canCancel: boolean;
  cancelDeadline: string;
}

/** Cancels the booking; returns the updated booking. Throws ApiError/NetworkError. */
export async function cancelManagedBooking(token: string): Promise<ManagedBooking> {
  if (process.env.NEXT_PUBLIC_USE_MOCK_API === "1" && token.startsWith("mock-")) {
    return (await import("./mock")).mockCancel(token);
  }
  let response: Response;
  try {
    response = await fetch(`/api/public/bookings/${encodeURIComponent(token)}/cancel`, {
      method: "POST",
      cache: "no-store",
    });
  } catch {
    throw new NetworkError();
  }
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    throw response.ok ? new NetworkError() : new ApiError(response.status, "UNKNOWN", "");
  }
  if (!response.ok) {
    const error = (body as { error?: { code?: string; message?: string } })?.error;
    throw new ApiError(response.status, error?.code ?? "UNKNOWN", error?.message ?? "");
  }
  return (body as { booking: ManagedBooking }).booking;
}

/** Turns WhatsApp notices on/off for this booking. Throws ApiError/NetworkError. */
export async function setBookingNotifications(token: string, whatsappOptIn: boolean): Promise<boolean> {
  if (process.env.NEXT_PUBLIC_USE_MOCK_API === "1" && token.startsWith("mock-")) {
    return (await import("./mock")).mockSetNotifications(whatsappOptIn);
  }
  let response: Response;
  try {
    response = await fetch(`/api/public/bookings/${encodeURIComponent(token)}/notifications`, {
      method: "PUT",
      cache: "no-store",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ whatsappOptIn }),
    });
  } catch {
    throw new NetworkError();
  }
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    throw response.ok ? new NetworkError() : new ApiError(response.status, "UNKNOWN", "");
  }
  if (!response.ok) {
    const error = (body as { error?: { code?: string; message?: string } })?.error;
    throw new ApiError(response.status, error?.code ?? "UNKNOWN", error?.message ?? "");
  }
  return (body as { whatsappOptIn: boolean }).whatsappOptIn;
}
