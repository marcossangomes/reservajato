/** Bridge between the site and the Reservajato mobile app (WebView). Does nothing in a regular browser. */

export type AppPlatform = "ios" | "android";

export interface ReservajatoAppInfo {
  platform: AppPlatform;
  appVersion: string;
  pushToken: string | null;
}

declare global {
  interface Window {
    ReservajatoApp?: ReservajatoAppInfo;
    ReactNativeWebView?: { postMessage: (message: string) => void };
  }
}

export type AppMessage =
  | {
      type: "booking-created";
      bookingToken: string;
      carWashName: string;
      startsAt: string;
      timezone: string;
    }
  | {
      type: "booking-viewed";
      bookingToken: string;
      carWashName: string;
      startsAt: string;
      timezone: string;
      status: string;
    }
  | { type: "owner-signed-in" }
  | { type: "owner-signed-out" };

export const PUSH_TOKEN_EVENT = "reservajato:push-token";

/** True when the page runs inside the mobile app. */
export function isInApp(): boolean {
  return typeof window !== "undefined" && Boolean(window.ReservajatoApp);
}

/** Current app info (platform and push token), or null outside the app. */
export function getAppInfo(): ReservajatoAppInfo | null {
  return typeof window !== "undefined" ? (window.ReservajatoApp ?? null) : null;
}

/** Sends a message to the app. Silent when not in the app or when the WebView is missing. */
export function postToApp(message: AppMessage): void {
  if (!isInApp()) return;
  try {
    window.ReactNativeWebView?.postMessage(JSON.stringify(message));
  } catch {
    // The bridge must never break the page.
  }
}

/**
 * Calls `callback` with the push token already present on load and with any token that
 * arrives later through the `reservajato:push-token` event. Returns an unsubscribe function.
 */
export function onPushToken(callback: (pushToken: string) => void): () => void {
  if (typeof window === "undefined") return () => {};
  const current = window.ReservajatoApp?.pushToken;
  if (current) callback(current);
  const listener = (event: Event) => {
    const pushToken = (event as CustomEvent<{ pushToken?: string | null }>).detail?.pushToken;
    if (pushToken) callback(pushToken);
  };
  window.addEventListener(PUSH_TOKEN_EVENT, listener);
  return () => window.removeEventListener(PUSH_TOKEN_EVENT, listener);
}
