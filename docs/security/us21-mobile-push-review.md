# Revisão de segurança: US21 (app Android Expo + push) e US22 (PWA iPhone)

- Autor: Sérgio (segurança). Tarefa #44.
- Data: 2026-12-08
- Escopo: `POST/DELETE /api/push/subscriptions` (`src/app/api/push/subscriptions/route.ts`,
  `src/server/notifications/pushSubscriptions.ts`), envio (`src/server/push/`, `src/server/notifications/outbox.ts`),
  LGPD (`src/server/maintenance/purge.ts`, `src/app/legal-copy.ts`), app (`mobile/`: ponte WebView, deep link,
  push, `config/android.ts`, `.gitignore`, `eas.json`), CI (`.github/workflows/mobile.yml`), site
  (`src/components/app-bridge/`, `src/components/pwa/`, `src/app/manifest.ts`, `next.config.ts`).
- Método: leitura do código com o OWASP Top 10 + OWASP Mobile Top 10 (M1 credenciais, M4 validação de entrada,
  M8 configuração, M9 armazenamento) como roteiro. Servidor: build de produção
  (`NEXT_DIST_DIR=.next-sec npm run build`, `PORT=3400 npm run start`) com `BOOKING_TOKEN_SECRET` de teste só
  no processo e `PUSH_PROVIDER=log`/`WHATSAPP_PROVIDER=log` (nenhuma chamada ao Expo nem à Meta), banco de dev
  local. Logins com os donos do seed (`dono@exemplo.com`, `pinheiros@exemplo.com`), 1 reserva de teste criada
  e depois cancelada; inscrições de teste (`ExponentPushToken[secAudit…]`) removidas pela própria API no fim
  (sobram 47 linhas `push_ticket` com id `log-…`, apagadas pelo cron em 24 h). Servidor parado no fim.
- App: não há aparelho/emulador neste ambiente. O que depende de rodar o app está marcado "a confirmar no
  aparelho"; a evidência é o código do app e do `react-native-webview` 14.0.1 em `mobile/node_modules`.
- Estado auditado: `pushSubscriptions.ts` já com os ajustes do backend feitos durante a auditoria (janela do
  link de 30 dias em `bookingIdFor`, 1º aviso só para reserva criada há até 1 h e ainda futura, teto de aparelhos
  contando só sessões vivas). `outbox.ts` com `ownerDevicesWhere` (sessão viva) e recibos só no cron.

## Resumo

Nenhum achado Crítico ou Alto. A API está bem fechada: 401/404/403 corretos, CSRF barrado pela checagem de
`Origin`, logout apaga a inscrição do dono (cascade provado), DELETE de um dono não mexe no aparelho de outro,
logs só com token mascarado, `data.url` validado no servidor e no app, nenhum segredo no bundle do app.

Os dois **Médios** são de design: (1) o deep link `reservajato://` aceita qualquer `path` do site e o site inscreve
o aparelho automaticamente em qualquer `/reserva/<token>` aberta no app, o que permite a um golpista inscrever o
aparelho de outra pessoa na reserva dele e mandar push com o nome do lava-jato que ele escolheu; (2) o projeto
Expo sem "Enhanced Push Security" deixa qualquer pessoa que obtenha um token de push mandar push arbitrário.

| ID | Severidade | Tema | Dono | Status |
|----|-----------|------|------|--------|
| M21-01 | Médio | Deep link aceita `path` externo + inscrição automática em `/reserva/<token>`: push de golpe para aparelhos de terceiros | mobile (+ frontend) | Corrigido (item 1, mobile); item 2 vai ao backlog (risco residual Baixo, ver rodada 2) |
| M21-02 | Médio | Expo sem "Enhanced Push Security": token vazado = push arbitrário | lider (conta Expo) + push + devops | Corrigido no código e no runbook; pendente passo do usuário: ligar Enhanced Push Security antes do 1º build de produção |
| M21-03 | Baixo | Sem teto de aparelhos por reserva (26 provados numa reserva) | backend | Corrigido (provado) |
| M21-04 | Baixo | Teto de 20 aparelhos do dono dá 409 e não há como remover aparelho (história diz "o mais antigo sai") | backend (+ produto) | Corrigido (provado; segue a história, decisão do líder) |
| M21-05 | Baixo | Android `allowBackup` padrão `true`: tokens de reserva e cookie do dono vão para o backup | android | Corrigido |
| M21-06 | Baixo | Token de push injetado em qualquer página do frame principal, sem checar origem | mobile | Corrigido (código; comportamento no aparelho a confirmar) |
| M21-07 | Baixo | `mobile/.gitignore` não cobre `credentials.json` do EAS nem JSON de service account do Play | mobile | Corrigido em parte: falta `pc-api-*.json` e `*firebase-adminsdk*.json` |
| M21-08 | Baixo | `mobile.yml`: sem `permissions:`, `EXPO_TOKEN` como secret de repositório, versões não fixadas | devops | Corrigido (environment/revisor no GitHub a confirmar) |
| M21-09 | Baixo | `/privacidade` não bate com o conteúdo real do push (primeiro nome, token em `data.url`, lista no aparelho) | frontend (+ produto) | Corrigido em parte: `legal-copy.ts:90` ainda cita "o serviço" e não cita o primeiro nome no push do dono |
| M21-10 | Baixo | Inscrição do motorista fica 11 meses além do link (minimização LGPD) | backend | Corrigido (código; regressão com a qa) |
| M21-11 | Informativo | Nome do lava-jato no push sem filtro de caracteres de formatação (bidi) | push | Corrigido (provado) |
| M21-12 | Informativo | `npm audit` do app: 3 moderadas em ferramenta de build | mobile | Aceito (decisão do líder) |

