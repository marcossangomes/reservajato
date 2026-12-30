import { Pressable, StyleSheet, Text, View } from "react-native";

import { copy } from "@/copy";

import { colors } from "./theme";

/** Native "Sem conexão" screen shown instead of the WebView error page. */
export function OfflineScreen({ onRetry }: { onRetry: () => void }) {
  return (
    <View style={styles.container} accessibilityRole="alert">
      <Text style={styles.title}>{copy.offline.title}</Text>
      <Text style={styles.body}>{copy.offline.body}</Text>
      <Pressable
        onPress={onRetry}
        accessibilityRole="button"
        style={({ pressed }) => [styles.button, pressed && styles.buttonPressed]}
      >
        <Text style={styles.buttonText}>{copy.offline.retry}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
    backgroundColor: colors.background,
  },
  title: { fontSize: 22, fontWeight: "700", color: colors.text, textAlign: "center" },
  body: {
    marginTop: 8,
    fontSize: 16,
    lineHeight: 22,
    color: colors.textMuted,
    textAlign: "center",
    maxWidth: 320,
  },
  button: {
    marginTop: 24,
    minHeight: 48,
    paddingHorizontal: 24,
    borderRadius: 12,
    backgroundColor: colors.brand,
    alignItems: "center",
    justifyContent: "center",
  },
  buttonPressed: { backgroundColor: colors.brandDark },
  buttonText: { color: "#ffffff", fontSize: 16, fontWeight: "600" },
});
