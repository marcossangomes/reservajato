/** User-facing texts (pt-BR) of the driver-first marketplace home page. */
export const homeCopy = {
  meta: {
    title: "Reservajato — encontre um lava-jato e reserve seu horário",
    description:
      "Busque lava-jatos perto de você, veja horários realmente livres por box e reserve pelo celular sem instalar nada.",
  },
  hero: {
    badge: "Para quem quer lavar o carro",
    headline: "Encontre um lava-jato e reserve seu horário online",
    subheadline:
      "Compare serviços, veja horários realmente livres por box e agende pelo celular em menos de 1 minuto — sem instalar nada.",
    searchLabel: "Buscar lava-jato por bairro, nome ou serviço",
    searchPlaceholder: "Nome do lava-jato, bairro, endereço ou serviço",
    clearSearchLabel: "Limpar busca",
    cityLabel: "Filtrar por cidade",
    allCities: "Todas as cidades",
    cityChipsLabel: "Cidades disponíveis",
    allCitiesChip: "Todas",
    searchButton: "Buscar",
    nearMeButton: "Usar minha localização",
    nearMeLoading: "Localizando...",
    nearMeActive: "Perto de você",
    nearMeClearLabel: "Remover filtro de localização",
    nearMeErrorPermission: "Localização bloqueada no navegador. Escolha uma cidade ou digite seu bairro.",
    nearMeErrorUnavailable: "Não foi possível obter sua localização agora. Tente novamente ou filtre por cidade.",
    nearMeErrorUnsupported: "Seu navegador não suporta localização. Escolha uma cidade ou digite seu bairro.",
    suggestions: {
      listboxLabel: "Sugestões de lava-jatos e endereços",
      loading: "Buscando lava-jatos...",
      empty: (term: string) => `Nenhum lava-jato encontrado para “${term}”.`,
      error: "Não foi possível carregar as sugestões. Tente buscar pelo botão.",
      seeAll: (term: string) => `Ver todos os resultados para “${term}”`,
    },
    partnerPrompt: "Tem um lava-jato?",
    partnerLink: "Cadastre grátis e apareça na plataforma",
    points: ["Sem instalar nada", "Horários livres de verdade", "Pagamento direto no local"],
  },
  directory: {
    title: "Lava-jatos disponíveis",
    filteredTitle: (query: string) => `Resultados para “${query}”`,
    cityTitle: (city: string) => `Lava-jatos em ${city}`,
    filteredCityTitle: (query: string, city: string) => `Resultados para “${query}” em ${city}`,
    nearYouTitle: "Lava-jatos perto de você",
    nearMeFallback: (radiusKm: number) =>
      `Nenhum lava-jato no Reservajato a até ${radiusKm} km de você ainda. Estes são os mais próximos.`,
    radiusLabel: (radiusKm: number) => `Raio: ${radiusKm} km`,
    radiusSliderLabel: "Raio de busca em quilômetros",
    radiusValueText: (radiusKm: number) => `${radiusKm} quilômetros`,
    radiusPresetsLabel: "Atalhos de raio em quilômetros",
    radiusPreset: (km: number) => `${km} km`,
    radiusMinLabel: "1 km",
    radiusMaxLabel: "30 km",
    nearYouFilteredTitle: (query: string) => `Resultados para “${query}” perto de você`,
    nearYouCityTitle: (city: string) => `Lava-jatos em ${city} perto de você`,
    nearYouFilteredCityTitle: (query: string, city: string) => `Resultados para “${query}” em ${city} perto de você`,
    count: (n: number) => (n === 1 ? "1 lava-jato encontrado" : `${n} lava-jatos encontrados`),
    clearFilters: "Limpar filtros",
    searchAllCities: "Buscar em todas as cidades",
    fromPrice: (price: string) => `A partir de ${price}`,
    distanceMeters: (meters: number) => `a ${meters} m`,
    distanceKm: (formattedKm: string) => `a ${formattedKm} km`,
    moreServices: (n: number) => `+${n}`,
    bookCta: "Ver horários livres",
    unclaimedBadge: "Ainda sem reserva online",
    unclaimedCta: "Ver perfil",
    viewOnMap: "Ver no mapa",
    viewOnMapSrOnly: "(abre o Google Maps em nova aba)",
    fetchError: "Não foi possível atualizar a lista agora. Tente novamente.",
    emptyTitle: "Nenhum lava-jato encontrado ainda",
    emptySearch: (query: string, city: string) => {
      if (query && city) {
        return `Não encontramos lava-jatos com “${query}” em ${city}. Tente outro filtro ou limpe a busca.`;
      }
      if (city) {
        return `Não encontramos lava-jatos em ${city}. Tente outra cidade ou limpe os filtros.`;
      }
      return `Não encontramos lava-jatos com “${query}”. Tente outro bairro, cidade ou serviço.`;
    },
    emptyDefault:
      "Ainda não há lava-jatos publicados nesta lista. Se você tem um lava-jato, cadastre seu negócio grátis.",
    emptyPartnerCta: "Cadastrar meu lava-jato",
    loading: "Buscando lava-jatos…",
    viewToggleLabel: "Modo de visualização",
    viewList: "Lista",
    viewMap: "Mapa",
    map: {
      announceMap: "Mostrando mapa",
      announceList: "Mostrando lista",
      loading: "Carregando mapa...",
      errorTitle: "Não foi possível carregar o mapa.",
      errorText: "Confira sua conexão ou use a lista.",
      retry: "Tentar de novo",
      seeList: "Ver lista",
      youAreHere: "Você está aqui",
      mapLabel: "Mapa dos lava-jatos",
      distanceMeters: (meters: number) => `${meters} m de você`,
      distanceKm: (formattedKm: string) => `${formattedKm} km de você`,
      fromPrice: "A partir de",
      acceptsBookings: "aceita reservas online",
      noBookings: "ainda não aceita reservas online",
      unclaimedBadge: "Ainda não aceita reservas online",
      bookCta: "Ver horários livres",
      profileCta: "Ver perfil",
      closeCard: "Fechar",
      clusterLabel: (count: number) => `${count.toLocaleString("pt-BR")} lava-jatos nesta área. Toque para aproximar.`,
      missingCoordsTitle: "Alguns lava-jatos ainda não estão no mapa.",
      missingCoordsAction: (count: number) => `${count.toLocaleString("pt-BR")} só na lista`,
      emptyTitle: "Nenhum lava-jato encontrado",
      emptyText: "Tente outro bairro, serviço ou cidade.",
      clearFilters: "Limpar filtros",
      noCoordsTitle: "Estes lava-jatos ainda não estão no mapa.",
      noCoordsText: (count: number) =>
        count === 1 ? "1 resultado está só na lista." : `${count.toLocaleString("pt-BR")} resultados estão só na lista.`,
      attributionLink: "OpenStreetMap",
      searchPlaceholder: "Bairro, serviço ou nome",
      enableNearMePrompt: "Ative sua localização ou digite um endereço na busca acima para filtrar por distância.",
    },
  },
  how: {
    title: "Como funciona para o motorista",
    subtitle: "Do clique à vaga garantida no box em três passos.",
    steps: [
      {
        title: "Encontre o lava-jato",
        text: "Busque por cidade, bairro ou serviço e veja preços, duração e localização antes de sair de casa.",
      },
      {
        title: "Escolha dia e horário livres",
        text: "Só aparecem horários em que há box vago e tempo suficiente para o serviço escolhido antes do almoço ou fechamento.",
      },
      {
        title: "Reserve e acompanhe pelo link",
        text: "Informe nome e WhatsApp (sem precisar criar conta) e receba um link para acompanhar ou cancelar se precisar.",
      },
    ],
  },
  partners: {
    eyebrow: "Para donos de lava-jato",
    title: "Quer receber clientes da plataforma e organizar sua agenda?",
    text: "Cadastre seus serviços, boxes e horários gratuitamente. Você ganha uma página própria para divulgar no WhatsApp e aparece na busca para motoristas.",
    cta: "Conhecer para lava-jatos",
  },
  faq: {
    title: "Perguntas frequentes",
    items: [
      {
        question: "Preciso baixar aplicativo ou criar conta para reservar?",
        answer:
          "Não. Você escolhe o lava-jato, o serviço, o dia e o horário direto no navegador do celular e informa apenas nome e WhatsApp.",
      },
      {
        question: "Como funciona o pagamento?",
        answer:
          "Sem pagamento antecipado pelo site. A reserva garante o seu horário no box e você paga direto no lava-jato.",
      },
      {
        question: "Posso cancelar se surgir um imprevisto?",
        answer:
          "Sim. Ao concluir a reserva você recebe o link exclusivo dela para acompanhar o status e cancelar online até 2 horas antes do horário.",
      },
      {
        question: "Quanto custa para cadastrar meu lava-jato?",
        answer:
          "O cadastro e o uso da agenda são gratuitos nesta fase. Queremos conectar mais motoristas e lava-jatos; recursos de destaque por anúncio entram de forma transparente.",
      },
    ],
  },
  finalCta: {
    title: "Tem um lava-jato e quer receber mais reservas?",
    text: "Crie sua conta grátis, configure seus boxes e apareça para motoristas que já estão procurando.",
    button: "Cadastrar meu lava-jato",
    login: "Já tenho conta",
  },
} as const;
