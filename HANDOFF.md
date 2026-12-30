# Passagem de contexto — Reservajato (atualizado 08/12/2026)

## Atualização 09/12/2026 — US23: avisos de reserva só por push (aprovada pela QA, SEM commit)
- Lava-jato ativo: nenhum aviso de reserva por WhatsApp (cliente nem dono); só push no app. WHATSAPP pendente na fila vira SKIPPED.
- Perfil não ativado (UNCLAIMED/CLAIM_PENDING): código de verificação e "não foi você?" seguem por WhatsApp/e-mail (US18).
- Saíram: opt-in do passo 4, "Parar avisos" em /reserva, interruptor do dono, rota PUT /notifications, `ownerAlert.ts`. Linha OWNER_* PUSH nasce na transação da reserva/cancelamento. Sem migração.
- Risco aceito: iPhone/navegador sem aviso → Web Push é item 0 (prioridade alta) em `docs/backlog.md`.

## Atualização 08/12/2026 — app Android + push (US21) e iPhone via PWA (US22), aprovados pela QA, SEM commit
- **App:** Expo SDK 58 híbrido em `mobile/` (abas Buscar / Minhas reservas nativa / Painel, WebView do site,
  ponte app↔site, sem conexão, voltar do Android). Contrato: `docs/mobile/architecture.md`.
- **Decisão do usuário:** só **Google Play** por enquanto (US$ 25); iPhone usa o site/PWA. Config iOS pronta e parada.
- **Push:** Expo Push → FCM. Tabelas `push_subscription` (ligada à reserva ou à sessão do dono) e `push_ticket`;
  canal `PUSH` na fila `notification`. 4 migrações novas `20261208*` (aplicadas no dev e no test).
  Em produção o envio exige `EXPO_ACCESS_TOKEN` (e "Enhanced Push Security" ligado no Expo).
- **PWA:** `src/app/manifest.ts`, ícones em `public/brand/pwa/`, dica de instalação só no Safari do iPhone.
- **Time novo:** `mobile`, `android`, `ios`, `push`, `dba` (dono de `prisma/`). Ciclo com RED da qa e `/code-review` do líder.
- **Segurança:** `docs/security/us21-mobile-push-review.md` (tudo fechado/aceito; M21-01.2 no backlog).
- **Falta com o usuário:** commit/push; conta Expo (`eas login`, `eas init` → `EAS_PROJECT_ID`); Firebase
  (`GOOGLE_SERVICES_JSON` e chave FCM v1 no EAS); `EXPO_ACCESS_TOKEN` na Vercel; environment `mobile-release`
  com `EXPO_TOKEN` no GitHub; Google Play Console; build `eas build -p android --profile preview` (APK) e
  `production` (AAB) → faixa interna. Passo a passo: `docs/mobile/android.md`, `docs/ops/mobile-release.md`.
- Ver o app sem conta: Android Studio (emulador) + Expo Go em `exp://10.0.2.2:8081` com `npx expo start` em `mobile/`.


Leia primeiro: `CLAUDE.md` (regras do time, donos de pasta, ciclo, idioma). Este arquivo resume o estado
atual e o que falta. Escreva em português com o usuário; código em inglês.

## Atualização 03/12/2026 (commit `9c407c2`, ainda sem push)
- Entregue e aprovado pela QA: **US19** (mapa Lista|Mapa na busca), **US18.17-19** (contato oficial
  compartilhado → suporte), **US20** (aviso WhatsApp ao dono), correções de segurança **R13**
  (ArcGIS removido; Nominatim só com `geocode=1` no envio da busca, 1 req/s global), testes sem
  dependência de data e trava (advisory lock) no `reservajato_test` compartilhada por vitest e e2e.
- **Meta:** 6 modelos antigos aprovados (`reservajato_reserva_expirada` recategorizado como Marketing →
  reescrever); `reservajato_dono_nova_reserva` e `reservajato_dono_cancelamento` em análise;
  `reservajato_codigo_verificacao` (Autenticação) recusado na conta de teste → só com número real.
- **Com o usuário:** `git push`; login na Vercel (redirect apex 307→308); cadastrar o celular como
  destinatário de teste na Meta antes de `WHATSAPP_PROVIDER=meta`; GoDaddy (DNS + caixa suporte@);
  apagar `src/components/site/CarWashMiniMap.tsx` (sem uso; exclusão bloqueada para agentes).
