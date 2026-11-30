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

/** Editable profile of the car wash (GET/PUT /api/owner/car-wash). Empty fields come as null. */
export interface CarWashProfile {
  slug: string;
  name: string;
  ownerWhatsapp: string;
  timezone: string;
  autoConfirmBookings?: boolean;
  /** Master switch for WhatsApp notices; treated as true when missing. */
  whatsappNotificationsEnabled?: boolean;
  addressLine?: string | null;
  neighborhood?: string | null;
  city?: string | null;
  state?: string | null;
  /** Handle without "@" */
  instagram?: string | null;
  about?: string | null;
}

export interface CarWashProfileInput {
  name: string;
  ownerWhatsapp: string;
  autoConfirmBookings: boolean;
  whatsappNotificationsEnabled: boolean;
  addressLine?: string;
  neighborhood?: string;
  city?: string;
  state?: string;
  /** "@handle" or an instagram.com URL */
  instagram?: string;
  about?: string;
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
  /** Proof of a verified claim: links the signup to an existing UNCLAIMED car wash. */
  claimToken?: string;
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
  /** Who cancelled, when the booking is CANCELLED. */
  cancelledBy?: "OWNER" | "CUSTOMER" | "SYSTEM" | null;
  /** Deadline for the owner to confirm a PENDING booking (ISO UTC), or null. */
  pendingExpiresAt?: string | null;
  /** The customer accepted WhatsApp notices for this booking. */
  whatsappOptIn?: boolean;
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


interface RequestOptions {
  method?: string;
  body?: unknown;
  /** Do not bounce to /entrar on 401 (login, me). */
  keepOn401?: boolean;
}

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      method: options.method ?? "GET",
      cache: "no-store",
      headers: {
        ...(options.body !== undefined ? { "Content-Type": "application/json" } : {}),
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
    if (response.status === 401 && !options.keepOn401) {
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


// ---- auth ----

export async function login(email: string, password: string): Promise<Session> {
  if (process.env.NEXT_PUBLIC_USE_MOCK_API === "1") return (await import("./mock")).mockLogin(email, password);
  return request<Session>("/auth/login", {
    method: "POST",
    body: { email, password },
    keepOn401: true,
  });
}

export async function signup(input: SignupInput): Promise<Session> {
  if (process.env.NEXT_PUBLIC_USE_MOCK_API === "1") return (await import("./mock")).mockSignup(input);
  return request<Session>("/auth/signup", { method: "POST", body: input, keepOn401: true });
}

export async function logout(): Promise<void> {
  if (process.env.NEXT_PUBLIC_USE_MOCK_API === "1") return (await import("./mock")).mockLogout();
  await request<void>("/auth/logout", { method: "POST", keepOn401: true });
}

// ---- account ----

/** Deletes the account and all its data. A wrong password answers with an error message. */
export async function deleteAccount(password: string): Promise<void> {
  if (process.env.NEXT_PUBLIC_USE_MOCK_API === "1") return (await import("./mock")).mockDeleteAccount(password);
  await request<void>("/owner/account", { method: "DELETE", body: { password }, keepOn401: true });
}

// ---- car wash profile ----

export async function getCarWashProfile(): Promise<CarWashProfile> {
  if (process.env.NEXT_PUBLIC_USE_MOCK_API === "1") return (await import("./mock")).mockGetProfile();
  return (await request<{ carWash: CarWashProfile }>("/owner/car-wash")).carWash;
}

export async function saveCarWashProfile(input: CarWashProfileInput): Promise<CarWashProfile> {
  if (process.env.NEXT_PUBLIC_USE_MOCK_API === "1") return (await import("./mock")).mockSaveProfile(input);
  return (
    await request<{ carWash: CarWashProfile }>("/owner/car-wash", { method: "PUT", body: input })
  ).carWash;
}

// ---- bookings ----

export async function getAgenda(date: string): Promise<DayAgenda> {
  if (process.env.NEXT_PUBLIC_USE_MOCK_API === "1") return (await import("./mock")).mockGetAgenda(date);
  return request<DayAgenda>(`/owner/bookings?date=${encodeURIComponent(date)}`);
}

export type BookingAction = "confirm" | "ready" | "cancel";

/** Returns the full updated booking. */
export async function changeBookingStatus(
  id: string,
  action: BookingAction,
  reason?: string,
): Promise<OwnerBooking> {
  if (process.env.NEXT_PUBLIC_USE_MOCK_API === "1") return (await import("./mock")).mockChangeStatus(id, action);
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
  if (process.env.NEXT_PUBLIC_USE_MOCK_API === "1") return (await import("./mock")).mockListServices();
  return (await request<{ services: OwnerService[] }>("/owner/services")).services;
}

export async function createService(
  input: Omit<OwnerService, "id" | "active">,
): Promise<OwnerService> {
  if (process.env.NEXT_PUBLIC_USE_MOCK_API === "1") return (await import("./mock")).mockCreateService(input);
  return (await request<{ service: OwnerService }>("/owner/services", { method: "POST", body: input })).service;
}

export async function updateService(
  id: string,
  patch: Partial<Omit<OwnerService, "id">>,
): Promise<OwnerService> {
  if (process.env.NEXT_PUBLIC_USE_MOCK_API === "1") return (await import("./mock")).mockUpdateService(id, patch);
  return (await request<{ service: OwnerService }>(`/owner/services/${encodeURIComponent(id)}`, { method: "PATCH", body: patch })).service;
}

// ---- bays ----

export async function listBays(): Promise<OwnerBay[]> {
  if (process.env.NEXT_PUBLIC_USE_MOCK_API === "1") return (await import("./mock")).mockListBays();
  return (await request<{ bays: OwnerBay[] }>("/owner/bays")).bays;
}

export async function createBay(name: string): Promise<OwnerBay> {
  if (process.env.NEXT_PUBLIC_USE_MOCK_API === "1") return (await import("./mock")).mockCreateBay(name);
  return (await request<{ bay: OwnerBay }>("/owner/bays", { method: "POST", body: { name } })).bay;
}

export async function updateBay(
  id: string,
  patch: { name?: string; active?: boolean },
): Promise<OwnerBay> {
  if (process.env.NEXT_PUBLIC_USE_MOCK_API === "1") return (await import("./mock")).mockUpdateBay(id, patch);
  return (await request<{ bay: OwnerBay }>(`/owner/bays/${encodeURIComponent(id)}`, { method: "PATCH", body: patch })).bay;
}

// ---- business hours ----

export async function getBusinessHours(): Promise<BusinessHoursRule[]> {
  if (process.env.NEXT_PUBLIC_USE_MOCK_API === "1") return (await import("./mock")).mockGetHours();
  return (await request<{ rules: BusinessHoursRule[] }>("/owner/business-hours")).rules;
}

export async function saveBusinessHours(rules: BusinessHoursRule[]): Promise<BusinessHoursRule[]> {
  if (process.env.NEXT_PUBLIC_USE_MOCK_API === "1") return (await import("./mock")).mockSaveHours(rules);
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
  if (process.env.NEXT_PUBLIC_USE_MOCK_API === "1") return (await import("./mock")).mockListTimeOff();
  return (await request<{ timeOffs: TimeOff[] }>("/owner/time-off")).timeOffs;
}

export async function createTimeOff(
  input: CreateTimeOffInput,
): Promise<{ timeOff: TimeOff; affectedBookings: AffectedBooking[] }> {
  if (process.env.NEXT_PUBLIC_USE_MOCK_API === "1") return (await import("./mock")).mockCreateTimeOff(input);
  const data = await request<{ timeOff: TimeOff; affectedBookings: AffectedBooking[] }>(
    "/owner/time-off",
    { method: "POST", body: input },
  );
  return { timeOff: data.timeOff, affectedBookings: data.affectedBookings };
}

export async function deleteTimeOff(id: string): Promise<void> {
  if (process.env.NEXT_PUBLIC_USE_MOCK_API === "1") return (await import("./mock")).mockDeleteTimeOff(id);
  await request<void>(`/owner/time-off/${encodeURIComponent(id)}`, { method: "DELETE" });
}
