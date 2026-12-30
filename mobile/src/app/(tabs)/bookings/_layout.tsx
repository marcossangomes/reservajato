import { Stack } from "expo-router";

import { copy } from "@/copy";

export const unstable_settings = {
  // A notification tap opens `view` directly; the list stays underneath for "back".
  anchor: "index",
};

export default function BookingsLayout() {
  return (
    <Stack screenOptions={{ headerBackButtonDisplayMode: "minimal" }}>
      <Stack.Screen name="index" options={{ title: copy.tabs.bookings }} />
      <Stack.Screen name="view" options={{ title: copy.headers.booking }} />
    </Stack>
  );
}
