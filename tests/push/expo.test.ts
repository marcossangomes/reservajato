/**
 * US21.17 Expo push client (src/server/push/expo.ts): batches of 100, per-token results,
 * DeviceNotRegistered, masked logs, production lock without EXPO_ACCESS_TOKEN, receipts.
 * fetch is always stubbed: nothing leaves the machine.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  ANDROID_CHANNEL_ID,
  checkPushReceipts,
  maskPushToken,
  PUSH_NOT_CONFIGURED_ERROR,
  sendPush,
  type PushMessage,
} from "@/server/push";

const MESSAGE: PushMessage = {
  title: "Reserva confirmada",
  body: "Maria, sua reserva no Lava-jato está confirmada.",
  data: { url: "/reserva/abc.def", kind: "BOOKING_CONFIRMED" },
};

function token(index: number): string {
  return `ExponentPushToken[qaDevice${String(index).padStart(4, "0")}xyz]`;
}

interface ExpoCall {
  url: string;
  headers: Record<string, string>;
  body: unknown;
}

/** Expo stand-in: `respond` gets the call and returns the JSON body (or a Response). */
function mockExpo(respond: (call: ExpoCall) => unknown | Response): ExpoCall[] {
  const calls: ExpoCall[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const call = {
        url: String(input),
        headers: Object.fromEntries(new Headers(init?.headers).entries()),
        body: JSON.parse(String(init?.body ?? "null")),
      };
      calls.push(call);
      const result = respond(call);
      return result instanceof Response ? result : new Response(JSON.stringify(result), { status: 200 });
    }),
  );
  return calls;
}

/** Answers every message of a send batch with an ok ticket. */
function okTickets(call: ExpoCall) {
  return { data: (call.body as unknown[]).map((_, index) => ({ status: "ok", id: `ticket-${index}` })) };
}

function captureLogs(): string[] {
  const lines: string[] = [];
  for (const method of ["info", "log", "warn", "error", "debug"] as const) {
    vi.spyOn(console, method).mockImplementation((...args: unknown[]) => {
      lines.push(args.map(String).join(" "));
    });
  }
  return lines;
}

