# Revisão de segurança: US23 (avisos de reserva só por push; WhatsApp só para ativação/remoção da US18)

- Autor: Sérgio (segurança). Etapa 9 da US23.
- Data: 2026-12-09
- Escopo (só a mudança, via `git diff`): `src/app/api/webhooks/whatsapp/route.ts`,
  `src/app/api/public/bookings/[token]/notifications/route.ts` (removida), `src/server/booking/createBooking.ts`,
  `src/server/public/booking.ts`, `src/server/notifications/outbox.ts`, `provider.ts`, `templates.ts`,
  `src/server/verification/sender.ts`, `src/server/owner/carWash.ts`, `src/server/owner/serialize.ts`,
  `src/server/maintenance/purge.ts`, `src/app/legal-copy.ts` e as telas que deixaram de mandar `whatsappOptIn`
  (`BookingFlow.tsx`, `CustomerForm.tsx`, `ManageBooking.tsx`). Sem mudança de dependências (`package.json`
  e `package-lock.json` intocados), então `npm audit` não entra nesta rodada.
- Método: leitura do diff com o OWASP Top 10 como roteiro (A01 controle de acesso/mass assignment, A04 design,
  A05 configuração, A08 integridade do webhook, A09 logs) + LGPD na `/privacidade`. Prova com `curl` contra build
  de produção em `NEXT_DIST_DIR=.next-seguranca`, porta 3400 (porta 3000 não usada). Processo iniciado com
  `BOOKING_TOKEN_SECRET`, `WHATSAPP_APP_SECRET` e `CRON_SECRET` aleatórios gerados na hora (só no processo,
  apagados no fim) e `PUSH_PROVIDER=log`, `WHATSAPP_PROVIDER=log`, `VERIFICATION_PROVIDER=log`: nenhuma
  chamada ao Expo nem à Meta. Banco de dev local (`reservajato`). Servidor parado no fim.
- Build: `npm run build` falha localmente na checagem de tipos por causa de `.next/types/validator.ts` antigo
  (aponta para a rota `/notifications` removida; ver nota N1). Usei `next build --experimental-build-mode compile`
  e depois `generate` (mesmo bundle de produção, sem a etapa de tipos) e rodei `npx tsc --noEmit` à parte:
  zero erros fora de `.next/`.

## Resumo

**Nenhum achado Crítico, Alto ou Médio.** Os seis pontos pedidos estão corretos e provados:

1. Webhook: continua falhando fechado e validando assinatura e tamanho, e não toca em reserva.
2. `PUT /api/public/bookings/{token}/notifications` responde 404 (todos os métodos).
3. `whatsappOptIn` / `whatsappNotificationsEnabled` sumiram das respostas e são ignorados na entrada, junto
   com outras tentativas de mass assignment (`status`, `slug`, `cnpj`, `officialPhone`, `whatsappOptInAt`).
4. A linha `OWNER_*` `PUSH` nasce na mesma transação da criação e do cancelamento pelo cliente. O push do dono
   leva só o primeiro nome higienizado e vai só para aparelhos do dono com sessão viva. Regras críticas intactas:
   o cancelamento continua condicional e atômico e libera o horário na hora.
5. O sender da US18 não loga código nem número completo.
6. `/privacidade` está coerente no essencial: não promete aviso por WhatsApp e restringe o WhatsApp à
   ativação/remoção e ao contato. Faltam três ajustes de transparência (1 Baixo, 2 Informativos).

| ID | Gravidade | Achado | Dono | Status |
|----|-----------|--------|------|--------|
| U23-01 | Baixo (a confirmar em produção) | `/privacidade` não diz que a Meta (WhatsApp Cloud API) recebe o telefone oficial e o código quando a ativação/remoção sai por WhatsApp | frontend (+ produto) | Aberto |
| U23-02 | Informativo | `/privacidade` diz que existe "aplicativo para Android e iPhone"; pela decisão atual, só Android (iPhone via PWA) e o app ainda não está publicado | frontend (+ produto) | Aberto |
| U23-03 | Informativo | `/privacidade` seção 8 deixou de citar a retenção dos registros de aviso (push e os antigos de WhatsApp, US23.14) | frontend | Aberto |
| U23-04 | Informativo | Log de `sendWhatsAppText` ainda usa o rótulo `kind=WEBHOOK_REPLY`, que é obsoleto: hoje só o sender da US18 chama | backend | Aberto |
| U23-05 | Informativo (já existia) | Webhook lê o corpo inteiro antes de aplicar o limite de 256 KB; hoje o `POST` não tem função nenhuma | backend (decisão de manter/remover: lider) | Aberto |
| U23-06 | Informativo | Colunas sem uso (`car_wash.whatsapp_notifications_enabled`, `booking.whatsapp_opt_in*`) ficam no banco, por decisão de não migrar | dba (backlog; decisão: lider) | Aceito por ora |
| U23-07 | Informativo | `docs/whatsapp-setup.md` desatualizado: ainda descreve avisos de reserva por WhatsApp, templates com "desative no mesmo link" e webhook "quando definido valida" | produto | Aberto |

