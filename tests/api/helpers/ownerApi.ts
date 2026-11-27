/**
 * Calls the owner and auth route handlers directly (no HTTP server).
 * The session travels as a hand-built "Cookie" header, exactly like a browser would send it;
 * the owner routes read it from the Request (requireOwner), not from next/headers.
 */
import { POST as loginRoute } from "@/app/api/auth/login/route";
import { POST as logoutRoute } from "@/app/api/auth/logout/route";
import { GET as meRoute } from "@/app/api/auth/me/route";
import { PATCH as patchBayRoute } from "@/app/api/owner/bays/[id]/route";
import { GET as listBaysRoute } from "@/app/api/owner/bays/route";
import { POST as cancelRoute } from "@/app/api/owner/bookings/[id]/cancel/route";
import { POST as confirmRoute } from "@/app/api/owner/bookings/[id]/confirm/route";
import { POST as readyRoute } from "@/app/api/owner/bookings/[id]/ready/route";
import { GET as listBookingsRoute } from "@/app/api/owner/bookings/route";
import { DELETE as deleteTimeOffRoute } from "@/app/api/owner/time-off/[id]/route";
import { GET as listTimeOffRoute, POST as createTimeOffRoute } from "@/app/api/owner/time-off/route";
import { POST as signupRoute } from "@/app/api/auth/signup/route";
import { GET as getBusinessHoursRoute, PUT as putBusinessHoursRoute } from "@/app/api/owner/business-hours/route";
import { PATCH as patchServiceRoute } from "@/app/api/owner/services/[id]/route";
import { GET as listServicesRoute, POST as createServiceRoute } from "@/app/api/owner/services/route";
import { hashPassword } from "@/server/auth/password";
import type { P8CarWash } from "./p8CarWash";
import type { ApiErrorBody, ApiResponse } from "./publicApi";
import { db } from "./testDatabase";

const BASE_URL = "http://localhost";

export const OWNER_PASSWORD = "correct-horse-42";

export interface OwnerBookingDto {
  id: string;
  status: "PENDING" | "CONFIRMED" | "READY" | "CANCELLED";
  startsAt: string;
  endsAt: string;
  localDate: string;
  localTime: string;
  localEndTime: string;
  bay: { id: string; name: string };
  service: { id: string; name: string };
  customer: { name: string; whatsapp: string };
  plate: string | null;
  carModel: string | null;
  cancelReason: string | null;
}

export interface AffectedBookingDto {
  id: string;
  startsAt: string;
  localDate: string;
  localTime: string;
  customer: { name: string };
  service: { name: string };
}

type ErrorWithBookings = ApiErrorBody & { error: { bookings?: AffectedBookingDto[] } };

export interface OwnerResponse<T> extends ApiResponse<T> {
  body: T & Partial<ErrorWithBookings>;
  setCookie: string | null;
}

/** Creates the Owner of a fixture CarWash with a known password. */
export async function createOwner(fixture: P8CarWash, email: string, password = OWNER_PASSWORD) {
  return db.owner.create({
    data: { email, passwordHash: await hashPassword(password), carWashId: fixture.carWashId },
  });
}

function idContext(id: string) {
  return { params: Promise.resolve({ id }) };
}

