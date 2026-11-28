# Direção visual e roteiro de animações — `/como-funciona` ("Como funciona a operação do Reservajato passo a passo")

Dona: **design** (Diana). Base: [`docs/design/brand.md`](./brand.md), [`src/styles/theme.css`](../../src/styles/theme.css) e [`docs/api.md`](../api.md).
Escopo: página pública interativa `/como-funciona` (`src/app/como-funciona/page.tsx`) e componente do simulador (`src/components/site/OperationWalkthrough.tsx`), explicando visualmente as 5 etapas críticas da operação do Reservajato sob as perspectivas de **Motorista**, **Lava-jato** e **Bastidores**.

---

## 1. Princípios visuais e restrições inegociáveis

1. **Apenas 1 botão primário sólido na página inteira:**
   - Somente o CTA final no rodapé da página (`"Buscar lava-jatos"`, apontando para `/`) usa o estilo primário sólido `bg-brand-600 text-white shadow-brand hover:bg-brand-700`.
   - Todos os controles do player (abas `1..5`, botão `Play / Pausar`, `Anterior`, `Próximo`, filtro de papel `Todos / Motorista / Lava-jato / Bastidores` e botões de simulação interna das cenas) usam variantes secundárias ou de seleção leve (`border-brand-600 bg-brand-50 text-brand-800` quando ativos; `border-line-strong bg-white text-ink` ou `text-brand-700` em repouso).
2. **Contraste WCAG 2.x AA em todos os elementos:**
   - Usar exclusivamente combinações homologadas em `brand.md`:
     - Texto principal: `text-ink` (`#0f172a`) sobre `bg-white` (17,85:1) ou `bg-surface` (16,76:1).
     - Texto secundário: `text-muted` (`#475569`) sobre `bg-white` (7,58:1) ou `bg-surface` (7,11:1).
     - Legendas/placeholders com `text-subtle` (`#64748b`): **apenas sobre `bg-white`** (4,76:1; proibido sobre `bg-surface`).
     - Destaques azuis: `text-brand-700` sobre `bg-white`/`bg-brand-50` (≥ 6,63:1) ou `text-brand-800` sobre `bg-brand-100` (8,14:1).
     - Badges semânticos: `bg-warning-100 text-warning-800` (6,37:1), `bg-brand-100 text-brand-800` (8,14:1), `bg-success-100 text-success-800` (6,49:1), `bg-danger-50 text-danger-800` (7,60:1) e `bg-slate-100 text-slate-600` (6,92:1).
   - **Proibido:** texto informativo em `slate-400`, texto branco sobre `brand-500` ou `success-600`.
3. **Respeito integral a `prefers-reduced-motion`:**
   - Se o navegador reportar `(prefers-reduced-motion: reduce)`, o auto-avanço do player **inicia pausado** (`isPlaying = false`).
   - Animações contínuas (pulsos de radar, barras deslizantes, pacotes em trânsito) usam classes `motion-reduce:animate-none motion-reduce:transition-none` e exibem imediatamente o estado estável de leitura.
4. **Alvos de toque ≥ 44 px (`min-h-11`):**
   - Em `360px` (mobile) e `1366px` (desktop), todo botão, aba, filtro de papel e seletor de simulação tem `min-h-11` (`44px`) e espaçamento mínimo de `8px` (`gap-2`) entre alvos adjacentes.
5. **Zero prova social inventada e zero enfeites proibidos:**
   - Todos os dados do palco são exemplos operacionais explícitos (`"Lava-Jato Exemplo · Box 1 e Box 2"`, placa `"ABC1D23"`), sem notas, estrelas, depoimentos ou contadores fictícios.
   - Sem gradientes decorativos, sem `backdrop-blur`, sem sombras pesadas (apenas `shadow-card`, `shadow-raised` e `shadow-brand` no CTA único).

---

## 2. Arquitetura e layout da página `/como-funciona`

A página segue o shell público padrão (cabeçalho `h-header` com link ativo `"Como funciona"`, `<main>` e rodapé escuro `bg-brand-950` com link para `/como-funciona`):

### 2.1. Bloco 1 — Hero enxuto (`bg-white border-b border-line py-section-sm sm:py-14`)

