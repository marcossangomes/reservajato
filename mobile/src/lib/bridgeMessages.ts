/**
 * Messages the site sends to the app through `window.ReactNativeWebView.postMessage`.
 * Contract: docs/mobile/architecture.md ("Ponte app <-> site").
 * Everything is validated: the WebView may have any page loaded.
 */

export const BOOKING_STATUSES = ["PENDING", "CONFIRMED", "READY", "CANCELLED"] as const;
export type BookingStatus = (typeof BOOKING_STATUSES)[number];

export interface BookingSummary {
  bookingToken: string;
  carWashName: string;
  /** ISO 8601 in UTC. */
  startsAt: string;
  /** IANA time zone of the car wash, e.g. America/Sao_Paulo. */
  timezone: string;
}

export type BridgeMessage =
  | ({ type: "booking-created" } & BookingSummary)
  | ({ type: "booking-viewed"; status: BookingStatus } & BookingSummary)
  | { type: "owner-signed-in" }
  | { type: "owner-signed-out" };

const MAX_MESSAGE_LENGTH = 4096;
/** `<bookingId>.<base64url mac>`, see src/server/booking/manageToken.ts. */
const BOOKING_TOKEN_PATTERN = /^[A-Za-z0-9_-]{1,100}\.[A-Za-z0-9_-]{1,100}$/;
const TIMEZONE_PATTERN = /^[A-Za-z][A-Za-z0-9_+-]*(?:\/[A-Za-z0-9_+-]+){0,2}$/;
const ISO_UTC_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?Z$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readBookingSummary(data: Record<string, unknown>): BookingSummary | null {
  const { bookingToken, carWashName, startsAt, timezone } = data;
  if (typeof bookingToken !== "string" || !BOOKING_TOKEN_PATTERN.test(bookingToken)) return null;
  if (typeof carWashName !== "string") return null;
  const name = carWashName.trim();
  if (name.length === 0 || name.length > 200) return null;
  if (typeof startsAt !== "string" || !ISO_UTC_PATTERN.test(startsAt)) return null;
  if (Number.isNaN(Date.parse(startsAt))) return null;
  if (typeof timezone !== "string" || timezone.length > 64 || !TIMEZONE_PATTERN.test(timezone)) {
    return null;
  }
  return { bookingToken, carWashName: name, startsAt, timezone };
}

function isBookingStatus(value: unknown): value is BookingStatus {
  return typeof value === "string" && (BOOKING_STATUSES as readonly string[]).includes(value);
}

/** Parses and validates a raw bridge message. Returns null for anything unexpected. */
export function parseBridgeMessage(raw: string): BridgeMessage | null {
  if (typeof raw !== "string" || raw.length === 0 || raw.length > MAX_MESSAGE_LENGTH) return null;
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isRecord(data)) return null;

  switch (data.type) {
    case "booking-created": {
      const summary = readBookingSummary(data);
      return summary ? { type: "booking-created", ...summary } : null;
    }
    case "booking-viewed": {
      const summary = readBookingSummary(data);
      if (!summary || !isBookingStatus(data.status)) return null;
      return { type: "booking-viewed", status: data.status, ...summary };
    }
    case "owner-signed-in":
      return { type: "owner-signed-in" };
    case "owner-signed-out":
      return { type: "owner-signed-out" };
    default:
      return null;
  }
}

/** Expo push token format accepted by POST /api/push/subscriptions. */
const PUSH_TOKEN_PATTERN = /^Expo(?:nent)?PushToken\[[A-Za-z0-9_-]+\]$/;

export function isValidPushToken(value: unknown): value is string {
  return typeof value === "string" && value.length <= 200 && PUSH_TOKEN_PATTERN.test(value);
}
