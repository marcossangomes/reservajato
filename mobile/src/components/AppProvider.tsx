import { router, useRootNavigationState } from "expo-router";
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Alert, AppState } from "react-native";

import { copy } from "@/copy";
import { type BridgeMessage, isValidPushToken, parseBridgeMessage } from "@/lib/bridgeMessages";
import {
  loadBookings,
  removeBooking,
  type SavedBooking,
  saveBookings,
  upsertBooking,
} from "@/lib/bookingsStorage";
import { registerTrustedPath } from "@/lib/pathRequests";
import { isPathAllowedFrom, isSiteUrl, type PathSource, tabForPath } from "@/lib/url";
import { pushModule, type PushPermissionReason, type PushPermissionState } from "@/pushBridge";

/** Called with a new push token; the WebView injects the `reservajato:push-token` event. */
type PushTokenListener = (pushToken: string) => void;

interface AppContextValue {
  pushToken: string | null;
  pushPermission: PushPermissionState | null;
  bookings: SavedBooking[];
  bookingsLoaded: boolean;
  /** Handles a `postMessage` from a WebView; `sourceUrl` is the page that sent it. */
  handleBridgeMessage: (raw: string, sourceUrl: string) => void;
  /** Subscribes an open WebView to push token updates. Returns the unsubscribe function. */
  subscribePushToken: (listener: PushTokenListener) => () => void;
  /**
   * Opens a relative site path in the right tab. `source` says who asked: `notification` and
   * `bookings` are trusted (our server / the device list); `deeplink` is external, so only plain
   * navigation pages are allowed and `/reserva/*` is ignored. Unsafe paths are ignored.
   */
  openSitePath: (path: string, source: PathSource) => void;
  removeSavedBooking: (bookingToken: string) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export function useApp(): AppContextValue {
  const value = useContext(AppContext);
  if (!value) throw new Error("useApp must be used inside <AppProvider>");
  return value;
}

/** Shows the pt-BR explanation before the system prompt. Resolves true on "Ativar avisos". */
function confirmPushPrompt(reason: PushPermissionReason): Promise<boolean> {
  const text = copy.pushPrompt[reason];
  return new Promise((resolve) => {
    Alert.alert(
      text.title,
      text.body,
      [
        { text: copy.pushPrompt.decline, style: "cancel", onPress: () => resolve(false) },
        { text: copy.pushPrompt.accept, onPress: () => resolve(true) },
      ],
      { cancelable: true, onDismiss: () => resolve(false) },
    );
  });
}

function navigateToSitePath(path: string): void {
  const params = { requestId: registerTrustedPath(path) };
  switch (tabForPath(path)) {
    case "dashboard":
      router.navigate({ pathname: "/dashboard", params });
      return;
    case "bookings":
      router.navigate({ pathname: "/bookings/view", params });
      return;
    default:
      router.navigate({ pathname: "/", params });
  }
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [pushToken, setPushToken] = useState<string | null>(null);
  const [pushPermission, setPushPermission] = useState<PushPermissionState | null>(null);
  const [bookings, setBookings] = useState<SavedBooking[]>([]);
  const [bookingsLoaded, setBookingsLoaded] = useState(false);

  const pushTokenRef = useRef<string | null>(null);
  const listenersRef = useRef(new Set<PushTokenListener>());
  /** "Agora não" or a system answer: do not ask again in this session (US21.7). */
  const askedThisSessionRef = useRef(false);
  const pendingPathRef = useRef<string | null>(null);

  const acceptPushToken = useCallback((token: string | null) => {
    if (!isValidPushToken(token) || token === pushTokenRef.current) return;
    pushTokenRef.current = token;
    setPushToken(token);
    listenersRef.current.forEach((listener) => listener(token));
  }, []);

  const refreshPush = useCallback(async () => {
    try {
      const permission = await pushModule.getPushPermission();
      setPushPermission(permission);
      if (permission.status === "granted") acceptPushToken(await pushModule.getPushToken());
    } catch {
      // Push is best effort; the app keeps working without it.
    }
  }, [acceptPushToken]);

  const askPushPermission = useCallback(
    async (reason: PushPermissionReason) => {
      try {
        if (askedThisSessionRef.current) return;
        const permission = await pushModule.getPushPermission();
        setPushPermission(permission);
        if (permission.status === "granted") {
          acceptPushToken(await pushModule.getPushToken());
          return;
        }
        if (!permission.canAskAgain || askedThisSessionRef.current) return;
        askedThisSessionRef.current = true;
        if (!(await confirmPushPrompt(reason))) return;
        acceptPushToken(await pushModule.requestPushPermission(reason));
        setPushPermission(await pushModule.getPushPermission());
      } catch {
        // Never block the booking confirmation or the dashboard.
      }
    },
    [acceptPushToken],
  );

  // Startup: push presentation, current token (no prompt) and saved bookings.
  useEffect(() => {
    try {
      pushModule.configureForegroundHandling();
    } catch {
      // Best effort.
    }
    void refreshPush();
    void loadBookings().then((loaded) => {
      // Keep anything saved by a bridge message that arrived before the load finished.
      setBookings((early) => early.reduce((acc, b) => upsertBooking(acc, b, b.status), loaded));
      setBookingsLoaded(true);
    });
  }, [refreshPush]);

  // Back from Settings: the user may have turned notifications on.
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") void refreshPush();
    });
    return () => subscription.remove();
  }, [refreshPush]);

  useEffect(() => {
    if (bookingsLoaded) void saveBookings(bookings);
  }, [bookings, bookingsLoaded]);

  const onMessage = useCallback(
    (message: BridgeMessage) => {
      switch (message.type) {
        case "booking-created": {
          const { type: _type, ...summary } = message;
          setBookings((prev) => upsertBooking(prev, summary, null));
          void askPushPermission("booking");
          return;
        }
        case "booking-viewed": {
          const { type: _type, status, ...summary } = message;
          // Contract: only updates a booking already saved on this device.
          setBookings((prev) =>
            prev.some((b) => b.bookingToken === summary.bookingToken)
              ? upsertBooking(prev, summary, status)
              : prev,
          );
          return;
        }
        case "owner-signed-in":
          void askPushPermission("owner");
          return;
        case "owner-signed-out":
          // The site already removed the subscription on the server.
          return;
      }
    },
    [askPushPermission],
  );

  const handleBridgeMessage = useCallback(
    (raw: string, sourceUrl: string) => {
      if (!isSiteUrl(sourceUrl)) return;
      const message = parseBridgeMessage(raw);
      if (message) onMessage(message);
    },
    [onMessage],
  );

  const subscribePushToken = useCallback((listener: PushTokenListener) => {
    listenersRef.current.add(listener);
    return () => {
      listenersRef.current.delete(listener);
    };
  }, []);

  // Notification taps can arrive before the navigator is ready (cold start): queue them.
  const navigationReady = Boolean(useRootNavigationState()?.key);
  const navigationReadyRef = useRef(navigationReady);
  navigationReadyRef.current = navigationReady;

  const openSitePath = useCallback((path: string, source: PathSource) => {
    if (!isPathAllowedFrom(source, path)) return;
    if (!navigationReadyRef.current) {
      pendingPathRef.current = path;
      return;
    }
    navigateToSitePath(path);
  }, []);

  useEffect(() => {
    if (!navigationReady || !pendingPathRef.current) return;
    const path = pendingPathRef.current;
    pendingPathRef.current = null;
    navigateToSitePath(path);
  }, [navigationReady]);

  useEffect(() => {
    try {
      return pushModule.registerNotificationTapHandler((path) => openSitePath(path, "notification"));
    } catch {
      return undefined;
    }
  }, [openSitePath]);

  const removeSavedBooking = useCallback((bookingToken: string) => {
    setBookings((prev) => removeBooking(prev, bookingToken));
  }, []);

  const value = useMemo<AppContextValue>(
    () => ({
      pushToken,
      pushPermission,
      bookings,
      bookingsLoaded,
      handleBridgeMessage,
      subscribePushToken,
      openSitePath,
      removeSavedBooking,
    }),
    [
      pushToken,
      pushPermission,
      bookings,
      bookingsLoaded,
      handleBridgeMessage,
      subscribePushToken,
      openSitePath,
      removeSavedBooking,
    ],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}
