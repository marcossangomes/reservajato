/**
 * WhatsApp Cloud API helpers that remain after US23 (src/server/notifications/provider.ts):
 * sendWhatsAppText and sendWhatsAppTemplate, used only by the US18 verification sender (code and
 * "was it not you?" notices to the official contact of a profile not activated yet).
 * The customer notice provider (metaProvider, templates per notice kind) was removed with US23.
 * Meta is mocked; nothing leaves the machine.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  isOutside24hWindowError,
  normalizeBrazilWhatsAppRecipient,
  NotificationSendError,
  sanitizeTemplateParam,
  sendWhatsAppTemplate,
  sendWhatsAppText,
} from "@/server/notifications/provider";

interface Payload {
  messaging_product: string;
  to: string;
  type: string;
  text?: { preview_url: boolean; body: string };
  template?: {
    name: string;
    language: { code: string };
    components: { type: string; sub_type?: string; index?: string; parameters: { type: string; text: string }[] }[];
  };
}

function metaResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

describe("WhatsApp Cloud API helpers kept for the US18 verification sender", () => {
  let payloads: Payload[];
  let urls: string[];

  function mockMeta(...responses: Response[]) {
    payloads = [];
    urls = [];
    const fetchMock = vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
      urls.push(String(url));
      payloads.push(JSON.parse(String(init?.body)));
      return responses.shift() ?? metaResponse(500, { error: { code: 1, message: "unexpected call" } });
    });
    vi.stubGlobal("fetch", fetchMock);
    return fetchMock;
  }

  beforeEach(() => {
    vi.stubEnv("WHATSAPP_PROVIDER", "meta");
    vi.stubEnv("WHATSAPP_ACCESS_TOKEN", "test-access-token");
    vi.stubEnv("WHATSAPP_PHONE_NUMBER_ID", "123456789");
    vi.stubEnv("WHATSAPP_TEMPLATE_LANG", "pt_BR");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("sendWhatsAppText posts one text message with preview_url=false to the normalized number", async () => {
    const fetchMock = mockMeta(metaResponse(200, { messages: [{ id: "wamid.text-1" }] }));

    const result = await sendWhatsAppText("553188382525", "Reservajato: seu código é 123456.");

    expect(result).toEqual({ providerMessageId: "wamid.text-1" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(urls[0]).toMatch(/^https:\/\/graph\.facebook\.com\/v[\d.]+\/123456789\/messages$/);
    expect(payloads[0]).toEqual({
      messaging_product: "whatsapp",
      to: "5531988382525",
      type: "text",
      text: { preview_url: false, body: "Reservajato: seu código é 123456." },
    });
  });

  it("sendWhatsAppTemplate sends the template with sanitized body parameters and button parameters", async () => {
    mockMeta(metaResponse(200, { messages: [{ id: "wamid.template-1" }] }));

    const result = await sendWhatsAppTemplate("5531987654325", "reservajato_codigo_verificacao", ["48\n29\t13"], {
      buttons: [{ sub_type: "url", index: 0, parameters: ["482913"] }],
    });

    expect(result).toEqual({ providerMessageId: "wamid.template-1" });
    expect(payloads[0]).toMatchObject({
      to: "5531987654325",
      type: "template",
      template: {
        name: "reservajato_codigo_verificacao",
        language: { code: "pt_BR" },
        components: [
          { type: "body", parameters: [{ type: "text", text: "48 29 13" }] },
          { type: "button", sub_type: "url", index: "0", parameters: [{ type: "text", text: "482913" }] },
        ],
      },
    });
  });

  it("a closed 24 h window (Meta 131047) is recognized, so the sender can fall back to the template", async () => {
    mockMeta(metaResponse(400, { error: { code: 131047, message: "Re-engagement message" } }));
    const error = await sendWhatsAppText("5531987654325", "text").catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(NotificationSendError);
    expect(isOutside24hWindowError(error)).toBe(true);
  });

  it("other Meta errors are NotificationSendError without the token, and not a closed window", async () => {
    mockMeta(metaResponse(400, { error: { code: 100, message: "Invalid parameter" } }));
    const error = await sendWhatsAppText("5531987654325", "text").catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(NotificationSendError);
    expect(isOutside24hWindowError(error)).toBe(false);
    expect((error as Error).message).not.toContain("test-access-token");
  });

  it("a network failure becomes 'meta request failed'", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new TypeError("fetch failed"))));
    await expect(sendWhatsAppText("5531987654325", "text")).rejects.toThrow("meta request failed");
  });

  it("without credentials it refuses to send", async () => {
    const fetchMock = mockMeta();
    vi.stubEnv("WHATSAPP_ACCESS_TOKEN", "");
    await expect(sendWhatsAppText("5531987654325", "text")).rejects.toThrow("meta provider not configured");
    await expect(sendWhatsAppTemplate("5531987654325", "any", [])).rejects.toThrow("meta provider not configured");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("outside 'meta' mode nothing goes to the network and only the last 4 digits are logged", async () => {
    const fetchMock = mockMeta();
    vi.stubEnv("WHATSAPP_PROVIDER", "log");
    const info = vi.spyOn(console, "info").mockImplementation(() => {});

    expect((await sendWhatsAppText("5531987654325", "Reservajato: seu código é 123456.")).providerMessageId).toMatch(/^log-/);
    expect((await sendWhatsAppTemplate("5531987654325", "any", ["123456"])).providerMessageId).toMatch(/^log-/);

    expect(fetchMock).not.toHaveBeenCalled();
    const logged = info.mock.calls.map((call) => call.join(" ")).join("\n");
    expect(logged).toContain("***4325");
    expect(logged).not.toContain("5531987654325");
    expect(logged).not.toContain("123456");
  });

  it("sanitizeTemplateParam drops line breaks, tabs and long space runs, and never sends an empty parameter", () => {
    expect(sanitizeTemplateParam("a\nb\tc    d")).toBe("a b c d");
    expect(sanitizeTemplateParam("   ")).toBe("-");
    expect(sanitizeTemplateParam("x".repeat(80))).toHaveLength(60);
  });

  it("normalizes Brazilian mobile numbers missing the 9th digit", () => {
    expect(normalizeBrazilWhatsAppRecipient("553188382525")).toBe("5531988382525");
    expect(normalizeBrazilWhatsAppRecipient("5531988382525")).toBe("5531988382525");
  });
});