---

## M21-01 · Médio · Deep link aceita `path` externo e o site inscreve o aparelho em qualquer reserva aberta

**Evidência (código):**
- `mobile/app.config.ts:25` registra o esquema `reservajato://`; o Expo Router transforma
  `reservajato://?path=/reserva/<token>&nonce=1` (ou `reservajato://bookings/view?path=…`) em parâmetros de rota.
- `mobile/src/app/(tabs)/index.tsx:9-12`, `dashboard.tsx:9-12`, `bookings/view.tsx:11-21` leem `path`/`nonce`
  de `useLocalSearchParams` e passam para `SiteWebView`, que carrega `toSiteUrl(path)` se for caminho do site
  (`mobile/src/components/SiteWebView.tsx:77-79` e `94-98`). Ou seja, qualquer site ou app no celular abre o app
  numa página escolhida do Reservajato.
- `src/app/reserva/[token]/page.tsx:66` monta `<AppPushBridge bookingToken={token} />` em toda visita, e
  `src/components/app-bridge/AppPushBridge.tsx:25-35` chama `POST /api/push/subscriptions` sem ação do usuário.
- `src/server/notifications/pushSubscriptions.ts:51-58`: quem tem o `bookingToken` inscreve qualquer `pushToken`
  (não há prova de que o aparelho é de quem fez a reserva).

**Evidência (requisição, provado no servidor):** com o token da reserva de teste, `POST /api/push/subscriptions`
`{"pushToken":"ExponentPushToken[secAuditCUST0001]","platform":"android","bookingToken":"<token mascarado>"}` →
`204`; depois `POST /api/owner/bookings/<id>/confirm` → `200` e o log mostra
`[push] log provider: kind=BOOKING_CONFIRMED tokens=ExponentPushToken[***0001],…` (26 aparelhos).
A parte do app (deep link abrindo `/reserva/<token>` na aba Buscar) está **a confirmar no aparelho**.

**Cenário:** golpista cria um lava-jato grátis com nome tipo `PIX pendente: pague em golpe.example` (cabe nos 40
caracteres do push, `src/server/push/messages.ts:72-76`), faz uma reserva nele e espalha o link
`reservajato://?path=/reserva/<token-dele>` (WhatsApp, site). Quem tem o app e já deu permissão de push toca no
link, o app abre a reserva do golpista, o site inscreve o aparelho sem perguntar e, a cada "confirmar", "carro
pronto" ou "cancelar" que o golpista faz no painel, a vítima recebe pelo app oficial:
`Ana, sua reserva no PIX pendente: pague em golpe.example está confirmada para 10/12 às 17:20.` (texto gerado de
verdade pelo `buildPushMessage`). Fica inscrito até 12 meses (ver M21-10).

**Correção sugerida:**
1. (mobile) Deep link externo não carrega caminho arbitrário: guardar o caminho pedido pelo toque na notificação
   em estado interno (`AppProvider`, como já faz o `pendingPathRef`) em vez de parâmetros de rota, ou ignorar
   `path`/`nonce` quando a navegação vem de `Linking` (URL inicial / evento `url`). Se for preciso aceitar link de
   fora, aceitar só `/l/<slug>` e `/` e nunca `/reserva/…`.
