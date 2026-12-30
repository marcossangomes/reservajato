import { useLocalSearchParams } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";

import { resolveRequestedPath } from "@/lib/pathRequests";
import { SiteWebView } from "@/components/SiteWebView";
import { colors } from "@/components/theme";

/** Buscar: the public site (search, /l/<slug>, 4-step booking). */
export default function SearchScreen() {
  const { path, requestId } = useLocalSearchParams<{ path?: string; requestId?: string }>();
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }} edges={["top"]}>
      <SiteWebView initialPath="/" requestedPath={resolveRequestedPath({ path, requestId })} requestKey={requestId ?? path} />
    </SafeAreaView>
  );
}
