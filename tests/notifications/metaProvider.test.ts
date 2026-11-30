import type { NotificationKind } from "@prisma/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  metaProvider,
  normalizeBrazilWhatsAppRecipient,
  NotificationSendError,
} from "@/server/notifications/provider";
import { formatNotificationText, TEMPLATE_NAMES } from "@/server/notifications/templates";

const sampleVariables = {
  customerFirstName: "Ana",
  carWashName: "Lava-Jato Central",
  when: "28/11 às 09:00",
  link: "https://reservajato.com.br/reserva/tok-123",
};

describe("WhatsApp notification templates and formatting", () => {
  it("maps BOOKING_EXPIRED to reservajato_reserva_expirada", () => {
    expect(TEMPLATE_NAMES.BOOKING_EXPIRED).toBe("reservajato_reserva_expirada");
  });

  it("formats Portuguese notification text for every notification kind", () => {
    const kinds: NotificationKind[] = [
      "BOOKING_RECEIVED",
      "BOOKING_CONFIRMED",
      "BOOKING_CANCELLED_BY_OWNER",
      "BOOKING_EXPIRED",
      "CAR_READY",
      "REMINDER",
    ];

    for (const kind of kinds) {
      const text = formatNotificationText(kind, sampleVariables);
      expect(text).toContain("Ana");
      expect(text).toContain("Lava-Jato Central");
      expect(text).toContain("28/11 às 09:00");
      expect(text).toContain(sampleVariables.link);
    }

    expect(formatNotificationText("BOOKING_EXPIRED", sampleVariables)).toContain("expirou");
    expect(formatNotificationText("CAR_READY", sampleVariables)).toContain("carro está pronto");
  });
});

describe("metaProvider message modes", () => {
  const originalEnv = { ...process.env };
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    process.env.WHATSAPP_ACCESS_TOKEN = "test-access-token";
    process.env.WHATSAPP_PHONE_NUMBER_ID = "123456789";
    process.env.WHATSAPP_TEMPLATE_LANG = "pt_BR";
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it("sends type 'text' with preview_url=false when WHATSAPP_MESSAGE_MODE='text'", async () => {
    process.env.WHATSAPP_MESSAGE_MODE = "text";

    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ messages: [{ id: "wamid.text-1" }] }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const result = await metaProvider.send({
      kind: "BOOKING_CONFIRMED",
      to: "5511999990000",
      variables: sampleVariables,
    });

    expect(result).toEqual({ providerMessageId: "wamid.text-1" });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const payload = JSON.parse(String(init.body)) as Record<string, unknown>;
    expect(payload.type).toBe("text");
    expect(payload.text).toEqual({
      preview_url: false,
      body: formatNotificationText("BOOKING_CONFIRMED", sampleVariables),
    });
  });

  it("tries 'text' first and falls back to 'template' on Meta HTTP 400 error 131047 when WHATSAPP_MESSAGE_MODE='auto'", async () => {
    process.env.WHATSAPP_MESSAGE_MODE = "auto";

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ error: { code: 131047, message: "Re-engagement message" } }),
          { status: 400, headers: { "Content-Type": "application/json" } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ messages: [{ id: "wamid.template-fallback" }] }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      );
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const result = await metaProvider.send({
      kind: "BOOKING_EXPIRED",
      to: "5511999990000",
      variables: sampleVariables,
    });

    expect(result).toEqual({ providerMessageId: "wamid.template-fallback" });
    expect(fetchMock).toHaveBeenCalledTimes(2);

    const firstPayload = JSON.parse(
      String((fetchMock.mock.calls[0] as [string, RequestInit])[1].body),
    ) as Record<string, unknown>;
    expect(firstPayload.type).toBe("text");

    const secondPayload = JSON.parse(
      String((fetchMock.mock.calls[1] as [string, RequestInit])[1].body),
    ) as {
      type: string;
      template: { name: string };
    };
    expect(secondPayload.type).toBe("template");
    expect(secondPayload.template.name).toBe("reservajato_reserva_expirada");
  });

  it("does not fall back to template in 'auto' mode for non-131047 Meta errors", async () => {
    process.env.WHATSAPP_MESSAGE_MODE = "auto";

    const fetchMock = vi.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({ error: { code: 100, message: "Invalid parameter" } }),
        { status: 400, headers: { "Content-Type": "application/json" } },
      ),
    );
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    await expect(
      metaProvider.send({
        kind: "BOOKING_RECEIVED",
        to: "5511999990000",
        variables: sampleVariables,
      }),
    ).rejects.toThrow(NotificationSendError);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("defaults to 'auto' mode when WHATSAPP_MESSAGE_MODE is unset", async () => {
    delete process.env.WHATSAPP_MESSAGE_MODE;

    const fetchMock = vi.fn().mockResolvedValueOnce(
      new Response(JSON.stringify({ messages: [{ id: "wamid.default-auto" }] }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const result = await metaProvider.send({
      kind: "BOOKING_RECEIVED",
      to: "5511999990000",
      variables: sampleVariables,
    });

    expect(result).toEqual({ providerMessageId: "wamid.default-auto" });
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const payload = JSON.parse(String(init.body)) as Record<string, unknown>;
    expect(payload.type).toBe("text");
  });

  it("normalizes Brazilian mobile numbers missing the 9th digit", () => {
    expect(normalizeBrazilWhatsAppRecipient("553188382525")).toBe("5531988382525");
    expect(normalizeBrazilWhatsAppRecipient("5531988382525")).toBe("5531988382525");
  });
});
