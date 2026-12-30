# Reservajato

Plataforma de dois lados que conecta motoristas a lava-jatos: o motorista busca um lava-jato, vê
horários realmente livres e reserva pelo celular, sem instalar nada; o dono do lava-jato gerencia
tudo num painel. (Nome anterior: "Lavajato.app"; o nome da pasta local ainda é `lavajato-team-agent`.)

Este README é o dossiê do projeto e vale como ponto de partida. Fontes de verdade mais detalhadas:
`CLAUDE.md` (regras do time), `HANDOFF.md` (estado e pendências), `docs/api.md` (contrato da API) e
`docs/user-stories.md` (histórias US01 a US17). Itens marcados com **[PENDENTE]** ainda não existem
ou não foram feitos.

## 1. O que é

- **Motorista:** busca na `/` (endereço, bairro, cidade, serviço e distância gratuita com o botão
  "Perto de mim"), abre a página pública `/l/<slug>`, reserva em 4 passos (serviço, dia, horário,
  dados) e gerencia a reserva num link privado `/reserva/<token>`. Cliente nunca cria conta.
- **Dono do lava-jato:** página comercial `/para-lava-jatos`, cadastro e login, painel `/dashboard`
  (agenda por box, confirmar/cancelar, "carro pronto", serviços, boxes, horários, bloqueios) e
  `/dashboard/configuracoes` (perfil, exclusão de conta).
- **Modelo de negócio:** uso gratuito no começo; primeiro anúncios e destaques patrocinados na busca,
  depois planos/assinaturas (ver `docs/backlog.md`). Nada disso está implementado **[PENDENTE]**.
- **Fora do escopo por enquanto:** pagamento Pix, fidelidade, app de loja, remarcação por link
  (lista completa em `docs/backlog.md`).

### Regras de negócio críticas (nunca quebrar)

1. Nunca mostrar ou aceitar horário com o lava-jato fechado (funcionamento, almoço, feriados, bloqueios).
2. Nunca permitir duas reservas sobrepostas no mesmo box; a checagem é no banco, não só na tela.
3. A duração do serviço define o tamanho do slot (o serviço inteiro precisa caber antes de fechar/almoço).
4. Horário no passado nunca aparece como disponível.
5. Reserva cancelada libera o horário na hora.

Datas ficam em UTC no banco e são exibidas em `America/Sao_Paulo` (ou no fuso do lava-jato).

## 2. Status atual e links

Estado conforme `HANDOFF.md` (28/11/2026):

| Item | Situação |
|---|---|
| Produção | https://www.reservajato.com.br (o apex `reservajato.com.br` redireciona 307 para o www) e https://reservajato.vercel.app |
| Região das funções | `gru1` (São Paulo), junto do banco |
| Smoke test em produção | cadastro, login, página pública e exclusão de conta OK |
| Avisos de reserva | por push no app (US21/US23, `PUSH_PROVIDER` + `EXPO_ACCESS_TOKEN`). WhatsApp só para código de verificação e avisos "não foi você?" (US18): em produção `WHATSAPP_PROVIDER=log`, Meta ainda não configurada **[PENDENTE]** |
| Cron de 10 min (lembrete e novas tentativas) | **[PENDENTE]** cron-job.org ainda não configurado |
| Push dos commits recentes e deploy | **[PENDENTE]** o push é feito pelo usuário (bloqueado para agentes) |
| DNS (CNAME `www`, `_domainconnect`) e caixa `suporte@` na GoDaddy | **[PENDENTE]** ajustes manuais do usuário |
| Último estado dos testes registrado | 343 Vitest e 42 Playwright passando (`HANDOFF.md`) |

## 3. Arquitetura

```mermaid
flowchart LR
  Driver[Motorista - celular] -->|HTTPS| Vercel
  Owner[Dono - painel] -->|HTTPS| Vercel
  subgraph Vercel [Vercel Hobby - gru1]
    Pages[Next.js App Router - páginas]
    API[Route handlers /api/*]
    Proxy[src/proxy.ts]
  end
  Pages --> API
  API --> Server[src/server + src/lib/scheduling]
  Server -->|Prisma| Neon[(Postgres Neon - gru1)]
  Server -->|geocodificação best-effort| Nominatim[Nominatim / OpenStreetMap]
  Server -->|outbox + push provider| Expo[Expo Push - FCM/APNs]
  Server -->|só verificação US18| Meta[WhatsApp Cloud API - Meta]
  Meta -->|webhook assinado| API
  VercelCron[Vercel Cron 1x/dia] -->|Bearer CRON_SECRET| API
  CronJob[cron-job.org a cada 10 min - PENDENTE] -->|Bearer CRON_SECRET| API
```

