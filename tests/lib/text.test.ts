import { describe, expect, it } from "vitest";
import { normalizeSearchText } from "@/lib/text";

describe("normalizeSearchText", () => {
  it("removes Portuguese accents, lowercases, and trims whitespace", () => {
    expect(normalizeSearchText("  Lava-Jato São João — Cambuí  ")).toBe(
      "lava-jato sao joao — cambui",
    );
    expect(normalizeSearchText("Água Branca / Polimento Técnico")).toBe(
      "agua branca / polimento tecnico",
    );
    expect(normalizeSearchText("   ")).toBe("");
  });
});
