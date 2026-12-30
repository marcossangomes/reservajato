import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BackHandler, Linking, Platform, StyleSheet, View } from "react-native";
import { WebView } from "react-native-webview";
import type {
  ShouldStartLoadRequest,
  WebViewErrorEvent,
  WebViewMessageEvent,
  WebViewNavigation,
  WebViewOpenWindowEvent,
  WebViewProgressEvent,
} from "react-native-webview/lib/WebViewTypes";

import { APP_PLATFORM, APP_VERSION, USER_AGENT_SUFFIX } from "@/lib/env";
import { isSafeSitePath, isSiteUrl, SITE_ORIGIN_LIST, toSiteUrl } from "@/lib/url";

import { useApp } from "./AppProvider";
import { OfflineScreen } from "./OfflineScreen";
import { colors } from "./theme";

interface SiteWebViewProps {
  /** Site path loaded first, e.g. "/" or "/dashboard". */
  initialPath: string;
  /** Path requested from outside (notification tap); applied whenever `requestKey` changes. */
  requestedPath?: string;
  requestKey?: string;
  /** Android back when the WebView has no history. Return true when handled. */
  onBackAtStart?: () => boolean;
}

/**
 * The package types default the extra props to `undefined`, and `WebViewProps & undefined` is
 * `never` on TypeScript 6; `object` keeps the real props.
 */
type SiteWebViewInstance = WebView<object>;

/** Schemes the system may open (WhatsApp, maps, phone, e-mail, external sites). */
const EXTERNAL_SCHEME = /^(https?|tel|mailto|sms|whatsapp|geo|maps|comgooglemaps|waze):/i;

/** iOS reports cancelled navigations (ours included) as errors; they are not "offline". */
const IGNORED_IOS_ERROR_CODES = new Set([-999, 102]);

function openExternal(url: string): void {
  if (!EXTERNAL_SCHEME.test(url)) return;
  Linking.openURL(url).catch(() => {
    // No app can handle it; nothing else to do.
  });
}

/** `window.ReservajatoApp`, injected before the page scripts run. */
function buildAppInfoScript(pushToken: string | null): string {
  const info = { platform: APP_PLATFORM, appVersion: APP_VERSION, pushToken };
  // The token only goes to a page whose origin is the site; any other page gets no bridge at all.
  return (
    `(function(){try{if(${JSON.stringify(SITE_ORIGIN_LIST)}.indexOf(window.location.origin)<0)return;` +
    `window.ReservajatoApp=${JSON.stringify(info)};}catch(e){}})();true;`
  );
}

/** Tells an already loaded page that the push token arrived. */
function buildPushTokenScript(pushToken: string): string {
  const token = JSON.stringify(pushToken);
  return (
    `(function(){try{if(${JSON.stringify(SITE_ORIGIN_LIST)}.indexOf(window.location.origin)<0)return;` +
    `if(window.ReservajatoApp){window.ReservajatoApp.pushToken=${token};}` +
    `window.dispatchEvent(new CustomEvent("reservajato:push-token",{detail:{pushToken:${token}}}));` +
    "}catch(e){}})();true;"
  );
}

/**
 * The site inside a WebView: injects the app bridge, keeps external links out of the app,
 * shows the native "Sem conexão" screen and handles the Android back button.
 */