2. (frontend + mobile) Inscrever em `/reserva/<token>` só reserva que o aparelho já guardou em "Minhas reservas"
   (o app só injeta `pushToken` / dispara o evento quando a reserva da página está salva) ou só na tela de
   confirmação do `BookingFlow`.
3. Ver também M21-03 (teto por reserva) e M21-11 (nome no push).

**Dono:** mobile (1 e parte do 2), frontend (2). Teste de regressão: qa (abrir `reservajato://?path=/reserva/x.y`
não carrega a reserva; visitar `/reserva/<token>` de reserva não salva não gera `POST`).

## M21-02 · Médio · Push sem "Enhanced Push Security": quem tem um token manda push arbitrário

**Evidência:** `src/server/push/expo.ts:67-75` manda `Authorization` só se `EXPO_ACCESS_TOKEN` existir;
`docs/mobile/push.md:105` e `docs/ops/mobile-release.md:13` tratam o token como "Opcional". Sem a opção
"Enhanced Push Security" ligada no projeto Expo, a API `exp.host/--/api/v2/push/send` aceita envio para um
`ExponentPushToken[…]` sem autenticação. Os tokens ficam em texto puro em `push_subscription.push_token` e
`push_ticket.push_token` e ficam visíveis a todo JS da página do site (`window.ReservajatoApp.pushToken`,
`mobile/src/components/SiteWebView.tsx:51-54`). Não testei contra o Expo (serviço externo); o comportamento vem da
documentação do próprio time.

**Cenário:** vazamento do banco (backup, dump de dev, SQL injection futura), XSS no site ou M21-06 → lista de
tokens → push de golpe para todos os aparelhos com título/corpo livres, aparecendo como "Reservajato".
`data.url` é validado no app, então o toque não abre site externo; o risco é o texto.

**Correção sugerida:** ligar "Enhanced Push Security" no projeto Expo **antes do primeiro build de produção**
(decisão/conta do usuário → @lider); em produção com `PUSH_PROVIDER=expo`, exigir `EXPO_ACCESS_TOKEN` (falhar
fechado com log claro, como o `BOOKING_TOKEN_SECRET`); atualizar `docs/mobile/push.md` e o runbook para
"obrigatório".

**Dono:** lider (conta Expo), push (`src/server/push/expo.ts`, `docs/mobile/push.md`), devops (`docs/ops/mobile-release.md`, env na Vercel).

## M21-03 · Baixo · Sem teto de aparelhos por reserva

**Evidência (provado):** 25 `POST /api/push/subscriptions` seguidos com o mesmo `bookingToken` e tokens
diferentes → todos `204`; `select count(*) from push_subscription where booking_id=…` → `26`; o
`BOOKING_CONFIRMED` saiu para os 26 (`kind=BOOKING_CONFIRMED` no log com 26 tokens). Só o rate limit de 30/h
por IP segura (`pushSubscriptions.ts:14`), e trocar de IP burla.

**Cenário:** amplifica o M21-01 (um golpista inscreve muitos aparelhos numa reserva) e gasta cota do Expo.

**Correção sugerida:** teto de aparelhos por reserva (ex.: 5; o de `lastSeenAt` mais antigo sai), dentro da
mesma transação do upsert, com `pg_advisory_xact_lock` por reserva como já é feito para o dono.

**Dono:** backend.

## M21-04 · Baixo · Teto de 20 aparelhos do dono: 409 e nenhum jeito de remover aparelho

**Evidência (provado):** 20 inscrições com a mesma sessão de dono → `204`; a 21ª →
`409 {"error":{"code":"TOO_MANY_DEVICES","message":"Limite de aparelhos atingido. Remova um aparelho e tente de novo."}}`
(`pushSubscriptions.ts:87-91`). Não existe tela nem endpoint para listar/remover aparelhos; só sair em cada
sessão. A US21.15 diz "ao passar, o mais antigo sai sem erro"; o `docs/api.md` diz `409`.

**Cenário:** dono que trocou de celular várias vezes (ou cuja sessão foi roubada e usada para inscrever
aparelhos) fica sem push no aparelho novo até as sessões antigas expirarem (30 dias). Disponibilidade, sem
vazamento.

**Correção sugerida:** seguir a história (remover a inscrição de `lastSeenAt` mais antigo e inscrever a nova) ou
o produto mudar a história e criar "remover aparelhos". Alinhar `docs/api.md`.

**Dono:** backend (+ produto decide o texto da história).

## M21-05 · Baixo · Android `allowBackup` ligado por padrão