- **Container:** `mx-auto max-w-site px-4 sm:px-6`
- **Eyebrow:**
  `text-xs font-bold uppercase tracking-wider text-brand-700`
  Texto: `"OPERAÇÃO PASSO A PASSO"`
- **Título `<h1>`:**
  `mt-2 text-3xl font-extrabold tracking-tight text-ink sm:text-headline`
  Texto: `"Como funciona a operação do Reservajato passo a passo"`
- **Subtítulo:**
  `mt-3 max-w-2xl text-base text-muted sm:text-lg`
  Texto: `"Da busca por proximidade à trava de box no banco de dados, confirmação pelo dono, avisos via WhatsApp e ciclo de privacidade LGPD: explore cada etapa da plataforma."`

### 2.2. Bloco 2 — Palco do Simulador (`OperationWalkthrough`) (`bg-surface py-section-sm sm:py-section`)

- **Container:** `mx-auto max-w-site px-4 sm:px-6`
- **Composição do bloco:**
  1. **Barra superior de controles e filtro por papel** (ver Seção 3).
  2. **Abas numeradas `1..5`** com barra de progresso do auto-avanço.
  3. **Card principal da cena ativa (`rounded-panel border border-line bg-white p-5 shadow-card sm:p-8`):**
     - **Mobile (`< 1024px`):** empilhado em coluna única (`flex flex-col gap-6`) — primeiro o cabeçalho da cena + palco visual animado, depois os 3 cartões de papel (`Motorista`, `Lava-jato`, `Bastidores`).
     - **Desktop (`>= 1024px`):** grade de 12 colunas (`lg:grid lg:grid-cols-12 lg:items-start lg:gap-8`):
       - **Coluna esquerda (`lg:col-span-5`):** cabeçalho da cena (badge `"Passo X de 5"`, título `<h2>`, resumo direto) + os 3 cartões de perspectiva (`Motorista`, `Lava-jato`, `Bastidores`).
       - **Coluna direita (`lg:col-span-7`):** palco visual interativo (`rounded-card border border-line bg-surface p-4 sm:p-6`) com diagramas animados em CSS/SVG e controles de teste da regra de negócio.

### 2.3. Bloco 3 — Resumo rápido das 6 garantias operacionais (`bg-white border-t border-line py-section-sm sm:py-section`)

- **Título `<h2>` (`text-2xl font-extrabold text-ink sm:text-3xl`):** `"Regras que o sistema garante em todas as reservas"`
- **Grade (`mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3`):** 6 cards (`rounded-card border border-line bg-white p-5 shadow-card`) resumindo:
  1. **Nunca agenda fechado:** respeita expediente, intervalo de almoço, feriados e antecedência mínima de 60 min.
  2. **Sem conflito de box:** checagem transacional no banco impede duas reservas sobrepostas no mesmo box.
  3. **Duração real do serviço:** lavagem de 40 min ou polimento de 3 h precisam caber inteiros antes do almoço ou fechamento.
  4. **Prazo de confirmação claro:** reservas `PENDING` não confirmadas até `pendingExpiresAt` expiram sozinhas e liberam o horário.
  5. **Cancelamento libera na hora:** ao cancelar até 2 h antes, o slot volta imediatamente para a grade pública.
  6. **Privacidade e LGPD:** links públicos expiram em 30 dias e dados pessoais de reservas são anonimizados após 12 meses.

### 2.4. Bloco 4 — Chamada final (CTA único) (`bg-surface border-t border-line py-section-sm sm:py-16`)

- **Container:** `mx-auto max-w-site px-4 sm:px-6`
- **Card de fechamento:** `flex flex-col items-start justify-between gap-6 rounded-panel border border-line bg-white p-6 shadow-card sm:flex-row sm:items-center sm:p-8`
- **Texto à esquerda:**
  - `<h2>` (`text-xl font-extrabold text-ink sm:text-2xl`): `"Pronto para reservar ou organizar a agenda do seu lava-jato?"`
  - `<p>` (`mt-1 text-base text-muted`): `"Motoristas reservam grátis sem criar conta. Donos de lava-jato gerenciam boxes e horários pelo celular."`