## Pontos verificados (com evidência)

### (1) Webhook `/api/webhooks/whatsapp`: assinatura e tamanho validados, sem tocar em reserva

Código (`src/app/api/webhooks/whatsapp/route.ts`):
- linhas 34-37: sem `WHATSAPP_APP_SECRET` → `404` (falha fechado);
- linhas 39-42: corpo > 256 000 caracteres → `413`;
- linhas 44-48: `x-hub-signature-256` sempre comparado com `timingSafeEqual` → `401`;
- linhas 50-57: só faz `JSON.parse` e responde `{ received: true, handled: 0 }`. Saíram as importações de
  `db`, `manageTokenFor`, `skipPendingNotifications` e `sendWhatsAppText`: o handler não tem mais como ler ou
  alterar reserva nem responder pelo WhatsApp (some também a resposta automática com o link privado
  `/reserva/<token>` para quem mandasse mensagem de um número de cliente, o que era um vetor de vazamento).

Prova (payload com mensagens "oi" e "parar" vindas do WhatsApp da reserva de teste `5511988887777`):

```
sem assinatura:          Unauthorized 401
assinatura errada:       Unauthorized 401
corpo de 256 100 chars:  Payload too large 413
assinatura válida:       {"received":true,"handled":0} 200
JSON inválido assinado:  {"error":"Invalid JSON"} 400
GET verify com token errado (sem WHATSAPP_VERIFY_TOKEN no ambiente): 404
```

Depois disso, no banco: `booking` continua `PENDING|whatsapp_opt_in=f|whatsapp_opt_out_at=null`, o número de
linhas `notification` da reserva não mudou e nenhum `log provider` foi impresso (nenhum envio).

### (2) Rota `PUT /api/public/bookings/{token}/notifications` removida

O arquivo `route.ts` foi apagado e `setPublicBookingNotifications` saiu de `src/server/public/booking.ts`.
Com um token válido de reserva:

```
PUT    /api/public/bookings/<token>/notifications -> 404
POST   ...                                         -> 404
GET    ...                                         -> 404
PATCH  ...                                         -> 404
DELETE ...                                         -> 404
```

Resposta sem stack trace. Observação sem impacto de segurança: o 404 vem como a página HTML do site, não como
JSON da API. Ninguém chama mais essa rota: `grep` em `src/` e `mobile/src` não acha referência.

### (3) Mass assignment: campos removidos fora das respostas e ignorados na entrada

- `createBookingSchema` (`createBooking.ts:16`) não declara mais `whatsappOptIn` e não é `.strict()`: o zod
  descarta chaves desconhecidas e nada vai para o `create`.
  `POST /api/public/car-washes/joao/bookings` com `whatsappOptIn: true`, `whatsappOptInAt` e `status: "CONFIRMED"`
  → `201`, `status: PENDING`. No banco ficou `whatsapp_opt_in=f` e `whatsapp_opt_in_at=null`, e a única linha de
  aviso é `OWNER_NEW_BOOKING|PUSH`, sem nenhuma `WHATSAPP`.
  Chaves da resposta: `bayName, endsAt, id, localDate, localTime, manageToken, pendingExpiresAt, service, startsAt, status`.
- `GET /api/public/bookings/{token}`: sem `whatsappOptIn`. `customer` só tem `name`.
- `GET /api/owner/bookings?date=…` (`serialize.ts`): sem `whatsappOptIn`.
- `GET /api/owner/car-wash`: sem `whatsappNotificationsEnabled`.
  `PUT /api/owner/car-wash` com `whatsappNotificationsEnabled: false`, `status: "UNCLAIMED"`, `slug: "hack"`,
  `cnpj` e `officialPhone` → `200`. No banco nada mudou (`joao|ACTIVE|t|cnpj=-|official_phone=-`) e não existe
  slug `hack`. Com `whatsappNotificationsEnabled: "lixo"` → `200` também ("aceito e ignorado, sem erro",
  US23.9). `GET /api/public/car-washes/joao`: sem esses campos.

