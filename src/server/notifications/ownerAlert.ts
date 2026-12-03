import { after } from "next/server";
import { toLocalDate, toLocalTime } from "@/lib/scheduling/timezone";
import { SITE_URL } from "@/app/site";
import { db } from "@/server/db";
import {
  isOutside24hWindowError,
  sendWhatsAppTemplate,
  sendWhatsAppText,
} from "./provider";

export type OwnerBookingAlertEvent = "NEW_BOOKING" | "CUSTOMER_CANCELLED";

const OWNER_TEMPLATE_NAMES: Record<OwnerBookingAlertEvent, string> = {
  NEW_BOOKING: process.env.WHATSAPP_OWNER_NEW_BOOKING_TEMPLATE?.trim() || "reservajato_dono_nova_reserva",
  CUSTOMER_CANCELLED: process.env.WHATSAPP_OWNER_CANCELLED_TEMPLATE?.trim() || "reservajato_dono_cancelamento",
};

function appBaseUrl(): string {
  return (process.env.APP_BASE_URL || SITE_URL).replace(/\/+$/, "");
}

/** First token only if it is 1-20 letters/hyphen/apostrophe (with a letter); anything else becomes "Cliente". */
export function safeFirstName(fullName: string): string {
  const first = fullName.trim().split(/\s+/)[0] ?? "";
  return /^[\p{L}'-]{1,20}$/u.test(first) && /\p{L}/u.test(first) ? first : "Cliente";
}

function formatWhen(startsAt: Date, timezone: string): string {
  const [, month, day] = toLocalDate(startsAt, timezone).split("-");
  const time = toLocalTime(startsAt, timezone);
  return `${day}/${month} às ${time}`;
}

/**
 * Best-effort WhatsApp alert to the car wash owner (`ownerWhatsapp`) when a customer creates
 * or cancels a booking. Uses free-form text inside the 24h window and falls back to an approved
 * template on Meta error 131047. Never throws to callers.
 */
export async function sendOwnerBookingAlert(bookingId: string, event: OwnerBookingAlertEvent): Promise<void> {
  const booking = await db.booking.findUnique({
    where: { id: bookingId },
    select: {
      startsAt: true,
      status: true,
      customerName: true,
      service: { select: { name: true } },
      carWash: {
        select: {
          name: true,
          ownerWhatsapp: true,
          whatsappNotificationsEnabled: true,
          timezone: true,
        },
      },
    },
  });
  if (!booking || !booking.carWash.whatsappNotificationsEnabled) return;
  const digits = booking.carWash.ownerWhatsapp.replace(/\D/g, "");
  if (!/^\d{10,11}$/.test(digits)) return;

  const recipient = `55${digits}`;
  const firstName = safeFirstName(booking.customerName);
  const when = formatWhen(booking.startsAt, booking.carWash.timezone);
  const dashboardUrl = `${appBaseUrl()}/dashboard`;
  const statusLabel = booking.status === "CONFIRMED" ? "confirmada" : "aguardando confirmação";
  const text =
    event === "NEW_BOOKING"
      ? `Reservajato: nova reserva (${statusLabel}) em ${booking.carWash.name}! Cliente: ${firstName}, serviço: ${booking.service.name}, horário: ${when}. Veja no painel: ${dashboardUrl}`
      : `Reservajato: ${firstName} cancelou a reserva de ${booking.service.name} (${when}) em ${booking.carWash.name}. Veja a agenda: ${dashboardUrl}`;

  try {
    await sendWhatsAppText(recipient, text);
  } catch (error) {
    if (isOutside24hWindowError(error)) {
      await sendWhatsAppTemplate(recipient, OWNER_TEMPLATE_NAMES[event], [
        booking.carWash.name,
        firstName,
        booking.service.name,
        when,
      ]);
      return;
    }
    throw error;
  }
}

export function scheduleOwnerBookingAlert(bookingId: string, event: OwnerBookingAlertEvent): void {
  try {
    after(async () => {
      try {
        await sendOwnerBookingAlert(bookingId, event);
      } catch (error) {
        console.error("[notifications] owner alert failed", error instanceof Error ? error.name : "unknown");
      }
    });
  } catch {
    // Outside a request scope (e.g. unit/API tests without Next request context).
  }
}
