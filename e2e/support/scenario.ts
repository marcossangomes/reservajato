/**
 * E2E scenario shared by the global setup (seed) and the specs.
 *
 * The app runs with the real clock, so every date is computed from "today" in
 * America/Sao_Paulo when the run starts: each scenario gets its own open day
 * (Monday to Saturday) inside the 14-day booking window, and nothing depends on
 * which weekday today is.
 */

import { createHmac } from "node:crypto";

/** 3100 by default; E2E_PORT overrides it when 3100 is taken (never 3000, the user's app). */
export const E2E_PORT = Number(process.env.E2E_PORT) > 0 && Number(process.env.E2E_PORT) !== 3000 ? Number(process.env.E2E_PORT) : 3100;
export const E2E_BASE_URL = `http://localhost:${E2E_PORT}`;
/** Build output folder of the E2E server (NEXT_DIST_DIR); never the default .next. */
export const E2E_DIST_DIR = ".next-qa";
/** Test-only HMAC key: production builds refuse to start without a 32+ character secret. */
export const E2E_BOOKING_TOKEN_SECRET = "e2e-only-booking-token-secret-0123456789";
export const E2E_DATABASE_URL = "postgresql://reservajato:dev@localhost:5432/reservajato_test?schema=public";

export const TIME_ZONE = "America/Sao_Paulo";
export const SLUG = "e2e-reservajato";
export const CAR_WASH_NAME = "Lava-jato E2E";
export const SECOND_CITY_SLUG = "e2e-sao-paulo";
export const SECOND_CITY_CAR_WASH_NAME = "Lava-jato Paulista";
export const OWNER_EMAIL = "owner@e2e-reservajato.test";
export const OWNER_PASSWORD = "e2e-password-123";
export const OWNER_WHATSAPP = "11999990000";
/** CarWash without services, bays or business hours (US01.6). */
export const NOT_READY_SLUG = "e2e-sem-servico";
export const PAST_CUSTOMER = "Cliente Passado";

/** Fixed id of the seeded booking that ended 31 days ago: its /reserva link must be expired (US11.4). */
export const EXPIRED_BOOKING_ID = "e2e-expired-booking";
/** Fixed id of the seeded PENDING booking whose confirmation deadline has passed (US16). */
export const OVERDUE_PENDING_BOOKING_ID = "e2e-overdue-pending";

/**
 * Manage token of a booking with the E2E secret: `<id>.<HMAC-SHA256 base64url>` (docs/api.md), with the
 * purpose subkey of src/server/secret.ts (the app code cannot be imported here: Playwright does not
 * resolve the "@/" alias). If the two drift, the expired-link spec fails on the 200 page, not silently.
 */
export function manageTokenFor(bookingId: string): string {
  const subkey = createHmac("sha256", Buffer.from(E2E_BOOKING_TOKEN_SECRET)).update("purpose:booking-manage").digest();
  return `${bookingId}.${createHmac("sha256", subkey).update(bookingId).digest("base64url")}`;
}

/** Heading of the summary when the booking is born PENDING (US06.1a; auto-confirm is off). */
export const PENDING_SUMMARY_HEADING = "Reserva recebida — o lava-jato vai confirmar";

/** Service names are user-facing data, so they read like a real Brazilian car wash. */
export const SIMPLE_WASH = { name: "Lavagem simples", durationMinutes: 40, priceCents: 4000 };
export const POLISHING = { name: "Polimento", durationMinutes: 180, priceCents: 25000 };

/** Booked on Box 1 by the seed, so only Box 2 is free at this time on `conflict`. */
export const CONFLICT_TIME = "10:00";
/** Booked on Box 1 by the seed, so the owner-cancel booking lands on Box 2 at this time. */
export const CANCEL_TIME = "11:00";

const MONTHS_PT = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

export function todayLocal(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

export function addDays(date: string, days: number): string {
  const [year, month, day] = date.split("-").map(Number);
  const shifted = new Date(Date.UTC(year, month - 1, day + days));
  return `${shifted.getUTCFullYear()}-${pad(shifted.getUTCMonth() + 1)}-${pad(shifted.getUTCDate())}`;
}

export function weekdayOf(date: string): number {
  const [year, month, day] = date.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
}

/** Days between today and `date` (local calendar). */
export function offsetFromToday(date: string): number {
  const [y1, m1, d1] = todayLocal().split("-").map(Number);
  const [y2, m2, d2] = date.split("-").map(Number);
  return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86_400_000);
}

/** Label of the day button on the public page, e.g. "30/nov". */
export function dayLabel(date: string): string {
  const [, month, day] = date.split("-").map(Number);
  return `${day}/${MONTHS_PT[month - 1]}`;
}

export interface ScenarioDays {
  customer: string;
  conflict: string;
  owner: string;
  cancel: string;
  block: string;
  timezone: string;
  noSlots: string;
  sunday: string;
  /** Yesterday (seeded booking) and the day before (no bookings), for the owner agenda. */
  yesterday: string;
  twoDaysAgo: string;
}

/** Distinct open days from tomorrow on, plus the next Sunday, all inside the window. */
export function scenarioDays(): ScenarioDays {
  const today = todayLocal();
  const open: string[] = [];
  let sunday: string | null = null;
  for (let offset = 1; offset <= 14; offset++) {
    const date = addDays(today, offset);
    if (weekdayOf(date) === 0) sunday ??= date;
    else open.push(date);
  }
  if (open.length < 7 || !sunday) throw new Error("E2E scenario: not enough days in the booking window");
  const [customer, conflict, owner, cancel, block, timezone, noSlots] = open;
  return {
    customer,
    conflict,
    owner,
    cancel,
    block,
    timezone,
    noSlots,
    sunday,
    yesterday: addDays(today, -1),
    twoDaysAgo: addDays(today, -2),
  };
}

/** UTC ISO string of a local date and "HH:mm" in Sao Paulo (fixed -03:00, no DST since 2019). */
export function localIso(date: string, time: string): string {
  return new Date(`${date}T${time}:00-03:00`).toISOString();
}