- **Ações à direita (`flex w-full flex-col gap-3 sm:w-auto sm:flex-row`):**
  - **Único botão primário sólido da página:**
    `<Link href="/" className="inline-flex h-12 min-h-11 items-center justify-center gap-2 rounded-control bg-brand-600 px-6 text-base font-semibold text-white shadow-brand transition hover:bg-brand-700 active:bg-brand-800">Buscar lava-jatos</Link>`
  - **Botão secundário:**
    `<Link href="/para-lava-jatos" className="inline-flex h-12 min-h-11 items-center justify-center gap-2 rounded-control border border-line-strong bg-white px-5 text-base font-semibold text-brand-700 transition hover:bg-brand-50">Sou dono de lava-jato</Link>`

---

## 3. Controles do Player e Filtro por Papel

### 3.1. Barra de transporte e filtro (`flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between`)

1. **Filtro por papel (`role="group" aria-label="Filtrar visão por papel"`):**
   - Contém 4 botões tipo pílula/controle (`inline-flex flex-wrap gap-2`):
     - `"Todos os papéis"` (valor `"all"`, ativo por padrão)
     - `"Motorista"` (valor `"driver"`)
     - `"Lava-jato"` (valor `"owner"`)
     - `"Bastidores"` (valor `"system"`)
   - **Classes de cada botão do filtro:**
     - Base: `inline-flex min-h-11 items-center gap-2 rounded-control border px-3.5 py-2 text-sm font-semibold transition`
     - Ativo (`aria-pressed="true"`): `border-brand-600 bg-brand-50 text-brand-800`
     - Inativo (`aria-pressed="false"`): `border-line-strong bg-white text-ink hover:border-brand-600 hover:bg-brand-50/50`
   - **Efeito do filtro na cena:**
     - Quando `"all"` está ativo: os 3 cartões de perspectiva (`Motorista`, `Lava-jato`, `Bastidores`) e as respectivas camadas no palco visual aparecem com destaque uniforme.
     - Quando um papel específico (`"driver"`, `"owner"` ou `"system"`) é selecionado:
       - O cartão e a camada visual do papel selecionado ganham borda destacada (`border-brand-600 bg-brand-50/40 shadow-card` e badge `"Em foco"`), expandindo a nota técnica/operacional daquele papel.
       - Os outros dois cartões permanecem visíveis no DOM (para contexto completo e testes), porém com estilo neutro atenuado (`border-line bg-surface/60 text-muted`), mantendo contraste ≥ 4,5:1.

2. **Controles de reprodução (`flex items-center gap-2`):**
   - **Botão `"Anterior"`:**
     - Classes: `inline-flex min-h-11 items-center justify-center gap-1.5 rounded-control border border-line-strong bg-white px-3.5 text-sm font-semibold text-ink transition hover:bg-brand-50 disabled:cursor-not-allowed disabled:opacity-50`
     - Comportamento: vai para a cena anterior (`1..5`, ou faz wrap de `1` para `5` se habilitado; recomendado permitir navegação contínua ou desabilitar no passo 1 — se permitir contínuo, nunca fica travado) e pausa o auto-avanço.
   - **Botão `"Play / Pausar"` auto-avanço:**
     - Classes: `inline-flex min-h-11 items-center justify-center gap-2 rounded-control border border-brand-600 bg-brand-50 px-4 text-sm font-semibold text-brand-800 transition hover:bg-brand-100`
     - Atributos: `aria-pressed={isPlaying}`, rótulo visível `"Pausar"` quando `isPlaying === true` e `"Reproduzir"` (ou `"Auto-avanço"`) quando `isPlaying === false`.
     - Ícone SVG inline (`16px`, `aria-hidden="true"`): duas barras verticais para Pausar, triângulo para Reproduzir.
   - **Botão `"Próximo"`:**
     - Classes: `inline-flex min-h-11 items-center justify-center gap-1.5 rounded-control border border-line-strong bg-white px-3.5 text-sm font-semibold text-brand-700 transition hover:bg-brand-50`
     - Comportamento: avança para a próxima cena (`1 → 2 → 3 → 4 → 5 → 1`) e pausa o auto-avanço quando acionado manualmente.

### 3.2. Abas numeradas `1..5` (`role="tablist" aria-label="Etapas da operação"`)

Dispostas em grade responsiva (`mt-4 grid grid-cols-1 gap-2 sm:grid-cols-5`):

