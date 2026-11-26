/**
 * Typed client for the public API. Types mirror docs/api.md ("Público").
 * Availability always comes from the API; nothing is computed here.
 */

export interface CarWash {
  slug: string;
  name: string;
  ownerWhatsapp: string;
  timezone: string;
  acceptingBookings: boolean;
}

export interface Service {
  id: string;
  name: string;
  durationMinutes: number;
  priceCents: number;
}

export interface CarWashData {
  carWash: CarWash;
  services: Service[];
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
  plate?: string;
  carModel?: string;
  idempotencyKey: string;
}

export interface Booking {
  id: string;
  status: "PENDING";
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

const USE_MOCK = process.env.NEXT_PUBLIC_USE_MOCK_API === "1";

function baseUrl(): string {
  // Browser: same origin. Server: needs an absolute URL.
  if (typeof window !== "undefined") return "";
  return process.env.API_BASE_URL ?? "http://localhost:3000";
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${baseUrl()}/api/public/car-washes${path}`, {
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

/** Resolves to `null` when the car wash does not exist (404). */
export async function getCarWash(slug: string): Promise<CarWashData | null> {
  if (USE_MOCK) return (await import("./mock")).mockGetCarWash(slug);
  try {
    return await request<CarWashData>(`/${enc(slug)}`);
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return null;
    throw error;
  }
}

export async function getDays(slug: string, serviceId: string): Promise<Day[]> {
  if (USE_MOCK) return (await import("./mock")).mockGetDays();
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
  if (USE_MOCK) return (await import("./mock")).mockGetSlots(slug, serviceId, date);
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
  if (USE_MOCK) return (await import("./mock")).mockCreateBooking(slug, input);
  const data = await request<{ booking: Booking }>(`/${enc(slug)}/bookings`, {
    method: "POST",
    body: JSON.stringify(input),
  });
  return data.booking;
}