function buildRequest(method: string, path: string, cookie?: string | null, body?: unknown): Request {
  const headers = new Headers();
  if (cookie) headers.set("cookie", cookie);
  if (body !== undefined) headers.set("content-type", "application/json");
  return new Request(`${BASE_URL}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

async function toOwnerResponse<T>(response: Response): Promise<OwnerResponse<T>> {
  const text = await response.text();
  return {
    status: response.status,
    body: (text ? JSON.parse(text) : {}) as T & Partial<ErrorWithBookings>,
    setCookie: response.headers.get("set-cookie"),
  };
}

/** "session=<token>" taken from a Set-Cookie header (what the browser sends back). */
export function cookieFromSetCookie(setCookie: string | null): string | null {
  if (!setCookie) return null;
  return setCookie.split(";")[0] ?? null;
}

export async function login(email: string, password: string) {
  const response = await toOwnerResponse<{ owner: { id: string; email: string }; carWash: { slug: string } }>(
    await loginRoute(buildRequest("POST", "/api/auth/login", null, { email, password })),
  );
  return { ...response, cookie: cookieFromSetCookie(response.setCookie) };
}

/** Logs in and returns the Cookie header value; fails loudly if login does not work. */
export async function loginAs(email: string, password = OWNER_PASSWORD): Promise<string> {
  const response = await login(email, password);
  if (response.status !== 200 || !response.cookie) {
    throw new Error(`Test setup: login failed for ${email} with status ${response.status}`);
  }
  return response.cookie;
}

export async function logout(cookie: string | null) {
  return toOwnerResponse<Record<string, never>>(await logoutRoute(buildRequest("POST", "/api/auth/logout", cookie)));
}

export async function me(cookie: string | null) {
  return toOwnerResponse<{ owner: { id: string; email: string }; carWash: { slug: string } }>(
    await meRoute(buildRequest("GET", "/api/auth/me", cookie)),
  );
}

export async function listBookings(cookie: string | null, date: string) {
  return toOwnerResponse<{ date: string; pendingCount: number; bookings: OwnerBookingDto[] }>(
    await listBookingsRoute(buildRequest("GET", `/api/owner/bookings?date=${date}`, cookie)),
  );
}

export type BookingAction = "confirm" | "ready" | "cancel";

export async function transition(cookie: string | null, id: string, action: BookingAction, body?: unknown) {
  const path = `/api/owner/bookings/${id}/${action}`;
  const request = buildRequest("POST", path, cookie, body);
  const response =
    action === "confirm"
      ? await confirmRoute(request, idContext(id) as Parameters<typeof confirmRoute>[1])
      : action === "ready"
        ? await readyRoute(request, idContext(id) as Parameters<typeof readyRoute>[1])
        : await cancelRoute(request, idContext(id) as Parameters<typeof cancelRoute>[1]);
  return toOwnerResponse<{ booking: OwnerBookingDto }>(response);
}

export async function listBays(cookie: string | null) {
  return toOwnerResponse<{ bays: { id: string; name: string; active: boolean }[] }>(
    await listBaysRoute(buildRequest("GET", "/api/owner/bays", cookie)),
  );
}

export async function patchBay(cookie: string | null, id: string, body: unknown) {
  return toOwnerResponse<{ bay: { id: string; name: string; active: boolean } }>(
    await patchBayRoute(
      buildRequest("PATCH", `/api/owner/bays/${id}`, cookie, body),
      idContext(id) as Parameters<typeof patchBayRoute>[1],
    ),
  );
}

export interface TimeOffDto {
  id: string;
  startsAt: string;
  endsAt: string;
  reason: string | null;
  allDay: boolean;
}

export async function createTimeOff(cookie: string | null, body: unknown) {
  return toOwnerResponse<{ timeOff: TimeOffDto; affectedBookings: AffectedBookingDto[] }>(
    await createTimeOffRoute(buildRequest("POST", "/api/owner/time-off", cookie, body)),
  );
}

export async function listTimeOff(cookie: string | null) {
  return toOwnerResponse<{ timeOffs: TimeOffDto[] }>(
    await listTimeOffRoute(buildRequest("GET", "/api/owner/time-off", cookie)),
  );
}

export async function deleteTimeOff(cookie: string | null, id: string) {
  return toOwnerResponse<Record<string, never>>(
    await deleteTimeOffRoute(
      buildRequest("DELETE", `/api/owner/time-off/${id}`, cookie),
      idContext(id) as Parameters<typeof deleteTimeOffRoute>[1],
    ),
  );
}

export interface ServiceDto {
  id: string;
  name: string;
  durationMinutes: number;
  priceCents: number;
  active: boolean;
}

export interface BusinessHoursRuleDto {
  weekday: number;
  opensAt: string;
  closesAt: string;
  breakStart?: string | null;
  breakEnd?: string | null;
}

export async function signup(body: unknown) {
  const response = await toOwnerResponse<{ owner: { id: string; email: string }; carWash: { slug: string } }>(
    await signupRoute(buildRequest("POST", "/api/auth/signup", null, body)),
  );
  return { ...response, cookie: cookieFromSetCookie(response.setCookie) };
}

export async function listServices(cookie: string | null) {
  return toOwnerResponse<{ services: ServiceDto[] }>(await listServicesRoute(buildRequest("GET", "/api/owner/services", cookie)));
}

export async function createService(cookie: string | null, body: unknown) {
  return toOwnerResponse<{ service: ServiceDto }>(
    await createServiceRoute(buildRequest("POST", "/api/owner/services", cookie, body)),
  );
}

export async function patchService(cookie: string | null, id: string, body: unknown) {
  return toOwnerResponse<{ service: ServiceDto }>(
    await patchServiceRoute(
      buildRequest("PATCH", `/api/owner/services/${id}`, cookie, body),
      idContext(id) as Parameters<typeof patchServiceRoute>[1],
    ),
  );
}

export async function getBusinessHours(cookie: string | null) {
  return toOwnerResponse<{ rules: BusinessHoursRuleDto[] }>(
    await getBusinessHoursRoute(buildRequest("GET", "/api/owner/business-hours", cookie)),
  );
}

export async function putBusinessHours(cookie: string | null, rules: BusinessHoursRuleDto[]) {
  return toOwnerResponse<{ rules: BusinessHoursRuleDto[] }>(
    await putBusinessHoursRoute(buildRequest("PUT", "/api/owner/business-hours", cookie, { rules })),
  );
}