- **Next.js 16 (App Router) + React 19 + TypeScript**, Tailwind 4, web mobile-first (`cacheComponents` ligado).
- **API** em `src/app/api/` (rotas públicas, do dono, de auth, internas de cron e o webhook do WhatsApp).
  Lógica em `src/server/` (auth, booking, owner, public, notifications, maintenance) e o cálculo de
  horários livres em `src/lib/scheduling/` (função pura, testada sem banco).
- **Banco:** PostgreSQL via Prisma 6. Modelos: `CarWash`, `Owner`, `Service`, `Bay`, `BusinessHours`,
  `TimeOff`, `Customer`, `Booking`, `Session`, `RateLimitHit`, `AppSecret`, `Notification`.
  Enums: `BookingStatus` (`PENDING`, `CONFIRMED`, `READY`, `CANCELLED`), `CancelledBy`,
  `NotificationKind`, `NotificationStatus`, `CarWashStatus` (`ACTIVE`, `UNCLAIMED`, `CLAIM_PENDING`, `REMOVED`).
  Busca do diretório usa migrations próprias (`directory_search*`, índice GiST `car_wash_earth_idx`
  que só existe na migration; mantê-lo em `migrate dev`).
- **Crons** (`vercel.json`): `/api/internal/maintenance` (diário, 06:00 UTC: retenção LGPD e expiração
  de `PENDING`) e `/api/internal/notifications/dispatch` (diário, 11:00 UTC, rede de segurança).
  Ambos exigem `Authorization: Bearer <CRON_SECRET>`.
- **Cabeçalhos de segurança** em `next.config.ts` (nosniff, X-Frame-Options DENY, Referrer-Policy,
  Permissions-Policy com `geolocation=(self)`, CSP básica, HSTS em produção).

### Estrutura de pastas e donos

| Pasta / arquivo | Conteúdo | Dono |
|---|---|---|
| `prisma/` | `schema.prisma`, `migrations/`, `seed.mjs` (8 lava-jatos de dev), `scripts/seed-perf.mjs` | backend |
| `src/server/`, `src/app/api/`, `src/lib/scheduling/`, `src/proxy.ts`, `next.config.ts`, `docs/api.md` | regras de negócio, API, contrato | backend |
| `src/app/` (exceto `api/`), `src/components/`, `public/` (exceto `brand/`) | páginas e componentes | frontend |
| `src/styles/`, `public/brand/`, `docs/design/` | tema e identidade | design |
| `tests/`, `e2e/`, `playwright.config.ts` | Vitest e Playwright | qa |
| `docs/` (exceto `api.md`, `design/`, `security/`, `ops/`, `seo/`) | histórias, backlog, WhatsApp | produto |
| `docs/security/` | relatório OWASP/LGPD | seguranca |
| `docs/seo/` | auditoria e plano de SEO | seo |
| `.github/`, `vercel.json`, `docs/ops/`, `README.md` | CI, deploy, runbooks, este arquivo | devops |
| `tools/` | monitor dos agentes e chat (ferramentas locais do líder) | ninguém |
| `.claude/` | agentes, hooks e comandos do time | líder |

Rotas de página: `/`, `/l/[slug]`, `/reserva/[token]`, `/para-lava-jatos`, `/como-funciona`,
`/entrar`, `/cadastro`, `/dashboard`, `/dashboard/configuracoes`, `/privacidade`, `/termos`,
mais `robots.ts` e `sitemap.ts`. Endpoints: ver `docs/api.md`.

## 4. Stack e serviços de terceiros

