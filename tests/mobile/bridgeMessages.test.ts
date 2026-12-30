/**
 * US21.3/5 bridge messages from the site to the app (mobile/src/lib/bridgeMessages.ts) and the
 * "Minhas reservas" list rules (mobile/src/lib/bookingsStorage.ts): validation, no duplicates, order.
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("@react-native-async-storage/async-storage", () => ({
  default: { getItem: vi.fn(async () => null), setItem: vi.fn(async () => undefined) },
}));

const { isValidPushToken, parseBridgeMessage } = await import("../../mobile/src/lib/bridgeMessages");
const { removeBooking, sortBookings, upsertBooking } = await import("../../mobile/src/lib/bookingsStorage");

const SUMMARY = {
  bookingToken: "cm4booking01.SGVsbG8tV29ybGQtTWFjXzAx",
  carWashName: "Lava-jato do João",
  startsAt: "2026-12-16T12:00:00.000Z",
  timezone: "America/Sao_Paulo",
};

const raw = (value: unknown) => JSON.stringify(value);

describe("parseBridgeMessage (US21.3)", () => {
  it("accepts booking-created with every field", () => {
    expect(parseBridgeMessage(raw({ type: "booking-created", ...SUMMARY }))).toEqual({ type: "booking-created", ...SUMMARY });
  });

  it("accepts booking-viewed with a known status", () => {
    for (const status of ["PENDING", "CONFIRMED", "READY", "CANCELLED"]) {
      expect(parseBridgeMessage(raw({ type: "booking-viewed", status, ...SUMMARY }))).toMatchObject({ type: "booking-viewed", status });
    }
  });

  it("accepts the owner messages", () => {
    expect(parseBridgeMessage(raw({ type: "owner-signed-in" }))).toEqual({ type: "owner-signed-in" });
    expect(parseBridgeMessage(raw({ type: "owner-signed-out" }))).toEqual({ type: "owner-signed-out" });
  });

  it("drops extra fields instead of forwarding them", () => {
    const parsed = parseBridgeMessage(raw({ type: "booking-created", ...SUMMARY, pushToken: "x", url: "https://evil" }));
    expect(parsed).toEqual({ type: "booking-created", ...SUMMARY });
  });

  it.each([
    ["not JSON", "{type:"],
    ["an array", raw([{ type: "owner-signed-in" }])],
    ["null", "null"],
    ["unknown type", raw({ type: "booking-deleted", ...SUMMARY })],
    ["missing type", raw(SUMMARY)],
    ["missing bookingToken", raw({ type: "booking-created", ...SUMMARY, bookingToken: undefined })],
    ["token with a slash", raw({ type: "booking-created", ...SUMMARY, bookingToken: "../x.y" })],
    ["token without the MAC part", raw({ type: "booking-created", ...SUMMARY, bookingToken: "cm4booking01" })],
    ["empty car wash name", raw({ type: "booking-created", ...SUMMARY, carWashName: "   " })],
    ["car wash name too long", raw({ type: "booking-created", ...SUMMARY, carWashName: "A".repeat(201) })],
    ["startsAt not UTC", raw({ type: "booking-created", ...SUMMARY, startsAt: "2026-12-16T09:00:00-03:00" })],
    ["startsAt garbage", raw({ type: "booking-created", ...SUMMARY, startsAt: "amanhã" })],
    ["startsAt impossible date", raw({ type: "booking-created", ...SUMMARY, startsAt: "2026-13-45T99:99Z" })],
    ["timezone with spaces", raw({ type: "booking-created", ...SUMMARY, timezone: "America/Sao Paulo" })],
    ["timezone as number", raw({ type: "booking-created", ...SUMMARY, timezone: 3 })],
    ["viewed without status", raw({ type: "booking-viewed", ...SUMMARY })],
    ["viewed with unknown status", raw({ type: "booking-viewed", status: "DELETED", ...SUMMARY })],
    ["message too big", raw({ type: "booking-created", ...SUMMARY, padding: "x".repeat(5000) })],
    ["empty string", ""],
  ])("ignores %s", (_label, message) => {
    expect(parseBridgeMessage(message)).toBeNull();
  });
});

describe("isValidPushToken", () => {
  it("accepts Expo tokens and rejects anything else", () => {
    expect(isValidPushToken("ExponentPushToken[abc_DEF-123]")).toBe(true);
    expect(isValidPushToken("ExpoPushToken[abc]")).toBe(true);
    expect(isValidPushToken("ExponentPushToken[]")).toBe(false);
    expect(isValidPushToken("ExponentPushToken[a b]")).toBe(false);
    expect(isValidPushToken(`ExponentPushToken[${"a".repeat(200)}]`)).toBe(false);
    expect(isValidPushToken(null)).toBe(false);
  });
});

describe("Minhas reservas list (US21.4/5)", () => {
  const NOW = Date.parse("2026-12-10T12:00:00.000Z");
  const at = (iso: string, token: string) => ({ ...SUMMARY, startsAt: iso, bookingToken: `${token}.mac` });

  it("orders upcoming bookings soonest first, then past ones most recent first", () => {
    let list = upsertBooking([], at("2026-12-20T12:00:00.000Z", "far"), null);
    list = upsertBooking(list, at("2026-12-01T12:00:00.000Z", "old"), null);
    list = upsertBooking(list, at("2026-12-11T12:00:00.000Z", "next"), null);
    list = upsertBooking(list, at("2026-12-09T12:00:00.000Z", "recent"), null);
    expect(sortBookings(list, NOW).map((item) => item.bookingToken)).toEqual(["next.mac", "far.mac", "recent.mac", "old.mac"]);
  });

  it("the same bookingToken never duplicates the item; a later status replaces the old one", () => {
    let list = upsertBooking([], SUMMARY, null);
    list = upsertBooking(list, SUMMARY, "PENDING");
    list = upsertBooking(list, SUMMARY, "CANCELLED");
    expect(list).toHaveLength(1);
    expect(list[0].status).toBe("CANCELLED");
    // A booking-created without status does not erase the status already known.
    list = upsertBooking(list, SUMMARY, null);
    expect(list[0].status).toBe("CANCELLED");
  });

  it("removeBooking takes the item out", () => {
    const list = upsertBooking([], SUMMARY, null);
    expect(removeBooking(list, SUMMARY.bookingToken)).toEqual([]);
  });
});
