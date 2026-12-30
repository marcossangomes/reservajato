import { SITE_URL } from "./env";

/**
 * Returns `scheme://host[:port]` in lower case, or null when the URL is not a plain http(s) URL.
 * Hand-written on purpose: React Native's URL polyfill does not implement every getter, and a
 * strict parser also rejects tricks such as `https://site@evil.example`.
 */
export function getOrigin(url: string): string | null {
  const match = /^(https?):\/\/([^/?#\\@\s]+)(?=[/?#]|$)/i.exec(url);
  if (!match) return null;
  return `${match[1].toLowerCase()}://${match[2].toLowerCase()}`;
}

function withWwwToggled(origin: string): string {
  return origin.replace(/^(https?:\/\/)(www\.)?/, (_all, scheme: string, www?: string) =>
    www ? scheme : `${scheme}www.`,
  );
}

const SITE_ORIGIN = getOrigin(SITE_URL) ?? "https://www.reservajato.com.br";

/** The site origin and its www/apex twin (the apex redirects to www). */
const SITE_ORIGINS = new Set([SITE_ORIGIN, withWwwToggled(SITE_ORIGIN)]);

/** Allowed site origins (for scripts injected into the page). */
export const SITE_ORIGIN_LIST: readonly string[] = Array.from(SITE_ORIGINS);

/** True when the URL belongs to the Reservajato site (stays inside the app). */
export function isSiteUrl(url: string): boolean {
  const origin = getOrigin(url);
  return origin !== null && SITE_ORIGINS.has(origin);
}

const MAX_PATH_LENGTH = 512;

/**
 * Accepts only a relative path of the site: starts with `/`, not `//` (protocol-relative),
 * no backslash, whitespace or control characters.
 */
export function isSafeSitePath(path: unknown): path is string {
  if (typeof path !== "string") return false;
  if (path.length === 0 || path.length > MAX_PATH_LENGTH) return false;
  if (!path.startsWith("/") || path.startsWith("//")) return false;
  // eslint-disable-next-line no-control-regex
  return !/[\\\s\u0000-\u001f\u007f]/.test(path);
}

/** Full site URL for a safe relative path. */
export function toSiteUrl(path: string): string {
  return `${SITE_ORIGIN}${path}`;
}

export type AppTab = "search" | "bookings" | "dashboard";

/** Which tab shows a given site path. */
export function tabForPath(path: string): AppTab {
  if (/^\/dashboard(?:[/?#]|$)/.test(path)) return "dashboard";
  if (path.startsWith("/reserva/")) return "bookings";
  return "search";
}

/** Site path of a booking page. */
export function bookingPath(bookingToken: string): string {
  return `/reserva/${encodeURIComponent(bookingToken)}`;
}

/** Where a site path request comes from. Only `deeplink` is untrusted (any app or site can fire it). */
export type PathSource = "notification" | "bookings" | "deeplink";

const DEEP_LINK_PATH = /^\/(?:|l\/[a-z0-9][a-z0-9-]*|para-lava-jatos|como-funciona|dashboard)\/?$/i;

/**
 * Paths an external `reservajato://` link may open: plain navigation pages, no query, no hash,
 * never `/reserva/*` (opening one would let a stranger subscribe this device to their booking).
 */
export function isDeepLinkPath(path: unknown): path is string {
  return isSafeSitePath(path) && DEEP_LINK_PATH.test(path);
}

/** True when a path request from `source` may be opened inside the app. */
export function isPathAllowedFrom(source: PathSource, path: unknown): path is string {
  return source === "deeplink" ? isDeepLinkPath(path) : isSafeSitePath(path);
}
