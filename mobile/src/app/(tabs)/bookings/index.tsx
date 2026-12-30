import { router } from "expo-router";
import { useCallback } from "react";
import { Alert, FlatList, Linking, Pressable, StyleSheet, Text, View } from "react-native";

import { useApp } from "@/components/AppProvider";
import { colors } from "@/components/theme";
import { copy } from "@/copy";
import type { SavedBooking } from "@/lib/bookingsStorage";
import { formatBookingDate } from "@/lib/formatBookingDate";
import { registerTrustedPath } from "@/lib/pathRequests";
import { bookingPath } from "@/lib/url";

/** Minhas reservas: native list saved on the device, readable offline. */
export default function BookingsScreen() {
  const { bookings, bookingsLoaded, pushPermission, removeSavedBooking } = useApp();

  const openBooking = useCallback((booking: SavedBooking) => {
    router.push({ pathname: "/bookings/view", params: { requestId: registerTrustedPath(bookingPath(booking.bookingToken)) } });
  }, []);

  const confirmRemove = useCallback(
    (booking: SavedBooking) => {
      Alert.alert(copy.bookings.removeTitle, copy.bookings.removeBody, [
        { text: copy.bookings.removeCancel, style: "cancel" },
        {
          text: copy.bookings.removeConfirm,
          style: "destructive",
          onPress: () => removeSavedBooking(booking.bookingToken),
        },
      ]);
    },
    [removeSavedBooking],
  );

  const notificationsOff = pushPermission?.status === "denied" && bookings.length > 0;

  if (!bookingsLoaded) return <View style={styles.screen} />;

  return (
    <FlatList
      style={styles.screen}
      contentContainerStyle={bookings.length === 0 ? styles.emptyContainer : styles.listContent}
      data={bookings}
      keyExtractor={(item) => item.bookingToken}
      ListHeaderComponent={notificationsOff ? <NotificationsOffNotice /> : undefined}
      ListEmptyComponent={<EmptyState />}
      renderItem={({ item }) => (
        <BookingRow booking={item} onPress={openBooking} onLongPress={confirmRemove} />
      )}
    />
  );
}

function BookingRow({
  booking,
  onPress,
  onLongPress,
}: {
  booking: SavedBooking;
  onPress: (booking: SavedBooking) => void;
  onLongPress: (booking: SavedBooking) => void;
}) {
  const isPast = Date.parse(booking.startsAt) < Date.now();
  const isCancelled = booking.status === "CANCELLED";
  const statusLabel = booking.status ? copy.status[booking.status] : isPast ? copy.bookings.past : null;
  const date = formatBookingDate(booking.startsAt, booking.timezone);

  return (
    <Pressable
      onPress={() => onPress(booking)}
      onLongPress={() => onLongPress(booking)}
      accessibilityRole="button"
      accessibilityHint={copy.bookings.openHint}
      style={({ pressed }) => [styles.row, pressed && styles.rowPressed, (isPast || isCancelled) && styles.rowMuted]}
    >
      <Text style={styles.rowTitle} numberOfLines={2}>
        {booking.carWashName}
      </Text>
      <Text style={[styles.rowDate, isCancelled && styles.strike]}>{date}</Text>
      {statusLabel && (
        <Text style={[styles.rowStatus, isCancelled && styles.rowStatusCancelled]}>{statusLabel}</Text>
      )}
    </Pressable>
  );
}

function EmptyState() {
  return (
    <View style={styles.empty}>
      <Text style={styles.emptyTitle}>{copy.bookings.emptyTitle}</Text>
      <Text style={styles.emptyBody}>{copy.bookings.emptyBody}</Text>
      <Pressable
        onPress={() => router.navigate("/")}
        accessibilityRole="button"
        style={({ pressed }) => [styles.button, pressed && styles.buttonPressed]}
      >
        <Text style={styles.buttonText}>{copy.bookings.emptyAction}</Text>
      </Pressable>
    </View>
  );
}

function NotificationsOffNotice() {
  return (
    <View style={styles.notice}>
      <Text style={styles.noticeTitle}>{copy.bookings.notificationsOffTitle}</Text>
      <Text style={styles.noticeBody}>{copy.bookings.notificationsOffBody}</Text>
      <Pressable onPress={() => void Linking.openSettings()} accessibilityRole="button" hitSlop={8}>
        <Text style={styles.noticeAction}>{copy.bookings.notificationsOffAction}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.surface },
  listContent: { padding: 16, gap: 12 },
  emptyContainer: { flexGrow: 1 },
  row: {
    padding: 16,
    borderRadius: 12,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
    minHeight: 56,
  },
  rowPressed: { backgroundColor: colors.brandSoft },
  rowMuted: { opacity: 0.7 },
  rowTitle: { fontSize: 17, fontWeight: "600", color: colors.text },
  rowDate: { marginTop: 4, fontSize: 15, color: colors.text },
  strike: { textDecorationLine: "line-through" },
  rowStatus: { marginTop: 6, fontSize: 14, fontWeight: "600", color: colors.brand },
  rowStatusCancelled: { color: colors.danger },
  empty: { flex: 1, alignItems: "center", justifyContent: "center", padding: 24 },
  emptyTitle: { fontSize: 20, fontWeight: "700", color: colors.text, textAlign: "center" },
  emptyBody: {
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
  notice: {
    padding: 16,
    borderRadius: 12,
    backgroundColor: colors.brandSoft,
    marginBottom: 4,
  },
  noticeTitle: { fontSize: 15, fontWeight: "600", color: colors.text },
  noticeBody: { marginTop: 4, fontSize: 14, color: colors.textMuted },
  noticeAction: { marginTop: 8, fontSize: 15, fontWeight: "600", color: colors.brand },
});
