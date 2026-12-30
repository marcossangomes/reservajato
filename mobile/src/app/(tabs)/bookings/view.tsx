import { useLocalSearchParams } from "expo-router";
import { StyleSheet, Text, View } from "react-native";

import { SiteWebView } from "@/components/SiteWebView";
import { colors } from "@/components/theme";
import { copy } from "@/copy";
import { resolveRequestedPath } from "@/lib/pathRequests";
import { tabForPath } from "@/lib/url";

/** One booking page (`/reserva/<token>`) inside the Minhas reservas tab. */
export default function BookingViewScreen() {
  const params = useLocalSearchParams<{ path?: string; requestId?: string }>();
  // Only trusted in-app requests may open a booking page; a deep link `path` never does.
  const path = params.requestId ? resolveRequestedPath({ requestId: params.requestId }) : undefined;

  if (!path || tabForPath(path) !== "bookings") {
    return (
      <View style={styles.invalid}>
        <Text style={styles.invalidText}>{copy.bookings.invalidLink}</Text>
      </View>
    );
  }

  return <SiteWebView initialPath={path} requestedPath={path} requestKey={params.requestId} />;
}

const styles = StyleSheet.create({
  invalid: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
    backgroundColor: colors.background,
  },
  invalidText: { fontSize: 16, color: colors.textMuted, textAlign: "center" },
});