- Cada aba é um `<button role="tab">` com:
  - `id="walkthrough-tab-{step}"`
  - `aria-selected={activeStep === step}`
  - `aria-controls="walkthrough-panel-{step}"`
  - `tabIndex={activeStep === step ? 0 : -1}` (suporte a setas `ArrowRight`, `ArrowLeft`, `Home`, `End`).
- **Aparência da aba (`min-h-11 w-full rounded-control border px-3.5 py-2.5 text-left transition`):**
  - **Aba ativa (`aria-selected="true"`):**
    `border-2 border-brand-600 bg-brand-50 text-brand-900 shadow-card`
    - Número do passo: pílula `inline-flex h-6 w-6 items-center justify-center rounded-full bg-brand-100 text-xs font-extrabold tabular-nums text-brand-800` (nunca `bg-brand-600 text-white` para respeitar a regra de 1 único botão sólido).
    - Título curto da aba: `text-sm font-bold text-brand-900`.
  - **Aba inativa (`aria-selected="false"`):**
    `border-line-strong bg-white text-ink hover:border-brand-600 hover:bg-brand-50/40`
    - Número do passo: `inline-flex h-6 w-6 items-center justify-center rounded-full bg-surface text-xs font-bold tabular-nums text-muted`.
    - Título curto da aba: `text-sm font-semibold text-ink`.
- **Rótulos das 5 abas:**
  1. `"1. Busca e raio 30 km"`
  2. `"2. Grade e trava de Box"`
  3. `"3. Prazo e confirmação"`
  4. `"4. Carro pronto e WhatsApp"`
  5. `"5. Cancelamento e LGPD"`
- **Barra de progresso do auto-avanço:**
  - No rodapé da aba ativa (ou no topo do painel da cena), exibir uma barra fina `h-1.5 w-full overflow-hidden rounded-full bg-brand-100`:
  - Preenchimento interno: `h-full bg-brand-600 transition-[width] duration-200 ease-linear` indo de `0%` a `100%` ao longo de `7000 ms` (`7s`) enquanto `isPlaying === true`. Quando pausado ou sob `prefers-reduced-motion: reduce`, a barra fica estacionária.

### 3.3. Etiquetas visuais dos 3 papéis dentro de cada cena

Para leitura imediata, cada cartão de perspectiva e cada elemento do palco traz uma etiqueta semântica com contraste AA:

| Papel | Texto da etiqueta | Classes do badge (`rounded-full border px-2.5 py-0.5 text-xs font-bold`) |
|---|---|---|
| **Motorista** | `Motorista` | `border-brand-200 bg-brand-50 text-brand-800` |
| **Lava-jato** | `Lava-jato` | `border-success-200 bg-success-50 text-success-800` |
| **Bastidores** | `Bastidores` | `border-line-strong bg-slate-100 text-ink` |

---

## 4. Roteiro detalhado das 5 cenas animadas

Cada cena possui um painel `<section role="tabpanel" id="walkthrough-panel-{step}" aria-labelledby="walkthrough-tab-{step}">` e um anúncio `aria-live="polite"` ao trocar de passo.

---

### Cena 1 — Busca dinâmica e geolocalização em raio de 30 km

- **Título da cena (`<h2>`):** `"1. Busca dinâmica e geolocalização no raio de 30 km"`
- **Resumo operacional:** `"O motorista encontra lava-jatos prontos para reservar por nome, bairro, serviço ou distância real via GPS, com limite de 30 km e fallback inteligente."`
- **Visão por papel:**
  - **Motorista:** digita na busca com sugestões em tempo real (debounce de 250 ms) ou toca em `"Perto de mim"` para ordenar os lava-jatos pela distância em km (`"a 1,4 km"`, `"a 4,8 km"`).
  - **Lava-jato:** entra automaticamente no diretório público assim que possui endereço válido geocodificado e está pronto para operar (`acceptingBookings: true`: ao menos 1 serviço ativo, 1 box ativo e 1 horário de funcionamento).
  - **Bastidores:** `GET /api/public/car-washes?lat=&lng=` calcula a distância por Haversine e aplica o filtro de `30 km` (`NEAR_ME_RADIUS_KM = 30`). Se nenhum lava-jato estiver em até 30 km, a API ativa `nearMe.fallback = true` e devolve os 5 mais próximos (`NEAR_ME_FALLBACK_COUNT = 5`) com aviso claro na tela.