**Evidência:** `mobile/config/android.ts:37-73` não define `allowBackup`; o padrão do Expo é `true`
(`mobile/node_modules/@expo/config-plugins/build/android/AllowBackup.js:37`:
`return config.android?.allowBackup ?? true;`). O backup automático do Android leva o AsyncStorage
(`mobile/src/lib/bookingsStorage.ts:43`, com os `bookingToken`, que são o link privado de cada reserva) e a pasta
`app_webview` (cookies do WebView, inclusive o cookie de sessão de 30 dias do dono).

**Cenário:** a conta Google do usuário ou uma transferência de aparelho restaura o cookie do painel e os links
das reservas em outro celular. Exige acesso à conta/backup; por isso Baixo.

**Correção sugerida:** `allowBackup: false` em `config/android.ts` (ou regras de extração que excluam
`app_webview` e o AsyncStorage) e conferir o formulário de Segurança dos dados do Play.

**Dono:** android.

## M21-06 · Baixo · Token de push entregue a qualquer página do frame principal

**Evidência:**
- `mobile/src/components/SiteWebView.tsx:51-54` e `174`: `injectedJavaScriptBeforeContentLoaded` define
  `window.ReservajatoApp.pushToken` sem olhar `location.origin`; o Android roda esse script em toda página que
  começa a carregar no frame principal (`RNCWebViewClient.java:78-83`).
- `SiteWebView.tsx:103-105`: a checagem `isSiteUrl(currentUrlRef.current)` nunca falha, porque o ref só guarda
  URLs do site (`:142-145`); se o frame estiver numa página externa, o evento com o token é injetado nela.
- O bloqueio de navegação externa depende do JS: o `react-native-webview` no Android libera a navegação se a
  resposta de `onShouldStartLoadWithRequest` passar de 250 ms (`RNCWebViewClient.java:39` e `104-108`,
  "defaulting to allow loading"), e POST de formulário não passa por `shouldOverrideUrlLoading`.

**Cenário:** com a thread JS ocupada, um link de saída do site (Instagram do lava-jato, mapa) abre dentro do
WebView e a página de terceiro recebe o token (alimenta o M21-02). Hoje o site não tem iframes nem scripts de
terceiros, e a origem das mensagens da ponte é checada (`AppProvider.tsx:193`, com a origem real do frame via
`WebMessageListener`), então o impacto é baixo. **A confirmar no aparelho** (depende de tempo).

**Correção sugerida:** no script injetado e no `buildPushTokenScript`, só definir o token se
`location.origin` for a origem do site (ou o par www/apex); em `onNavigationStateChange`, guardar também a URL
externa atual e não injetar fora do site.

**Dono:** mobile.

## M21-07 · Baixo · `.gitignore` do app não cobre credenciais geradas localmente pelo EAS/Play

**Evidência (provado):** `git check-ignore` → `mobile/credentials.json NOT ignored`,
`mobile/google-service-account.json NOT ignored`, `mobile/pc-api-123.json NOT ignored`, `mobile/app.aab`/`app.apk`
NOT ignored. `google-services.json`, `*.jks`, `*.keystore`, `*.p8`, `*.p12`, `.env*` já estão cobertos
(`mobile/.gitignore:16-27`). `eas credentials` (modo local) grava `credentials.json` com as senhas do keystore, e o
passo da conta de serviço do Play (`docs/mobile/android.md:86-88`) baixa um JSON de chave privada.

**Correção sugerida:** acrescentar `credentials.json`, `credentials/`, `*service-account*.json`, `pc-api-*.json`,
`*.apk`, `*.aab`, `*.ipa` ao `mobile/.gitignore`.

**Dono:** mobile.

## M21-08 · Baixo · Workflow `mobile.yml`

**Evidência:** `.github/workflows/mobile.yml` não tem bloco `permissions:` (o `GITHUB_TOKEN` herda o padrão do
repositório); `actions/checkout@v4`, `actions/setup-node@v4`, `expo/expo-github-action@v8` por tag e
`eas-version: latest` (linhas 44, 77-85); `docs/ops/mobile-release.md:10` manda guardar `EXPO_TOKEN` em
"GitHub (Secrets)" do repositório, não no environment `mobile-release`, e a aprovação ("Required reviewers") é
configuração manual que não dá para verificar daqui (**a confirmar** no GitHub). Uma tag `mobile-v*` dispara
`build-and-submit` de produção e `eas update` publica JS para todos os apps sem assinatura de código de update.
Pontos bons: `pull_request` (não `pull_request_target`), o job `verify` não usa segredo, e `inputs` são `choice`
passados por `env`, sem injeção de expressão no `run`.

