import { Platform } from "react-native";
import * as Notifications from "expo-notifications";

import { BOOKINGS_CHANNEL_ID, BOOKINGS_CHANNEL_NAME, devLog } from "./config";

let handlerSet = false;
let channelPromise: Promise<void> | null = null;

/** Creates (idempotent) the Android "Reservas" channel; no-op on iOS. Never throws. */
export function ensureBookingsChannel(): Promise<void> {
  if (Platform.OS !== "android") return Promise.resolve();
  channelPromise ??= Notifications.setNotificationChannelAsync(BOOKINGS_CHANNEL_ID, {
    name: BOOKINGS_CHANNEL_NAME,
    importance: Notifications.AndroidImportance.HIGH,
    sound: "default",
    lightColor: "#1a5fe5",
    vibrationPattern: [0, 250, 250, 250],
  })
    .then(() => undefined)
    .catch((error: unknown) => {
      channelPromise = null;
      devLog("could not create the Android channel", error);
    });
  return channelPromise;
}

/** Shows banner, list entry and sound while the app is open; creates the Android channel. */
export function configureForegroundHandling(): void {
  if (!handlerSet) {
    handlerSet = true;
    try {
      Notifications.setNotificationHandler({
        handleNotification: async () => ({
          shouldShowBanner: true,
          shouldShowList: true,
          shouldPlaySound: true,
          shouldSetBadge: false,
        }),
      });
    } catch (error) {
      handlerSet = false;
      devLog("could not set the notification handler", error);
    }
  }
  void ensureBookingsChannel();
}
