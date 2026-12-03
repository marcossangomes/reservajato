import {
  isOutside24hWindowError,
  NotificationSendError,
  sendWhatsAppTemplate,
  sendWhatsAppText,
} from "@/server/notifications/provider";

export type VerificationChannel = "PHONE" | "EMAIL";

export interface VerificationMessage {
  channel: VerificationChannel;
  /** PHONE: digits (10/11, no country code); EMAIL: address. Always the OFFICIAL contact of the registry. */
  destination: string;
  code: string;
  purpose: "CLAIM" | "REMOVAL";
}

/** "Was it not you?" notice sent to the official contact; never carries a code. */
export interface VerificationNotice {
  channel: VerificationChannel;
  destination: string;
  event: "WRONG_CODE" | "CLAIM_DONE" | "REMOVAL_DONE";
}

export const SUPPORT_EMAIL = "suporte@reservajato.com.br";

const NOTICE_TEXT: Record<VerificationNotice["event"], string> = {
  WRONG_CODE: "Alguém digitou um código incorreto ao tentar ativar ou remover o perfil do seu lava-jato.",
  CLAIM_DONE: "O perfil do seu lava-jato foi verificado para ativação.",
  REMOVAL_DONE: "O perfil do seu lava-jato foi removido do Reservajato.",
};

export const noticeText = (event: VerificationNotice["event"]) =>
  `Reservajato: ${NOTICE_TEXT[event]} Não foi você? Escreva para ${SUPPORT_EMAIL} para contestar.`;

export interface VerificationSender {
  send(message: VerificationMessage): Promise<void>;
  notify(notice: VerificationNotice): Promise<void>;
}

/** Last two characters of the destination only; the code is never logged. */
function tail(destination: string): string {
  return `***${destination.slice(-2)}`;
}

/** Default provider: logs only that a code was sent (never the code or the full destination). */
export const logSender: VerificationSender = {
  async send(message) {
    console.info(`[verification] log sender: channel=${message.channel} purpose=${message.purpose} code sent to ${tail(message.destination)}`);
  },
  async notify(notice) {
    console.info(`[verification] log sender: notice ${notice.event} sent to ${tail(notice.destination)}`);
  },
};

const VERIFICATION_TEMPLATE_NAME =
  process.env.WHATSAPP_VERIFICATION_TEMPLATE?.trim() || "reservajato_codigo_verificacao";

/** WhatsApp sender, reusing the notification provider (meta or log). Falls back to approved template outside 24h. */
export const whatsappSender: VerificationSender = {
  async send(message) {
    if (message.channel !== "PHONE") throw new NotificationSendError("whatsapp sender only supports PHONE");
    const action = message.purpose === "CLAIM" ? "ativar" : "remover";
    const text = `Reservajato: seu código para ${action} o perfil do lava-jato é ${message.code}. Vale por 15 minutos. Não foi você? Escreva para ${SUPPORT_EMAIL}.`;
    const recipient = `55${message.destination}`;
    try {
      await sendWhatsAppText(recipient, text);
    } catch (error) {
      if (isOutside24hWindowError(error)) {
        // AUTHENTICATION template: one body parameter (the code) plus the copy-code button.
        await sendWhatsAppTemplate(recipient, VERIFICATION_TEMPLATE_NAME, [message.code], {
          buttons: [{ sub_type: "url", index: 0, parameters: [message.code] }],
        });
        return;
      }
      throw error;
    }
  },
  async notify(notice) {
    if (notice.channel !== "PHONE") throw new NotificationSendError("whatsapp sender only supports PHONE");
    await sendWhatsAppText(`55${notice.destination}`, noticeText(notice.event));
  },
};

/** E-mail sender: stub until an e-mail service is configured; behaves like the log sender. */
export const emailSender: VerificationSender = {
  async send(message) {
    if (message.channel !== "EMAIL") throw new NotificationSendError("email sender only supports EMAIL");
    console.info(`[verification] email stub: purpose=${message.purpose} code sent to ${tail(message.destination)}`);
  },
  async notify(notice) {
    if (notice.channel !== "EMAIL") throw new NotificationSendError("email sender only supports EMAIL");
    console.info(`[verification] email stub: notice ${notice.event} sent to ${tail(notice.destination)}`);
  },
};

/** Provider chosen by `VERIFICATION_PROVIDER` (`log` default | `whatsapp`); e-mail is always the stub for now. */
export function getVerificationSender(channel: VerificationChannel): VerificationSender {
  if (channel === "EMAIL") return emailSender;
  return process.env.VERIFICATION_PROVIDER === "whatsapp" ? whatsappSender : logSender;
}
