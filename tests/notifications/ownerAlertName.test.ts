/**
 * US20.5 / security finding R13-2: the customer's first name in the owner alert
 * (src/server/notifications/names.ts, safeFirstName; also used by the owner push, US21). Only the first term, only letters,
 * hyphen and apostrophe, at most 20 characters; anything else becomes "Cliente".
 */
import { describe, expect, it } from "vitest";
import { safeFirstName } from "@/server/notifications/names";

describe("safeFirstName (US20.5, R13-2)", () => {
  it.each([
    ["Maria Silva", "Maria"],
    ["  Maria   Silva  ", "Maria"],
    ["João-Pedro Souza", "João-Pedro"],
    ["D'Ávila", "D'Ávila"],
    ["Zoë", "Zoë"],
    ["Maximiliano", "Maximiliano"],
    ["Abcdefghijklmnopqrst Silva", "Abcdefghijklmnopqrst"], // exactly 20 letters
  ])("keeps a valid first name: %j -> %j", (input, expected) => {
    expect(safeFirstName(input)).toBe(expected);
  });

  it.each([
    "https://golpe.example/pix Silva",
    "http://golpe.example",
    "golpe.example/pix",
    "www.golpe.com.br Silva",
    "31999990001 Silva",
    "(31)99999-0001",
    "Maria31999990001",
    "Maria2",
    "Maria!",
    "<b>Maria</b>",
    "",
    "   ",
    "--",
  ])("uses 'Cliente' for a name with links, digits or symbols: %j", (input) => {
    expect(safeFirstName(input)).toBe("Cliente");
  });

  it("uses 'Cliente' when the first name has more than 20 characters (US20.5)", () => {
    expect(safeFirstName("Abcdefghijklmnopqrstu Silva")).toBe("Cliente"); // 21 letters
  });

  it("never returns more than 20 characters, a digit, a dot, a slash or a colon", () => {
    for (const input of ["https://golpe.example/pix", "Maria31999990001", "A".repeat(50), "Ana.Paula", "a/b:c"]) {
      const result = safeFirstName(input);
      expect(result.length).toBeLessThanOrEqual(20);
      expect(result).not.toMatch(/[\d./:]/);
    }
  });
});
