/** All user-facing texts (pt-BR) of the public booking page live here. */
export const copy = {
  steps: {
    service: "Serviço",
    day: "Dia",
    slot: "Horário",
    details: "Seus dados",
  },
  progressLabel: (current: number, total: number) =>
    `Passo ${current} de ${total}`,
  back: "Voltar",
  loading: "Carregando...",
  retry: "Tentar de novo",
  offline: "Sem conexão. Tente de novo",
  genericError: "Algo deu errado. Tente de novo.",
  notAccepting: "Este lava-jato ainda não está recebendo reservas",
  notAcceptingHint: "Volte em breve ou fale direto com o lava-jato.",
  notFoundTitle: "Lava-jato não encontrado",
  notFoundText: "Confira se o link está certo e tente de novo.",

  service: {
    title: "Escolha o serviço",
  },
  day: {
    title: "Escolha o dia",
    today: "Hoje",
    closed: "Fechado",
    full: "Sem horários",
    loadError: "Não foi possível carregar os dias.",
    weekdays: ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"],
    weekdaysLong: [
      "domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado",
    ],
    monthsLong: [
      "janeiro", "fevereiro", "março", "abril", "maio", "junho",
      "julho", "agosto", "setembro", "outubro", "novembro", "dezembro",
    ],
    available: "disponível",
    ariaLabel: (weekday: string, day: number, month: string, state: string) =>
      `${weekday}, ${day} de ${month}, ${state}`,
    months: [
      "jan", "fev", "mar", "abr", "mai", "jun",
      "jul", "ago", "set", "out", "nov", "dez",
    ],
  },
  slot: {
    title: "Escolha o horário",
    empty: "Sem horários neste dia. Escolha outro dia.",
    loadError: "Não foi possível carregar os horários.",
    refreshed: "Atualizamos os horários. Escolha outro.",
  },
  details: {
    title: "Seus dados",
    name: "Nome",
    whatsapp: "WhatsApp",
    whatsappHint: "Com DDD. Avisamos por aqui quando confirmar.",
    plate: "Placa (opcional)",
    carModel: "Modelo do carro (opcional)",
    submit: "Reservar",
    submitting: "Reservando...",
    errors: {
      nameRequired: "Informe seu nome.",
      whatsappInvalid: "Informe o WhatsApp com DDD (10 ou 11 números).",
      plateInvalid: "Placa inválida. Use ABC-1234 ou ABC1D23.",
    },
  },
  summary: {
    title: "Reserva enviada!",
    status: "Aguardando confirmação do lava-jato",
    service: "Serviço",
    day: "Dia",
    time: "Horário",
    price: "Preço",
    bay: "Box",
    addToCalendar: "Adicionar ao calendário",
    talkToOwner: "Falar com o lava-jato no WhatsApp",
    whatsappMessage: (name: string, service: string, when: string) =>
      `Olá! Sou ${name} e acabei de reservar ${service} para ${when}.`,
    calendarTitle: (service: string, carWash: string) =>
      `${service} - ${carWash}`,
  },
  duration: {
    minutes: (n: number) => `${n} min`,
    hours: (h: number) => `${h} h`,
    hoursMinutes: (h: number, m: number) => `${h} h ${m} min`,
  },
} as const;
