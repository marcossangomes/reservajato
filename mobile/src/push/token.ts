import * as Device from "expo-device";
import * as Notifications from "expo-notifications";

import { devLog, getEasProjectId } from "./config";
import { ensureBookingsChannel } from "./foreground";

/**
 * Expo push token for this device, or null. Never prompts: the caller checks permission first.
 * Returns null without an EAS project id, on simulators and when Expo Go cannot provide it.
 */
export async function fetchExpoPushToken(): Promise<string | null> {
  try {
    if (!Device.isDevice) {
      devLog("push token skipped: not a physical device");
      return null;
    }
    const projectId = getEasProjectId();
    if (!projectId) {
      devLog("push token skipped: no EAS projectId configured");
      return null;
    }
    await ensureBookingsChannel(); // Android needs the channel before the token is requested
    const { data } = await Notifications.getExpoPushTokenAsync({ projectId });
    return typeof data === "string" && data ? data : null;
  } catch (error) {
    devLog("could not get the Expo push token", error);
    return null;
  }
}
