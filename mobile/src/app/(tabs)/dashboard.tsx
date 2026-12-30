import { useLocalSearchParams } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";

import { resolveRequestedPath } from "@/lib/pathRequests";
import { SiteWebView } from "@/components/SiteWebView";
import { colors } from "@/components/theme";

/** Painel: the owner dashboard (cookie session lives inside the WebView). */
export default function DashboardScreen() {
  const { path, requestId } = useLocalSearchParams<{ path?: string; requestId?: string }>();
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }} edges={["top"]}>
      <SiteWebView initialPath="/dashboard" requestedPath={resolveRequestedPath({ path, requestId })} requestKey={requestId ?? path} />
    </SafeAreaView>
  );
}
