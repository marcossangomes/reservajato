/** In-memory fake of the booking management API, ONLY with NEXT_PUBLIC_USE_MOCK_API=1. */
import type { ManagedBooking } from "./api";

let cancelled = false;
let whatsappOptIn = true;

/** Tokens: "mock-ok" (can cancel), "mock-late" (inside the 2 h window), anything else = 404. */
export function mockGetBooking(token: string): ManagedBooking | null {
  if (token !== "mock-ok" && token !== "mock-late") return null;
  const start = new Date(Date.now() + (token === "mock-ok" ? 26 : 1) * 3600_000);
  start.setMinutes(0, 0, 0);
  const pad = (n: number) => String(n).padStart(2, "0");
  return {
    id: "mock-booking",
    status: cancelled && token === "mock-ok" ? "CANCELLED" : "CONFIRMED",
    startsAt: start.toISOString(),
    endsAt: new Date(start.getTime() + 90 * 60000).toISOString(),
    localDate: `${start.getFullYear()}-${pad(start.getMonth() + 1)}-${pad(start.getDate())}`,
    localTime: `${pad(start.getHours())}:00`,
    bayName: "Box 1",
    service: { name: "Lavagem completa", durationMinutes: 90, priceCents: 8000 },
    customer: { name: "Maria" },
    carWash: {
      slug: "joao",
      name: "Lava-jato do João",
      ownerWhatsapp: "11988887777",
      timezone: "America/Sao_Paulo",
      addressLine: "Rua das Palmeiras, 120",
      neighborhood: "Vila Mariana",
      city: "São Paulo",
      state: "SP",
    },
    whatsappOptIn,
    cancelledBy: cancelled && token === "mock-ok" ? "CUSTOMER" : null,
    pendingExpiresAt: null,
    canCancel: token === "mock-ok" && !cancelled,
    cancelDeadline: new Date(start.getTime() - 2 * 3600_000).toISOString(),
  };
}

export async function mockCancel(token: string): Promise<ManagedBooking> {
  await new Promise((resolve) => setTimeout(resolve, 500));
  cancelled = true;
  return mockGetBooking(token)!;
}

export async function mockSetNotifications(value: boolean): Promise<boolean> {
  await new Promise((resolve) => setTimeout(resolve, 300));
  whatsappOptIn = value;
  return value;
}
