import * as Notifications from "expo-notifications";

import type { PushModule, PushPermissionState } from "@/pushBridge";

import { devLog } from "./config";
import { configureForegroundHandling } from "./foreground";
import { registerNotificationTapHandler } from "./tap";
import { fetchExpoPushToken } from "./token";

function toState(permission: Notifications.NotificationPermissionsStatus): PushPermissionState {
  return { status: permission.status, canAskAgain: permission.canAskAgain };
}

async function getPushPermission(): Promise<PushPermissionState> {
  try {
    return toState(await Notifications.getPermissionsAsync());
  } catch (error) {
    devLog("could not read the permission", error);
    return { status: "undetermined", canAskAgain: false };
  }
}

export const pushModule: PushModule = {
  async getPushToken() {
    if ((await getPushPermission()).status !== "granted") return null;
    return fetchExpoPushToken();
  },
  getPushPermission,
  async requestPushPermission() {
    try {
      const permission = await Notifications.requestPermissionsAsync({
        ios: { allowAlert: true, allowBadge: true, allowSound: true },
      });
      if (permission.status !== "granted") return null;
      return await fetchExpoPushToken();
    } catch (error) {
      devLog("permission request failed", error);
      return null;
    }
  },
  registerNotificationTapHandler,
  configureForegroundHandling,
};
