import AsyncStorage from "@react-native-async-storage/async-storage";

import {
  BOOKING_STATUSES,
  type BookingStatus,
  type BookingSummary,
  parseBridgeMessage,
} from "./bridgeMessages";

/** A booking saved on this device ("Minhas reservas"). The token is never shown on screen. */
export interface SavedBooking extends BookingSummary {
  status: BookingStatus | null;
  savedAt: string;
}

const STORAGE_KEY = "reservajato:bookings:v1";
const MAX_SAVED_BOOKINGS = 100;

function isSavedBooking(value: unknown): value is SavedBooking {
  if (typeof value !== "object" || value === null) return false;
  const item = value as Record<string, unknown>;
  // Reuse the bridge validation for the booking fields.
  const parsed = parseBridgeMessage(JSON.stringify({ ...item, type: "booking-created" }));
  if (!parsed) return false;
  const statusOk =
    item.status === null || (BOOKING_STATUSES as readonly unknown[]).includes(item.status);
  return statusOk && typeof item.savedAt === "string";
}

export async function loadBookings(): Promise<SavedBooking[]> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const data: unknown = JSON.parse(raw);
    return Array.isArray(data) ? data.filter(isSavedBooking) : [];
  } catch {
    return [];
  }
}

export async function saveBookings(bookings: SavedBooking[]): Promise<void> {
  try {
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(bookings));
  } catch {
    // Storage full or unavailable: the list still works for this session.
  }
}

/**
 * Upcoming bookings first (soonest first), then past ones (most recent first).
 * `now` is injectable for tests.
 */
export function sortBookings(bookings: SavedBooking[], now = Date.now()): SavedBooking[] {
  const time = (b: SavedBooking) => Date.parse(b.startsAt);
  const upcoming = bookings.filter((b) => time(b) >= now).sort((a, b) => time(a) - time(b));
  const past = bookings.filter((b) => time(b) < now).sort((a, b) => time(b) - time(a));
  return [...upcoming, ...past];
}

/** Adds or replaces a booking by token (never duplicates) and keeps the list bounded. */
export function upsertBooking(
  bookings: SavedBooking[],
  summary: BookingSummary,
  status: BookingStatus | null,
): SavedBooking[] {
  const existing = bookings.find((b) => b.bookingToken === summary.bookingToken);
  const next: SavedBooking = {
    ...summary,
    status: status ?? existing?.status ?? null,
    savedAt: existing?.savedAt ?? new Date().toISOString(),
  };
  const others = bookings.filter((b) => b.bookingToken !== summary.bookingToken);
  return sortBookings([next, ...others]).slice(0, MAX_SAVED_BOOKINGS);
}

export function removeBooking(bookings: SavedBooking[], bookingToken: string): SavedBooking[] {
  return bookings.filter((b) => b.bookingToken !== bookingToken);
}