| Serviço | Para quê | Plano | Onde configura | Conta |
|---|---|---|---|---|
| GitHub | repositório privado `marcossangomes/reservajato`, CI (Actions) | grátis | github.com | `marcossangomes` |
| Vercel | hospedagem, builds, crons diários | Hobby (grátis), região `gru1` | vercel.com, projeto `reservajato` | `marcossangomes` (time `marcossangomes-projects`) |
| Neon | Postgres gerenciado `reservajato-db` (gru1, pooler), criado pela integração da Vercel | Free | console Neon / integração Vercel | via Vercel |
| GoDaddy | domínio `reservajato.com.br` (DNS) e e-mail | pago (domínio/e-mail) | painel GoDaddy | do usuário |
| Expo Push (FCM/APNs) | avisos de reserva por push no app (`EXPO_ACCESS_TOKEN`) | grátis | expo.dev **[PENDENTE]** | do usuário |
| Meta WhatsApp Cloud API | só código de verificação e avisos "não foi você?" (US18), número de teste | grátis no teste; conversas pagas pela Meta em produção | developers.facebook.com, portfólio/app "Reservajato" **[PENDENTE]** | do usuário |
| cron-job.org | despacho de avisos a cada 10 min (Hobby só aceita cron diário) | grátis | cron-job.org **[PENDENTE]** | do usuário |
| Nominatim / OpenStreetMap | geocodificação best-effort do endereço do lava-jato (`src/server/public/geocode.ts`) | grátis (uso moderado) | sem conta | n/a |
| Google Fonts (`next/font`) | fonte Manrope em `src/app/layout.tsx` | grátis | n/a | n/a |
| Receita Federal (dados abertos de CNPJ) | base para a carga nacional de lava-jatos | grátis | **[PENDENTE]** só planejado (US18) | n/a |
| Cloudflare | só citado em `docs/api.md` como opção de proxy/IP (`CLIENT_IP_HEADER`); não há túnel nem uso confirmado no repositório | n/a | n/a | n/a |

## 5. Rodando localmente

Pré-requisitos: Node 22 (versão usada no CI), npm, Docker (Postgres local).

```bash
# Banco local: container reservajato-db (bancos reservajato e reservajato_test)
docker start reservajato-db        # se o container já existe
cp .env.example .env               # depois preencha os valores localmente
npm ci                             # o postinstall roda prisma generate
npx prisma migrate dev             # ou: npm run db:migrate
npx prisma db seed                 # dados de dev; NUNCA em produção
NEXT_DIST_DIR=.next-meunome npm run dev -- -p 3700
```

Variáveis de ambiente (apenas nomes; valores nunca vão para o git):

| Variável | Para quê |
|---|---|
| `DATABASE_URL` | conexão do Prisma (em produção: URL com pooler) |
| `DIRECT_URL` / `DATABASE_URL_UNPOOLED` | conexão direta usada só nas migrações do `vercel-build` |
| `BOOKING_TOKEN_SECRET` | assina o link `/reserva/<token>` e o HMAC do rate limit (mínimo 32 caracteres) |
| `CRON_SECRET` | protege as rotas `/api/internal/*` |
| `APP_BASE_URL` | URL pública (`SITE_URL`, SEO; não monta mais link de aviso) |
| `VERIFICATION_PROVIDER` | `log` (padrão, não envia) ou `whatsapp` (envia o código de verificação pelo provider Meta) |
| `PUSH_PROVIDER`, `EXPO_ACCESS_TOKEN` | avisos de reserva por push (`expo` ou `log`); ver `docs/mobile/push.md` |
| `WHATSAPP_PROVIDER` | `log` (não envia) ou `meta`; só afeta verificação e avisos "não foi você?" |
| `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID` | credenciais da Cloud API (só com `meta`) |
| `WHATSAPP_TEMPLATE_LANG` | idioma dos templates (`pt_BR`) |
| `WHATSAPP_MESSAGE_MODE` | `template` (padrão), `text` (janela de 24h) ou `auto` |
| `WHATSAPP_GRAPH_VERSION` | versão da Graph API (padrão `v25.0`) |
| `WHATSAPP_VERIFY_TOKEN`, `WHATSAPP_APP_SECRET` | verificação e assinatura do webhook `/api/webhooks/whatsapp` |
| `CLIENT_IP_HEADER`, `TRUSTED_PROXY_HOPS` | origem do IP do cliente atrás de proxy (deixar vazias na Vercel) |
| `NEXT_PUBLIC_USE_MOCK_API` | `0` em produção e no CI (mock só para desenvolvimento de UI) |
| `NEXT_DIST_DIR` | pasta de build própria de cada agente (padrão `.next`) |

