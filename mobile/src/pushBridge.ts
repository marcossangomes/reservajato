/**
 * Boundary between the app shell (owner: mobile) and the push module (owner: push,
 * `mobile/src/push/`). The app only talks to push through `PushModule`.
 *
 * HOW TO PLUG THE REAL IMPLEMENTATION
 * The push agent creates `mobile/src/push/index.ts` exporting
 *   `export const pushModule: PushModule = { ... };`
 * and then the line marked "SWAP" below becomes:
 *   export { pushModule } from "./push";
 * (A static import of a file that does not exist yet breaks `tsc` and Metro, so the stub stays
 * until `src/push/index.ts` lands; ask @mobile or make that one-line swap in the same change.)
 */

/** Why the app is asking for permission (the app shows its own explanation before calling). */
export type PushPermissionReason = "booking" | "owner";

export interface PushPermissionState {
  status: "granted" | "denied" | "undetermined";
  /** False when the system will not show the prompt again (only Settings can enable it). */
  canAskAgain: boolean;
}

export interface PushModule {
  /** Current Expo push token without prompting; null when there is no permission or it failed. */
  getPushToken(): Promise<string | null>;
  /** Current permission state, without prompting. */
  getPushPermission(): Promise<PushPermissionState>;
  /**
   * Shows the system permission prompt (no UI of its own: the app already showed the pt-BR
   * explanation with "Agora não") and returns the Expo push token when granted, else null.
   * Must never throw.
   */
  requestPushPermission(reason: PushPermissionReason): Promise<string | null>;
  /**
   * Calls `open(path)` with `data.url` when the user taps a notification: app closed (cold
   * start, via the last notification response), in background or in foreground.
   * `open` validates the path itself. Returns an unsubscribe function.
   */
  registerNotificationTapHandler(open: (path: string) => void): () => void;
  /** Foreground presentation and the Android "bookings" channel. Called once at startup. */
  configureForegroundHandling(): void;
}

// Real implementation lives in src/push (owned by the push agent).
export { pushModule } from "./push";
