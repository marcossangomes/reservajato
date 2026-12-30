import { Tabs } from "expo-router";
import { SymbolView } from "expo-symbols";

import { colors } from "@/components/theme";
import { copy } from "@/copy";

export default function TabLayout() {
  return (
    <Tabs
      // Android back on a tab without WebView history goes to Buscar, then leaves the app.
      backBehavior="firstRoute"
      screenOptions={{
        tabBarActiveTintColor: colors.brand,
        tabBarInactiveTintColor: colors.textMuted,
        headerShown: false,
        // WebViews stay mounted: switching tabs never reloads the page.
        lazy: true,
        freezeOnBlur: false,
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: copy.tabs.search,
          tabBarIcon: ({ color }) => (
            <SymbolView name={{ ios: "magnifyingglass", android: "search" }} tintColor={color} size={26} />
          ),
        }}
      />
      <Tabs.Screen
        name="bookings"
        options={{
          title: copy.tabs.bookings,
          tabBarIcon: ({ color }) => (
            <SymbolView name={{ ios: "calendar", android: "event" }} tintColor={color} size={26} />
          ),
        }}
      />
      <Tabs.Screen
        name="dashboard"
        options={{
          title: copy.tabs.dashboard,
          tabBarIcon: ({ color }) => (
            <SymbolView
              name={{ ios: "square.grid.2x2", android: "dashboard" }}
              tintColor={color}
              size={26}
            />
          ),
        }}
      />
    </Tabs>
  );
}