describe("sendPush via Expo (PUSH_PROVIDER=expo)", () => {
  beforeEach(() => {
    vi.stubEnv("PUSH_PROVIDER", "expo");
    vi.stubEnv("EXPO_ACCESS_TOKEN", "");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("sends 250 tokens in batches of at most 100 and returns one result per token, in order", async () => {
    captureLogs();
    const calls = mockExpo(okTickets);
    const tokens = Array.from({ length: 250 }, (_, index) => token(index));
    const results = await sendPush(tokens, MESSAGE);

    expect(calls.map((call) => (call.body as unknown[]).length)).toEqual([100, 100, 50]);
    expect(calls.every((call) => call.url === "https://exp.host/--/api/v2/push/send")).toBe(true);
    expect(results.map((result) => result.token)).toEqual(tokens);
    expect(results.every((result) => result.ok && result.ticketId)).toBe(true);
  });

  it("sends title, body, data, default sound and the Android 'bookings' channel", async () => {
    captureLogs();
    const calls = mockExpo(okTickets);
    await sendPush([token(1)], MESSAGE);
    expect((calls[0].body as unknown[])[0]).toMatchObject({
      to: token(1),
      title: MESSAGE.title,
      body: MESSAGE.body,
      data: MESSAGE.data,
      sound: "default",
      channelId: ANDROID_CHANNEL_ID,
    });
    expect(ANDROID_CHANNEL_ID).toBe("bookings");
  });

  it("sends duplicates once and never sends malformed tokens", async () => {
    captureLogs();
    const calls = mockExpo(okTickets);
    const results = await sendPush([token(1), token(1), "not-a-token", "ExponentPushToken[a b]"], MESSAGE);
    expect(calls).toHaveLength(1);
    expect((calls[0].body as { to: string }[]).map((item) => item.to)).toEqual([token(1)]);
    expect(results.map((result) => result.ok)).toEqual([true, true, false, false]);
    expect(results[2].error).toBe("invalid push token");
  });

  it("marks DeviceNotRegistered tickets and logs only masked tokens", async () => {
    const logs = captureLogs();
    mockExpo(() => ({
      data: [
        { status: "ok", id: "t1" },
        { status: "error", message: `${token(2)} is not a registered push notification recipient`, details: { error: "DeviceNotRegistered" } },
      ],
    }));
    const results = await sendPush([token(1), token(2)], MESSAGE);
    expect(results[0]).toMatchObject({ ok: true, ticketId: "t1", deviceNotRegistered: false });
    expect(results[1]).toMatchObject({ ok: false, deviceNotRegistered: true });
    const allLogs = logs.join("\n");
    expect(allLogs).not.toContain(token(2));
    expect(allLogs).not.toContain("qaDevice0002");
    expect(allLogs).toContain(maskPushToken(token(2)));
  });

  it("an HTTP error marks the whole batch as failed without throwing (and without the token in the error)", async () => {
    const logs = captureLogs();
    mockExpo(() => new Response(JSON.stringify({ errors: [{ code: "INTERNAL", message: `boom ${token(1)}` }] }), { status: 500 }));
    const results = await sendPush([token(1), token(2)], MESSAGE);
    expect(results.every((result) => !result.ok && !result.deviceNotRegistered)).toBe(true);
    expect(results[0].error).toMatch(/^expo http 500/);
    expect(results[0].error).not.toContain("qaDevice");
    expect(logs.join("\n")).not.toContain("qaDevice0001");
  });

  it("a network failure becomes ok:false, never an exception", async () => {
    captureLogs();
    vi.stubGlobal("fetch", vi.fn(async () => {
      throw new TypeError("fetch failed");
    }));
    const results = await sendPush([token(1)], MESSAGE);
    expect(results[0]).toMatchObject({ ok: false, error: "expo request failed" });
  });

  it("sends the EXPO_ACCESS_TOKEN as a Bearer header when set", async () => {
    captureLogs();
    vi.stubEnv("EXPO_ACCESS_TOKEN", "qa-expo-access-token");
    const calls = mockExpo(okTickets);
    await sendPush([token(1)], MESSAGE);
    expect(calls[0].headers.authorization).toBe("Bearer qa-expo-access-token");
  });

  it("M21-02: in production without EXPO_ACCESS_TOKEN nothing is sent and every token gets 'push not configured'", async () => {
    captureLogs();
    vi.stubEnv("NODE_ENV", "production");
    const calls = mockExpo(okTickets);
    const results = await sendPush([token(1), "bad-token"], MESSAGE);
    expect(calls).toHaveLength(0);
    expect(results[0]).toMatchObject({ ok: false, deviceNotRegistered: false, error: PUSH_NOT_CONFIGURED_ERROR });
    expect(results[1]).toMatchObject({ ok: false, error: "invalid push token" });
  });

  it("in production with EXPO_ACCESS_TOKEN it sends normally", async () => {
    captureLogs();
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("EXPO_ACCESS_TOKEN", "qa-expo-access-token");
    const calls = mockExpo(okTickets);
    const results = await sendPush([token(1)], MESSAGE);
    expect(calls).toHaveLength(1);
    expect(results[0].ok).toBe(true);
  });
});

describe("sendPush with the log provider (default outside production)", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("never calls the network and logs only masked tokens", async () => {
    vi.stubEnv("PUSH_PROVIDER", "");
    const logs = captureLogs();
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const results = await sendPush([token(7)], MESSAGE);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(results[0].ok).toBe(true);
    expect(results[0].ticketId?.startsWith("log-")).toBe(true);
    expect(logs.join("\n")).not.toContain(token(7));
    expect(logs.join("\n")).toContain("ExponentPushToken[***7xyz]");
  });
});

describe("maskPushToken", () => {
  it("keeps only the last 4 characters of the token id", () => {
    expect(maskPushToken("ExponentPushToken[abcdefghijkl]")).toBe("ExponentPushToken[***ijkl]");
    expect(maskPushToken("ExpoPushToken[abcdefgh]")).toBe("ExpoPushToken[***efgh]");
    expect(maskPushToken("garbage")).toBe("***");
  });
});

describe("checkPushReceipts", () => {
  beforeEach(() => vi.stubEnv("PUSH_PROVIDER", "expo"));

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("splits receipts into DeviceNotRegistered, other errors and pending; ignores log- ids", async () => {
    captureLogs();
    const calls = mockExpo(() => ({
      data: {
        a: { status: "ok" },
        b: { status: "error", details: { error: "DeviceNotRegistered" } },
        c: { status: "error", details: { error: "MessageTooBig" } },
      },
    }));
    const result = await checkPushReceipts(["a", "b", "c", "d", "log-123"]);
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe("https://exp.host/--/api/v2/push/getReceipts");
    expect(calls[0].body).toEqual({ ids: ["a", "b", "c", "d"] });
    expect(result.deviceNotRegistered).toEqual(["b"]);
    expect(result.failed).toEqual([{ ticketId: "c", error: "MessageTooBig" }]);
    expect(result.pending).toEqual(["d"]);
  });

  it("a request error keeps every id pending, without throwing", async () => {
    captureLogs();
    mockExpo(() => new Response("{}", { status: 503 }));
    const result = await checkPushReceipts(["a", "b"]);
    expect(result.pending).toEqual(["a", "b"]);
    expect(result.error).toMatch(/503/);
  });

  it("with the log provider it never calls the network", async () => {
    vi.stubEnv("PUSH_PROVIDER", "log");
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const result = await checkPushReceipts(["a"]);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(result).toEqual({ deviceNotRegistered: [], failed: [], pending: [] });
  });
});