### (4) Linha `OWNER_*` `PUSH` na transação, sem expor dado do cliente e sem quebrar as regras críticas

- `createBooking.ts:237`: `enqueueOwnerPush(tx, booking.id, "OWNER_NEW_BOOKING", now)` dentro do mesmo
  `$transaction` do `booking.create`. É um único `createMany` com `skipDuplicates` (`outbox.ts:58`), sem leitura
  enquanto há trava. Conflito de box (`isExclusionViolation`) desfaz a transação inteira e tenta o próximo box,
  então não sobra linha órfã.
- `public/booking.ts:87-97`: o cancelamento continua com o `updateMany` condicional (status + prazo de 2 h),
  agora dentro de `$transaction`, e só grava `OWNER_BOOKING_CANCELLED` se `count > 0`. Corrida e duplo
  cancelamento continuam impossíveis. O segundo `cancel` dá `409` e não cria uma segunda linha.
- Destino do push do dono: `ownerDevicesWhere(booking.carWashId, now)` usa o `carWashId` da própria reserva e
  exige `disabledAt: null` e uma sessão de login viva. Não há como um lava-jato receber o push de outro (IDOR).
- Conteúdo: `messages.ts` monta "`<primeiro nome>` reservou no `<lava-jato>` `<data/hora>`", com `url: "/dashboard"`.
  Não leva WhatsApp, placa, modelo nem token. Primeiro nome passa por `safeFirstName`.
- Prova (dono do seed logado, aparelho de teste `ExponentPushToken[secTestOwnerDevice01]` inscrito):

```
reserva 1 (sem aparelho do dono): OWNER_NEW_BOOKING|PUSH|SKIPPED|no active subscription
  cancel 200 -> booking CANCELLED|CUSTOMER
            -> OWNER_BOOKING_CANCELLED|PUSH|SKIPPED|no active subscription
  cancel de novo -> 409 (continua 2 linhas)
  slot 2026-12-12T11:40Z voltou à lista de /slots na hora (regra 5)
reserva 2 (nome "<img src=x onerror=alert(1)> Fulano", com aparelho do dono):
  OWNER_NEW_BOOKING|PUSH|SENT ; após cancel: OWNER_BOOKING_CANCELLED|PUSH|SENT
  log: [push] log provider: kind=OWNER_NEW_BOOKING tokens=ExponentPushToken[***ce01]
```

  O log não traz texto, nome nem token completo.
- Fila antiga: `outbox.ts:242-245` marca como `SKIPPED` toda linha `WHATSAPP` `PENDING`, sem chamar o provedor.
  Prova: inseri uma linha `WHATSAPP` `PENDING` (com `send_after` futuro) e rodei o
  `POST /api/internal/notifications/dispatch`. Sem `Bearer` → `401`. Com `Bearer` →
  `{"skipped":1}` e a linha ficou `SKIPPED|whatsapp notices disabled|attempts=0`, sem nenhum log de envio.
  Depois apaguei a linha sintética.
- Fora do diff: `expirePending.ts` e as ações do dono (confirmar, cancelar, `READY`) não mudaram. O
  `createMany` extra na transação é trivial. Se um dia falhar, a reserva falha com `500` em vez de nascer sem
  aviso: é o comportamento seguro (US21.17 trata falha de envio, não de gravação).

### (5) Provider e sender da US18: sem código nem número completo em log

- `provider.ts`: saíram `metaProvider`, `logProvider`, `getProvider`, os templates de reserva e
  `formatNotificationText`. Ficaram só `sendWhatsAppText`, `sendWhatsAppTemplate` e `sendMetaPayload`, que
  servem ao sender. Os logs ficaram como estavam (`to=***` + 4 últimos dígitos). `MetaHttpError` guarda só
  status, código e até 120 caracteres da mensagem da Meta, nunca o token nem o payload.
- `verification/sender.ts` (sem diff): `logSender` e `emailSender` registram só `***` + 2 últimos caracteres e
  nunca o código (linhas 42-53). `claims/service.ts` engole as falhas de envio sem logar o erro.
- Prova: `POST /api/public/claims` num perfil `UNCLAIMED` do dev → `201`, `channel: "PHONE"`,
  `maskedDestination: "(31) 7****-**39"`. Log: `[verification] log sender: channel=PHONE purpose=CLAIM code sent to ***39`.
  Nenhuma linha do log de verificação tem sequência de 6 dígitos.
- `grep` em `src/`: `sendWhatsAppText`/`sendWhatsAppTemplate` só são chamados por `verification/sender.ts`.
  Nenhum caminho de reserva chama o WhatsApp.

