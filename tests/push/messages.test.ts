/**
 * US21.11/16 push texts (src/server/push/messages.ts): one text per kind, privacy of title/body,
 * same-site relative data.url only, sanitized car wash name and customer first name.
 * Pure functions: no database, no network.
 */
import { describe, expect, it } from "vitest";
import { buildPushMessage, isSafeRelativeUrl, PUSH_KIND_AUDIENCE, type PushKind } from "@/server/push";

const CUSTOMER_KINDS: PushKind[] = [
  "BOOKING_RECEIVED",
  "BOOKING_CONFIRMED",
  "REMINDER",
  "CAR_READY",
  "BOOKING_CANCELLED_BY_OWNER",
  "BOOKING_EXPIRED",
];
const OWNER_KINDS: PushKind[] = ["OWNER_NEW_BOOKING", "OWNER_BOOKING_CANCELLED"];
const BOOKING_URL = "/reserva/cm123abc.SGVsbG8td29ybGQtbWFj";
const WHEN = "16/12 às 09:00";

function build(kind: PushKind, overrides: Partial<Parameters<typeof buildPushMessage>[0]> = {}) {
  const audience = PUSH_KIND_AUDIENCE[kind];
  return buildPushMessage({
    kind,
    audience,
    url: audience === "owner" ? "/dashboard" : BOOKING_URL,
    carWashName: "Lava-jato do João",
    customerFirstName: "Maria",
    startsAtLocal: WHEN,
    ...overrides,
  });
}

describe("buildPushMessage texts per kind (US21.9/10/16)", () => {
  it("has a distinct Portuguese title for each of the 8 kinds", () => {
    const titles = [...CUSTOMER_KINDS, ...OWNER_KINDS].map((kind) => build(kind).title);
    expect(new Set(titles).size).toBe(8);
    for (const title of titles) expect(title.length).toBeGreaterThan(0);
  });

  it.each(CUSTOMER_KINDS)("%s (customer) names the car wash and keeps data.url = /reserva/<token>", (kind) => {
    const message = build(kind);
    expect(message.body).toContain("Lava-jato do João");
    expect(message.body).toContain("Maria");
    expect(message.data).toEqual({ url: BOOKING_URL, kind });
  });

  it.each(["BOOKING_RECEIVED", "BOOKING_CONFIRMED", "REMINDER", "BOOKING_CANCELLED_BY_OWNER", "BOOKING_EXPIRED"] as PushKind[])(
    "%s shows the local date and time",
    (kind) => {
      expect(build(kind).body).toContain(WHEN);
    },
  );

  it.each(OWNER_KINDS)("%s (owner) carries the first name, the time and data.url = /dashboard", (kind) => {
    const message = build(kind, { customerFirstName: "Maria Silva" });
    expect(message.body).toContain("Maria");
    expect(message.body).not.toContain("Silva");
    expect(message.body).toContain(WHEN);
    expect(message.data).toEqual({ url: "/dashboard", kind });
  });

  it("never puts the booking token, the link, a phone number or a surname in title/body", () => {
    for (const kind of [...CUSTOMER_KINDS, ...OWNER_KINDS]) {
      const message = build(kind, { customerFirstName: "Maria Silva 11988887777 QAZ1W23" });
      const text = `${message.title} ${message.body}`;
      expect(text).not.toContain("reserva/");
      expect(text).not.toContain("SGVsbG8td29ybGQtbWFj");
      expect(text).not.toMatch(/\d{8,}/);
      expect(text).not.toContain("Silva");
      expect(text).not.toContain("QAZ1W23");
      expect(text).not.toMatch(/https?:/);
    }
  });

  it("drops a malformed date instead of printing it", () => {
    const message = build("BOOKING_CONFIRMED", { startsAtLocal: "amanhã <script>" });
    expect(message.body).not.toContain("script");
    expect(message.body).not.toContain("amanhã");
  });

  it("throws for an unknown kind or a kind sent to the wrong audience", () => {
    expect(() => buildPushMessage({ kind: "PROMO", audience: "customer", url: "/", carWashName: "X" })).toThrow();
    expect(() =>
      buildPushMessage({ kind: "OWNER_NEW_BOOKING", audience: "customer", url: "/dashboard", carWashName: "X" }),
    ).toThrow();
    expect(() =>
      buildPushMessage({ kind: "CAR_READY", audience: "owner", url: BOOKING_URL, carWashName: "X" }),
    ).toThrow();
  });
});

describe("data.url must be a same-site relative path (US21.11)", () => {
  it.each(["/dashboard", BOOKING_URL, "/l/joao?x=1"])("accepts %s", (url) => {
    expect(isSafeRelativeUrl(url)).toBe(true);
  });

  it.each([
    "",
    "dashboard",
    "//evil.example/x",
    "/\\evil.example",
    "\\\\evil.example",
    "https://evil.example/reserva/x",
    "javascript:alert(1)",
    "/reserva/x\nSet-Cookie: a=b",
    "/reserva/x y",
    "/reserva/\u0000",
    `/${"a".repeat(600)}`,
  ])("rejects %j", (url) => {
    expect(isSafeRelativeUrl(url)).toBe(false);
    expect(() =>
      buildPushMessage({ kind: "CAR_READY", audience: "customer", url, carWashName: "X", customerFirstName: "Ana" }),
    ).toThrow();
  });
});

describe("sanitized names (US21.16, US20.5, M21-11)", () => {
  it("removes bidi overrides (U+202E), zero-width and BOM characters from the car wash name", () => {
    const message = build("BOOKING_CONFIRMED", { carWashName: "Lava‮jato​ do﻿ Zé⁦⁩" });
    expect(message.body).not.toMatch(/[​-‏‪-‮⁦-⁩﻿]/);
    expect(message.body).toContain("Zé");
  });

  it("truncates a long car wash name to 40 characters with an ellipsis", () => {
    const message = build("CAR_READY", { carWashName: "A".repeat(80) });
    expect(message.body).toContain(`${"A".repeat(39)}…`);
    expect(message.body).not.toContain("A".repeat(40));
  });

  it("falls back to 'lava-jato' when the name is only control/format characters", () => {
    expect(build("CAR_READY", { carWashName: "‮​" }).body).toContain("no lava-jato");
  });

  it.each([
    ["Maria Silva", "Maria"],
    ["  João   Pedro ", "João"],
    ["Ana-Clara D'Ávila", "Ana-Clara"],
    ["‮airaM", "Cliente"],
    ["11988887777", "Cliente"],
    ["Pix: http://golpe.example", "Cliente"],
    ["", "Cliente"],
    ["Aaaaaaaaaaaaaaaaaaaaaaaaa", "Cliente"],
  ])("customer name %j becomes %j in the owner push", (name, expected) => {
    const message = build("OWNER_NEW_BOOKING", { customerFirstName: name });
    expect(message.body.startsWith(`${expected} reservou`)).toBe(true);
  });
});