- Banco local de dev tem 1.800 perfis de BH geocodificados pelo ArcGIS (dados de teste locais; o script
  agora usa Nominatim). Em produção nada foi geocodificado.
- Se o `#geral` aparecer vazio: linha com bytes nulos em `.team/channels/geral.jsonl` (limpar com `tr -d '\000'`).
- Navegador de automação desta sessão: Chromium com perfil em
  `/tmp/claude-1000/-home-marcos-Workspace-lavajato-team-agent/783d7ffd-529b-4193-991f-7837067af58f/scratchpad/browser-profile`,
  porta 9222, logado só na Meta. O perfil antigo (seção abaixo) não existe mais.

## Produto
Reservajato (antes "Lavajato.app"): **plataforma de dois lados** que conecta motoristas a lava-jatos.
- **Motorista:** busca na `/` (por endereço, bairro, cidade, serviço e distância gratuita `"Perto de mim"`), página pública `/l/<slug>`, link privado `/reserva/<token>`.
- **Fornecedor (lava-jato):** página comercial `/para-lava-jatos`, painel `/dashboard` (agenda por box, serviços, horários, bloqueios, avisos WhatsApp).
- **Monetização inicial:** uso gratuito para retenção + **anúncios/destaques patrocinados** primeiro, depois planos/assinaturas (ver `docs/backlog.md`).

## Entregas recentes nesta sessão (já commitadas na `main`, após `98f8ba3`)
- **Agente `seo` (Sofia):** `.claude/agents/seo.md`, `CLAUDE.md`, `guard.py`, `sensors.py`, `chat.mjs`, `autopilot.mjs` e monitor (`http://localhost:4545`).
- **US15 (Marketplace `/` + `/para-lava-jatos`):** home focada no motorista, `/para-lava-jatos` para donos, `GET /api/public/car-washes`.
- **US16 (Expiração de `PENDING` — substituiu D2):** `pendingExpiresAt`, `CancelledBy.SYSTEM`, `NotificationKind.BOOKING_EXPIRED` (template `reservajato_reserva_expirada` alinhado em `templates.ts`), expiração preguiçosa e no cron `/api/internal/maintenance`.
- **US17 (Busca dinâmica + distância gratuita):** `CarWash.latitude`/`longitude`, seed de dev com 8 lava-jatos (`prisma/seed.mjs`), geocodificação best-effort via Nominatim, `distanceKm` (Haversine) com raio de 30 km e fallback dos 5 mais próximos (`nearMe.fallback` em `b392986`/`ffa40fc`), ordenação por distância em toda busca quando a localização é conhecida, dropdown instantâneo, `"Buscar em todas as cidades"`, botão `"Perto de mim"` (`Permissions-Policy: geolocation=(self)`) e link `"Ver no mapa"`.
- **Promoção do tema da porta 3800 (`tema-concorrentes` → `main` em `848dc6d`):** barra mobile fixa `MobileBookingBar.tsx`, selo `"Aberto agora"` + horários expansíveis em `/l/[slug]`, hero mobile compacto e correções de responsividade mobile (`360px`) em `CarWashDirectorySearch.tsx` e `InfoSections.tsx`.
- **Documentação animada da operação (`/como-funciona`):** `src/app/como-funciona/page.tsx`, `src/app/como-funciona/copy.ts`, `src/components/site/OperationWalkthrough.tsx`, `docs/design/operation-walkthrough.md`, linkada em `SiteHeader`, `MobileMenu`, `SiteFooter` e `src/app/sitemap.ts`, com teste E2E em `e2e/how-it-works.spec.ts`.
- **SEO P0/P1:** `SITE_URL` + `metadataBase`, `src/app/robots.ts`, `src/app/sitemap.ts` (`listIndexableCarWashSlugs()`, `/como-funciona`), `canonical`, `noindex` em `/entrar`, `/cadastro`, `/dashboard` e `/?q=`, e JSON-LD (`WebSite`, `FAQPage`, `AutoWash`).
- **WhatsApp Meta (`b249692` + modo gratuito 24h inspirado no `forge-bot`):** Graph API padrão `v25.0` (`WHATSAPP_GRAPH_VERSION`), suporte a `WHATSAPP_MESSAGE_MODE` (`template` padrão, `text` gratuito na janela de 24h da Meta, e `auto` que tenta `text` primeiro e faz fallback automático para `template` no erro `131047`), `formatNotificationText` em `src/server/notifications/templates.ts`, e testes unitários em `tests/notifications/metaProvider.test.ts`.
- **Refatoração DRY:** `normalizeSearchText` centralizado em `src/lib/text.ts` (usado por `src/server/public/carWash.ts` e `CarWashDirectorySearch.tsx`), `formatDateTime` delegando para `formatDateTimeInTimezone` e `getTodayWeekday` reutilizando `getLocalNow`.
- **Monitor (`/sala`, `/fluxo`):** `tools/agent-monitor/server.mjs` (com endpoint `/health` e rastreamento de turno/tarefas `doing`), `office-pixel.html`, `office.html` e `room.html` com destaque **verde** no menu "Time" para quem está executando no momento, avatares fidedignos à função atual na bancada e card "Saúde do sistema".
- **Design:** `docs/design/competitive-review.md` e `docs/design/operation-walkthrough.md`.

