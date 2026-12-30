import * as Notifications from "expo-notifications";

import { devLog } from "./config";

function urlFrom(response: Notifications.NotificationResponse | null | undefined): string | null {
  const url = response?.notification.request.content.data?.url;
  return typeof url === "string" && url ? url : null;
}

/**
 * Calls `open(data.url)` when a notification is tapped: cold start (last response), background
 * and foreground. Each response is handled once. Returns the cleanup function.
 */
export function registerNotificationTapHandler(open: (path: string) => void): () => void {
  const handled = new Set<string>();
  const handle = (response: Notifications.NotificationResponse | null | undefined) => {
    const url = urlFrom(response);
    if (!url || !response) return;
    const id = `${response.notification.request.identifier}:${response.notification.date}`;
    if (handled.has(id)) return;
    handled.add(id);
    try {
      open(url);
    } catch (error) {
      devLog("open handler failed", error);
    }
  };

  let subscription: { remove: () => void } | null = null;
  try {
    subscription = Notifications.addNotificationResponseReceivedListener(handle);
    handle(Notifications.getLastNotificationResponse());
  } catch (error) {
    devLog("could not register the tap handler", error);
  }

  return () => {
    try {
      subscription?.remove();
    } catch {
      // already removed
    }
  };
}
