"use client";

import { useEffect } from "react";
import { postToApp, type AppMessage } from "./appBridge";

/** Sends one message to the app when mounted (again only if the message content changes). Renders nothing. */
export function AppMessageOnMount({ message }: { message: AppMessage }) {
  const serialized = JSON.stringify(message);
  useEffect(() => {
    postToApp(JSON.parse(serialized) as AppMessage);
  }, [serialized]);
  return null;
}