### (6) `/privacidade` (`src/app/legal-copy.ts`)

Coerente com o sistema:
- Linha 66: "Não enviamos avisos de reserva por WhatsApp", e o WhatsApp fica só para o código de
  ativação/remoção e para o contato informado. Isso bate com o código.
- Seção 6: a lista de avisos, o conteúdo do push do motorista e do dono, o token, o Expo/FCM/APNs e a regra de
  1 h batem com `messages.ts` e `pushSubscriptions.ts`.
- A promessa do opt-out "pelo link da reserva" saiu junto com a rota (antes seria uma promessa quebrada).

Os ajustes estão nos achados U23-01 a U23-03.

## Achados

### U23-01 · Baixo (a confirmar em produção) · Meta não aparece como operadora do código de ativação/remoção

- Evidência: `legal-copy.ts:66` diz que o WhatsApp é usado para o código de ativação ou remoção. A seção 5
  ("Com quem compartilhamos", linha 77 em diante) só cita "prestadores de infraestrutura" e o WhatsApp
  "aberto no seu próprio aparelho". Com `VERIFICATION_PROVIDER=whatsapp`, `whatsappSender`
  (`sender.ts:60-83`) envia o telefone oficial da Receita, o código e os avisos "não foi você?" pela WhatsApp
  Cloud API da Meta (`provider.ts`, `graph.facebook.com`). A Meta trata esses dados como operadora, e há
  transferência internacional (LGPD art. 33).
- "A confirmar": o lider disse que o canal da US18 está em modo log por enquanto. Não tenho acesso às variáveis
  de produção para provar se `VERIFICATION_PROVIDER=whatsapp` já está ligado. Se não estiver, o texto só
  precisa estar pronto antes de ligar.
- Impacto: falta de transparência (LGPD art. 6º, VI, e art. 9º) sobre quem recebe o telefone oficial do CNPJ.
- Correção sugerida: na seção 5, uma frase como "Para enviar o código de ativação ou remoção do perfil (e o aviso
  'não foi você?') pelo WhatsApp, usamos a API oficial do WhatsApp (Meta), que recebe o número oficial do
  CNPJ e a mensagem". Produto valida o texto.
- Dono: frontend (texto), com produto.

### U23-02 · Informativo · "Aplicativo para Android e iPhone"

- Evidência: `legal-copy.ts:87`: "O Reservajato tem um aplicativo para Android e iPhone". Decisão de 08/12: só
  Google Play, iPhone via Safari/PWA (US22), e a própria US23.6 diz que o app ainda não está publicado.
- Impacto: baixo. É texto de transparência que promete um canal que não existe no iPhone (e por isso "iPhone sem
  aviso nenhum" é risco aceito na US23).
- Correção sugerida: "O Reservajato tem um aplicativo para Android (no iPhone, use o site instalado na tela de
  início)", e ajustar quando o app for publicado.
- Dono: frontend, com produto.

### U23-03 · Informativo · Retenção dos registros de aviso fora da seção 8

- Evidência: o texto antigo da seção 3 dizia que os registros de aviso seguem a retenção de 12 meses. A frase
  saiu e a seção 8 (`legal-copy.ts:104-111`) não cita a tabela `notification`, nem as linhas push nem as
  antigas de WhatsApp. O código apaga essas linhas aos 12 meses (`purge.ts:35-37`) e as inscrições do motorista
  30 dias após a reserva (`purge.ts:38-46`), como pede a US23.14.
- Impacto: só transparência. O sistema guarda menos do que a política sugere.
- Correção sugerida: item na seção 8: "Registros dos avisos enviados (pelo app e, até 08/12/2026, pelo
  WhatsApp): apagados junto com a anonimização da reserva, 12 meses após o atendimento. Token de notificação
  do aparelho do motorista: apagado 30 dias após a reserva."
- Dono: frontend.

### U23-04 · Informativo · Rótulo de log obsoleto em `sendWhatsAppText`

- Evidência: `provider.ts:72` registra `[notifications] log provider: kind=WEBHOOK_REPLY to=***NNNN`. O webhook não
  responde mais. Hoje quem chama é só o sender da US18 (código e "não foi você?").
- Impacto: nenhum vazamento (4 últimos dígitos, sem corpo). Atrapalha a auditoria, porque um envio de código
  aparece no log como "resposta do webhook".
- Correção sugerida: rótulo neutro (`kind=TEXT`) ou receber o propósito do chamador. Se quiser padronizar,
  mascarar como o sender da US18 (2 últimos dígitos).
- Dono: backend.