Portas e builds compartilhados: a porta **3000 é do usuário**; cada agente usa outra porta e
`NEXT_DIST_DIR=.next-<nome>` (já existem `.next-backend`, `.next-qa` etc.). O E2E usa a porta 3100
com build em `.next-qa`. O hook `.claude/hooks/guard.py` bloqueia build/start sem `NEXT_DIST_DIR`
e qualquer uso da porta 3000.

## 6. Testes

| Comando | O que roda |
|---|---|
| `npm test` | Vitest (`tests/**/*.test.ts`): `tests/scheduling/` (puro), `tests/api/` (handlers com banco), `tests/notifications/`, `tests/lib/` |
| `npm run test:watch` | Vitest em modo watch |
| `npm run e2e` | Playwright (`e2e/*.spec.ts`), viewport 360x740, `next build` + `next start` na porta 3100 |
| `npm run lint` | ESLint |
| `npx tsc --noEmit` | typecheck |

- Testes de API e E2E usam o banco **separado** `reservajato_test` (o helper recusa rodar em outro banco
  e apaga os dados entre testes). Preparo: `DATABASE_URL=<url do reservajato_test> npx prisma migrate deploy`.
  Detalhes em `tests/README.md`.
- Rodar só uma parte: `npx vitest run tests/scheduling` ou `npx playwright test e2e/directory.spec.ts`.
  Combinado do time: QA roda só os testes da mudança; suíte completa antes de release ou se pedida.
- **CI** (`.github/workflows/ci.yml`, em PR e push na `main`): Postgres 16 como serviço, `npm ci`,
  `prisma generate`, `prisma migrate deploy`, `tsc --noEmit`, lint, `npm test`, `npm run build`,
  Playwright Chromium e `npm run e2e`.

## 7. Deploy

- Hospedagem na Vercel (Hobby, `gru1`); o deploy sai do push na `main`. O push é feito pelo usuário.
  Commit e deploy só com aprovação do usuário.
- Build: script `vercel-build` = `prisma migrate deploy` (usando `DIRECT_URL`, ou `DATABASE_URL_UNPOOLED`,
  ou `DATABASE_URL`, nessa ordem) e depois `next build`. Nunca `migrate dev` nem seed em produção.
- Variáveis na Vercel (Production; Preview com segredos próprios, `WHATSAPP_PROVIDER=log` e banco
  separado): `DATABASE_URL`, `DATABASE_URL_UNPOOLED`, `BOOKING_TOKEN_SECRET`, `CRON_SECRET`,
  `APP_BASE_URL`, `WHATSAPP_PROVIDER` e, quando a Meta for ativada, as `WHATSAPP_*`.
- Domínios: `www.reservajato.com.br` (principal) e apex redirecionando. Falta trocar o redirect 307
  por 308 e ajustar o DNS na GoDaddy **[PENDENTE]**.
- Crons: o Hobby só aceita agendamento diário, por isso `vercel.json` tem dois crons diários. O despacho
  de 10 em 10 minutos deve rodar no cron-job.org com `GET /api/internal/notifications/dispatch` e
  `Authorization: Bearer <CRON_SECRET>` **[PENDENTE]**. Sem ele, avisos imediatos saem, mas o lembrete de 1 h não.
- Checklist completo, observabilidade e runbooks (banco fora, Meta recusando token/template, segredo
  vazado): `docs/ops/vercel-deploy.md`. Configuração da Meta: `docs/whatsapp-setup.md`.
  Monitoramento de erros e uptime ainda não está contratado **[PENDENTE]**.

## 8. Segurança e LGPD

- Senhas com scrypt; sessão por cookie; rate limit no banco (`RateLimitHit`) para login, reservas e busca.
- Link de reserva assinado por HMAC (`BOOKING_TOKEN_SECRET`); no máximo 3 reservas ativas por WhatsApp.
- Reserva e dados pessoais só pela API; respostas com dados pessoais usam `Cache-Control: no-store`.
- Webhook do WhatsApp com assinatura `x-hub-signature-256` quando `WHATSAPP_APP_SECRET` está definido.
- LGPD: job de retenção em `/api/internal/maintenance` (reservas com mais de 365 dias e rate limit
  antigo são purgados), exclusão de conta pelo dono, consentimento de WhatsApp com data (opt-in).