**Correção sugerida:** `permissions: contents: read` no topo; `EXPO_TOKEN` como secret **do environment**
`mobile-release` com required reviewers e regra de branch/tag (`main` e `mobile-v*`); token de robô do Expo com o
menor papel possível; fixar actions por SHA e a versão do `eas-cli`; avaliar code signing do EAS Update quando o
plano permitir.

**Dono:** devops.

## M21-09 · Baixo · `/privacidade` não bate com o conteúdo do push

**Evidência:** `src/app/legal-copy.ts:90`: "Esses serviços recebem o token e o texto do aviso, que pode conter o
nome do lava-jato, o serviço e o horário." O texto real (`src/server/push/messages.ts:83-128`) leva o **primeiro
nome do cliente** (no push do motorista e no do dono) e não leva o serviço; `data.url` leva o link privado
`/reserva/<token>` (`outbox.ts`, `dispatchPush`) para Expo, Google e Apple. A seção também não cita que o app
guarda a lista "Minhas reservas" (lava-jato, horário e link) no aparelho.

**Cenário:** transparência LGPD (art. 9º): o titular é informado de dados diferentes dos que vão a terceiros.

**Correção sugerida:** ajustar o parágrafo: "primeiro nome do cliente, nome do lava-jato e data/horário; o aviso
leva também o endereço da página da reserva, que só o app usa ao tocar"; citar a lista guardada só no aparelho.
Opcional (push/mobile): mandar em `data` só o id da reserva e o app achar o token na lista local, tirando o link
privado do Expo/FCM/APNs.

**Dono:** frontend (texto em `src/app/legal-copy.ts`, com o produto).

## M21-10 · Baixo · Inscrição do motorista guardada além da finalidade

**Evidência:** `purge.ts:37-40` só apaga a inscrição da reserva na anonimização (12 meses após o início). Mas o
link expira 30 dias após o fim (`LINK_VALID_AFTER_END_MS`, `src/server/public/booking.ts:18`), o POST/DELETE já
recusam depois disso (`pushSubscriptions.ts:41`) e `isStillRelevant` (`outbox.ts:115-133`) não deixa sair aviso de
reserva passada. O token do aparelho fica ligado à reserva ~11 meses sem uso. (A corrida purge × nova inscrição
que eu suspeitei não existe: com a janela de 30 dias, uma reserva de 12 meses já dá 404 no POST.)

**Correção sugerida:** no `purgeExpiredData`, apagar `push_subscription` de reservas com
`endsAt < now - 30 dias` (mesmo critério do link). A política já promete "apagado quando a reserva é anonimizada";
apagar antes só melhora.

**Dono:** backend.

## M21-11 · Informativo · Nome do lava-jato no push sem filtro de caracteres de formatação

**Evidência:** `safeCarWashName` (`src/server/push/messages.ts:72-76`) tira só caracteres de controle
(`\u0000-\u001f\u007f`). Teste com `buildPushMessage`: nome `"Lava‮moc.elpmaxe‬ 31 99999-0000"` sai
intacto no `body`, com o override bidi (texto aparece invertido na notificação). O nome é do próprio dono e só vai
para clientes dele, então sozinho é Informativo; junto do M21-01 ajuda o golpe.

**Correção sugerida:** remover `\p{Cf}` (bidi, zero-width) e colapsar espaços; avaliar cortar URLs/telefones no
texto do push.

**Dono:** push.

## M21-12 · Informativo · `npm audit` do app

**Evidência:** `cd mobile && npm audit --omit=dev` → 3 moderadas: `minimatch` (GHSA-g3hv-75wg-m249,
GHSA-c859-jr93-m5j4) via `@expo/fingerprint` → `expo`. É ferramenta de build/CLI, não roda no aparelho; a
"correção" do npm rebaixa o Expo para 52 (quebra). O site segue com o SEC-13 já conhecido (`effect`/`deepmerge-ts`
via CLI do `prisma`).

**Correção sugerida:** acompanhar o próximo patch do SDK 58; não usar `npm audit fix --force`.

**Dono:** mobile.

---

## O que foi verificado e está OK (provas)