- **Palco visual e animação:**
  - **Controle interativo da cena (2 botões secundários `min-h-11`):**
    - `"Cenário A: Dentro de 30 km"` (padrão)
    - `"Cenário B: Nenhum em 30 km (Fallback)"`
  - **Elemento gráfico (Radar / Mapa esquemático SVG + lista de resultados):**
    - Círculo central representando a posição do motorista (`bg-brand-600`) cercado pelo anel tracejado do raio de `30 km` (`stroke: var(--color-brand-600)`, `stroke-dasharray: 6 4`).
    - Ondas concêntricas suaves (`@keyframes radarPulse`, `scale(0.85)` → `scale(1.08)`, `opacity` controlada, desativada com `motion-reduce:animate-none`).
    - **No Cenário A:** 2 pins dentro do anel (`"Lava-Jato Paulista · a 1,4 km"` e `"Lava-Jato Pinheiros · a 6,2 km"`) aparecem destacados com badge `bg-surface border-line text-ink tabular-nums`; 1 pin a `48,0 km` fora do anel aparece descartado (`text-muted line-through`, `"Fora do raio de 30 km"`).
    - **No Cenário B:** o anel de 30 km fica vazio e surge o alerta informativo (`rounded-card border border-info-100 bg-info-50 p-3.5 text-sm font-medium text-info-800`): `"Nenhum lava-jato em até 30 km (`nearMe.fallback: true`). Exibindo os 5 mais próximos."`

---

### Cena 2 — Grade de horários por Box, almoço/fechamento e trava contra conflito

- **Título da cena (`<h2>`):** `"2. Cálculo de horários por Box e trava transacional contra conflito"`
- **Resumo operacional:** `"A duração do serviço define o tamanho do slot. O serviço inteiro precisa caber antes do almoço ou fechamento, e o banco trava reservas simultâneas no mesmo box."`
- **Visão por papel:**
  - **Motorista:** escolhe o serviço e só vê horários realmente livres (com antecedência mínima de 60 min, `MIN_LEAD_MINUTES`). Nunca encontra horário com o lava-jato fechado ou que atravesse o almoço.
  - **Lava-jato:** opera múltiplos boxes independentes (`Box 1`, `Box 2`). Se o `Box 1` está ocupado às `09:00`, o horário `09:00` continua aberto para venda no `Box 2`.
  - **Bastidores:** a função pura `getAvailableSlots` gera slots a cada 20 min dentro de `[opensAt, breakStart)` e `[breakEnd, closesAt)`. Na confirmação (`POST /api/public/car-washes/{slug}/bookings` com `idempotencyKey` UUID), o PostgreSQL valida a disponibilidade em transação: se dois clientes disputam a última vaga do último box no mesmo instante, o primeiro recebe `201 Created` e o segundo recebe `409 SLOT_TAKEN` (`"Esse horário acabou de ser reservado. Escolha outro."`).
- **Palco visual e animação:**
  - **Controles interativos da cena (`min-h-11`):**
    - Seletor de serviço simulado: `"Lavagem Simples (40 min)"` vs `"Polimento Técnico (3 h / 180 min)"`.
    - Botão de teste de concorrência: `"Simular 2 motoristas no último Box às 10:00"`.
  - **Elemento gráfico (Grade horizontal de Boxes + chips de horário):**
    - Duas faixas de linha do tempo (`Box 1` e `Box 2`) das `08:00` às `18:00`, com o bloco central de almoço `12:00–13:00` demarcado (`bg-slate-100 text-slate-700 border border-line-strong`, `"12:00–13:00 · Intervalo de almoço"`).
    - Ao selecionar `"Lavagem Simples (40 min)"`, o chip `11:20` (`11:20–12:00`) aparece **Disponível** (`border-brand-600 bg-brand-50 text-brand-800`), enquanto `11:40` (`11:40–12:20`) aparece **Bloqueado** (`bg-slate-100 text-slate-600`, `"Atravessa o almoço"`).
    - Ao selecionar `"Polimento Técnico (3 h)"`, apenas inícios até `09:00` no turno da manhã (`09:00–12:00`) e até `15:00` no turno da tarde (`15:00–18:00`) ficam disponíveis.
    - Ao acionar `"Simular 2 motoristas no último Box às 10:00"`, duas requisições animadas chegam ao `Box 2`:
      - `Motorista A (req #1)` → badge `Confirmada` (`bg-brand-100 text-brand-800`, `201 Created`).
      - `Motorista B (req #2, +15 ms)` → alerta `bg-danger-50 border-danger-200 text-danger-800` com `409 SLOT_TAKEN: "Esse horário acabou de ser reservado. Escolha outro."`

