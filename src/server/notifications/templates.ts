import type { NotificationKind } from "@prisma/client";

/** WhatsApp template names registered in Meta Business Manager (one per notification kind). */
export const TEMPLATE_NAMES: Record<NotificationKind, string> = {
  BOOKING_RECEIVED: "reservajato_reserva_recebida",
  BOOKING_CONFIRMED: "reservajato_reserva_confirmada",
  BOOKING_CANCELLED_BY_OWNER: "reservajato_aviso_cancelamento",
  BOOKING_EXPIRED: "reservajato_reserva_expirada",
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

/** Formats a Portuguese free-form text message for the 24h WhatsApp customer service window. */
export function formatNotificationText(kind: NotificationKind, vars: TemplateVariables): string {
  const [customerFirstName, carWashName, when, link] = templateParameters(vars);
  switch (kind) {
    case "BOOKING_RECEIVED":
      return `Olá, ${customerFirstName}! Recebemos seu pedido de reserva no ${carWashName} para ${when}. Assim que o lava-jato confirmar, avisamos por aqui. Acompanhe, altere ou cancele em: ${link} Para parar de receber avisos, desative no mesmo link.`;
    case "BOOKING_CONFIRMED":
      return `Olá, ${customerFirstName}! Sua reserva no ${carWashName} está confirmada para ${when}. Detalhes e cancelamento em: ${link} Para parar de receber avisos, desative no mesmo link.`;
    case "BOOKING_CANCELLED_BY_OWNER":
      return `Olá, ${customerFirstName}. Informamos que o ${carWashName} cancelou a sua reserva de ${when}. Consulte os detalhes do cancelamento em: ${link} Para parar de receber avisos, desative no mesmo link.`;
    case "BOOKING_EXPIRED":
      return `Olá, ${customerFirstName}. Sua solicitação de reserva no ${carWashName} para ${when} expirou por falta de confirmação dentro do prazo. Consulte o status em: ${link} Para parar de receber avisos, desative no mesmo link.`;
    case "CAR_READY":
      return `Olá, ${customerFirstName}! Seu carro está pronto no ${carWashName} (reserva de ${when}). Pode vir buscar. Detalhes em: ${link} Para parar de receber avisos, desative no mesmo link.`;
    case "REMINDER":
      return `Olá, ${customerFirstName}! Lembrete: sua reserva no ${carWashName} é hoje, ${when}, daqui a cerca de 1 hora. Detalhes ou cancelamento em: ${link} Para parar de receber avisos, desative no mesmo link.`;
  }
}