| Item | Evidência |
|------|-----------|
| Sem sessão e sem `bookingToken` | `POST` e `DELETE` → `401 UNAUTHENTICATED`; cookie forjado `session=AAAA` → `401` |
| Token de reserva forjado | `abc.def`, `<id>.AAAA…` (MAC trocado) e o id puro → `404 NOT_FOUND` |
| Validação | `pushToken` fora do formato → `400` com `fields.pushToken`; corpo vazio → `400` |
| CSRF | `Origin: https://evil.example` → `403 FORBIDDEN_ORIGIN`; cookie `SameSite=Lax; HttpOnly; Secure` |
| Segredo obrigatório | sem `BOOKING_TOKEN_SECRET` em produção a API falha fechado (500 genérico, sem detalhe na resposta) |
| Rate limit | 31ª chamada da hora → `429` com `retry-after: 3571`; DELETE em balde próprio |
| IDOR entre donos | `DELETE` do dono B com o token do aparelho do dono A → `204` e a inscrição de A **continua** (escopo pelo lava-jato da sessão). `POST` do dono B com o mesmo token **move** o aparelho para B (comportamento do contrato: login de outra conta no mesmo aparelho; exige ter o token) |
| Logout | `POST /api/auth/logout` → a inscrição do dono some (FK `session_id … ON DELETE CASCADE`, `prisma/migrations/20261208140000_push_owner_session`) |
| Sessão expirada | `ownerDevicesWhere` (`outbox.ts:56-58`) ignora aparelho de sessão vencida; o teto também (`pushSubscriptions.ts:88`) |
| 1º aviso | inscrição gera 1 `BOOKING_RECEIVED` PUSH; 26 inscrições depois continuam com 1 linha (UNIQUE `booking_id, kind, channel`) |
| Exclusão de conta | `deleteAccount` apaga reservas e lava-jato; inscrições caem por cascade (`schema.prisma:378-381`) |
| Logs | `[push] log provider: … tokens=ExponentPushToken[***0001]`; `grep -c secAudit server.log` → `0` (nenhum token completo) |
| PII no push | `buildPushMessage` com nome `"Auditoria 31999990000 Seguranca"` → `"Auditoria reservou no …"` (só o primeiro nome, sem telefone/placa/token no texto) |
| `data.url` | servidor (`isSafeRelativeUrl`) e app (`isSafeSitePath`) recusam `//evil`, `/\evil`, `https://…`, `javascript:`, quebra de linha; o caminho sempre recebe a origem fixa do site |
| Links externos no app | só `https/tel/mailto/sms/whatsapp/geo/maps/comgooglemaps/waze` vão para o sistema; `intent:`, `data:`, `javascript:` são descartados (`SiteWebView.tsx:38-48`) |
| Ponte | mensagens validadas por tipo/campos/tamanho (`bridgeMessages.ts`) e pela origem real do frame (`WebMessageListener` em `RNCWebView.java:253-264` + `isSiteUrl`); `booking-viewed` só atualiza reserva já salva |
| Geolocalização | `Permissions-Policy: geolocation=(self)`; site sem iframes e sem scripts de terceiros (só o JSON-LD próprio) |
| Segredos no app | nenhum segredo em `mobile/src`, `app.config.ts`, `config/`, `eas.json`; `google-services.json`, keystores e `.env*` ignorados; `webviewDebuggingEnabled` só em `__DEV__` |
| Permissões Android | só `POST_NOTIFICATIONS` e localização em primeiro plano; localização em segundo plano, câmera, microfone, armazenamento e overlay bloqueados |
| Cron | `GET /api/internal/notifications/dispatch` sem segredo → `404` |
| PWA | `/manifest.webmanifest` `200 application/manifest+json`, com os headers de segurança; ícones `200 image/png`; `localStorage` só guarda a data em que a dica foi fechada; dica não aparece no app (`isInApp`) |
| `/reserva/<token>` | `Cache-Control: private, no-store`, `<meta name="referrer" content="no-referrer">`, `noindex`; sem WhatsApp nem placa no HTML |

## Reverificação (rodada 2, 2026-12-08)

Método: build próprio (`NEXT_DIST_DIR=.next-sec npm run build`, `PORT=3400 npm run start`) com
`BOOKING_TOKEN_SECRET` de teste só no processo, `PUSH_PROVIDER=log` e `WHATSAPP_PROVIDER=log`, banco de dev local.
1 reserva de teste em `joao` (criada, inscrições removidas pela própria API e reserva cancelada); login com
`dono@exemplo.com` (inscrições de teste removidas pela API e logout no fim; se havia inscrição de dev desse dono no
banco local, o teste do teto a tirou). Servidor parado no fim. App: leitura do código + `npx tsc --noEmit` ok e
`npx expo config` (sem aparelho).