---

### Cena 3 — Prazo de confirmação (`pendingExpiresAt`) e ação do dono no `/dashboard`

- **Título da cena (`<h2>`):** `"3. Prazo de confirmação (pendingExpiresAt) e decisão no painel do dono"`
- **Resumo operacional:** `"Reservas pendentes seguram o box por um prazo calculado. Se o dono confirma no painel, a vaga é garantida; se o prazo vence sem resposta, o sistema expira a reserva e libera o box."`
- **Visão por papel:**
  - **Motorista:** reserva sem criar conta ou senha, recebe o link privado `/reserva/{manageToken}` (assinado via `HMAC-SHA256`) e acompanha o status `Aguardando` (`bg-warning-100 text-warning-800`) com o horário-limite de confirmação visível.
  - **Lava-jato:** vê um banner de pendentes no topo do `/dashboard` e confirma com 1 toque (`POST /api/owner/bookings/{id}/confirm`), ou ativa a confirmação automática (`autoConfirmBookings: true`) para que toda reserva já nasça `Confirmada`.
  - **Bastidores:** o backend calcula `pendingExpiresAt = max(createdAt + 30min, min(createdAt + 24h, startsAt - 2h))`. Quando `now >= pendingExpiresAt`, a listagem ou o job de manutenção transiciona a reserva para `CANCELLED` com `cancelledBy: "SYSTEM"`, libera o box imediatamente e enfileira o aviso `BOOKING_EXPIRED`.
- **Palco visual e animação:**
  - **Controles interativos da cena (`min-h-11`):**
    - `"Dono confirma a tempo"` (padrão)
    - `"Prazo pendingExpiresAt expira"`
  - **Elemento gráfico (Tela dividida: `/reserva/{token}` do Motorista ↔ `/dashboard` do Dono):**
    - Card da reserva no Box 1 às `14:00` com cronômetro `tabular-nums` e fórmula visual `max(+30 min, min(+24 h, início - 2 h))`.
    - No modo `"Dono confirma a tempo"`: o botão simulado `"Confirmar reserva"` no `/dashboard` pulsa suavemente e o badge muda de `Aguardando` (`bg-warning-100 text-warning-800`) para `Confirmada` (`bg-brand-100 text-brand-800`).
    - No modo `"Prazo pendingExpiresAt expira"`: o relógio atinge o limite, o badge muda para `Cancelada` (`bg-slate-100 text-slate-600`, `"Expirada pelo sistema · cancelledBy: SYSTEM"`), e o slot das `14:00 · Box 1` volta para `Livre na grade pública` (`bg-success-50 text-success-800`).

---

### Cena 4 — "Carro pronto" (`READY`) e fila transacional de avisos WhatsApp

- **Título da cena (`<h2>`):** `"4. Status 'Carro pronto' e fila transacional de avisos por WhatsApp"`
- **Resumo operacional:** `"Quando o dono marca o carro como pronto, o aviso é gravado junto com o status no banco e despachado por fila resiliente com retentativas — sem nunca travar a operação."`
- **Visão por papel:**
  - **Motorista:** escolhe se quer receber avisos no WhatsApp (`whatsappOptIn`) ao reservar e pode ativar ou desativar o consentimento a qualquer momento em `/reserva/{token}` (`PUT /api/public/bookings/{token}/notifications`).
  - **Lava-jato:** ao concluir o serviço no box, toca em `"Marcar carro pronto"` (`POST /api/owner/bookings/{id}/ready`). O card muda para `Carro pronto` (`bg-success-100 text-success-800`) e o cliente é avisado sem o dono precisar digitar mensagem manual.
  - **Bastidores:** padrão Transactional Outbox na tabela `notification` (`UNIQUE(booking_id, kind)`). O registro nasce `PENDING` na mesma transação da mudança de status e é despachado em background (`after()` + cron `/api/internal/notifications/dispatch` a cada 10 min). Suporta 6 eventos (`BOOKING_RECEIVED`, `BOOKING_CONFIRMED`, `REMINDER` 1h antes, `CAR_READY`, `BOOKING_CANCELLED_BY_OWNER`, `BOOKING_EXPIRED`) com até 3 tentativas (espera de `5 min` e `30 min`). Se o cliente desligou `whatsappOptIn` ou o estado mudou, o aviso vira `SKIPPED`.
