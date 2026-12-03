/**
 * US18.8 / US20.14: verification code over WhatsApp (src/server/verification/sender.ts).
 * Inside the 24 h window it is free-form text; outside it (Meta error 131047) the code goes in the
 * AUTHENTICATION template reservajato_codigo_verificacao: body [code] and the copy-code URL
 * button (index "0") [code]. Meta is mocked; nothing leaves the machine.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { whatsappSender } from "@/server/verification/sender";

interface Payload {
  to: string;
  type: string;
  text?: { body: string; preview_url: boolean };
  template?: {
    name: string;
    language: { code: string };
    components: { type: string; sub_type?: string; index?: string; parameters: { type: string; text: string }[] }[];
  };
}

function metaResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

const OK = { messages: [{ id: "wamid.code" }] };
const OUTSIDE_WINDOW = { error: { code: 131047, message: "Re-engagement message" } };
const CODE = "482913";

describe("whatsappSender verification code (US18.8, US20.14)", () => {
  let payloads: Payload[];

  function mockMeta(...responses: Response[]) {
    payloads = [];
    const fetchMock = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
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

  it("inside the 24 h window sends one free-form text with the code to 55+official phone", async () => {
    const fetchMock = mockMeta(metaResponse(200, OK));
    await whatsappSender.send({ channel: "PHONE", destination: "31987654325", code: CODE, purpose: "CLAIM" });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(payloads[0]).toMatchObject({ to: "5531987654325", type: "text", text: { preview_url: false } });
    expect(payloads[0].text?.body).toContain(CODE);
  });

  it("outside the window (131047) falls back to reservajato_codigo_verificacao with body [code] and URL button index '0' [code]", async () => {
    const fetchMock = mockMeta(metaResponse(400, OUTSIDE_WINDOW), metaResponse(200, OK));
    await whatsappSender.send({ channel: "PHONE", destination: "31987654325", code: CODE, purpose: "REMOVAL" });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(payloads[0].type).toBe("text");
    expect(payloads[1].type).toBe("template");
    expect(payloads[1].to).toBe("5531987654325");
    expect(payloads[1].template?.name).toBe("reservajato_codigo_verificacao");
    expect(payloads[1].template?.language).toEqual({ code: "pt_BR" });
    expect(payloads[1].template?.components).toEqual([
      { type: "body", parameters: [{ type: "text", text: CODE }] },
      { type: "button", sub_type: "url", index: "0", parameters: [{ type: "text", text: CODE }] },
    ]);
  });

  it("any other Meta error does not use the template and is reported to the caller", async () => {
    const fetchMock = mockMeta(metaResponse(500, { error: { code: 131000, message: "Something went wrong" } }));
    await expect(
      whatsappSender.send({ channel: "PHONE", destination: "31987654325", code: CODE, purpose: "CLAIM" }),
    ).rejects.toThrow();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
