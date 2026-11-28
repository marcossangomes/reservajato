import { randomUUID } from "node:crypto";
import type { NotificationKind } from "@prisma/client";
import { TEMPLATE_NAMES, templateParameters, type TemplateVariables } from "./templates";

export interface OutgoingMessage {
  kind: NotificationKind;
  /** Digits only with country code, e.g. "5511999990000" (E.164 without the plus sign). */
  to: string;
  variables: TemplateVariables;
}

export interface SendResult {
  providerMessageId: string;
}

/** Thrown by providers; `message` is short and never contains tokens or full phone numbers. */
export class NotificationSendError extends Error {}

export interface WhatsAppProvider {
  send(message: OutgoingMessage): Promise<SendResult>;
}

/** Dev/test provider: logs the dispatch (last 4 digits only) and pretends it was sent. */
export const logProvider: WhatsAppProvider = {
  async send(message) {
    console.info(`[notifications] log provider: kind=${message.kind} to=***${message.to.slice(-4)}`);
    return { providerMessageId: `log-${randomUUID()}` };
  },
};

const META_TIMEOUT_MS = 8000;
/** Graph API version for WhatsApp Cloud API calls; override with WHATSAPP_GRAPH_VERSION when Meta retires it. */
const META_GRAPH_VERSION = process.env.WHATSAPP_GRAPH_VERSION?.trim() || "v25.0";

/** WhatsApp Cloud API (Meta). Reads credentials from the environment at send time. */
export const metaProvider: WhatsAppProvider = {
  async send(message) {
    const token = process.env.WHATSAPP_ACCESS_TOKEN;
    const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;
    if (!token || !phoneNumberId) throw new NotificationSendError("meta provider not configured");
    const language = process.env.WHATSAPP_TEMPLATE_LANG || "pt_BR";

    let response: Response;
    try {
      response = await fetch(`https://graph.facebook.com/${META_GRAPH_VERSION}/${encodeURIComponent(phoneNumberId)}/messages`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          messaging_product: "whatsapp",
          to: message.to,
          type: "template",
          template: {
            name: TEMPLATE_NAMES[message.kind],
            language: { code: language },
            components: [
              {
                type: "body",
                parameters: templateParameters(message.variables).map((text) => ({ type: "text", text })),
              },
            ],
          },
        }),
        signal: AbortSignal.timeout(META_TIMEOUT_MS),
      });
    } catch (error) {
      const timedOut = error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError");
      throw new NotificationSendError(timedOut ? "meta request timed out" : "meta request failed");
    }

    const body = (await response.json().catch(() => null)) as {
      messages?: { id?: string }[];
      error?: { code?: number; message?: string };
    } | null;
    if (!response.ok) {
      // Keep only the Meta error code and a short message; never echo the request or the token.
      const detail = body?.error?.message?.replace(/\s+/g, " ").slice(0, 120) ?? "";
      throw new NotificationSendError(`meta http ${response.status} code ${body?.error?.code ?? "?"} ${detail}`.trim());
    }
    const id = body?.messages?.[0]?.id;
    if (!id) throw new NotificationSendError("meta response without message id");
    return { providerMessageId: id };
  },
};

export function getProvider(): WhatsAppProvider {
  return process.env.WHATSAPP_PROVIDER === "meta" ? metaProvider : logProvider;
}