### U23-05 · Informativo (já existia) · Webhook lê o corpo antes do limite e não tem mais função

- Evidência: `route.ts:39-42` faz `await request.text()` e só depois compara com 256 000. Um `POST` não assinado
  de vários MB é lido inteiro em memória antes do `413`. Na Vercel o corpo já é limitado a ~4,5 MB, e o
  endpoint dá `404` sem `WHATSAPP_APP_SECRET`, então o risco é baixo. Com a US23, o `POST` não faz nada além de
  validar e responder `handled: 0`.
- Impacto: superfície de ataque sem utilidade. Custo de memória por requisição não autenticada até o limite da
  plataforma.
- Correção sugerida: recusar cedo pelo `Content-Length` (> 256 000 → `413`) antes de ler. Se a Meta não exigir
  webhook para o envio de códigos (o envio não depende de mensagens recebidas), avaliar remover o `POST` ou a
  rota inteira e desligar a assinatura no app da Meta. Essa decisão é do lider.
- Dono: backend (decisão de manter ou remover: lider).

### U23-06 · Informativo · Colunas sem uso no banco

- Evidência: `prisma/schema.prisma:83` (`whatsapp_notifications_enabled`, padrão `true`) e `:228-229`
  (`whatsapp_opt_in`, `whatsapp_opt_in_at`; também `whatsapp_opt_out_at`) continuam no schema, por decisão
  da US23 ("sem migração"). Provado acima que nada novo é gravado nelas. O histórico de consentimento antigo é
  zerado na anonimização (`purge.ts:55-57`).
- Impacto: nenhum hoje. Risco futuro de alguém religar um campo esquecido.
- Correção sugerida: item no backlog para o dba remover as colunas numa migração depois que as reservas com
  consentimento antigo passarem dos 12 meses (ou antes, se o produto não precisar da prova de consentimento).
- Dono: dba (backlog), com decisão do lider.

### U23-07 · Informativo · `docs/whatsapp-setup.md` desatualizado

- Evidência: o título é "Configurar os avisos por WhatsApp (US14)". As linhas 29-34 listam templates de
  reserva com "Para parar de receber avisos, desative no mesmo link" (o link não existe mais), as linhas 41-51
  tratam de avisos ao dono e a linha 60 diz que `WHATSAPP_APP_SECRET` valida "quando definido" (hoje é
  obrigatório: sem ele, `404`).
- Impacto: um operador pode registrar templates ou ligar o provedor achando que há avisos de reserva, ou
  configurar o webhook com uma expectativa errada.
- Correção sugerida: reduzir o documento ao que vale: o template `AUTHENTICATION` do código da US18,
  `WHATSAPP_ACCESS_TOKEN`/`WHATSAPP_PHONE_NUMBER_ID`, `VERIFICATION_PROVIDER` e o webhook opcional, com uma nota
  "avisos de reserva são só push desde a US23".
- Dono: produto.

## Notas

- N1 (operacional, não é de segurança): `npm run build` local quebra em `.next/types/validator.ts` e
  `.next/dev/types/validator.ts`, que são antigos (gerados pelo `next dev` da porta 3000 antes da remoção da
  rota). A CI começa limpa e não é afetada. Reiniciar o `next dev` (ou apagar só `.next/types` e
  `.next/dev/types`) resolve. Não mexi nisso. Dono: lider (é quem roda o servidor da porta 3000).
- Dados de teste deixados no banco de dev: 2 reservas canceladas no `joao` em 12/12 ("Teste Seguranca" e
  "`<img src=x onerror=alert(1)>` Fulano"), 4 linhas `notification` `OWNER_*` e 1 linha `push_ticket` `log-…`
  (o cron apaga em 24 h). Também 1 pedido de ativação `CLAIM` pendente num perfil `UNCLAIMED` de BH, que
  expira em 15 min, e 1 `PUT` do perfil do `joao` com os mesmos valores (nada mudou). O aparelho de teste do
  dono foi removido pela própria API (`DELETE /api/push/subscriptions` → `204`) e a sessão foi encerrada
  (`logout` → `204`).
- Pedido à qa (regressão), a partir do que provei aqui: (a) `PUT /api/owner/car-wash` com `status`/`slug`/
  `cnpj`/`officialPhone` extras não altera nada; (b) `POST` de reserva com `status: "CONFIRMED"` extra continua
  `PENDING` quando o lava-jato não confirma sozinho; (c) `POST` do webhook assinado com mensagem "parar" de um
  número de cliente não altera a `booking` nem cria `notification`. Os testes de US23.1/3/7/8 já cobrem o resto.
