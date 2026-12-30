"use client";

import { useEffect } from "react";
import { getAppInfo, onPushToken } from "./appBridge";

/** Registers the device push token on the server when running inside the app. Renders nothing. */
export function AppPushBridge({ bookingToken }: { bookingToken?: string }) {
  useEffect(() => {
    // Dedupe per mounted instance (not per module): after logout and a new login the shell
    // remounts, so the subscription is registered again, even for a different owner.
    const registered = new Set<string>();
    return onPushToken((pushToken) => {
      const platform = getAppInfo()?.platform;
      if (!platform) return;
      const key = `${pushToken}|${bookingToken ?? ""}`;
      if (registered.has(key)) return;
      registered.add(key);
      fetch("/api/push/subscriptions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pushToken, platform, ...(bookingToken ? { bookingToken } : {}) }),
        credentials: "same-origin",
      })
        .then((response) => {
          if (!response.ok) registered.delete(key);
        })
        .catch(() => registered.delete(key));
    });
  }, [bookingToken]);

  return null;
}
