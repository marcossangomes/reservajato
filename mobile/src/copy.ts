/** Every text the user sees in the native screens of the app (pt-BR). Code stays in English. */

import type { BookingStatus } from "./lib/bridgeMessages";

export const copy = {
  tabs: {
    search: "Buscar",
    bookings: "Minhas reservas",
    dashboard: "Painel",
  },
  headers: {
    booking: "Reserva",
  },
  offline: {
    title: "Sem conexão",
    body: "Não conseguimos abrir a página. Confira sua internet e tente de novo.",
    retry: "Tentar de novo",
  },
  loading: "Carregando",
  bookings: {
    emptyTitle: "Nenhuma reserva ainda",
    emptyBody: "Quando você reservar pelo app, ela aparece aqui, mesmo sem internet.",
    emptyAction: "Buscar lava-jato",
    past: "Já passou",
    openHint: "Abre os detalhes da reserva",
    removeTitle: "Tirar da lista?",
    removeBody: "A reserva continua valendo. Ela só sai da lista deste celular.",
    removeConfirm: "Tirar da lista",
    removeCancel: "Manter",
    notificationsOffTitle: "Avisos desligados",
    notificationsOffBody: "Ative as notificações para saber quando sua reserva for confirmada.",
    notificationsOffAction: "Abrir ajustes",
    invalidLink: "Não foi possível abrir esta reserva.",
  },
  status: {
    PENDING: "Aguardando confirmação",
    CONFIRMED: "Confirmada",
    READY: "Carro pronto",
    CANCELLED: "Cancelada",
  } satisfies Record<BookingStatus, string>,
  pushPrompt: {
    booking: {
      title: "Quer receber avisos desta reserva?",
      body: "Avisamos quando o lava-jato confirmar, um lembrete antes do horário e quando o carro estiver pronto.",
    },
    owner: {
      title: "Quer receber avisos de reservas?",
      body: "Avisamos quando chegar reserva nova ou quando um cliente cancelar.",
    },
    accept: "Ativar avisos",
    decline: "Agora não",
  },
} as const;
