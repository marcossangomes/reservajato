import { randomUUID } from "node:crypto";
import type { NotificationKind } from "@prisma/client";
import {
  formatNotificationText,
  TEMPLATE_NAMES,
  templateParameters,
  type TemplateVariables,
} from "./templates";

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
/** Meta Cloud API error code when the 24h customer service window is closed (re-engagement required). */
const META_OUTSIDE_24H_WINDOW_CODE = 131047;

type MessageMode = "template" | "text" | "auto";

function getMessageMode(): MessageMode {
  const raw = process.env.WHATSAPP_MESSAGE_MODE?.trim().toLowerCase();
  if (raw === "template" || raw === "text") return raw;
  return "auto";
}

/** Normalizes Brazilian mobile numbers missing the 9th digit from WhatsApp webhooks. */
export function normalizeBrazilWhatsAppRecipient(to: string): string {
  return to.replace(/\D/g, "").replace(/^(55\d{2})([6-9]\d{7})$/, "$19$2");
}

class MetaHttpError extends NotificationSendError {
  constructor(
    public readonly status: number,
    public readonly code: number | undefined,
    detail: string,
  ) {
    super(`meta http ${status} code ${code ?? "?"} ${detail}`.trim());
  }
}

export function isOutside24hWindowError(error: unknown): boolean {
  return error instanceof MetaHttpError && error.code === META_OUTSIDE_24H_WINDOW_CODE;
}

function buildTemplatePayload(message: OutgoingMessage, language: string) {
  return {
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
  };
}

function buildTextPayload(message: OutgoingMessage) {
  return {
    messaging_product: "whatsapp",
    to: message.to,
    type: "text",
    text: {
      preview_url: false,
      body: formatNotificationText(message.kind, message.variables),
    },
  };
}

async function sendMetaPayload(
  token: string,
  phoneNumberId: string,
  payload: Record<string, unknown>,
): Promise<SendResult> {
  let response: Response;
  try {
    response = await fetch(
      `https://graph.facebook.com/${META_GRAPH_VERSION}/${encodeURIComponent(phoneNumberId)}/messages`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(META_TIMEOUT_MS),
      },
    );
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
    throw new MetaHttpError(response.status, body?.error?.code, detail);
  }
  const id = body?.messages?.[0]?.id;
  if (!id) throw new NotificationSendError("meta response without message id");
  return { providerMessageId: id };
}

/** WhatsApp Cloud API (Meta). Reads credentials from the environment at send time. */
export const metaProvider: WhatsAppProvider = {
  async send(message) {
    const token = process.env.WHATSAPP_ACCESS_TOKEN;
    const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;
    if (!token || !phoneNumberId) throw new NotificationSendError("meta provider not configured");
    const language = process.env.WHATSAPP_TEMPLATE_LANG || "pt_BR";
    const mode = getMessageMode();

    if (mode === "template") {
      return sendMetaPayload(token, phoneNumberId, buildTemplatePayload(message, language));
    }

    if (mode === "text") {
      return sendMetaPayload(token, phoneNumberId, buildTextPayload(message));
    }

    // "auto": try free 24h-window text first, fall back to paid template if Meta returns 131047.
    try {
      return await sendMetaPayload(token, phoneNumberId, buildTextPayload(message));
    } catch (error) {
      if (error instanceof MetaHttpError && error.code === META_OUTSIDE_24H_WINDOW_CODE) {
        return sendMetaPayload(token, phoneNumberId, buildTemplatePayload(message, language));
      }
      throw error;
    }
  },
};

export async function sendWhatsAppText(to: string, body: string): Promise<SendResult> {
  if (process.env.WHATSAPP_PROVIDER !== "meta") {
    console.info(`[notifications] log provider: kind=WEBHOOK_REPLY to=***${to.slice(-4)}`);
    return { providerMessageId: `log-${randomUUID()}` };
  }
  const token = process.env.WHATSAPP_ACCESS_TOKEN;
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;
  if (!token || !phoneNumberId) throw new NotificationSendError("meta provider not configured");

  return sendMetaPayload(token, phoneNumberId, {
    messaging_product: "whatsapp",
    to: normalizeBrazilWhatsAppRecipient(to),
    type: "text",
    text: { preview_url: false, body },
  });
}

/** Button component of a template message (e.g. the copy-code button of AUTHENTICATION templates). */
export interface TemplateButton {
  sub_type: "url" | "quick_reply";
  /** Zero-based position of the button in the approved template. */
  index: number;
  /** Dynamic parameters of the button (one text for a dynamic URL / copy-code button). */
  parameters: string[];
}

/** Meta rejects newlines, tabs and runs of 4+ spaces inside template parameters. */
export function sanitizeTemplateParam(value: string, maxLength = 60): string {
  const cleaned = value.replace(/[\r\n\t]+/g, " ").replace(/ {2,}/g, " ").trim();
  return cleaned.length > 0 ? cleaned.slice(0, maxLength) : "-";
}

export interface SendTemplateOptions {
  language?: string;
  buttons?: TemplateButton[];
}

export async function sendWhatsAppTemplate(
  to: string,
  templateName: string,
  parameters: string[],
  options: SendTemplateOptions = {},
): Promise<SendResult> {
  if (process.env.WHATSAPP_PROVIDER !== "meta") {
    console.info(`[notifications] log provider: kind=TEMPLATE(${templateName}) to=***${to.slice(-4)}`);
    return { providerMessageId: `log-${randomUUID()}` };
  }
  const token = process.env.WHATSAPP_ACCESS_TOKEN;
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;
  if (!token || !phoneNumberId) throw new NotificationSendError("meta provider not configured");
  const language = options.language ?? (process.env.WHATSAPP_TEMPLATE_LANG || "pt_BR");

  const components: Record<string, unknown>[] = [];
  if (parameters.length > 0) {
    components.push({
      type: "body",
      parameters: parameters.map((value) => ({ type: "text", text: sanitizeTemplateParam(value) })),
    });
  }
  for (const button of options.buttons ?? []) {
    components.push({
      type: "button",
      sub_type: button.sub_type,
      index: String(button.index),
      parameters: button.parameters.map((value) => ({ type: "text", text: sanitizeTemplateParam(value, 15) })),
    });
  }

  return sendMetaPayload(token, phoneNumberId, {
    messaging_product: "whatsapp",
    to: normalizeBrazilWhatsAppRecipient(to),
    type: "template",
    template: { name: templateName, language: { code: language }, components },
  });
}

export function getProvider(): WhatsAppProvider {
  return process.env.WHATSAPP_PROVIDER === "meta" ? metaProvider : logProvider;
}
