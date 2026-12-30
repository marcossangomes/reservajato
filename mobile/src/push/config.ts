import Constants from "expo-constants";

/** Android channel id; must match `channelId` sent by the server (`src/server/push`). */
export const BOOKINGS_CHANNEL_ID = "bookings";
export const BOOKINGS_CHANNEL_NAME = "Reservas";

/** Public EAS project id (set by `app.config.ts` from `EAS_PROJECT_ID`); undefined until the Expo account exists. */
export function getEasProjectId(): string | undefined {
  const fromExtra = (Constants.expoConfig?.extra as { eas?: { projectId?: unknown } } | undefined)?.eas
    ?.projectId;
  const fromEasConfig = (Constants as { easConfig?: { projectId?: unknown } }).easConfig?.projectId;
  const id = typeof fromExtra === "string" && fromExtra ? fromExtra : fromEasConfig;
  return typeof id === "string" && id ? id : undefined;
}

export function devLog(message: string, error?: unknown): void {
  if (__DEV__) console.log(`[push] ${message}`, error ?? "");
}
