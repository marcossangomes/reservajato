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
  notAcceptingHint: "Volte em breve ou fale agora com o lava-jato pelo WhatsApp.",
  notFoundTitle: "Lava-jato não encontrado",
  notFoundText: "Confira se o link está certo e tente de novo.",
  notFoundHome: "Ir para o início",

  header: {
    whatsapp: "Falar no WhatsApp",
    whatsappShort: "WhatsApp",
    instagram: "Instagram",
    instagramLabel: (name: string) => `Instagram de ${name}`,
    whatsappMessage: (name: string) =>
      `Olá! Vim pelo site de agendamento do ${name}.`,
  },
  title: (name: string) => `Agende no ${name}`,
  description: (name: string, place: string | null) =>
    `Reserve seu horário no ${name}${place ? `, em ${place}` : ""}. Escolha o serviço, o dia e o horário pelo celular, sem instalar nada.`,
  info: {
    about: "Sobre",
    services: "Serviços e preços",
    hours: "Horário de funcionamento",
    address: "Endereço",
    contact: "Contato",
    contactText: "Ficou com alguma dúvida? Fale direto com o lava-jato.",
    closed: "Fechado",
    today: "Hoje",
    viewMap: "Ver no mapa",
    weekdayNames: [
      "Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado",
    ],
    /** Monday first, Sunday last. */
    weekdayOrder: [1, 2, 3, 4, 5, 6, 0],
    shift: (opensAt: string, closesAt: string) => `${opensAt}–${closesAt}`,
    shiftSeparator: " · ",
  },
  bookingCard: {
    title: "Agende seu horário",
    minLeadTime: "Reservas com pelo menos 1 hora de antecedência.",
  },
  footer: {
    poweredBy: "Agendamento online por",
    privacy: "Privacidade",
    terms: "Termos",
  },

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
    whatsappOptIn: "Quero receber avisos desta reserva pelo WhatsApp",
    whatsappOptInHint: "Confirmação, carro pronto e lembrete 1 hora antes. Você pode parar quando quiser.",
    submit: "Reservar",
    trustNoPrepayment: "Sem pagamento antecipado — você paga no local.",
    trustPrivacy: "Seus dados são usados só para este agendamento.",
    privacyLink: "Política de privacidade",
    newTab: "(abre em nova aba)",
    autoConfirmNotice: "Sua reserva será confirmada na hora.",
    contactOwner: "Falar com o lava-jato no WhatsApp",
    manualConfirmNotice: "O lava-jato vai confirmar sua reserva pelo WhatsApp.",
    submitting: "Reservando...",
    errors: {
      nameRequired: "Informe seu nome.",
      whatsappInvalid: "Informe o WhatsApp com DDD (10 ou 11 números).",
      plateInvalid: "Placa inválida. Use ABC-1234 ou ABC1D23.",
      tooLarge: "Algum dado ficou grande demais. Confira os campos e tente de novo.",
    },
  },
  summary: {
    titleConfirmed: "Reserva confirmada!",
    titlePending: "Reserva recebida — o lava-jato vai confirmar",
    status: "Aguardando confirmação do lava-jato",
    confirmDeadline: (when: string) =>
      `O lava-jato precisa confirmar até ${when}. Se não confirmar a tempo, o horário é liberado.`,
    statusConfirmed: "Tudo certo! Seu horário está garantido.",
    label: "Resumo da reserva",
    address: "Endereço",
    manageTitle: "Guarde este link para ver ou cancelar sua reserva",
    manageLink: "Link da sua reserva",
    copyLink: "Copiar link",
    copied: "Link copiado!",
    openBooking: "Ver minha reserva",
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
