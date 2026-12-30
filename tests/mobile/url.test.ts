/**
 * US21.11/13 and M21-01/M21-06: pure URL rules of the app (mobile/src/lib/url.ts and pathRequests.ts).
 * Native modules are replaced by tiny stand-ins: only the pure functions run here.
 */
import { describe, expect, it, vi } from "vitest";

// env.ts reads expo-constants/react-native (not loadable in Node): replace it with the production values.
vi.mock("../../mobile/src/lib/env", () => ({
  SITE_URL: "https://www.reservajato.com.br",
  APP_VERSION: "1.0.0",
  APP_PLATFORM: "android",
  USER_AGENT_SUFFIX: "ReservajatoApp/1.0.0",
}));

const {
  bookingPath,
  getOrigin,
  isDeepLinkPath,
  isPathAllowedFrom,
  isSafeSitePath,
  isSiteUrl,
  SITE_ORIGIN_LIST,
  tabForPath,
  toSiteUrl,
} = await import("../../mobile/src/lib/url");
const { registerTrustedPath, resolveRequestedPath } = await import("../../mobile/src/lib/pathRequests");

const UNSAFE_PATHS = [
  "",
  "dashboard",
  "//evil.example",
  "//evil.example/reserva/x",
  "/\\evil.example",
  "\\\\evil.example",
  "javascript:alert(1)",
  "https://evil.example/",
  "/reserva/x\n",
  "/a b",
  "/\u0000",
  `/${"a".repeat(600)}`,
];

describe("site origin checks (M21-06, US21.13)", () => {
  it("allows only the site origin and its www/apex twin", () => {
    expect([...SITE_ORIGIN_LIST].sort()).toEqual(["https://reservajato.com.br", "https://www.reservajato.com.br"]);
    expect(isSiteUrl("https://www.reservajato.com.br/l/joao")).toBe(true);
    expect(isSiteUrl("https://reservajato.com.br/")).toBe(true);
    expect(isSiteUrl("HTTPS://WWW.RESERVAJATO.COM.BR/dashboard")).toBe(true);
  });

  it.each([
    "https://www.reservajato.com.br@evil.example/",
    "https://www.reservajato.com.br.evil.example/",
    "https://evil.example/?u=https://www.reservajato.com.br",
    "http://www.reservajato.com.br/",
    "https://www.reservajato.com.br:8443/",
    "https://www.reservajato.com.br\\@evil.example",
    "javascript:alert(document.domain)//https://www.reservajato.com.br",
    "data:text/html,<script>",
    "about:blank",
    "intent://www.reservajato.com.br#Intent;end",
    "",
  ])("treats %j as outside the site", (url) => {
    expect(isSiteUrl(url)).toBe(false);
  });

  it("getOrigin rejects user-info tricks and non-http schemes", () => {
    expect(getOrigin("https://site@evil.example/")).toBeNull();
    expect(getOrigin("ftp://www.reservajato.com.br/")).toBeNull();
    expect(getOrigin("https://Www.Reservajato.com.br/x?y")).toBe("https://www.reservajato.com.br");
  });
});

describe("isSafeSitePath (notification data.url, US21.11)", () => {
  it.each(["/", "/dashboard", "/reserva/abc.def", "/l/joao"])("accepts %j", (path) => {
    expect(isSafeSitePath(path)).toBe(true);
  });

  it.each(UNSAFE_PATHS)("rejects %j", (path) => {
    expect(isSafeSitePath(path)).toBe(false);
  });

  it("rejects non-strings", () => {
    expect(isSafeSitePath(undefined)).toBe(false);
    expect(isSafeSitePath(null)).toBe(false);
    expect(isSafeSitePath(["/dashboard"])).toBe(false);
  });

  it("toSiteUrl always puts the fixed site origin in front", () => {
    expect(toSiteUrl("/reserva/abc.def")).toBe("https://www.reservajato.com.br/reserva/abc.def");
  });
});

describe("deep link allowlist (M21-01)", () => {
  it.each(["/", "/l/joao", "/l/lava-jato-centro", "/para-lava-jatos", "/como-funciona", "/dashboard", "/dashboard/"])(
    "a reservajato:// link may open %j",
    (path) => {
      expect(isDeepLinkPath(path)).toBe(true);
      expect(isPathAllowedFrom("deeplink", path)).toBe(true);
    },
  );

  it.each([
    "/reserva/abc.def",
    "/reserva/",
    "/RESERVA/abc.def",
    "/l/joao?x=1",
    "/dashboard?next=//evil",
    "/dashboard#x",
    "/dashboard/configuracoes",
    "/l/../reserva/abc.def",
    "/api/push/subscriptions",
    "/entrar",
    ...UNSAFE_PATHS,
  ])("a reservajato:// link may NOT open %j", (path) => {
    expect(isDeepLinkPath(path)).toBe(false);
    expect(isPathAllowedFrom("deeplink", path)).toBe(false);
  });

  it("trusted in-app sources (notification tap, Minhas reservas) may open /reserva/<token>", () => {
    expect(isPathAllowedFrom("notification", "/reserva/abc.def")).toBe(true);
    expect(isPathAllowedFrom("bookings", "/reserva/abc.def")).toBe(true);
    for (const path of UNSAFE_PATHS) {
      expect(isPathAllowedFrom("notification", path)).toBe(false);
      expect(isPathAllowedFrom("bookings", path)).toBe(false);
    }
  });
});

describe("route params never make a deep link trusted (M21-01)", () => {
  it("resolveRequestedPath ignores an external path to /reserva/*", () => {
    expect(resolveRequestedPath({ path: "/reserva/abc.def" })).toBeUndefined();
    expect(resolveRequestedPath({ path: "//evil.example" })).toBeUndefined();
    expect(resolveRequestedPath({ path: "/l/joao" })).toBe("/l/joao");
  });

  it("a trusted path is only reachable through its random request id", () => {
    const id = registerTrustedPath("/reserva/abc.def");
    expect(resolveRequestedPath({ requestId: id })).toBe("/reserva/abc.def");
    expect(resolveRequestedPath({ requestId: "guessed-id" })).toBeUndefined();
    expect(resolveRequestedPath({ requestId: "guessed-id", path: "/reserva/abc.def" })).toBeUndefined();
  });

  it("request ids are not predictable from one another", () => {
    const ids = new Set(Array.from({ length: 20 }, () => registerTrustedPath("/dashboard")));
    expect(ids.size).toBe(20);
  });
});

describe("tab routing (US21.11)", () => {
  it("booking pages open in Minhas reservas, the panel in Painel, everything else in Buscar", () => {
    expect(tabForPath(bookingPath("abc.def"))).toBe("bookings");
    expect(tabForPath("/dashboard")).toBe("dashboard");
    expect(tabForPath("/dashboard?x=1")).toBe("dashboard");
    expect(tabForPath("/dashboardx")).toBe("search");
    expect(tabForPath("/l/joao")).toBe("search");
  });

  it("bookingPath encodes the token", () => {
    expect(bookingPath("a/b?c")).toBe("/reserva/a%2Fb%3Fc");
  });
});
