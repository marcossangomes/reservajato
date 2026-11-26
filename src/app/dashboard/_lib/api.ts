/**
 * Typed client for the owner API (docs/api.md, "Dono").
 */
import { ApiError, NetworkError } from "@/app/l/[slug]/_lib/api";

export { ApiError, NetworkError };

export type BookingStatus = "PENDING" | "CONFIRMED" | "READY" | "CANCELLED";

export interface Owner {
  id?: string;
  email: string;
}

export interface OwnerCarWash {
  slug: string;
  name: string;
  ownerWhatsapp: string;
  timezone: string;
}

export interface Session {
  owner: Owner;
  carWash: OwnerCarWash;
}

export interface SignupInput {
  carWashName: string;
  slug: string;
  email: string;
  password: string;
  ownerWhatsapp: string;
}

export interface OwnerBooking {
  id: string;
  status: BookingStatus;
  startsAt: string;
  endsAt: string;
  localTime: string;
  localEndTime: string;
  bay: { id: string; name: string };
  service: { id: string; name: string };
  customer: { name: string; whatsapp: string };
  plate: string | null;
  carModel: string | null;
}

export interface DayAgenda {
  date: string;
  pendingCount: number;
  bookings: OwnerBooking[];
}

export interface OwnerService {
  id: string;
  name: string;
  durationMinutes: number;
  priceCents: number;
  active: boolean;
}

export interface OwnerBay {
  id: string;
  name: string;
  active: boolean;
}

export interface BusinessHoursRule {
  weekday: number;
  /** "HH:MM" */
  opensAt: string;
  closesAt: string;
  breakStart?: string | null;
  breakEnd?: string | null;
}

/** Booking returned inside conflicts/affected lists. Fields may be partial. */
export interface AffectedBooking {
  id: string;
  startsAt: string;
  status?: BookingStatus;
  localDate?: string;
  localTime?: string;
  customer?: { name: string };
  service?: { name: string };
}

export interface TimeOff {
  id: string;
  startsAt: string;
  endsAt: string;
  reason?: string | null;
  allDay: boolean;
}

/** Error answered by the owner API, keeping the raw `error` body for extras. */
export class OwnerApiError extends ApiError {
  constructor(
    status: number,
    code: string,
    message: string,
    fields: Record<string, string> | undefined,
    readonly bookings: AffectedBooking[],
  ) {
    super(status, code, message, fields);
  }
}

const USE_MOCK = process.env.NEXT_PUBLIC_USE_MOCK_API === "1";

function baseUrl(): string {
  if (typeof window !== "undefined") return "";
  return process.env.API_BASE_URL ?? "http://localhost:3000";
}

