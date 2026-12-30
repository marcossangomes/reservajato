import { isDeepLinkPath, isSafeSitePath } from "./url";

/**
 * Paths requested by trusted in-app sources (notification tap, "Minhas reservas") are kept here,
 * in memory, and the route only carries an unguessable id. Route params are untouched by this
 * store, so a `reservajato://?path=...` deep link can never claim to be trusted.
 */
const trustedPaths = new Map<string, string>();
const MAX_ENTRIES = 50;

function randomId(): string {
  // Not a secret store: the id only has to be unguessable by a link built before the app runs.
  let id = Date.now().toString(36);
  for (let i = 0; i < 4; i++) id += Math.floor(Math.random() * 0xffffffff).toString(36);
  return id;
}

/** Stores a trusted path and returns the id to put in the route params. */
export function registerTrustedPath(path: string): string {
  const id = randomId();
  if (trustedPaths.size >= MAX_ENTRIES) {
    const oldest = trustedPaths.keys().next().value;
    if (oldest !== undefined) trustedPaths.delete(oldest);
  }
  trustedPaths.set(id, path);
  return id;
}

/**
 * Path a screen may load from its route params: the trusted path behind `requestId`, or else the
 * external `path` param when it passes the (strict) deep link whitelist.
 */
export function resolveRequestedPath(params: { path?: string; requestId?: string }): string | undefined {
  if (params.requestId) {
    const trusted = trustedPaths.get(params.requestId);
    if (trusted && isSafeSitePath(trusted)) return trusted;
  }
  return isDeepLinkPath(params.path) ? params.path : undefined;
}