- **Palco visual e animação:**
  - **Controles interativos da cena (`min-h-11`):**
    - `"Entrega imediata (SENT)"` (padrão)
    - `"Falha de rede + Retentativa (5 min / 30 min)"`
    - `"Cliente sem opt-in (SKIPPED)"`
  - **Elemento gráfico (Pipeline de 3 colunas: Painel do Dono → Outbox `notification` → WhatsApp do Motorista):**
    - Etapa 1: Card do Box 1 com badge `Carro pronto` (`bg-success-100 text-success-800`).
    - Etapa 2: Registro na fila `notification` (`kind: "CAR_READY"`) animando a transição `PENDING` → `SENT` (ou `RETRY 1/3 (+5 min)` → `SENT`, ou `SKIPPED`).
    - Etapa 3: Prévia limpa da mensagem estruturada (template com 4 variáveis: `{{1}}` nome, `{{2}}` lava-jato, `{{3}}` data/hora, `{{4}}` link `/reserva/{token}`), destacando que falhas externas da Meta Cloud API nunca revertem o status `READY` da reserva.

---

### Cena 5 — Cancelamento liberando o box na hora e ciclo de privacidade LGPD

- **Título da cena (`<h2>`):** `"5. Cancelamento com liberação imediata do box e ciclo de vida LGPD"`
- **Resumo operacional:** `"Cancelamentos até 2 horas antes devolvem a vaga para a agenda no mesmo segundo. Após o serviço, prazos automáticos expiram links públicos e anonimizam dados pessoais."`
- **Visão por papel:**
  - **Motorista:** pode cancelar pelo link `/reserva/{token}` até 2 horas antes do horário agendado (`cancelDeadline = startsAt - 2h`, `POST /api/public/bookings/{token}/cancel`), sem burocracia.
  - **Lava-jato:** recupera o horário imediatamente na grade pública se o cliente cancelar dentro da janela, evitando box ocioso; e conta com exclusão total de conta em cascata (`DELETE /api/owner/account` mediante confirmação de senha).
  - **Bastidores:** o job `/api/internal/maintenance` (`src/server/maintenance/purge.ts`, acionado diariamente pelo cron e oportunisticamente a cada hora) executa o ciclo de retenção LGPD:
    1. **No ato do cancelamento (`T = 0`):** `status: "CANCELLED"`, `cancelledBy: "CUSTOMER"`; reservas canceladas são ignoradas por `getAvailableSlots`, liberando o box na hora.
    2. **Após 24 horas (`T + 24h`):** sessões expiradas e registros de `rate_limit_hit` (onde o IP já é guardado apenas como hash HMAC) são apagados.
    3. **Após 30 dias do fim (`endsAt + 30 dias`):** o link `/reserva/{token}` expira automaticamente e passa a responder `404 NOT_FOUND`.
    4. **Após 12 meses (`startsAt + 12 meses`):** a reserva é anonimizada (`customer.name` → `"Cliente anonimizado"`, `whatsapp` → `""`, `plate` e `carModel` → `null`, `whatsappOptIn` → `false`), os registros da tabela `notification` são apagados e cadastros `Customer` sem reservas ativas são removidos.