## Onde está no ar
- Produção: https://www.reservajato.com.br (apex `reservajato.com.br` redireciona 307 para o www) e
  https://reservajato.vercel.app. Funções em `gru1` (São Paulo), junto do banco.
- Smoke test feito em produção: cadastro → login → página pública → exclusão de conta OK (banco vazio).

## Contas (tudo do Reservajato usa UM usuário: `marcossangomes`)
- GitHub: `marcossangomes/reservajato` (privado). Remote `origin` = HTTPS. O repositório
  `marcosangomes-wq/reservajato` NÃO é usado (só tem "Initial commit").
- Vercel: time `marcossangomes-projects`, projeto `reservajato`, plano **Hobby** (só cron diário).
  Login da Vercel ligado ao GitHub `marcossangomes` (o `marcosangomes-wq` saiu do login; o app da Vercel
  continua instalado nele porque o projeto `diesel-seminovos-md` usa).
- Banco: Neon `reservajato-db` (gru1, Free, Auth desligado), criado pela integração da Vercel.
- Domínio: GoDaddy (DNS lá; nameservers domaincontrol.com). E-mail GoDaddy (secureserver) já ativo.
- Suporte: `suporte@reservajato.com.br` (SUPPORT_EMAIL em `src/app/site.ts`; precisa existir na GoDaddy).

## Variáveis na Vercel (Production; Preview tem segredos próprios)
`DATABASE_URL` (pooler), `DATABASE_URL_UNPOOLED` (direta, usada nas migrações pelo script `vercel-build`),
outras `DATABASE_*` da integração, `BOOKING_TOKEN_SECRET` e `CRON_SECRET` (Secret, 64 chars, gerados
sem exibição e trocados uma vez porque o Grammarly estava ativo no navegador), `APP_BASE_URL` =
`https://www.reservajato.com.br` (só vale a partir do próximo deploy), `WHATSAPP_PROVIDER=log`.
Nunca exiba nem grave valores de segredos.

## Pendências (ordem sugerida)
1. **Push** dos commits locais (incluindo US15, US16, US17, SEO P0/P1 e este arquivo; há 2 novas migrações em `prisma/migrations/` — o `vercel-build` roda `prisma migrate deploy`). O push é bloqueado para
   agentes (`deny` em `.claude/settings.json`); o usuário roda `git push` num terminal normal (o `!`
   trava esperando login). O push dispara deploy e ativa o novo `APP_BASE_URL`.
2. **GoDaddy DNS** (o usuário faz; a GoDaddy bloqueia navegador automatizado):
   - CNAME `_domainconnect` → voltar para `_domainconnect.gd.domaincontrol.com` (foi editado por engano).
   - CNAME `www` → `3e50884f2568e0dd.vercel-dns-017.com` (hoje aponta para `@`; funciona, mas o CNAME é o correto).
   - Criar a caixa `suporte@reservajato.com.br` no e-mail da GoDaddy.