export function SiteWebView({ initialPath, requestedPath, requestKey, onBackAtStart }: SiteWebViewProps) {
  const { pushToken, handleBridgeMessage, subscribePushToken } = useApp();
  const webViewRef = useRef<SiteWebViewInstance>(null);
  const currentUrlRef = useRef<string | null>(null);
  /** Last URL the main frame reported, whatever the origin (the token needs the real current page). */
  const lastUrlRef = useRef<string | null>(null);
  const canGoBackRef = useRef(false);

  const [target, setTarget] = useState(() => ({
    uri: toSiteUrl(isSafeSitePath(requestedPath) ? requestedPath : initialPath),
    key: 0,
  }));
  const [failed, setFailed] = useState(false);
  const [progress, setProgress] = useState(0);

  const loadUrl = useCallback((uri: string) => {
    currentUrlRef.current = null;
    lastUrlRef.current = null;
    canGoBackRef.current = false;
    setFailed(false);
    setProgress(0);
    setTarget((prev) => ({ uri, key: prev.key + 1 }));
  }, []);

  // A notification tap asked for another page of this tab (the first request is the initial URL).
  const appliedRequestKeyRef = useRef(requestKey);
  useEffect(() => {
    if (!requestKey || requestKey === appliedRequestKeyRef.current) return;
    appliedRequestKeyRef.current = requestKey;
    if (isSafeSitePath(requestedPath)) loadUrl(toSiteUrl(requestedPath));
  }, [requestKey, requestedPath, loadUrl]);

  // Push token arrived after the page loaded: fire `reservajato:push-token` in the page.
  useEffect(
    () =>
      subscribePushToken((token) => {
        const url = lastUrlRef.current;
        if (url && isSiteUrl(url)) webViewRef.current?.injectJavaScript(buildPushTokenScript(token));
      }),
    [subscribePushToken],
  );

  useFocusEffect(
    useCallback(() => {
      if (Platform.OS !== "android") return undefined;
      const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
        if (!failed && canGoBackRef.current && webViewRef.current) {
          webViewRef.current.goBack();
          return true;
        }
        return onBackAtStart?.() ?? false;
      });
      return () => subscription.remove();
    }, [failed, onBackAtStart]),
  );

  const injectedScript = useMemo(() => buildAppInfoScript(pushToken), [pushToken]);

  const onShouldStartLoadWithRequest = useCallback((request: ShouldStartLoadRequest) => {
    if (request.isTopFrame === false) return true;
    if (isSiteUrl(request.url) || request.url.startsWith("about:")) return true;
    openExternal(request.url);
    return false;
  }, []);

  const onOpenWindow = useCallback((event: WebViewOpenWindowEvent) => {
    const url = event.nativeEvent.targetUrl;
    if (isSiteUrl(url)) {
      webViewRef.current?.injectJavaScript(`window.location.assign(${JSON.stringify(url)});true;`);
    } else {
      openExternal(url);
    }
  }, []);

  const onNavigationStateChange = useCallback((state: WebViewNavigation) => {
    canGoBackRef.current = state.canGoBack;
    lastUrlRef.current = state.url;
    if (isSiteUrl(state.url)) currentUrlRef.current = state.url;
  }, []);

  const onMessage = useCallback(
    (event: WebViewMessageEvent) => handleBridgeMessage(event.nativeEvent.data, event.nativeEvent.url),
    [handleBridgeMessage],
  );

  const onError = useCallback((event: WebViewErrorEvent) => {
    const { code, domain } = event.nativeEvent;
    if (Platform.OS === "ios" && domain !== undefined && IGNORED_IOS_ERROR_CODES.has(code)) return;
    setFailed(true);
  }, []);

  const onLoadProgress = useCallback(
    (event: WebViewProgressEvent) => setProgress(event.nativeEvent.progress),
    [],
  );

  const retry = useCallback(() => {
    loadUrl(currentUrlRef.current ?? target.uri);
  }, [loadUrl, target.uri]);

  return (
    <View style={styles.container}>
      <WebView<object>
        key={target.key}
        ref={webViewRef}
        source={{ uri: target.uri }}
        style={styles.webView}
        injectedJavaScriptBeforeContentLoaded={injectedScript}
        injectedJavaScriptBeforeContentLoadedForMainFrameOnly
        applicationNameForUserAgent={USER_AGENT_SUFFIX}
        onMessage={onMessage}
        onShouldStartLoadWithRequest={onShouldStartLoadWithRequest}
        onOpenWindow={onOpenWindow}
        onNavigationStateChange={onNavigationStateChange}
        onLoadProgress={onLoadProgress}
        onError={onError}
        renderError={() => <View style={styles.blank} />}
        onContentProcessDidTerminate={() => webViewRef.current?.reload()}
        onRenderProcessGone={() => loadUrl(currentUrlRef.current ?? target.uri)}
        allowsBackForwardNavigationGestures
        pullToRefreshEnabled
        setSupportMultipleWindows
        geolocationEnabled
        webviewDebuggingEnabled={__DEV__}
      />
      {!failed && progress < 1 && (
        <View style={styles.progressTrack} pointerEvents="none">
          <View style={[styles.progressBar, { width: `${Math.max(progress, 0.1) * 100}%` }]} />
        </View>
      )}
      {failed && <OfflineScreen onRetry={retry} />}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  webView: { flex: 1, backgroundColor: colors.background },
  blank: { flex: 1, backgroundColor: colors.background },
  progressTrack: { position: "absolute", top: 0, left: 0, right: 0, height: 3 },
  progressBar: { height: 3, backgroundColor: colors.brand },
});