| ID | Status | Evidência |
|----|--------|-----------|
| M21-01 (1) | Corrigido | `mobile/src/lib/url.ts:70-78`: deep link só aceita `/`, `/l/<slug>`, `/para-lava-jatos`, `/como-funciona`, `/dashboard` (sem query/hash); `/reserva/*`, `/l/../x` e `%2e` recusados pela regex. `bookings/view.tsx:13-14` só abre reserva com `requestId` de `registerTrustedPath` (mapa em memória, `pathRequests.ts`); `path` da URL é ignorado. Toque na notificação e "Minhas reservas" usam `openSitePath(path, source)` (`AppProvider.tsx:215-237`). App não registra App Links/`https` (só o esquema `reservajato`). **A confirmar no aparelho** (`reservajato://?path=/reserva/x.y` cai na Buscar sem carregar a reserva) |
| M21-01 (2) | Backlog (ver abaixo) | `/reserva/[token]/page.tsx:66` ainda inscreve qualquer reserva aberta no app |
| M21-02 | Corrigido no código; passo do usuário pendente | Teste isolado de `sendPush` com `fetch` trocado por stub: `NODE_ENV=production PUSH_PROVIDER=expo` sem `EXPO_ACCESS_TOKEN` → `[{"ok":false,"error":"push not configured"},…] fetchCalls=0` e aviso único `[push] EXPO_ACCESS_TOKEN is not set in production`; com token → `fetchCalls=1`. `outbox.ts:281-290,348-349`: não conta como temporário, linha vira `SKIPPED "push not configured"` e o aparelho não é desativado. Runbooks: `docs/ops/vercel-deploy.md:24`, `docs/ops/mobile-release.md:13,33`. O token só autentica; quem fecha o envio sem autenticação é o "Enhanced Push Security" na conta Expo (passo do usuário, antes do 1º build de produção). Detalhe (push): `docs/mobile/push.md:105` ainda termina com "Obrigatório só se o projeto Expo ligar Enhanced Push Security", que contradiz o resto da linha |
| M21-03 | Corrigido (provado) | 8 `POST` com o mesmo `bookingToken` → todos `204`; banco: 5 inscrições (`…0004`–`…0008`, as 3 mais antigas saíram); 1 só `BOOKING_RECEIVED` PUSH. `pushSubscriptions.ts:55-69` (lock por reserva + corte por `lastSeenAt`) |
| M21-04 | Corrigido (provado) | 23 `POST` com a sessão do dono → todos `204` (sem `409`); banco: 20 inscrições (`OWN004`–`OWN023`). `pushSubscriptions.ts:99-106` |
| M21-05 | Corrigido | `mobile/config/android.ts:72-73` `allowBackup: false`; `npx expo config --type public` → `allowBackup: false` |
| M21-06 | Corrigido (aparelho a confirmar) | `SiteWebView.tsx:51-69`: script inicial e evento só rodam se `window.location.origin` está em `SITE_ORIGIN_LIST`; `:108-113` usa a URL real atual (`lastUrlRef`, qualquer origem) antes de injetar |
| M21-07 | Corrigido em parte | `git check-ignore`: `credentials.json`, `credentials/x`, `google-service-account.json`, `app.aab/apk/ipa` ignorados; `mobile/pc-api-123-abc.json` **NOT ignored**. Falta `pc-api-*.json` e `*firebase-adminsdk*.json` (nome padrão da chave baixada no Firebase, `docs/mobile/android.md:46`). Dono: mobile |
| M21-08 | Corrigido (GitHub a confirmar) | `mobile.yml:32-33` `permissions: contents: read`; actions por SHA (`:47-48,82-83,88`); `eas-version: 28.2.0`; `environment: mobile-release` (`:73`). Sem acesso ao GitHub: conferir lá o secret no environment e o revisor obrigatório |
| M21-09 | Corrigido em parte | `/privacidade` (HTML do build) já traz primeiro nome, lava-jato, data/hora, link privado e "Minhas reservas" (`legal-copy.ts:91-93`). Mas `legal-copy.ts:90` ainda diz "pode conter o nome do lava-jato, o serviço e o horário": o serviço não vai no push e o push do dono leva o primeiro nome do cliente (`messages.ts`, `OWNER_NEW_BOOKING`/`OWNER_BOOKING_CANCELLED`). Dono: frontend (1 frase) |
| M21-10 | Corrigido (código) | `purge.ts:38-46`: apaga inscrições de reserva com `endsAt < now − LINK_VALID_AFTER_END_MS` (mesma janela do link) e as de reservas anonimizadas. Não rodei o purge no banco de dev (apagaria dados de dev). Regressão com a qa |
| M21-11 | Corrigido (provado) | `buildPushMessage` com nome `"Lava‮moc.elpmaxe‬​ 31⁦ 99999﻿-0000\u0007"` → body `"Ana, sua reserva no Lava moc.elpmaxe 31 99999 -0000 está confirmada…"`, sem `\p{Cf}`/`\p{Cc}` (`messages.ts:72-77`) |
| M21-12 | Aceito | Decisão do líder |

