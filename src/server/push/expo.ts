import { randomUUID } from "node:crypto";
import type { PushMessage } from "./messages";

/**
 * Expo Push Service client (FCM/APNs behind Expo). Never throws to callers: every failure becomes
 * `ok: false` with a short `error`. Logs never contain full push tokens.
 *
 * Provider selection (`PUSH_PROVIDER`): "expo" sends for real, "log" only logs. When unset, the
 * default is "expo" in production and "log" everywhere else (dev, test), mirroring WHATSAPP_PROVIDER.
 */

export type PushPlatform = "IOS" | "ANDROID";

export type PushSendResult = {
  token: string;
  ok: boolean;
  deviceNotRegistered: boolean;
  /** Expo ticket id; keep it to read the receipt later with `checkPushReceipts`. */
  ticketId?: string;
  error?: string;
};

export type PushReceiptsResult = {
  /** Ticket ids whose receipt says DeviceNotRegistered: deactivate the token that produced them. */
  deviceNotRegistered: string[];
  /** Other delivery errors (e.g. MessageTooBig, InvalidCredentials, MessageRateExceeded). */
  failed: { ticketId: string; error: string }[];
  /** Ids without a receipt yet (Expo keeps receipts ~24h; ask again later) or not checked due to a request error. */
  pending: string[];
  /** Set when a request to Expo failed; the affected ids are listed in `pending`. */
  error?: string;
};

export const EXPO_PUSH_SEND_URL = "https://exp.host/--/api/v2/push/send";
export const EXPO_PUSH_RECEIPTS_URL = "https://exp.host/--/api/v2/push/getReceipts";
export const EXPO_PUSH_TOKEN_PATTERN = /^Expo(nent)?PushToken\[[A-Za-z0-9_-]+\]$/;
export const ANDROID_CHANNEL_ID = "bookings";

const SEND_BATCH_SIZE = 100;
const RECEIPTS_BATCH_SIZE = 1000;
const REQUEST_TIMEOUT_MS = 10_000;
const TOKEN_IN_TEXT_PATTERN = /Expo(nent)?PushToken\[[^\]]*\]/g;

export function isValidExpoPushToken(token: unknown): token is string {
  return typeof token === "string" && token.length <= 200 && EXPO_PUSH_TOKEN_PATTERN.test(token);
}

/** "ExponentPushToken[abc...wxyz]" -> "ExponentPushToken[***wxyz]". */
export function maskPushToken(token: string): string {
  const match = /^(Expo(?:nent)?PushToken)\[([^\]]*)\]$/.exec(token);
  if (!match) return "***";
  return `${match[1]}[***${match[2].slice(-4)}]`;
}

function scrub(text: string, maxLength = 120): string {
  return text.replace(TOKEN_IN_TEXT_PATTERN, "<token>").replace(/\s+/g, " ").trim().slice(0, maxLength);
}

type ProviderName = "expo" | "log";

function providerName(): ProviderName {
  const raw = process.env.PUSH_PROVIDER?.trim().toLowerCase();
  if (raw === "expo" || raw === "log") return raw;
  return process.env.NODE_ENV === "production" ? "expo" : "log";
}

function requestHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: "application/json",
    "Accept-Encoding": "gzip, deflate",
    "Content-Type": "application/json",
  };
  const accessToken = process.env.EXPO_ACCESS_TOKEN?.trim();
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
  return headers;
}

function chunk<T>(items: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) chunks.push(items.slice(i, i + size));
  return chunks;
}

type ExpoTicket =
  | { status: "ok"; id: string }
  | { status: "error"; message?: string; details?: { error?: string } };

type ExpoReceipt = { status: "ok" } | { status: "error"; message?: string; details?: { error?: string } };

/** POSTs JSON to Expo. Returns the parsed body or a short error string (never throws). */
async function postJson(url: string, payload: unknown): Promise<{ body: unknown } | { error: string }> {
  let response: Response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers: requestHeaders(),
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch (error) {
    const name = error instanceof Error ? error.name : "";
    return { error: name === "TimeoutError" || name === "AbortError" ? "expo request timed out" : "expo request failed" };
  }
  const body = (await response.json().catch(() => null)) as { errors?: { code?: string; message?: string }[] } | null;
  if (!response.ok) {
    const first = body?.errors?.[0];
    const detail = first ? scrub(`${first.code ?? ""} ${first.message ?? ""}`, 80) : "";
    return { error: `expo http ${response.status} ${detail}`.trim() };
  }
  if (!body) return { error: "expo response is not json" };
  return { body };
}

function ticketToResult(token: string, ticket: ExpoTicket | undefined): PushSendResult {
  if (!ticket || typeof ticket !== "object") {
    return { token, ok: false, deviceNotRegistered: false, error: "missing expo ticket" };
  }
  if (ticket.status === "ok" && typeof ticket.id === "string") {
    return { token, ok: true, deviceNotRegistered: false, ticketId: ticket.id };
  }
  const code = ticket.status === "error" ? ticket.details?.error : undefined;
  const message = ticket.status === "error" ? ticket.message : undefined;
  return {
    token,
    ok: false,
    deviceNotRegistered: code === "DeviceNotRegistered",
    error: scrub(code ?? message ?? "expo ticket error", 80),
  };
}

