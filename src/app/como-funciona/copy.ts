/** User-facing texts (pt-BR) for the interactive operation documentation page (/como-funciona). */
export const howItWorksCopy = {
  meta: {
    title: "Como funciona o Reservajato — operação passo a passo em tempo real",
    description:
      "Explore o simulador interativo da operação do Reservajato: busca por proximidade (30 km), cálculo de horários por box, confirmação, avisos por WhatsApp e proteção LGPD.",
  },
  hero: {
    badge: "Operação passo a passo",
    headline: "Como funciona a operação do Reservajato passo a passo",
    subheadline:
      "Da busca por proximidade à trava de box no banco de dados, confirmação pelo dono, avisos via WhatsApp e ciclo de privacidade LGPD: explore cada etapa da plataforma.",
    points: [
      "Simulação interativa em 5 etapas",
      "Alocação real por box e duração",
      "Sem instalar aplicativo",
    ],
  },
  walkthrough: {
    eyebrow: "Simulador da operação",
    title: "Explore os 5 passos de uma reserva real",
    subtitle:
      "Use o reprodutor automático, filtre por perspectiva ou clique em qualquer etapa para testar cenários de busca, duração de serviço, confirmação, avisos e LGPD.",
    controls: {
      play: "Reproduzir passo a passo",
      pause: "Pausar",
      previous: "Passo anterior",
      next: "Próximo passo",
      stepLabel: (index: number, total: number) => `Passo ${index} de ${total}`,
      autoPlayHint: "Avança automaticamente a cada 6 segundos",
      pausedHint: "Modo interativo — clique nos controles de cada passo",
      roleFilterLabel: "Filtrar visão por papel",
      roles: {
        all: "Todos os papéis",
        driver: "Motorista",
        owner: "Lava-jato",
        system: "Bastidores",
      },
      inFocusBadge: "Em foco",
    },
    summaryTitles: {
      driver: "O que o motorista vê",
      carWash: "O que acontece no lava-jato",
      system: "Regra do sistema (bastidores)",
    },
    roleBadges: {
      driver: "Motorista",
      owner: "Lava-jato",
      system: "Bastidores",
    },
    steps: [
      {
        id: "discovery",
        number: "1",
        tabLabel: "1. Busca e raio 30 km",
        routeBadge: "GET /api/public/car-washes",
        title: "1. Descoberta e busca por proximidade no raio de 30 km (/)",
        description:
          "O motorista encontra lava-jatos prontos para reservar por nome, endereço, serviço ou distância real via GPS (“Perto de mim”), com limite de 30 km e fallback inteligente.",
        driverView:
          "Digita endereço ou toca em “Perto de mim” e vê cartões ordenados pela distância real (a 1,4 km, a 3,8 km), menor preço e selo “Aberto agora”, sem criar conta.",
        carWashView:
          "Entra automaticamente no diretório público assim que possui endereço válido geocodificado e está pronto para operar (ao menos 1 serviço ativo, 1 box ativo e 1 horário).",
        systemRule:
          "GET /api/public/car-washes?lat=&lng= calcula distanceKm via Haversine no raio NEAR_ME_RADIUS_KM = 30 km. Sem resultados no raio, ativa nearMe.fallback = true e lista os 5 mais próximos.",
      },
      {
        id: "slots",
        number: "2",
        tabLabel: "2. Grade e trava de Box",
        routeBadge: "/l/[slug] · getAvailableSlots",
        title: "2. Cálculo de slots e alocação de Box (/l/[slug])",
        description:
          "A duração do serviço (40 min vs 3 h) define o tamanho do slot na linha do tempo de cada box. O serviço inteiro precisa caber antes do almoço ou fechamento, e o banco impede reservas simultâneas no mesmo box.",
        driverView:
          "Só enxerga chips de horários em que o serviço inteiro cabe antes do almoço (12:00–13:00) ou do fechamento (18:00), respeitando 60 min de antecedência mínima.",
        carWashView:
          "Opera múltiplos boxes independentes (Box 1 e Box 2). Se o Box 1 está ocupado às 09:00, o horário 09:00 continua aberto no Box 2 sem sobreposição.",
        systemRule:
          "getAvailableSlots valida [startsAt, endsAt) por Bay. No POST com idempotencyKey, transação no PostgreSQL trava o box: o 1º cliente recebe 201 Created e o 2º recebe 409 SLOT_TAKEN.",
      },
      {
        id: "pending",
        number: "3",
        tabLabel: "3. Prazo e confirmação",
        routeBadge: "/dashboard · pendingExpiresAt",
        title: "3. Reserva PENDING, prazo de confirmação e painel (/dashboard)",
        description:
          "Reservas pendentes seguram o box até o prazo calculado pendingExpiresAt. Se o dono confirma no painel, a vaga é garantida; se o prazo vence sem resposta, o sistema expira a reserva e libera o box.",
        driverView:
          "Recebe o link privado /reserva/{token} (assinado via HMAC-SHA256) e acompanha o status Aguardando com o horário-limite de confirmação visível.",
        carWashView:
          "Vê o card pendente no topo do /dashboard e confirma com 1 toque — ou ativa autoConfirmBookings para que toda reserva já nasça Confirmada.",
        systemRule:
          "pendingExpiresAt = máx(criação + 30 min, mín(criação + 24 h, início - 2 h)). Ao vencer sem confirmação, muda para CANCELLED (cancelledBy: SYSTEM) e libera o box na hora.",
      },
      {
        id: "ready",
        number: "4",
        tabLabel: "4. Carro pronto e WhatsApp",
        routeBadge: "Outbox notification · READY",
        title: "4. Atendimento, “Carro pronto” e fila de avisos WhatsApp",
        description:
          "Quando o dono marca o carro como pronto, o aviso é gravado na tabela notification na mesma transação e despachado para o WhatsApp do cliente com o link /reserva/{token}.",
        driverView:
          "Escolhe se quer avisos por WhatsApp (whatsappOptIn) ao reservar e recebe a mensagem de “Carro pronto” no celular com o link direto da reserva.",
        carWashView:
          "Conclui a lavagem no box e toca em “Marcar carro pronto”. O status avança para Carro pronto (READY) e o cliente é avisado sem digitação manual.",
        systemRule:
          "Outbox na tabela notification com UNIQUE(booking_id, kind) e status PENDING → SENT. Despacho imediato via after() + retentativas (5 min e 30 min, até 3x) sem nunca travar a reserva.",
      },
      {
        id: "cancellation",
        number: "5",
        tabLabel: "5. Cancelamento e LGPD",
        routeBadge: "/reserva/[token] · Retenção 12m",
        title: "5. Cancelamento instantâneo e proteção LGPD",
        description:
          "Cancelamentos pelo cliente (até 2 h antes) ou pelo dono liberam o slot 09:00 na hora. Após o atendimento, o job diário expira links em 30 dias e anonimiza dados pessoais após 12 meses.",
        driverView:
          "Cancela online pelo link /reserva/{token} até 2 horas antes do início. Após o ciclo de retenção, tem nome, WhatsApp, placa e modelo anonimizados.",
        carWashView:
          "Recupera o horário das 09:00 imediatamente na vitrine pública quando há cancelamento, evitando box ocioso, e mantém histórico estatístico limpo.",
        systemRule:
          "Reservas CANCELLED liberam o box no mesmo segundo. O job diário /api/internal/maintenance limpa sessões (+24 h), expira links (+30 dias) e anonimiza PII após 12 meses.",
      },
    ],
  },
  goldenRules: {
    eyebrow: "Garantias de engenharia",
    title: "Regras que o sistema garante em todas as reservas",
    subtitle:
      "Todas as telas e rotas da API seguem estas 6 regras de ouro da operação, validadas no banco de dados e em testes automatizados.",
    items: [
      {
        number: "1",
        title: "Nunca agenda com o lava-jato fechado",
        text: "Respeita horário de expediente, intervalo de almoço, dias fechados, feriados, bloqueios manuais e antecedência mínima de 60 minutos.",
      },
      {
        number: "2",
        title: "Nunca dois carros no mesmo box",
        text: "A checagem transacional no PostgreSQL impede duas reservas sobrepostas no mesmo box, mesmo quando dois clientes clicam juntos.",
      },
      {
        number: "3",
        title: "A duração do serviço define o slot",
        text: "Lavagem simples de 40 min ou polimento de 3 h precisam caber inteiros antes do início do almoço (12:00) ou do fechamento (18:00).",
      },
      {
        number: "4",
        title: "Prazo de confirmação que não trava box",
        text: "Reservas Aguardando (PENDING) não confirmadas pelo dono até pendingExpiresAt expiram sozinhas por SYSTEM e liberam o horário.",
      },
      {
        number: "5",
        title: "Cancelamento libera o horário na hora",
        text: "Ao cancelar pelo cliente (até 2 h antes) ou pelo dono no painel, o slot das 09:00 volta imediatamente para a grade pública.",
      },
      {
        number: "6",
        title: "Privacidade e retenção LGPD automática",
        text: "Links públicos /reserva/{token} expiram 30 dias após o serviço e dados pessoais são anonimizados automaticamente após 12 meses.",
      },
    ],
  },
  finalCta: {
    title: "Pronto para reservar ou organizar a agenda do seu lava-jato?",
    text: "Motoristas reservam grátis sem criar conta. Donos de lava-jato gerenciam boxes e horários pelo celular.",
    primaryButton: "Buscar lava-jatos",
    secondaryButton: "Sou dono de lava-jato",
  },
} as const;
