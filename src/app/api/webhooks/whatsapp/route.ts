import { SITE_URL } from "@/app/site";
import { createHmac, timingSafeEqual } from "node:crypto";
import type { BookingStatus, NotificationKind } from "@prisma/client";
import { toLocalDate, toLocalTime } from "@/lib/scheduling/timezone";
import { manageTokenFor } from "@/server/booking/manageToken";
import { db } from "@/server/db";
import { skipPendingNotifications } from "@/server/notifications/outbox";
import { sendWhatsAppText } from "@/server/notifications/provider";
import { formatNotificationText, type TemplateVariables } from "@/server/notifications/templates";

const STOP_COMMAND_RE = /^parar\b|^sair\b|^cancelar avisos\b|^stop\b/i;

function safeEqualText(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

function brazilLocalPhoneCandidates(rawFrom: string): string[] {
  const digits = rawFrom.replace(/\D/g, "");
  const local =
    digits.startsWith("55") && (digits.length === 12 || digits.length === 13)
      ? digits.slice(2)
      : digits.length === 10 || digits.length === 11
        ? digits
        : "";
  if (!local) return [];

  if (local.length === 10) {
    const ddd = local.slice(0, 2);
    const rest = local.slice(2);
    return /^[6-9]/.test(rest) ? [`${ddd}9${rest}`, local] : [local];
  }

  const ddd = local.slice(0, 2);
  const ninth = local[2];
  const rest = local.slice(3);
  return ninth === "9" && /^[6-9]/.test(rest) ? [local, `${ddd}${rest}`] : [local];
}

function notificationKindForBooking(
  status: BookingStatus,
  cancelledBy: string | null,
): NotificationKind {
  switch (status) {
    case "PENDING":
      return "BOOKING_RECEIVED";
    case "CONFIRMED":
      return "BOOKING_CONFIRMED";
    case "READY":
      return "CAR_READY";
    case "CANCELLED":
      return cancelledBy === "SYSTEM" ? "BOOKING_EXPIRED" : "BOOKING_CANCELLED_BY_OWNER";
  }
}

interface MetaWebhookMessage {
  from?: unknown;
  text?: { body?: unknown };
  button?: { text?: unknown };
  interactive?: { button_reply?: { title?: unknown } };
}

interface MetaWebhookPayload {
  entry?: {
    changes?: {
      value?: {
        messages?: MetaWebhookMessage[];
      };
    }[];
  }[];
}

const MAX_WEBHOOK_BODY_CHARS = 256_000;

function extractMessages(payload: unknown): { from: string; text: string }[] {
  if (!payload || typeof payload !== "object") return [];
  const entries = (payload as MetaWebhookPayload).entry;
  if (!Array.isArray(entries)) return [];

  const messages: { from: string; text: string }[] = [];
  for (const entry of entries) {
    if (!entry || typeof entry !== "object" || !Array.isArray(entry.changes)) continue;
    for (const change of entry.changes) {
      if (!change || typeof change !== "object" || !change.value || !Array.isArray(change.value.messages)) {
        continue;
      }
      for (const msg of change.value.messages) {
        if (!msg || typeof msg !== "object" || typeof msg.from !== "string" || !msg.from) continue;
        const rawText =
          (typeof msg.text?.body === "string" && msg.text.body) ||
          (typeof msg.button?.text === "string" && msg.button.text) ||
          (typeof msg.interactive?.button_reply?.title === "string" &&
            msg.interactive.button_reply.title) ||
          "";
        messages.push({ from: msg.from, text: rawText.trim() });
      }
    }
  }
  return messages;
}

async function sendReplySafely(to: string, body: string): Promise<void> {
  try {
    await sendWhatsAppText(to, body);
  } catch (error) {
    const reason = error instanceof Error ? error.name : "unknown";
    console.warn(`[webhooks/whatsapp] reply failed: ${reason}`);
  }
}

export async function GET(request: Request) {
  const verifyToken = process.env.WHATSAPP_VERIFY_TOKEN;
  if (!verifyToken) {
    return new Response("Not found", { status: 404 });
  }

  const { searchParams } = new URL(request.url);
  const mode = searchParams.get("hub.mode");
  const token = searchParams.get("hub.verify_token") ?? "";
  const challenge = searchParams.get("hub.challenge") ?? "";

  if (mode === "subscribe" && safeEqualText(token, verifyToken)) {
    return new Response(challenge, {
      status: 200,
      headers: { "content-type": "text/plain; charset=utf-8" },
    });
  }

  return new Response("Forbidden", { status: 403 });
}

export async function POST(request: Request) {
  const appSecret = process.env.WHATSAPP_APP_SECRET;
  if (!appSecret) {
    return new Response("Not found", { status: 404 });
  }

  const rawBody = await request.text();
  if (rawBody.length > MAX_WEBHOOK_BODY_CHARS) {
    return new Response("Payload too large", { status: 413 });
  }

  const signature = request.headers.get("x-hub-signature-256") ?? "";
  const expected = `sha256=${createHmac("sha256", appSecret).update(rawBody).digest("hex")}`;
  if (!safeEqualText(signature, expected)) {
    return new Response("Unauthorized", { status: 401 });
  }

  let payload: unknown;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const baseUrl = (process.env.APP_BASE_URL || SITE_URL).replace(/\/+$/, "");
  let handled = 0;

  for (const msg of extractMessages(payload)) {
    const candidates = brazilLocalPhoneCandidates(msg.from);
    if (candidates.length === 0) continue;

    const booking = await db.booking.findFirst({
      where: {
        anonymizedAt: null,
        customerWhatsapp: { in: candidates },
      },
      orderBy: { createdAt: "desc" },
      include: { carWash: true, service: true },
    });
    if (!booking) continue;

    if (STOP_COMMAND_RE.test(msg.text)) {
      await db.booking.update({
        where: { id: booking.id },
        data: { whatsappOptIn: false, whatsappOptOutAt: new Date() },
      });
      await skipPendingNotifications(booking.id);
      await sendReplySafely(
        msg.from,
        `Avisos por WhatsApp desligados para sua reserva no ${booking.carWash.name}.`,
      );
      handled++;
      continue;
    }

    if (!booking.whatsappOptIn && booking.carWash.whatsappNotificationsEnabled) {
      await db.booking.update({
        where: { id: booking.id },
        data: { whatsappOptIn: true, whatsappOptInAt: new Date() },
      });
    }

    const timezone = booking.carWash.timezone;
    const [, month, day] = toLocalDate(booking.startsAt, timezone).split("-");
    const vars: TemplateVariables = {
      customerFirstName: booking.customerName.trim().split(/\s+/)[0] ?? "",
      carWashName: booking.carWash.name,
      when: `${day}/${month} às ${toLocalTime(booking.startsAt, timezone)}`,
      link: `${baseUrl}/reserva/${await manageTokenFor(booking.id)}`,
    };
    const kind = notificationKindForBooking(booking.status, booking.cancelledBy);
    await sendReplySafely(msg.from, formatNotificationText(kind, vars));
    handled++;
  }

  return Response.json({ received: true, handled }, { status: 200 });
}
