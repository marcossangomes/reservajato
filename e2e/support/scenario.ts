/**
 * E2E scenario shared by the global setup (seed) and the specs.
 *
 * The app runs with the real clock, so every date is computed from "today" in
 * America/Sao_Paulo when the run starts: each scenario gets its own open day
 * (Monday to Saturday) inside the 14-day booking window, and nothing depends on
 * which weekday today is.
 */

export const E2E_PORT = 3100;
export const E2E_BASE_URL = `http://localhost:${E2E_PORT}`;
export const E2E_DATABASE_URL = "postgresql://lavajato:dev@localhost:5432/lavajato_test?schema=public";

export const TIME_ZONE = "America/Sao_Paulo";
export const SLUG = "e2e-lavajato";
export const CAR_WASH_NAME = "Lava-jato E2E";
export const OWNER_EMAIL = "owner@e2e-lavajato.test";
export const OWNER_PASSWORD = "e2e-password-123";
export const OWNER_WHATSAPP = "11999990000";
/** CarWash without services, bays or business hours (US01.6). */
export const NOT_READY_SLUG = "e2e-sem-servico";
export const PAST_CUSTOMER = "Cliente Passado";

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
