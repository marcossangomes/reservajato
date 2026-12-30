// Lets the config loader require the TypeScript files in ./config (documented Expo pattern).
import "tsx/cjs";

import type { ConfigContext, ExpoConfig } from "expo/config";

import { androidConfig } from "./config/android";
import { iosConfig } from "./config/ios";

const DEFAULT_SITE_URL = "https://www.reservajato.com.br";

/** Public site the WebViews load. Never put secrets here: the app bundle is public. */
const siteUrl = (process.env.EXPO_PUBLIC_SITE_URL || DEFAULT_SITE_URL).replace(/\/+$/, "");

/** EAS project id (public). Optional until the Expo account exists. */
const easProjectId = process.env.EAS_PROJECT_ID || undefined;

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: "Reservajato",
  slug: "reservajato",
  version: "1.0.0",
  platforms: ["ios", "android"],
  orientation: "portrait",
  icon: "./assets/images/icon.png",
  scheme: "reservajato",
  userInterfaceStyle: "light",
  runtimeVersion: { policy: "appVersion" },
  ...(easProjectId ? { updates: { url: `https://u.expo.dev/${easProjectId}` } } : {}),
  ios: {
    supportsTablet: false,
    ...iosConfig,
  },
  android: {
    adaptiveIcon: {
      backgroundColor: "#1a5fe5",
      foregroundImage: "./assets/images/android-icon-foreground.png",
      backgroundImage: "./assets/images/android-icon-background.png",
      monochromeImage: "./assets/images/android-icon-monochrome.png",
    },
    predictiveBackGestureEnabled: false,
    ...androidConfig,
  },
  plugins: [
    "expo-router",
    [
      "expo-splash-screen",
      {
        image: "./assets/images/splash-icon.png",
        resizeMode: "contain",
        imageWidth: 200,
        backgroundColor: "#ffffff",
      },
    ],
    ["expo-notifications", { icon: "./assets/images/notification-icon.png", color: "#1a5fe5" }],
  ],
  extra: {
    siteUrl,
    ...(easProjectId ? { eas: { projectId: easProjectId } } : {}),
  },
});
