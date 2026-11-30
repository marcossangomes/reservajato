/**
 * Typed client for the public API. Types mirror docs/api.md ("Público").
 * Availability always comes from the API; nothing is computed here.
 */

/** One weekday of the public opening hours. A weekday that is absent is closed (0 = Sunday). */
export interface PublicBusinessHours {
  weekday: number;
  opensAt: string;
  closesAt: string;
  breakStart?: string | null;
  breakEnd?: string | null;
}

export type CarWashStatus = "ACTIVE" | "UNCLAIMED" | "CLAIM_PENDING";

/** Fields shared by every car wash variant. */
interface CarWashBase {
  slug: string;
  name: string;
  /** Null while the car wash has no owner. */
  ownerWhatsapp: string | null;
  // Optional profile fields: a car wash without them simply hides the section.
  addressLine?: string | null;
  neighborhood?: string | null;
  city?: string | null;
  state?: string | null;
  /** Handle without "@" */
  instagram?: string | null;
  about?: string | null;
  businessHours?: PublicBusinessHours[];
}

/** Bookable car wash (full profile). */
export interface ActiveCarWash extends CarWashBase {
  /** Missing (treated as ACTIVE) on old responses. */
  status?: "ACTIVE";
  interestCount?: number;
  timezone: string;
  acceptingBookings: boolean;
  /** When true, new bookings arrive already CONFIRMED. Treated as false when missing. */
  autoConfirmBookings?: boolean;
  /** When false the car wash sends no WhatsApp notices; the opt-in is hidden. Shown when missing. */
  whatsappNotificationsEnabled?: boolean;
}

/** Consultation-only listing: no timezone, no booking settings, never bookable. */
export interface UnclaimedCarWash extends CarWashBase {
  status: "UNCLAIMED" | "CLAIM_PENDING";
  acceptingBookings: false;
  /** How many customers tapped "I want to book here". */
  interestCount?: number;
}

export type CarWash = ActiveCarWash | UnclaimedCarWash;

export interface Service {
  id: string;
  name: string;
  durationMinutes: number;
  priceCents: number;
}

interface CarWashDataBase {
  services: Service[];
  /** Opening hours as the backend sends them (next to `carWash`). */
  businessHours?: PublicBusinessHours[];
}

export interface ActiveCarWashData extends CarWashDataBase {
  carWash: ActiveCarWash;
}

export interface UnclaimedCarWashData extends CarWashDataBase {
  carWash: UnclaimedCarWash;
}

/** Discriminated by `carWash.status` (a missing status means ACTIVE). */
export type CarWashData = ActiveCarWashData | UnclaimedCarWashData;

/** Narrowing helper: true for bookable car washes. */
export function isActiveCarWashData(data: CarWashData): data is ActiveCarWashData {
  return data.carWash.status === undefined || data.carWash.status === "ACTIVE";
}

export type DayStatus = "available" | "closed" | "full";

export interface Day {
  /** "YYYY-MM-DD" in the car wash timezone */
  date: string;
  weekday: number;
  status: DayStatus;
}

export interface Slot {
  startsAt: string;
  endsAt: string;
  /** "09:00" in the car wash timezone */
  localTime: string;
}

export interface CreateBookingInput {
  serviceId: string;
  startsAt: string;
  customer: { name: string; whatsapp: string };
  whatsappOptIn: boolean;
  plate?: string;
  carModel?: string;
  idempotencyKey: string;
}

export interface Booking {
  id: string;
  status: "PENDING" | "CONFIRMED";
  /** Secret token of the private link /reserva/{manageToken}. */
  manageToken?: string;
  /** Deadline for the owner to confirm a PENDING booking (ISO UTC), or null. */
  pendingExpiresAt?: string | null;
  startsAt: string;
  endsAt: string;
  localDate: string;
  localTime: string;
  bayName: string;
  service: { name: string; durationMinutes: number; priceCents: number };
}

export type ApiErrorCode =
  | "VALIDATION_ERROR"
  | "NOT_FOUND"
  | "SLOT_TAKEN"
  | "SLOT_UNAVAILABLE"
  | (string & {});

/** The API answered with an error body. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: ApiErrorCode,
    message: string,
    readonly fields?: Record<string, string>,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

/** The request never got a usable answer (offline, timeout, bad body). */
export class NetworkError extends Error {
  constructor() {
    super("Network error");
    this.name = "NetworkError";
  }
}


async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api/public/car-washes${path}`, {
      ...init,
      cache: "no-store",
      headers: { "Content-Type": "application/json", ...init?.headers },
    });
  } catch {
    throw new NetworkError();
  }

  let body: unknown;
  try {
    body = await response.json();
  } catch {
    // 5xx with an HTML body etc.
    if (response.ok) throw new NetworkError();
    throw new ApiError(response.status, "UNKNOWN", "");
  }

  if (!response.ok) {
    const error = (body as { error?: { code?: string; message?: string; fields?: Record<string, string> } })?.error;
    throw new ApiError(
      response.status,
      error?.code ?? "UNKNOWN",
      error?.message ?? "",
      error?.fields,
    );
  }
  return body as T;
}

const enc = encodeURIComponent;

export async function getDays(slug: string, serviceId: string): Promise<Day[]> {
  if (process.env.NEXT_PUBLIC_USE_MOCK_API === "1") return (await import("./mock")).mockGetDays();
  const data = await request<{ days: Day[] }>(
    `/${enc(slug)}/days?serviceId=${enc(serviceId)}`,
  );
  return data.days;
}

export async function getSlots(
  slug: string,
  serviceId: string,
  date: string,
): Promise<Slot[]> {
  if (process.env.NEXT_PUBLIC_USE_MOCK_API === "1") return (await import("./mock")).mockGetSlots(slug, serviceId, date);
  const data = await request<{ slots: Slot[] }>(
    `/${enc(slug)}/slots?serviceId=${enc(serviceId)}&date=${enc(date)}`,
  );
  return data.slots;
}

/** Returns the booking only for 201/200; any other status throws. */
export async function createBooking(
  slug: string,
  input: CreateBookingInput,
): Promise<Booking> {
  if (process.env.NEXT_PUBLIC_USE_MOCK_API === "1") return (await import("./mock")).mockCreateBooking(slug, input);
  const data = await request<{ booking: Booking }>(`/${enc(slug)}/bookings`, {
    method: "POST",
    body: JSON.stringify(input),
  });
  return data.booking;
}
