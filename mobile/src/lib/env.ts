import Constants from "expo-constants";
import { Platform } from "react-native";

const DEFAULT_SITE_URL = "https://www.reservajato.com.br";

function readSiteUrl(): string {
  const extra = Constants.expoConfig?.extra as { siteUrl?: unknown } | undefined;
  const value = typeof extra?.siteUrl === "string" && extra.siteUrl ? extra.siteUrl : DEFAULT_SITE_URL;
  return value.replace(/\/+$/, "");
}

/** Base URL of the site, without trailing slash (from `extra.siteUrl`, set by app.config.ts). */
export const SITE_URL = readSiteUrl();

/** App version shown to the site (`window.ReservajatoApp.appVersion` and the user agent). */
export const APP_VERSION = Constants.expoConfig?.version ?? "1.0.0";

export const APP_PLATFORM: "ios" | "android" = Platform.OS === "ios" ? "ios" : "android";

/** Appended to the WebView user agent so the site can tell it runs inside the app. */
export const USER_AGENT_SUFFIX = `ReservajatoApp/${APP_VERSION}`;
