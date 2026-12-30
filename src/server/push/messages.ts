/**
 * Push notification texts (pt-BR) per kind. Pure functions, no I/O.
 *
 * Privacy rules: the message only carries the customer's first name, the car wash name and the
 * local date/time. Never phone numbers, plates, free text typed by the customer or the booking
 * token outside `data.url`.
 */

import { safeFirstName } from "@/server/notifications/names";
import type { OwnerPushKind } from "@/server/notifications/templates";

export type { OwnerPushKind };
export type PushAudience = "customer" | "owner";

export type CustomerPushKind =
  | "BOOKING_RECEIVED"
  | "BOOKING_CONFIRMED"
  | "REMINDER"
  | "CAR_READY"
  | "BOOKING_CANCELLED_BY_OWNER"
  | "BOOKING_EXPIRED";

export type PushKind = CustomerPushKind | OwnerPushKind;

export const PUSH_KIND_AUDIENCE: Record<PushKind, PushAudience> = {
  BOOKING_RECEIVED: "customer",
  BOOKING_CONFIRMED: "customer",
  REMINDER: "customer",
  CAR_READY: "customer",
  BOOKING_CANCELLED_BY_OWNER: "customer",
  BOOKING_EXPIRED: "customer",
  OWNER_NEW_BOOKING: "owner",
  OWNER_BOOKING_CANCELLED: "owner",
};

export type PushMessageInput = {
  kind: string;
  audience: PushAudience;
  /** Relative path of the site opened when the notification is tapped, e.g. "/reserva/<token>" or "/dashboard". */
  url: string;
  carWashName: string;
  customerFirstName?: string;
  /** Local date and time in the car wash timezone, formatted "dd/MM às HH:mm". */
  startsAtLocal?: string;
};

export type PushMessage = {
  title: string;
  body: string;
  data: { url: string; kind: string };
};

const MAX_URL_LENGTH = 512;
const MAX_CAR_WASH_NAME_LENGTH = 40;
const STARTS_AT_LOCAL_PATTERN = /^\d{2}\/\d{2} às \d{2}:\d{2}$/;

export function isPushKind(kind: string): kind is PushKind {
  return Object.prototype.hasOwnProperty.call(PUSH_KIND_AUDIENCE, kind);
}

/**
 * Accepts only a same-site relative path: starts with a single "/", no "//" or "/\" (protocol-relative
 * URLs), no backslashes, whitespace or control characters.
 */
export function isSafeRelativeUrl(url: string): boolean {
  if (typeof url !== "string" || url.length === 0 || url.length > MAX_URL_LENGTH) return false;
  if (!url.startsWith("/") || url.startsWith("//")) return false;
  if (/[\\\s\u0000-\u001f\u007f]/.test(url)) return false;
  return true;
}

function safeCarWashName(value: string): string {
  const cleaned = (value ?? "")
    .replace(/[\p{Cc}\p{Cf}\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]+/gu, " ").replace(/\s{2,}/g, " ").trim();
  if (cleaned.length === 0) return "lava-jato";
  return cleaned.length > MAX_CAR_WASH_NAME_LENGTH ? `${cleaned.slice(0, MAX_CAR_WASH_NAME_LENGTH - 1).trimEnd()}…` : cleaned;
}

function safeWhen(value: string | undefined): string | null {
  const trimmed = value?.trim();
  return trimmed && STARTS_AT_LOCAL_PATTERN.test(trimmed) ? trimmed : null;
}

function texts(kind: PushKind, name: string, carWash: string, when: string | null): { title: string; body: string } {
  const forWhen = when ? ` para ${when}` : "";
  const ofWhen = when ? ` de ${when}` : "";
  switch (kind) {
    case "BOOKING_RECEIVED":
      return {
        title: "Pedido de reserva enviado",
        body: `${name}, recebemos seu pedido no ${carWash}${forWhen}. Avisamos quando o lava-jato confirmar.`,
      };
    case "BOOKING_CONFIRMED":
      return {
        title: "Reserva confirmada",
        body: `${name}, sua reserva no ${carWash} está confirmada${forWhen}.`,
      };
    case "REMINDER":
      return {
        title: "Sua lavagem é daqui a pouco",
        body: `${name}, lembrete: sua reserva no ${carWash} é${when ? ` ${when}` : " hoje"}, daqui a cerca de 1 hora.`,
      };
    case "CAR_READY":
      return {
        title: "Seu carro está pronto",
        body: `${name}, seu carro está pronto no ${carWash}. Pode vir buscar.`,
      };
    case "BOOKING_CANCELLED_BY_OWNER":
      return {
        title: "Reserva cancelada",
        body: `${name}, o ${carWash} cancelou sua reserva${ofWhen}. Toque para ver os detalhes.`,
      };
    case "BOOKING_EXPIRED":
      return {
        title: "Reserva não confirmada",
        body: `${name}, o ${carWash} não confirmou sua reserva${ofWhen} a tempo e o horário foi liberado.`,
      };
    case "OWNER_NEW_BOOKING":
      return {
        title: "Nova reserva",
        body: `${name} reservou no ${carWash}${forWhen}. Toque para ver no painel.`,
      };
    case "OWNER_BOOKING_CANCELLED":
      return {
        title: "Reserva cancelada pelo cliente",
        body: `${name} cancelou a reserva${ofWhen} no ${carWash}. O horário foi liberado.`,
      };
  }
}

/**
 * Builds the push title/body/data for a notification kind.
 * Throws on unknown kind, kind/audience mismatch or a URL that is not a same-site relative path.
 */
export function buildPushMessage(input: PushMessageInput): PushMessage {
  if (!isPushKind(input.kind)) throw new Error(`unknown push kind: ${String(input.kind).slice(0, 40)}`);
  if (PUSH_KIND_AUDIENCE[input.kind] !== input.audience) {
    throw new Error(`push kind ${input.kind} is not for audience ${String(input.audience).slice(0, 20)}`);
  }
  if (!isSafeRelativeUrl(input.url)) throw new Error("push url must be a same-site relative path");

  const { title, body } = texts(
    input.kind,
    safeFirstName(input.customerFirstName ?? ""),
    safeCarWashName(input.carWashName),
    safeWhen(input.startsAtLocal),
  );
  return { title, body, data: { url: input.url, kind: input.kind } };
}
