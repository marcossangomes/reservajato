import type { ExpoConfig } from "expo/config";

/**
 * iOS-specific Expo config (bundle id, Info.plist, privacy manifest).
 * Owner: ios agent. app.config.ts merges this into `expo.ios` (it already sets `supportsTablet: false`).
 *
 * Push (APNs): the `expo-notifications` plugin (declared in app.config.ts) adds the `aps-environment`
 * entitlement. The APNs .p8 key is generated and stored by EAS (`eas credentials`), never in git.
 * No `UIBackgroundModes`: only visible notifications are sent, so silent push is not needed.
 */
export const iosConfig: NonNullable<ExpoConfig["ios"]> = {
  bundleIdentifier: "br.com.reservajato.app",
  supportsTablet: false,
  // Only the initial value. eas.json uses `appVersionSource: "remote"` + `autoIncrement`, so EAS
  // owns the real build number and increments it on every production build.
  buildNumber: "1",
  config: {
    // Export compliance: the app only uses HTTPS/OS encryption (exempt). Sets ITSAppUsesNonExemptEncryption=false.
    usesNonExemptEncryption: false,
  },
  infoPlist: {
    // Explicit too, so it stays right even if the `config` key is ever dropped.
    ITSAppUsesNonExemptEncryption: false,
    // Needed because the site asks for location ("Perto de mim") inside the WebView (WKWebView
    // shows the iOS prompt using this text). Only "when in use"; never "always".
    NSLocationWhenInUseUsageDescription:
      "O Reservajato usa sua localização aproximada só para mostrar os lava-jatos mais perto de você.",
    // No camera, photos, microphone, contacts or tracking permissions: do not add texts for them.
  },
  // Required-reason APIs used by React Native / Expo / AsyncStorage (Expo's recommended baseline;
  // Apple may not read every pod's own manifest). No tracking, no data collected by the SDKs.
  privacyManifests: {
    NSPrivacyTracking: false,
    NSPrivacyAccessedAPITypes: [
      { NSPrivacyAccessedAPIType: "NSPrivacyAccessedAPICategoryUserDefaults", NSPrivacyAccessedAPITypeReasons: ["CA92.1"] },
      { NSPrivacyAccessedAPIType: "NSPrivacyAccessedAPICategoryFileTimestamp", NSPrivacyAccessedAPITypeReasons: ["C617.1"] },
      { NSPrivacyAccessedAPIType: "NSPrivacyAccessedAPICategorySystemBootTime", NSPrivacyAccessedAPITypeReasons: ["35F9.1"] },
      { NSPrivacyAccessedAPIType: "NSPrivacyAccessedAPICategoryDiskSpace", NSPrivacyAccessedAPITypeReasons: ["E174.1"] },
    ],
  },
};