3. **WhatsApp (Meta)** — usuário JÁ LOGADO na Meta no navegador de automação. Decisão: portfólio e app
   NOVOS "Reservajato", separados da Itskynet. Passos em `docs/whatsapp-setup.md`:
   portfólio (nome Reservajato, e-mail suporte@reservajato.com.br) → app tipo WhatsApp → número de teste
   grátis + celular do usuário como destinatário → 5 templates `reservajato_*` (Utility, pt_BR) →
   usuário do sistema + token permanente → na Vercel: `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`,
   `WHATSAPP_TEMPLATE_LANG=pt_BR`, `WHATSAPP_PROVIDER=meta`. Peça confirmação antes de criar recursos,
   aceitar termos ou cadastrar pagamento. Número real: o usuário precisa de um chip próprio (não temos).
   Cron de 10 min (lembrete/novas tentativas): cron-job.org chamando
   `GET /api/internal/notifications/dispatch` com `Authorization: Bearer <CRON_SECRET>` — ao configurar,
   gere um CRON_SECRET novo e grave nos dois lugares (o atual é Secret e não pode ser lido).
   Referência útil (outro projeto do usuário, NÃO reutilizar número/app): `~/Workspace/action-plan/forge-bot`
   (bot WhatsApp da Itskynet: webhook assinado, conversa por botões). Não ler `pin_whatsapp.txt` nem tokens.
4. **Operação do dia (US15, proposta, aguardando respostas do usuário)**: novos estados Chegou/no box
   (check-in a partir de 30 min antes), Entregue (baixa, com forma de pagamento só anotada), Não veio
   (15 min de tolerância), encaixe; "Carro pronto" só após check-in (trava pedida pelo usuário: nunca
   finalizar carro com horário no futuro). Perguntas abertas: anotar pagamento na baixa? tolerâncias 15/30?
   encaixe agora?
5. Texto da tela de cadastro deixar claro que é só para o DONO do lava-jato (cliente nunca cria conta).
6. Redirect apex 307 → trocar para 308 em Vercel → Domains.
7. Segurança em aberto (docs/security/owasp-review.md): SEC-09 CSP, SEC-13 npm audit (prisma CLI),
   SEC-18 seed sem trava de produção, SEC-14 troca/recuperação de senha.
8. Renomear a pasta local para `~/Workspace/reservajato` por último (copiar a memória em
   `~/.claude/projects/-home-marcos-Workspace-lavajato-team-agent/memory` para o novo caminho).

## Navegador de automação
Chromium do Playwright com perfil temporário em
`/tmp/claude-1000/-home-marcos-Workspace-lavajato-team-agent/8c4b1815-8e20-49f7-bde2-d62f51d1c553/scratchpad/vercel-profile`,
porta de depuração `127.0.0.1:9222` (`chromium.connectOverCDP`). Está logado em Vercel, GitHub
(marcossangomes), Google e Meta. Extensões vieram pela sincronização do Google: **Grammarly foi
desligado** (pode ler campos); outra abre `sound-ultimate.com` sozinha. Ao terminar: fechar o navegador e
APAGAR esse perfil. GoDaddy bloqueia esse navegador (Akamai) — não tente contornar.

## Armadilhas conhecidas
- Hook `.claude/hooks/guard.py` bloqueia qualquer comando Bash com o texto `next build`/`npm run build`
  sem `NEXT_DIST_DIR` (falso positivo ao editar package.json: use o editor). Mudar o guard exige ok do usuário.
- Builds locais sempre com `NEXT_DIST_DIR=.next-<nome>` e porta própria; a 3000 é do usuário.
- Banco local: container Docker `reservajato-db` (usuário/senha dev, bancos `reservajato` e
  `reservajato_test`). Se cair: `docker start reservajato-db`.
- `.env` não pode ser lido por agentes. Prisma confirma o banco com `npx prisma migrate status`.
- Vercel pede verificação por e-mail para revelar variáveis: para trocar um valor, apague e recrie.
- Economia de tokens: QA roda só os testes da mudança (suíte completa antes de release ou se pedido).
- Último estado dos testes: **343/343 Vitest** (`reservajato_test`, 0 skips) e **42/42 Playwright** (`reservajato_test`, 0 skips).
- Pendências novas no radar: **SEO P2** (`/lava-jatos/[cidade]` em `docs/seo/audit-and-plan.md`) e **anúncios/destaques patrocinados** (`docs/backlog.md`). Nota: `Mobbin MCP` exige plano pago.
