import type { ExpoConfig } from "expo/config";

// The app has no @types/node; this file only runs in Node (Expo config loader via tsx/cjs).
declare const __dirname: string;
declare const require: (id: string) => any;
const { existsSync } = require("node:fs") as { existsSync: (p: string) => boolean };
const path = require("node:path") as {
  resolve: (...parts: string[]) => string;
  join: (...parts: string[]) => string;
};

/**
 * Android-specific Expo config (package, permissions, FCM, adaptive icon).
 * Owner: android agent. app.config.ts merges this into `expo.android`.
 * Notification channel ("bookings" / "Reservas", importance HIGH) is created at runtime by
 * mobile/src/push (push agent), so Android 8+ shows the pushes sent with `channelId: "bookings"`.
 */

/** Project root (the `mobile/` folder), independent of the process cwd. */
const projectRoot = path.resolve(__dirname, "..");

/**
 * FCM v1 client config. Never committed: on EAS it comes from the `GOOGLE_SERVICES_JSON`
 * environment variable of type "file" (its value is the path of a temporary file);
 * locally it is the git-ignored `mobile/google-services.json`.
 * Without either file the key is left out, so previews and `expo config` still work (no FCM push).
 */
function resolveGoogleServicesFile(): string | undefined {
  const fromEnv = process.env.GOOGLE_SERVICES_JSON;
  if (fromEnv && existsSync(path.resolve(projectRoot, fromEnv))) return fromEnv;
  if (existsSync(path.join(projectRoot, "google-services.json"))) return "./google-services.json";
  return undefined;
}

const googleServicesFile = resolveGoogleServicesFile();

export const androidConfig: NonNullable<ExpoConfig["android"]> = {
  package: "br.com.reservajato.app",
  // Kept at 1 on purpose: EAS manages the real number (`autoIncrement` with
  // `cli.appVersionSource: "remote"` in eas.json), so do not bump it by hand.
  versionCode: 1,
  adaptiveIcon: {
    backgroundColor: "#1a5fe5",
    foregroundImage: "./assets/images/android-icon-foreground.png",
    backgroundImage: "./assets/images/android-icon-background.png",
    monochromeImage: "./assets/images/android-icon-monochrome.png",
  },
  // Only what the app uses. Notifications (Android 13+) are asked at runtime, after the first booking.
  // INTERNET and VIBRATE come from the autolinked modules; they are normal permissions.
  // Location is foreground-only, for "Perto de mim" (US17): the WebView asks it at runtime, only in use.
  // Android 12+ lets the user pick approximate (COARSE) instead of precise (FINE).
  permissions: [
    "android.permission.POST_NOTIFICATIONS",
    "android.permission.ACCESS_FINE_LOCATION",
    "android.permission.ACCESS_COARSE_LOCATION",
  ],
  // Strip permissions that templates or libraries may add and the app never needs:
  // no background location, microphone, camera, storage or overlay (keeps the Play data-safety form honest).
  blockedPermissions: [
    // Foreground location is NOT blocked on purpose ("Perto de mim"); background location never.
    "android.permission.ACCESS_BACKGROUND_LOCATION",
    "android.permission.RECORD_AUDIO",
    "android.permission.CAMERA",
    "android.permission.READ_EXTERNAL_STORAGE",
    "android.permission.WRITE_EXTERNAL_STORAGE",
    "android.permission.READ_MEDIA_IMAGES",
    "android.permission.READ_MEDIA_VIDEO",
    "android.permission.READ_MEDIA_AUDIO",
    "android.permission.SYSTEM_ALERT_WINDOW",
  ],
  predictiveBackGestureEnabled: false,
  // Security (M21-05): keep booking links and the owner session cookie out of cloud backup / device transfer.
  allowBackup: false,
  ...(googleServicesFile ? { googleServicesFile } : {}),
};