- Relatório OWASP em `docs/security/owasp-review.md` (achados SEC-01 a SEC-24, 7 rodadas). Em aberto:
  SEC-09 (CSP sem `script-src`), SEC-13 (`npm audit` do CLI do Prisma), SEC-18 (seed sem trava de produção),
  SEC-14 (recuperação de senha). Os textos de `/privacidade` e `/termos` são provisórios e pedem
  revisão jurídica **[PENDENTE]**.

## 9. Time de agentes e ferramentas

O projeto é construído por um time de agentes de IA (Claude Code) coordenado pelo `lider`, que
conversa com o usuário. Definições em `.claude/agents/`: `produto`, `design`, `backend`, `frontend`,
`qa`, `seguranca`, `devops` e `seo`. Cada agente só edita a própria pasta (tabela da seção 3).

Ciclo de uma entrega: usuário pede, `lider` faz triagem e cria tarefas, `produto` escreve a história,
`design` (se há tela nova), `qa` escreve o teste falhando antes (só em regra crítica de agenda/reserva),
`backend` e `frontend` em paralelo contra `docs/api.md`, `lider` roda `/code-review` no diff, `design` revisa,
`seguranca` audita, `qa` aprova (definição de pronto), `devops` valida CI/deploy, `lider` entrega.
Decisão de produto, preço, hospedagem, commit/deploy ou apagar dados sempre para e marca `@lider`.

Ferramentas locais (`tools/`):

- Chat #geral: `npm run -s chat -- post <nome> "mensagem"`, `npm run -s chat -- read 40`,
  `npm run -s chat -- read --for <nome>` (dados em `.team/`, fora do git).
- Monitor em `http://localhost:4545` (`node tools/agent-monitor/server.mjs`): `/sala` (escritório em
  pixel art), `/fluxo` (cadeia da entrega), `/health`. Porta alterável com `MONITOR_PORT`.
- Piloto automático: `npm run -s autopilot -- on|off|status` e quadro de tarefas
  `npm run -s tasks -- list|add|move`; o comando `/autopilot` (`.claude/commands/autopilot.md`) roda um
  ciclo do líder, com interruptor de segurança e orçamento de agentes por hora.
- Hooks (`.claude/hooks/`): `guard.py` impõe a pasta de cada agente e bloqueia build/servidor sem
  `NEXT_DIST_DIR` ou na porta 3000; `sensors.py` roda o lint após cada edição e posta "terminou" no
  #geral quando um agente encerra. As permissões ficam em `.claude/settings.json` (inclui bloqueio de push).

## 10. Roadmap e pendências

Próximos passos (de `HANDOFF.md`, `docs/backlog.md` e `docs/seo/audit-and-plan.md`):

1. Push, deploy e ajustes de DNS/e-mail na GoDaddy (ação do usuário).
2. WhatsApp real: portfólio e app Meta "Reservajato", número de teste, 1 template `reservajato_codigo_verificacao` (Autenticação; avisos de reserva não precisam de template),
   token permanente, `WHATSAPP_PROVIDER=meta`; número próprio exige um chip dedicado.
3. cron-job.org para o despacho a cada 10 minutos (com novo `CRON_SECRET` gravado nos dois lugares).
4. **Carga nacional de lava-jatos** a partir dos dados abertos de CNPJ da Receita Federal e **perfis não
   reivindicados (US18)**: o status `UNCLAIMED` já existe no schema, mas ainda não é exposto.
5. Operação do dia: estados Chegou/no box, Entregue e Não veio, com a trava de "Carro pronto" após
   check-in (proposta aguardando respostas do usuário).
6. Monetização: anúncios/destaques patrocinados, depois planos e assinaturas.
7. Área do motorista, avaliações pós-atendimento, remarcação por link, recuperação de senha, Pix.
8. SEO P2 (`/lava-jatos/[cidade]`), monitoramento de erros e uptime, revisão jurídica dos textos legais.
9. Itens de segurança em aberto (seção 8) e renomear a pasta local para `reservajato` por último.