### Limite de 300/h por IP no `POST /api/push/subscriptions`: avaliação

Provado: 300 chamadas na hora → `204`; a 301ª → `429 TOO_MANY_ATTEMPTS` com `retry-after: 3552`; o `DELETE` segue
no balde próprio de 30/h (`204` com o `POST` bloqueado). Depois de 300 `POST` na mesma reserva: 1 só push
(`grep -c "[push] log provider"` → 1), 4–5 inscrições na reserva, nenhum token completo no log (`grep -c secAudit` → 0).

Sem abuso relevante novo, porque o limite por IP deixou de ser a única trava:
- **Amplificação de push:** não há. O 1º aviso é único (`UNIQUE(booking_id, kind, channel)` + `exists`), e os
  demais avisos só saem por ação do dono ou do cron.
- **Armazenamento:** limitado por teto (5 por reserva, 20 por dono); repetir só reescreve as mesmas linhas.
- **Token da reserva:** HMAC; 300/h não muda a força bruta (inviável).
- **Despejo de aparelho:** quem tem o link da reserva consegue tirar o aparelho do dono da reserva com 5
  inscrições falsas. Mas quem tem o link já pode cancelar a reserva, então não há impacto novo.
- **Custo:** cada `POST` faz 1 transação curta e um `scheduleDispatch()`. 300/h por IP dá 5/min, baixo.
  Sugestão Informativa (backend, sem pressa): chamar `scheduleDispatch()` só quando uma linha nova de aviso foi
  criada.

Conclusão: aceito.

### M21-01 item 2 (o site inscrever só reserva salva): risco residual e recomendação

Com o deep link fechado, sobram estes caminhos para uma `/reserva/<token>` de terceiro abrir dentro do app:
1. **Toque em notificação.** Só vem do nosso servidor, com o token da própria reserva. Um push forjado depende do
   M21-02, que fica fechado com o Enhanced Push Security.
2. **Link dentro do site.** Nenhum conteúdo do dono vira link interno: Instagram vai para `instagram.com`, mapa para
   o Google e WhatsApp para `wa.me`, todos abertos fora do app. Texto livre (`about`) é renderizado sem link.
3. **Link https no navegador.** O app não registra App Links, então o link abre no navegador. Lá não existe
   `window.ReservajatoApp` e nada é inscrito.
4. **Página externa dentro do WebView.** Exige a corrida de 250 ms do Android (M21-06) num link de saída cujo
   destino não é do golpista. Pouco provável.

Mesmo que algum desses caminhos funcione, o golpe fica limitado: no máximo 5 aparelhos por reserva, texto de
template fixo e nome sem bidi.

**Risco residual: Baixo.** Pode ir ao backlog (produto), com uma **condição de bloqueio**: o item 2 precisa ser
fechado antes de qualquer uma destas mudanças:
- ligar Android App Links ou Universal Links para `/reserva/*`;
- liberar `/reserva/` no deep link;
- mostrar link interno informado pelo dono (texto livre com autolink, botão "site").

Correção prevista: o app só injeta o token ou dispara o evento quando a reserva da página está em "Minhas
reservas", ou o site só inscreve a partir da confirmação do `BookingFlow`.

### Pendências para fechar a tarefa #44

- @frontend: corrigir a frase de `legal-copy.ts:90` (M21-09).
- @mobile: acrescentar `pc-api-*.json` e `*firebase-adminsdk*.json` ao `mobile/.gitignore` (M21-07).
- @push (Informativo): ajustar a frase de `docs/mobile/push.md:105`.
- @lider/usuário: ligar o Enhanced Push Security antes do 1º build de produção (M21-02). O passo está no runbook.
- @qa: regressões já pedidas: deep link `/reserva`, teto por reserva/dono, `allowBackup`, purge de 30 dias e
  `SKIPPED "push not configured"`.

## Próximos passos

Correções pedidas no #geral para cada dono. Depois das correções, reverifico M21-01 a M21-10 num build novo e
atualizo a coluna Status. Testes de regressão pedidos à qa: deep link com `path` de reserva, teto por reserva,
teto do dono, `allowBackup`, purge das inscrições após 30 dias.
