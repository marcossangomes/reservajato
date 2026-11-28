import type { NotificationKind } from "@prisma/client";

/** WhatsApp template names registered in Meta Business Manager (one per notification kind). */
export const TEMPLATE_NAMES: Record<NotificationKind, string> = {
  BOOKING_RECEIVED: "reservajato_reserva_recebida",
  BOOKING_CONFIRMED: "reservajato_reserva_confirmada",
  BOOKING_CANCELLED_BY_OWNER: "reservajato_reserva_cancelada",
  BOOKING_EXPIRED: "lavajato_reserva_expirada",
  CAR_READY: "reservajato_carro_pronto",
  REMINDER: "reservajato_lembrete",
};

/** Every template has the same four body variables, in this order: {{1}}..{{4}}. */
export interface TemplateVariables {
  customerFirstName: string;
  carWashName: string;
  /** Local date and time, e.g. "28/11 às 09:00". */
  when: string;
  /** Absolute private link: {APP_BASE_URL}/reserva/{token}. */
  link: string;
}

/** Meta rejects newlines, tabs and runs of 4+ spaces inside template parameters. */
function cleanParam(value: string): string {
  const cleaned = value.replace(/[\r\n\t]+/g, " ").replace(/ {2,}/g, " ").trim();
  return cleaned.length > 0 ? cleaned.slice(0, 60) : "-";
}

export function templateParameters(vars: TemplateVariables): string[] {
  return [vars.customerFirstName, vars.carWashName, vars.when, vars.link].map((value, index) =>
    index === 3 ? value : cleanParam(value),
  );
}