- **Palco visual e animação:**
  - **Controles interativos da cena (Linha do tempo com 4 marcos clicáveis `min-h-11`):**
    1. `"1. Cancelamento (até -2h)"`
    2. `"2. +24 horas (Sessões e Rate Limit)"`
    3. `"3. +30 dias (Expiração do link)"`
    4. `"4. +12 meses (Anonimização LGPD)"`
  - **Elemento gráfico (Inspeção ao vivo do registro no banco + estado do Box):**
    - Ao selecionar `"1. Cancelamento (até -2h)"`: mostra o badge mudando para `Cancelada` (`bg-slate-100 text-slate-600`) e o `Box 1 · 15:00` mudando simultaneamente para `Horário liberado na grade` (`bg-success-100 text-success-800`).
    - Ao selecionar `"3. +30 dias"`: mostra a rota `/reserva/{token}` retornando `404 Link expirado`.
    - Ao selecionar `"4. +12 meses (Anonimização LGPD)"`: uma transição destaca os campos de PII sendo substituídos no registro da reserva:
      - `customer.name`: `"Carlos Silva"` → `"Cliente anonimizado"`
      - `whatsapp`: `"11999990000"` → `""` (vazio)
      - `plate` / `carModel`: `"ABC1D23 · Hatch Prata"` → `null`
      - `status` e `startsAt`: preservados apenas para histórico estatístico anônimo do box.

---

## 5. Especificação de Animações CSS e `prefers-reduced-motion`

Para manter o bundle leve e zero dependências externas de animação, todas as transições devem usar CSS/Tailwind nativo:

- **Troca de cena:** transição suave de opacidade e deslocamento vertical curto (`transition-all duration-300 ease-out motion-reduce:transition-none`).
- **Pulso discreto em elementos ativos do palco:**
  - Usar animação CSS controlada ou classes Tailwind com `motion-reduce:animate-none`.
  - Nunca piscar texto rápido nem usar `animate-bounce` agressivo.
- **Detecção de `prefers-reduced-motion` no React (`OperationWalkthrough.tsx`):**
  ```tsx
  // No mount do client component, verificar window.matchMedia("(prefers-reduced-motion: reduce)")
  // Se matches === true, desativar o auto-avanço inicial (setIsPlaying(false))
  ```
- **Interação do usuário pausa o timer:**
  - Qualquer clique em aba (`1..5`), botão `"Anterior"`, `"Próximo"`, filtro de papel ou botão de cenário interno pausa o auto-avanço (`setIsPlaying(false)`), garantindo que a cena nunca mude sozinha enquanto o usuário está lendo ou interagindo.
  - Clicar no botão `"Reproduzir"` (`Play`) retoma o timer de 7 segundos por cena.

---

## 6. Navegação, SEO e Acessibilidade (Checklist para `@frontend`, `@seo` e `@qa`)

- [ ] **Rota pública:** `/como-funciona` (`src/app/como-funciona/page.tsx`) renderizada com `metadata` próprio (`title`, `description`, `alternates.canonical: "/como-funciona"`, `openGraph` e `twitter` apontando para `/brand/og-image.png`).
- [ ] **Descoberta:** link `"Como funciona"` presente no cabeçalho público (`SiteHeader` / navegação da home e páginas institucionais), no rodapé (`SiteFooter`) e incluído em `src/app/sitemap.ts`.
- [ ] **Regra do botão primário único:** apenas o link `"Buscar lava-jatos"` no CTA final usa `bg-brand-600 text-white`. Nenhum controle do player, aba ou simulação usa `bg-brand-600` como fundo de botão.
- [ ] **5 cenas completas:** Busca/30 km + fallback (1), Grade por Box + almoço + trava `409 SLOT_TAKEN` (2), `pendingExpiresAt` + `/dashboard` (3), `Carro pronto` + fila Outbox WhatsApp (4), Cancelamento liberando box na hora + ciclo LGPD 24h/30d/12m (5).
- [ ] **Controles do player acessíveis:** abas `role="tablist"` / `role="tab"` (`1..5`), botão `Play / Pausar` com `aria-pressed`, botões `Anterior` e `Próximo`, filtro por papel (`Todos`, `Motorista`, `Lava-jato`, `Bastidores`) com `aria-pressed`, todos com `min-h-11` (`44px`).
- [ ] **`prefers-reduced-motion`:** auto-avanço inicia pausado quando `prefers-reduced-motion: reduce` está ativo e classes `motion-reduce:animate-none motion-reduce:transition-none` estão aplicadas.
- [ ] **Contraste AA e zero prova social:** nenhum `text-slate-400`, nenhum `text-subtle` sobre `bg-surface`, nenhum depoimento, estrela ou número fictício de clientes.