interface RequestOptions {
  method?: string;
  body?: unknown;
  /** Server-side only: raw Cookie header to forward. */
  cookie?: string;
  /** Do not bounce to /entrar on 401 (login, me). */
  keepOn401?: boolean;
}

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${baseUrl()}/api${path}`, {
      method: options.method ?? "GET",
      cache: "no-store",
      headers: {
        ...(options.body !== undefined ? { "Content-Type": "application/json" } : {}),
        ...(options.cookie ? { Cookie: options.cookie } : {}),
      },
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });
  } catch {
    throw new NetworkError();
  }

  if (response.status === 204) return undefined as T;

  let body: unknown;
  try {
    body = await response.json();
  } catch {
    if (response.ok) throw new NetworkError();
    throw new OwnerApiError(response.status, "UNKNOWN", "", undefined, []);
  }

  if (!response.ok) {
    const error = (body as {
      error?: {
        code?: string;
        message?: string;
        fields?: Record<string, string>;
        bookings?: AffectedBooking[];
      };
    })?.error;
    if (response.status === 401 && !options.keepOn401 && typeof window !== "undefined") {
      // Full navigation on purpose: drops all in-memory owner state.
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.href = "/entrar";
    }
    throw new OwnerApiError(
      response.status,
      error?.code ?? "UNKNOWN",
      error?.message ?? "",
      error?.fields,
      error?.bookings ?? [],
    );
  }
  return body as T;
}

const mock = () => import("./mock");

// ---- auth ----

/** Resolves to null when there is no valid session. `cookie` is for server use. */
export async function getSession(cookie?: string): Promise<Session | null> {
  if (USE_MOCK) return (await mock()).mockMe();
  try {
    return await request<Session>("/auth/me", { cookie, keepOn401: true });
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) return null;
    throw error;
  }
}

export async function login(email: string, password: string): Promise<Session> {
  if (USE_MOCK) return (await mock()).mockLogin(email, password);
  return request<Session>("/auth/login", {
    method: "POST",
    body: { email, password },
    keepOn401: true,
  });
}

export async function signup(input: SignupInput): Promise<Session> {
  if (USE_MOCK) return (await mock()).mockSignup(input);
  return request<Session>("/auth/signup", { method: "POST", body: input, keepOn401: true });
}

export async function logout(): Promise<void> {
  if (USE_MOCK) return (await mock()).mockLogout();
  await request<void>("/auth/logout", { method: "POST", keepOn401: true });
}

// ---- bookings ----

export async function getAgenda(date: string): Promise<DayAgenda> {
  if (USE_MOCK) return (await mock()).mockGetAgenda(date);
  return request<DayAgenda>(`/owner/bookings?date=${encodeURIComponent(date)}`);
}

export type BookingAction = "confirm" | "ready" | "cancel";

/** Returns the full updated booking. */
export async function changeBookingStatus(
  id: string,
  action: BookingAction,
  reason?: string,
): Promise<OwnerBooking> {
  if (USE_MOCK) return (await mock()).mockChangeStatus(id, action);
  const data = await request<{ booking: OwnerBooking }>(
    `/owner/bookings/${encodeURIComponent(id)}/${action}`,
    {
      method: "POST",
      body: action === "cancel" && reason ? { reason } : undefined,
    },
  );
  return data.booking;
}

// ---- services ----

export async function listServices(): Promise<OwnerService[]> {
  if (USE_MOCK) return (await mock()).mockListServices();
  return (await request<{ services: OwnerService[] }>("/owner/services")).services;
}

export async function createService(
  input: Omit<OwnerService, "id" | "active">,
): Promise<OwnerService> {
  if (USE_MOCK) return (await mock()).mockCreateService(input);
  return (await request<{ service: OwnerService }>("/owner/services", { method: "POST", body: input })).service;
}

export async function updateService(
  id: string,
  patch: Partial<Omit<OwnerService, "id">>,
): Promise<OwnerService> {
  if (USE_MOCK) return (await mock()).mockUpdateService(id, patch);
  return (await request<{ service: OwnerService }>(`/owner/services/${encodeURIComponent(id)}`, { method: "PATCH", body: patch })).service;
}

// ---- bays ----

export async function listBays(): Promise<OwnerBay[]> {
  if (USE_MOCK) return (await mock()).mockListBays();
  return (await request<{ bays: OwnerBay[] }>("/owner/bays")).bays;
}

export async function createBay(name: string): Promise<OwnerBay> {
  if (USE_MOCK) return (await mock()).mockCreateBay(name);
  return (await request<{ bay: OwnerBay }>("/owner/bays", { method: "POST", body: { name } })).bay;
}

export async function updateBay(
  id: string,
  patch: { name?: string; active?: boolean },
): Promise<OwnerBay> {
  if (USE_MOCK) return (await mock()).mockUpdateBay(id, patch);
  return (await request<{ bay: OwnerBay }>(`/owner/bays/${encodeURIComponent(id)}`, { method: "PATCH", body: patch })).bay;
}

// ---- business hours ----

export async function getBusinessHours(): Promise<BusinessHoursRule[]> {
  if (USE_MOCK) return (await mock()).mockGetHours();
  return (await request<{ rules: BusinessHoursRule[] }>("/owner/business-hours")).rules;
}

export async function saveBusinessHours(rules: BusinessHoursRule[]): Promise<BusinessHoursRule[]> {
  if (USE_MOCK) return (await mock()).mockSaveHours(rules);
  const data = await request<{ rules: BusinessHoursRule[] }>("/owner/business-hours", {
    method: "PUT",
    body: { rules },
  });
  return data.rules;
}

// ---- time off ----

export type CreateTimeOffInput =
  | { date: string; reason?: string }
  | { startsAt: string; endsAt: string; reason?: string };

export async function listTimeOff(): Promise<TimeOff[]> {
  if (USE_MOCK) return (await mock()).mockListTimeOff();
  return (await request<{ timeOffs: TimeOff[] }>("/owner/time-off")).timeOffs;
}

export async function createTimeOff(
  input: CreateTimeOffInput,
): Promise<{ timeOff: TimeOff; affectedBookings: AffectedBooking[] }> {
  if (USE_MOCK) return (await mock()).mockCreateTimeOff(input);
  const data = await request<{ timeOff: TimeOff; affectedBookings: AffectedBooking[] }>(
    "/owner/time-off",
    { method: "POST", body: input },
  );
  return { timeOff: data.timeOff, affectedBookings: data.affectedBookings };
}

export async function deleteTimeOff(id: string): Promise<void> {
  if (USE_MOCK) return (await mock()).mockDeleteTimeOff(id);
  await request<void>(`/owner/time-off/${encodeURIComponent(id)}`, { method: "DELETE" });
}
