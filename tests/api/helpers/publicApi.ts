/**
 * Calls the public route handlers directly (no HTTP server), with hand-built Requests.
 * Request and response shapes follow the public (no login) section of docs/api.md.
 */
import { randomUUID } from "node:crypto";
import { vi } from "vitest";
import { GET as getCarWashRoute } from "@/app/api/public/car-washes/[slug]/route";
import { GET as getDaysRoute } from "@/app/api/public/car-washes/[slug]/days/route";
import { GET as getSlotsRoute } from "@/app/api/public/car-washes/[slug]/slots/route";
import { POST as postBookingRoute } from "@/app/api/public/car-washes/[slug]/bookings/route";
import { localToUtc } from "../../helpers/time";
import { P8_TIME_ZONE } from "./p8CarWash";

const BASE_URL = "http://localhost";

export interface ApiErrorBody {
  error: { code: string; message: string; fields?: Record<string, string> };
}

export interface BookingDto {
  id: string;
  status: "PENDING" | "CONFIRMED" | "READY" | "CANCELLED";
  startsAt: string;
  endsAt: string;
  localDate: string;
  localTime: string;
  bayName: string;
  /** Private link token for /reserva/{token} (US11). */
  manageToken: string;
  service: { name: string; durationMinutes: number; priceCents: number };
}

export interface SlotDto {
  startsAt: string;
  endsAt: string;
  localTime: string;
}

export interface DayDto {
  date: string;
  weekday: number;
  status: "available" | "closed" | "full";
}

export interface PublicCarWashDto {
  carWash: { slug: string; name: string; ownerWhatsapp: string; timezone: string; acceptingBookings: boolean };
  services: { id: string; name: string; durationMinutes: number; priceCents: number }[];
}

export interface ApiResponse<T> {
  status: number;
  body: T & Partial<ApiErrorBody>;
}

export interface BookingRequestBody {
  serviceId?: string;
  startsAt?: string;
  customer?: { name?: string; whatsapp?: string };
  plate?: string;
  carModel?: string;
  /** US14: consent for WhatsApp notices (optional, defaults to false). */
  whatsappOptIn?: boolean;
  idempotencyKey?: string;
}

function routeContext(slug: string) {
  return { params: Promise.resolve({ slug }) };
}

async function toApiResponse<T>(response: Response): Promise<ApiResponse<T>> {
  const text = await response.text();
  return { status: response.status, body: (text ? JSON.parse(text) : {}) as T & Partial<ApiErrorBody> };
}

/** UTC ISO string of a local "YYYY-MM-DD" + "HH:mm" in the P8 timezone. */
export function at(date: string, time: string): string {
  return localToUtc(date, time, P8_TIME_ZONE).toISOString();
}

/**
 * Freezes only Date (not timers, so Prisma keeps working) at a local time in Sao Paulo.
 * Route handlers read `new Date()`, so this is how "now" is injected in API tests.
 */
export function freezeNow(date: string, time: string): void {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(localToUtc(date, time, P8_TIME_ZONE));
}

export function restoreClock(): void {
  vi.useRealTimers();
}

export const MARIA = { name: "Maria", whatsapp: "11988887777" } as const;

/** Valid booking body (Maria, fresh idempotency key) with optional overrides. */
export function bookingBody(
  serviceId: string,
  startsAt: string,
  overrides: Partial<BookingRequestBody> = {},
): BookingRequestBody {
  return {
    serviceId,
    startsAt,
    customer: { ...MARIA },
    idempotencyKey: randomUUID(),
    ...overrides,
  };
}

export async function getCarWash(slug: string): Promise<ApiResponse<PublicCarWashDto>> {
  const request = new Request(`${BASE_URL}/api/public/car-washes/${slug}`);
  const response = await getCarWashRoute(request, routeContext(slug) as Parameters<typeof getCarWashRoute>[1]);
  return toApiResponse<PublicCarWashDto>(response);
}

export async function getDays(slug: string, serviceId: string): Promise<ApiResponse<{ days: DayDto[] }>> {
  const url = new URL(`${BASE_URL}/api/public/car-washes/${slug}/days`);
  url.searchParams.set("serviceId", serviceId);
  const response = await getDaysRoute(new Request(url), routeContext(slug) as Parameters<typeof getDaysRoute>[1]);
  return toApiResponse<{ days: DayDto[] }>(response);
}

export async function getSlots(
  slug: string,
  serviceId: string,
  date: string,
): Promise<ApiResponse<{ slots: SlotDto[] }>> {
  const url = new URL(`${BASE_URL}/api/public/car-washes/${slug}/slots`);
  url.searchParams.set("serviceId", serviceId);
  url.searchParams.set("date", date);
  const response = await getSlotsRoute(new Request(url), routeContext(slug) as Parameters<typeof getSlotsRoute>[1]);
  return toApiResponse<{ slots: SlotDto[] }>(response);
}

export async function postBooking(
  slug: string,
  body: BookingRequestBody,
): Promise<ApiResponse<{ booking: BookingDto }>> {
  const request = new Request(`${BASE_URL}/api/public/car-washes/${slug}/bookings`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const response = await postBookingRoute(request, routeContext(slug) as Parameters<typeof postBookingRoute>[1]);
  return toApiResponse<{ booking: BookingDto }>(response);
}

/** Local "HH:mm" of every slot returned by GET slots. */
export function slotTimes(response: ApiResponse<{ slots: SlotDto[] }>): string[] {
  return (response.body.slots ?? []).map((slot) => slot.localTime);
}