async function sendBatchViaExpo(tokens: string[], message: PushMessage): Promise<PushSendResult[]> {
  const payload = tokens.map((to) => ({
    to,
    title: message.title,
    body: message.body,
    data: message.data,
    sound: "default",
    channelId: ANDROID_CHANNEL_ID,
    priority: "high",
  }));
  const response = await postJson(EXPO_PUSH_SEND_URL, payload);
  if ("error" in response) {
    console.warn(`[push] expo send failed: kind=${message.data.kind} tokens=${tokens.length} error=${response.error}`);
    return tokens.map((token) => ({ token, ok: false, deviceNotRegistered: false, error: response.error }));
  }
  const tickets = (response.body as { data?: unknown }).data;
  const list: (ExpoTicket | undefined)[] = Array.isArray(tickets) ? tickets : [];
  const results = tokens.map((token, index) => ticketToResult(token, list[index]));
  for (const result of results) {
    if (!result.ok) {
      console.warn(`[push] expo ticket error: kind=${message.data.kind} token=${maskPushToken(result.token)} error=${result.error}`);
    }
  }
  const okCount = results.filter((result) => result.ok).length;
  console.info(`[push] expo batch sent: kind=${message.data.kind} ok=${okCount} failed=${results.length - okCount}`);
  return results;
}

function sendBatchViaLog(tokens: string[], message: PushMessage): PushSendResult[] {
  console.info(
    `[push] log provider: kind=${message.data.kind} tokens=${tokens.map(maskPushToken).join(",")}`,
  );
  return tokens.map((token) => ({ token, ok: true, deviceNotRegistered: false, ticketId: `log-${randomUUID()}` }));
}

export const PUSH_NOT_CONFIGURED_ERROR = "push not configured";
let warnedMissingAccessToken = false;

/** In production the expo provider must have EXPO_ACCESS_TOKEN; without it nothing is sent. */
function isMissingProductionAccessToken(): boolean {
  return process.env.NODE_ENV === "production" && !process.env.EXPO_ACCESS_TOKEN?.trim();
}

/**
 * Sends one message to many Expo push tokens, in batches of up to 100. Returns one result per input
 * token, in the same order. Invalid tokens are not sent (ok: false). Duplicate tokens are sent once.
 * HTTP/network errors mark the whole batch as ok: false; this function never throws.
 */
export async function sendPush(tokens: string[], message: PushMessage): Promise<PushSendResult[]> {
  const unique = [...new Set(tokens.filter(isValidExpoPushToken))];
  const byToken = new Map<string, PushSendResult>();

  if (unique.length > 0) {
    const provider = providerName();
    if (provider === "expo" && isMissingProductionAccessToken()) {
      if (!warnedMissingAccessToken) {
        warnedMissingAccessToken = true;
        console.warn("[push] EXPO_ACCESS_TOKEN is not set in production: push sending is disabled");
      }
      return tokens.map((token) => ({
        token: typeof token === "string" ? token : "",
        ok: false,
        deviceNotRegistered: false,
        error: isValidExpoPushToken(token) ? PUSH_NOT_CONFIGURED_ERROR : "invalid push token",
      }));
    }
    for (const batch of chunk(unique, SEND_BATCH_SIZE)) {
      const results = provider === "expo" ? await sendBatchViaExpo(batch, message) : sendBatchViaLog(batch, message);
      for (const result of results) byToken.set(result.token, result);
    }
  }

  return tokens.map(
    (token) =>
      byToken.get(token) ?? {
        token: typeof token === "string" ? token : "",
        ok: false,
        deviceNotRegistered: false,
        error: "invalid push token",
      },
  );
}

/**
 * Reads Expo push receipts for ticket ids returned by `sendPush` (call ~15 min after sending; receipts
 * live ~24h). Never throws. Ids starting with "log-" (log provider) are ignored.
 */
export async function checkPushReceipts(ticketIds: string[]): Promise<PushReceiptsResult> {
  const result: PushReceiptsResult = { deviceNotRegistered: [], failed: [], pending: [] };
  const ids = [...new Set(ticketIds.filter((id) => typeof id === "string" && id.length > 0 && !id.startsWith("log-")))];
  if (ids.length === 0 || providerName() === "log") return result;

  for (const batch of chunk(ids, RECEIPTS_BATCH_SIZE)) {
    const response = await postJson(EXPO_PUSH_RECEIPTS_URL, { ids: batch });
    if ("error" in response) {
      console.warn(`[push] expo receipts failed: ids=${batch.length} error=${response.error}`);
      result.error = response.error;
      result.pending.push(...batch);
      continue;
    }
    const receipts = ((response.body as { data?: unknown }).data ?? {}) as Record<string, ExpoReceipt | undefined>;
    for (const id of batch) {
      const receipt = receipts[id];
      if (!receipt || typeof receipt !== "object") {
        result.pending.push(id);
      } else if (receipt.status === "error") {
        const code = receipt.details?.error;
        if (code === "DeviceNotRegistered") result.deviceNotRegistered.push(id);
        else result.failed.push({ ticketId: id, error: scrub(code ?? receipt.message ?? "expo receipt error", 80) });
      }
    }
  }
  if (result.deviceNotRegistered.length > 0 || result.failed.length > 0) {
    console.info(
      `[push] expo receipts: deviceNotRegistered=${result.deviceNotRegistered.length} failed=${result.failed.length} pending=${result.pending.length}`,
    );
  }
  return result;
}
