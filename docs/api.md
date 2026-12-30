# Contrato da API e do módulo de agenda

Dono: backend. Este arquivo é a fonte de verdade entre backend, frontend e qa.

## Módulo `src/lib/scheduling` (função pura, sem banco)

Importação: `import { getAvailableSlots } from "@/lib/scheduling";`

```ts
// src/lib/scheduling/types.ts
export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6; // 0 = Sunday, same as Date#getDay()

export interface BusinessHoursRule {
  weekday: Weekday;
  opensAt: string; // local time "HH:mm", e.g. "08:00"
  closesAt: string; // local time "HH:mm", e.g. "18:00"
  breakStart?: string | null; // local time "HH:mm", e.g. "12:00"
  breakEnd?: string | null; // local time "HH:mm", e.g. "13:00"
}

export interface TimeOffRange {
  startsAt: Date; // UTC instant, inclusive
  endsAt: Date; // UTC instant, exclusive (a full-day TimeOff covers local 00:00 to next 00:00)
}

export type BookingStatus = "PENDING" | "CONFIRMED" | "READY" | "CANCELLED";

export interface ExistingBooking {
  bayId: string;
  startsAt: Date; // UTC instant, inclusive
  endsAt: Date; // UTC instant, exclusive
  status: BookingStatus; // CANCELLED bookings never block a bay
}

export interface AvailabilityInput {
  timezone: string; // IANA zone of the CarWash, e.g. "America/Sao_Paulo"
  date: string; // local calendar date "YYYY-MM-DD" in that timezone
  now: Date; // current UTC instant (injected, never read from the clock inside)
  serviceDurationMinutes: number;
  bayIds: string[]; // active bays only
  businessHours: BusinessHoursRule[]; // weekdays missing from the list are closed
  timeOff: TimeOffRange[];
  bookings: ExistingBooking[];
  slotStepMinutes?: number; // default 20; slot starts are local multiples of this from 00:00
  bookingWindowDays?: number; // default 14; dates after today + 14 (local) return []
  earliestStart?: Date; // optional: slots starting before this UTC instant are dropped (API passes now + 60 min)
}

export interface AvailableSlot {
  startsAt: Date; // UTC instant
  endsAt: Date; // startsAt + serviceDurationMinutes
  freeBayIds: string[]; // bays free for the whole [startsAt, endsAt), in bayIds order
}

// src/lib/scheduling/index.ts
export function getAvailableSlots(input: AvailabilityInput): AvailableSlot[]; // sorted by startsAt
```

Regras que a função garante (ver `docs/user-stories.md`, US03 e US05):
- O serviço inteiro cabe em `[opensAt, breakStart)` ou `[breakEnd, closesAt)`; nunca atravessa o
  intervalo nem passa do fechamento.
- Nenhuma sobreposição com `TimeOff` nem com `ExistingBooking` não cancelada no mesmo bay.
  Intervalos encostados não conflitam (fim exclusivo).
- `startsAt` estritamente maior que `now`.
- Data no passado ou além de `bookingWindowDays` → `[]`. Sem bays → `[]`.
- Entrada inválida lança `RangeError`: duração que não é inteiro positivo (0, -40, 7.5, NaN),
  `date` mal formatada ou impossível ("2026-02-30"), fuso inválido, `now` inválido,
  `slotStepMinutes`/`bookingWindowDays` inválidos, "HH:mm" mal formatado. A validação vem antes
  de qualquer atalho (ex.: sem bays).
- Limites de negócio (duração múltipla de 5, máximo 480 min) são validados na API (zod), não aqui.
- Regra de expediente incoerente fecha o dia (`[]`), nunca abre horário a mais: fechamento
  antes ou igual à abertura, intervalo fora do expediente ou invertido, **intervalo com só uma
  das pontas** (`breakStart` sem `breakEnd` ou vice-versa). A API impede salvar essas regras (US03.2).
- No máximo uma `BusinessHoursRule` por `weekday` (garantido pelo banco). Turno partido = um
  intervalo. Se vierem duas para o mesmo dia, a função lança `RangeError`.
- Fechar à meia-noite não é suportado no MVP (`closesAt` máximo "23:59").
- Reservas de bays fora de `bayIds` são ignoradas (bay inativo não pode ter reserva futura, US02.5).

## Endpoints HTTP

Convenções:
- JSON em todas as rotas. Datas como ISO 8601 em UTC (`"2026-12-07T12:00:00.000Z"`).
  Datas de calendário como `"YYYY-MM-DD"` no fuso do lava-jato. Dinheiro em centavos (`priceCents`).
- Erro sempre no formato:
  `{ "error": { "code": "SLOT_TAKEN", "message": "Esse horário acabou de ser reservado. Escolha outro.", "fields": { "whatsapp": "..." } } }`
  (`message` em português, pronta para mostrar ao usuário; `fields` só em erros de validação).
- Códigos: `400 VALIDATION_ERROR`, `401 UNAUTHENTICATED`, `404 NOT_FOUND`, `409 SLOT_TAKEN`,
  `409 SLUG_TAKEN`, `409 EMAIL_TAKEN`, `409 INVALID_TRANSITION`, `422 SLOT_UNAVAILABLE`,
  `403 FORBIDDEN_ORIGIN`, `429 TOO_MANY_ATTEMPTS`, `422 CANCEL_WINDOW_CLOSED`,
  `409 TOO_MANY_ACTIVE_BOOKINGS`, `401 INVALID_PASSWORD` (exclusão de conta com senha errada),
  `413 PAYLOAD_TOO_LARGE`.
- `413 PAYLOAD_TOO_LARGE`: corpo acima de 16 KB em qualquer rota com JSON (públicas, auth e dono); recusado antes de
  parsear (por `Content-Length` ou durante a leitura). `message`: "Requisição grande demais."
- `429 TOO_MANY_ATTEMPTS`: vem com o header `Retry-After` (segundos) e `message` pronta, ex.:
  "Muitas tentativas. Tente de novo em 15 minutos." Os limites são contados no banco e são atômicos (a tentativa é
  gravada e contada na mesma operação, com lock por bucket: requisições paralelas nunca passam do limite; valem para todas
  as instâncias): login 5 falhas por (e-mail + IP), 50 por e-mail e 30 por IP em 15 min (login com sucesso zera as falhas
  do e-mail; bloqueado = 429 sem checar a senha); signup 5 contas criadas por IP por hora e, em separado, 20 tentativas
  por IP por hora que falham com `EMAIL_TAKEN`/`SLUG_TAKEN`; `POST` de reserva pública 20 reservas novas por IP por hora
  por lava-jato e, somando todos os clientes, no máximo 30 reservas públicas novas por lava-jato por hora (mesmo
  `429 TOO_MANY_ATTEMPTS`; constante `MAX_PUBLIC_BOOKINGS_PER_CAR_WASH_PER_HOUR`) (repetição idempotente não conta); `POST /api/public/bookings/{token}/cancel` 20 por IP por hora;
  `DELETE /api/owner/account` 5 tentativas por dono em 15 min.
- `403 FORBIDDEN_ORIGIN` (CSRF): em `POST/PUT/PATCH/DELETE`, se o header `Origin` vier e o host dele for
  diferente do `Host` da requisição. Sem `Origin` (clientes de API, testes) a requisição passa. O navegador
  envia `Origin` sozinho em `fetch` do mesmo site; o frontend não precisa fazer nada.
- `409 TOO_MANY_ACTIVE_BOOKINGS` (só no `POST` de reserva pública): no máximo 3 reservas futuras `PENDING`/`CONFIRMED`
  por WhatsApp por lava-jato. `message` neutra (não confirma que o número tem reservas): "Não foi possível concluir
  esta reserva online. Fale com o lava-jato pelo WhatsApp para agendar." A tela mostra a `message` e oferece o botão do WhatsApp do lava-jato (`ownerWhatsapp`).
- IP do cliente (usado só nos limites; guardado em `rate_limit_hit` como HMAC, nunca em texto claro):
  1. se a env `CLIENT_IP_HEADER` estiver definida (ex.: `cf-connecting-ip`, `x-real-ip`), vale esse header;
  2. senão `X-Forwarded-For` contado da DIREITA, pulando `TRUSTED_PROXY_HOPS` entradas (padrão 1): cada proxy confiável
     acrescenta o IP que viu, então a entrada logo à esquerda deles é o cliente real; o que estiver mais à esquerda
     pode ter sido forjado e é ignorado;
  3. senão `x-real-ip`, senão `"unknown"`.
  Configuração: **Vercel**: nada. Com a env `VERCEL` definida (automática) e sem `CLIENT_IP_HEADER`/`TRUSTED_PROXY_HOPS`,
  vale `x-vercel-forwarded-for` (a Vercel sobrescreve; o cliente não forja) e, se faltar, `x-real-ip`; o `X-Forwarded-For`
  é ignorado (SEC-02). Suposição, sem acesso à documentação online: esses dois headers são definidos pela plataforma. **Cloudflare** direto na
  frente do app: `CLIENT_IP_HEADER=cf-connecting-ip`. **Nginx** na frente (com `proxy_set_header X-Forwarded-For
  $proxy_add_x_forwarded_for`): `TRUSTED_PROXY_HOPS=1`. Cloudflare + Nginx: `CLIENT_IP_HEADER=cf-connecting-ip`.
  O app só pode ser alcançável pelo proxy; exposto direto, o cliente forja o IP.
- Respostas da API trazem `Cache-Control: no-store`. Eventos de segurança (`login_failed`, `rate_limited`,
  `forbidden_origin`, `account_deleted`, `maintenance_unauthorized`) saem como JSON de uma linha em `console.warn`
  (sem senha, token nem IP em claro).
- Datas fora de 2000–2100 (data ou instante) dão `400 VALIDATION_ERROR`.
- Variáveis de ambiente de produção: `BOOKING_TOKEN_SECRET` (obrigatória, 32+ caracteres; sem ela o app não gera tokens
  nem limita tentativas), `CRON_SECRET` (habilita a manutenção), `TRUSTED_PROXY_HOPS` e `CLIENT_IP_HEADER` (opcionais, acima).
- Headers de segurança em todas as rotas (`next.config.ts`): `nosniff`, `Referrer-Policy`, `X-Frame-Options: DENY`,
  `Permissions-Policy`, CSP só com `frame-ancestors/base-uri/form-action/object-src` e HSTS em produção.
- Chaves de `error.fields` são planas, com o nome do campo do formulário: `name`, `whatsapp`,
  `plate`, `carModel`, `serviceId`, `startsAt` (nunca `customer.name`).
- `weekday`: 0 = domingo … 6 = sábado (igual a `Date#getDay()`).
- Telefones (`whatsapp`, `ownerWhatsapp`): só dígitos, DDD + número (10–11 dígitos), sem DDI.
  O link do WhatsApp é montado no frontend como `https://wa.me/55{digits}`.
- Placa (`plate`): enviada e guardada normalizada, maiúsculas sem hífen nem espaço
  (`ABC1234` ou `ABC1D23`). O backend aceita também com hífen/minúsculas e normaliza.

### Público (cliente, sem login)

`GET /api/public/car-washes?q=&city=&lat=&lng=&radiusKm=&limit=&offset=&geocode=`
→ `200 { nextOffset: number | null, carWashes: [{ slug, name, addressLine, neighborhood, city, state, about, distanceKm, latitude, longitude, minPriceCents, serviceCount, services: [{ id, name, durationMinutes, priceCents }] }], cities: [{ city, state, count }], nearMe: { radiusKm, fallback } | null }`
Lista lava-jatos prontos para receber reservas (`acceptingBookings: true`: ao menos 1 `Service` ativo, 1 `Bay` ativo e 1 `BusinessHours`). `q` (opcional, máx. 80 chars) filtra por nome, `addressLine` (rua/endereço), cidade, bairro, UF ou nome de serviço ativo sem diferenciar acentos/maiúsculas e aceitando múltiplas palavras. `city` (opcional, máx. 80 chars) filtra por cidade exata (sem diferenciar acentos/maiúsculas). `lat` (`[-90, 90]`) e `lng` (`[-180, 180]`) são opcionais e devem ser enviados juntos: se apenas um for informado ou algum estiver fora do intervalo / não numérico, retorna `400 VALIDATION_ERROR` (parâmetros vazios são ignorados). Quando `lat`/`lng` válidos são informados, `distanceKm` traz a distância em km via Haversine arredondada para 1 casa decimal (`null` se o lava-jato não tiver coordenadas) e a lista é ordenada do menor `distanceKm` para o maior. Com `lat`/`lng` **e** `q` ou `city`, voltam todos os resultados ordenados por distância (como uma busca no mapa). **"Perto de mim" puro (sem `q` nem `city`) tem raio padrão de 5 km** (`NEAR_ME_RADIUS_KM`), configurável via `radiusKm` (inteiro opcional `1`–`30`, padrão `5`; valor inválido → `400 VALIDATION_ERROR`): só voltam lava-jatos com coordenadas a até `radiusKm` km; se nenhum estiver no raio, voltam os 5 mais próximos (`NEAR_ME_FALLBACK_COUNT`) e `nearMe.fallback` é `true` (a tela avisa "estes são os mais próximos"). Lava-jatos sem coordenadas não aparecem na busca por localização. Sem `lat`/`lng`, `distanceKm` é `null` e `nearMe` é `null`. `cities` traz a lista ordenada de cidades com lava-jatos ativos (`{ city, state, count }`).
**Paginação (campos novos, opcionais):** `limit` (inteiro 1–48, padrão 24) e `offset` (inteiro 0–100000, padrão 0); valor inválido → `400 VALIDATION_ERROR`. A resposta traz `nextOffset`: o `offset` da próxima página, ou `null` quando não há mais resultados (o "perto de mim" em fallback sempre devolve `null`). Quem não usa `limit`/`offset` continua recebendo a primeira página de 24, como antes.
**Busca no Postgres:** cada palavra de `q` casa por trecho (sem acento/maiúsculas) em nome, endereço, bairro, cidade, UF ou serviço ativo. Quando poucos resultados (menos de uma página) casam por trecho, a busca passa a tolerar erros de digitação (similaridade por trigramas, ex.: `lavajto` encontra "Lava-Jato"; só palavras com 4+ letras). Sem coordenadas, a ordem é relevância (nome > serviço > endereço/bairro) e depois nome; com coordenadas, sempre por distância.
**Geocodificação do endereço digitado (`geocode=1`):** parâmetro opcional. Só com `geocode=1` a API pode geocodificar (Nominatim/OSM, best-effort) um `q` com cara de endereço que não casou nenhum lava-jato e devolver os próximos (raio de `radiusKm`, padrão 5 km). O frontend deve enviá-lo apenas quando a busca é submetida (Enter/botão), nunca a cada tecla. Limites: 1 requisição/s global no servidor (ocupado = segue sem geocodificar, sem fila), 20/min por IP, cache de 24 h; qualquer falha apenas devolve a lista sem esse fallback. A home SSR não geocodifica.
**Coordenadas (US19):** cada item traz `latitude` e `longitude` (`number | null`) arredondadas a 5 casas; `null` quando o perfil não tem coordenadas (nunca `0`). Vale para `ACTIVE` e `UNCLAIMED`. Nenhum outro dado de contato oficial é exposto.
**Status (US18):** aparecem `ACTIVE` (só com `acceptingBookings`) e `UNCLAIMED` (importados da Receita, só consulta), sempre nessa ordem: todo `ACTIVE` vem antes de qualquer `UNCLAIMED`, mesmo com distância/relevância pior. Cada item ganha `status: "ACTIVE" | "UNCLAIMED"`. Itens `UNCLAIMED` vêm com `minPriceCents: null`, `serviceCount: 0`, `services: []` (`minPriceCents` agora é `number | null`) e `about` sempre `null` no resultado público. `CLAIM_PENDING` não é usado hoje (o perfil só muda de estado na ativação concluída); `REMOVED` nunca aparece. `cities` também conta `UNCLAIMED`. Reserva, `days`, `slots` e sitemap continuam só `ACTIVE` (demais: `404`). Limite de 120 requisições/min por IP (`429`); `cities` cacheado por 60 s. Nota de infra: o índice GiST `car_wash_earth_idx` (earthdistance) existe só na migration; mantenha-o em `migrate dev`.

`GET /api/public/car-washes/{slug}`
→ `200 { carWash: { slug, name, status: "ACTIVE", ownerWhatsapp, timezone, addressLine, neighborhood, city, state, instagram, about, autoConfirmBookings, acceptingBookings }, businessHours: [{ weekday, opensAt, closesAt, breakStart, breakEnd }], services: [{ id, name, durationMinutes, priceCents }] }` (perfil `ACTIVE`).
`addressLine`, `neighborhood`, `city`, `state`, `instagram` (handle sem `@`, minúsculas) e `about` são `string | null`.
`businessHours` ordenado por `weekday`; dia ausente = fechado; mesmo formato do `GET /api/owner/business-hours`.
`acceptingBookings` é `false` se faltar `Service` ativo, `Bay` ativo ou `BusinessHours` (US01.6): é o caso de um perfil recém-ativado, que cai no "ainda não recebe reservas".
**Perfil `UNCLAIMED` (e `CLAIM_PENDING`, tratado igual):** `200 { carWash: { slug, name, addressLine, neighborhood, city, state, status: "UNCLAIMED", acceptingBookings: false, ownerWhatsapp: null, instagram: null, about: null, interestCount }, businessHours: [], services: [] }`. Sem `timezone` e `autoConfirmBookings`. Nenhum contato oficial (telefone/e-mail da Receita) é exposto em endpoint algum. `REMOVED` ou slug inexistente: `404 NOT_FOUND`.

`POST /api/public/car-washes/{slug}/interest` (sem corpo) → `204`. Só para `UNCLAIMED` (outros: `404`). Incrementa `interestCount` no máximo 1 vez por IP/perfil/24 h; repetições também respondem `204` sem contar (a tela mostra o agradecimento igual).

`POST /api/public/claims` `{ slug, cnpj }` (cnpj com ou sem máscara) → `201 { claimId, channel: "PHONE" | "EMAIL", maskedDestination }`. Inicia a ativação: confere o CNPJ com o do perfil e envia um código de 6 dígitos (vale 15 min) ao contato OFICIAL da Receita (telefone se houver, senão e-mail; nunca um contato informado pelo usuário). `maskedDestination`: `(31) 9****-**25` ou `j***@dominio.com`. O perfil continua `UNCLAIMED` durante o pedido.
Erros: `400 VALIDATION_ERROR` (`fields.cnpj`/`fields.slug`); `409 CNPJ_MISMATCH` (resposta única para CNPJ errado, slug inexistente, `REMOVED` ou `ACTIVE`: nunca confirma o par slug/CNPJ; não existe mais `404` nesta rota); `409 CLAIM_IN_PROGRESS` (já há código ativo: não expirou, não foi verificado e tem tentativas sobrando); `422 NO_OFFICIAL_CONTACT` (só quando slug e CNPJ conferem; a tela mostra "Fale com o suporte"; também é a resposta, idêntica, quando o telefone ou e-mail oficial é igual ao de outro perfil não `REMOVED`, comparação normalizada: nenhum código é enviado, nada é mascarado e o compartilhamento não é revelado; só o log interno registra `shared_contact`. A remoção `removal-request` continua pelo código); `429 TOO_MANY_ATTEMPTS` (máx. 3 envios por dia por perfil; limite por IP, e por CNPJ só quando slug e CNPJ conferem; a mensagem termina com "Fale com o suporte."); `502 SEND_FAILED` (o envio falhou; o código é invalidado e pode pedir de novo).
Envio: `src/server/verification/sender.ts`, `VERIFICATION_PROVIDER=log` (padrão: só registra "code sent to ***25", nunca o código) ou `whatsapp` (reusa o provider Meta); e-mail é stub.
Aviso "não foi você?" (com suporte@reservajato.com.br para contestar): enviado ao contato oficial (best effort, falha não quebra o fluxo) quando o código é digitado errado, quando o código da ativação é confirmado e quando a remoção é concluída. IPv6 conta pelo prefixo /64 em todos os limites por IP.

`POST /api/public/claims/{claimId}/verify` `{ code }` → `200 { claimToken }` (token aleatório, uso único, vale 1 h; só o hash fica no banco) para pedido `CLAIM`; `204` para pedido de remoção (perfil vira `REMOVED`).
Erros: `400 VALIDATION_ERROR` (código não tem 6 dígitos); `400 INVALID_CODE` (conta uma tentativa; a 3ª errada devolve `410 CLAIM_EXPIRED`); `410 CLAIM_EXPIRED` (código vencido, já usado ou tentativas esgotadas: peça outro); `404 NOT_FOUND` (claimId inexistente); `429`.

`POST /api/public/car-washes/{slug}/removal-request` `{ cnpj }` → mesmo fluxo e mesmos erros do `POST /api/public/claims` (`201 { claimId, channel, maskedDestination }`), com `kind = REMOVAL`; o `verify` correspondente responde `204` e o perfil vira `REMOVED` (404 e fora da busca; a reimportação nunca o traz de volta).

`GET /api/public/car-washes/{slug}/days?serviceId={id}`
→ `200 { days: [{ date: "2026-12-07", weekday: 1, status: "available" | "closed" | "full" }] }`
Sempre hoje + 14 dias (15 itens). `closed` = sem `BusinessHours` ou `TimeOff` de dia inteiro;
`full` = aberto mas sem `AvailableSlot` para o serviço (inclui hoje depois do expediente).

`GET /api/public/car-washes/{slug}/slots?serviceId={id}&date=YYYY-MM-DD`
→ `200 { slots: [{ startsAt, endsAt, localTime: "09:00" }] }` (pode ser lista vazia)
→ `400 VALIDATION_ERROR` para data mal formatada, `404 NOT_FOUND` para serviço inexistente/inativo.

`POST /api/public/car-washes/{slug}/bookings`
Corpo: `{ serviceId, startsAt, customer: { name, whatsapp }, plate?, carModel?, whatsappOptIn?, idempotencyKey }`
(`whatsappOptIn` é **aceito e ignorado** (US23), com qualquer valor: não é validado nem gravado. Avisos de reserva não saem mais por WhatsApp, só push no app.)
(`whatsapp` só dígitos com DDD, 10–11; `idempotencyKey` obrigatoriamente um UUID, ex. `crypto.randomUUID()`, gerado pelo navegador por tentativa de reserva; outro formato = `400` com `fields.idempotencyKey`).
→ `201 { booking: { id, status: "PENDING" | "CONFIRMED", startsAt, endsAt, localDate, localTime, bayName, manageToken, pendingExpiresAt, service: { name, durationMinutes, priceCents } } }`
(`status` é `CONFIRMED` se o lava-jato ligou `autoConfirmBookings`; nesse caso `pendingExpiresAt` é `null`. Se entrar como `PENDING`, `pendingExpiresAt` é ISO 8601 UTC calculado como `max(createdAt + 30min, min(createdAt + 24h, startsAt - 2h))`). `manageToken` é o segredo do link privado `/reserva/{manageToken}`
(formato `<id>.<HMAC-SHA256 base64url>`, não adivinhável; HMAC com chave de `BOOKING_TOKEN_SECRET` ou, se ausente, uma chave
aleatória gerada uma vez e guardada na tabela `app_secret`; nada secreto fica na reserva). A repetição idempotente (200) devolve o MESMO token.
→ mesmo `idempotencyKey` repetido com o mesmo WhatsApp, serviço e horário → `200` com a mesma reserva (US06.5). Se algum dos três
  diferir da reserva original → `400 VALIDATION_ERROR` com `fields.idempotencyKey` (o token não é devolvido).
→ `409 SLOT_TAKEN` (perdeu a corrida), `422 SLOT_UNAVAILABLE` (horário nunca foi válido: fechado,
almoço, passado, fora da granularidade, fora da janela), `400 VALIDATION_ERROR` (campos).
→ `429 TOO_MANY_ATTEMPTS` acima de 20 reservas novas por IP por hora neste lava-jato, ou de 30 por hora no lava-jato todo.
→ `404 NOT_FOUND` se o `serviceId` não existe, está inativo ou é de outro lava-jato.
→ `400 VALIDATION_ERROR` com `fields.idempotencyKey` se a chave já foi usada em outro lava-jato.

`GET /api/public/bookings/{token}`
O link expira 30 dias após o fim da reserva (`endsAt`): depois disso o `GET` e o `cancel` respondem `404 NOT_FOUND` e
`getPublicBooking` devolve `null`. A página `/reserva/{token}` deve tratar isso como "link expirado".
→ `200 { booking: { id, status, startsAt, endsAt, localDate, localTime, bayName, service: { name, durationMinutes, priceCents }, customer: { name }, carWash: { slug, name, ownerWhatsapp, timezone, addressLine, neighborhood, city, state }, cancelledBy, pendingExpiresAt, canCancel, cancelDeadline } }`
→ `404 NOT_FOUND` (token inválido). Não expõe WhatsApp, placa nem modelo do cliente.
`cancelledBy`: `"OWNER" | "CUSTOMER" | "SYSTEM" | null` (`null` se não cancelada; `"SYSTEM"` quando expira por falta de confirmação).
`pendingExpiresAt`: ISO 8601 UTC ou `null` (`null` para reservas auto-confirmadas ou antigas).
`cancelDeadline = startsAt - 2h`; `canCancel` = status `PENDING`/`CONFIRMED` e agora < `cancelDeadline`.

`POST /api/public/bookings/{token}/cancel` (sem corpo)
→ `200 { booking }` (mesmo formato do GET, `status: "CANCELLED"`; o horário é liberado na hora).
→ `409 INVALID_TRANSITION` se não está `PENDING`/`CONFIRMED`; `422 CANCEL_WINDOW_CLOSED` se falta menos de 2 h;
`404 NOT_FOUND` token inválido; `429 TOO_MANY_ATTEMPTS`. Grava `cancelledBy: "CUSTOMER"`.

#### Avisos de reserva: só push (US14, US23)
Não há mais aviso de reserva por WhatsApp (US23): o servidor não cria linhas `WHATSAPP` e o `dispatch` marca como `SKIPPED` toda linha `WHATSAPP` `PENDING` (inclusive as aguardando retry), sem chamar o provedor; `SENT`/`FAILED` não mudam. O push (`PUSH`) segue igual. Tipos (`NotificationKind`): `BOOKING_RECEIVED` (nasce `PENDING`), `BOOKING_CONFIRMED` (dono confirma, ou nasce confirmada com `autoConfirmBookings`),
`BOOKING_CANCELLED_BY_OWNER`, `BOOKING_EXPIRED` (reserva `PENDING` expirada por `SYSTEM` após `pendingExpiresAt`), `CAR_READY`, `REMINDER` (1 h antes; só `CONFIRMED`; só se a reserva foi criada mais de 2 h antes do início).
Cancelamento pelo cliente não envia. Falha de envio nunca afeta a reserva.
Outbox na tabela `notification` (`UNIQUE(booking_id, kind, channel)`; status `PENDING|SENT|FAILED|SKIPPED`; até 3 tentativas, espera de 5 min e 30 min).
O aviso é enfileirado na mesma transação da mudança de status e despachado logo depois (`after()`); o cron é a rede de segurança.
Se ao enviar o estado da reserva já mudou (ex.: lembrete de reserva cancelada), vira `SKIPPED`.
`GET|POST /api/internal/notifications/dispatch` (Bearer `CRON_SECRET`, 404 sem o segredo) → `200 { dispatched: { remindersQueued, sent, failed, retried, skipped } }`.
Purga de 12 meses apaga as `notification` e zera `whatsappOptIn` das reservas anonimizadas. O aviso por WhatsApp ao dono (US20) foi removido; o dono recebe só push.

### Dono (login com cookie de sessão `httpOnly`)

`POST /api/auth/signup` `{ carWashName, slug, email, password, ownerWhatsapp }` → `201 { owner, carWash }` + cookie
`POST /api/auth/signup` `{ claimToken, email, password, ownerWhatsapp }` (ativação de perfil importado): em vez de criar, vincula o `CarWash` existente ao novo dono; `carWashName` e `slug`, se enviados, são ignorados (valem os do perfil). O perfil passa a `ACTIVE` na hora, mas só aparece como reservável quando tiver `Service` ativo + `Bay` ativo + `BusinessHours` (até lá `acceptingBookings: false` e fora da vitrine reservável). Token usado uma vez: inválido/expirado/reusado → `400 INVALID_CLAIM_TOKEN` (comece a ativação de novo); `409 EMAIL_TAKEN` como no signup normal.
`POST /api/auth/login` `{ email, password }` → `200 { owner, carWash }` + cookie; erro `401` "E-mail ou senha incorretos";
`429 TOO_MANY_ATTEMPTS` quando bloqueado (ver limites acima). `signup` também pode devolver `429`.
`POST /api/auth/logout` → `204`. `GET /api/auth/me` → `200 { owner, carWash }` ou `401`.

Todas as rotas abaixo exigem sessão (`401` sem ela) e só enxergam o `CarWash` do dono (`404` para dados de outro).

`GET /api/owner/bookings?date=YYYY-MM-DD`
→ `200 { date, pendingCount, bookings: [{ id, status, startsAt, endsAt, localTime, localEndTime, bay: { id, name }, service: { id, name }, customer: { name, whatsapp }, plate, carModel, cancelReason, cancelledBy, pendingExpiresAt }] }` (ordenado por início; inclui canceladas; expira `PENDING` vencidas antes de listar).
`POST /api/owner/bookings/{id}/confirm` · `/ready` · `/cancel` (corpo opcional `{ reason }` no cancel)
→ `200 { booking }` com o status novo; `409 INVALID_TRANSITION` se a transição não é permitida (inclusive ao tentar confirmar reserva `PENDING` cujo `pendingExpiresAt` já venceu).

Cada reserva do dono traz também `localDate`, `cancelReason` (`null` se não cancelada), `cancelledBy` (`"OWNER" | "CUSTOMER" | "SYSTEM" | null`) e `pendingExpiresAt` (`string | null`).
`confirm`: só de `PENDING`; `ready`: só de `CONFIRMED`; `cancel`: de `PENDING`/`CONFIRMED`. O `UPDATE` é
condicional ao status, então duas abas simultâneas: uma ganha, a outra recebe `409`.
`confirm` / `ready` / `cancel` devolvem `{ booking }` completo, no mesmo formato de um item da lista acima.

Exclusão de conta (LGPD):
- `DELETE /api/owner/account` `{ password }` → `204` e cookie de sessão limpo. Apaga o dono, o lava-jato e TODOS os dados
  (serviços, boxes, horários, bloqueios, clientes, reservas) em cascata, sem volta. Senha errada → `401 INVALID_PASSWORD`
  com `fields.password` (não é sessão expirada: não redirecionar para o login); `429` após 5 tentativas em 15 min.
  Fluxo sugerido na tela: confirmar digitando a senha, mostrar o aviso de que é irreversível e, no `204`, ir para a home.

Retenção de dados (job de manutenção, `src/server/maintenance/purge.ts`):
- Reservas: 12 meses após o início, `customer.name` vira "Cliente anonimizado", WhatsApp vira `""`, placa e modelo viram `null`
  (status e horários ficam). O `Customer` sem reserva é apagado. Sessões expiradas e `rate_limit_hit` com mais de 24 h são apagados.
- Roda de forma oportunista (no máximo 1 vez por hora por instância) e em `GET` ou `POST /api/internal/maintenance` com
  `Authorization: Bearer ${CRON_SECRET}` (compatível com o Vercel Cron) → `200 { purged: { anonymizedBookings,
  deletedNotifications, deletedCustomers, deletedSessions, deletedRateLimitHits }, expiredPendingBookings }`; `401` com segredo errado; `404` se `CRON_SECRET` não existe. (Também expira reservas `PENDING` com `pendingExpiresAt <= now`).
- O nome e o WhatsApp mostrados no painel e em `/reserva` vêm da própria reserva (cópia feita na criação); o formulário
  público nunca altera reservas antigas.

Perfil do lava-jato (dados públicos de confiança):
- `GET /api/owner/car-wash` → `200 { carWash: { slug, name, ownerWhatsapp, timezone, addressLine, neighborhood, city, state, instagram, about, autoConfirmBookings } }`
- `PUT /api/owner/car-wash` `{ name, ownerWhatsapp, autoConfirmBookings, addressLine?, neighborhood?, city?, state?, instagram?, about? }`
  → `200 { carWash }` (mesmo formato). Substitui tudo: campo ausente, `null`, vazio ou só espaços vira `null`. O `slug` não é editável.
- Validação (`400`, `fields` planos): `autoConfirmBookings` boolean obrigatório; `name` 2–80; `ownerWhatsapp` como no signup; `addressLine` 3–120, `city` 2–60,
  `state` uma das 27 UFs (aceita minúsculas, guarda maiúsculas), `neighborhood` ≤ 60 e sempre opcional.
  Endereço é tudo-ou-nada: se `addressLine`, `city` ou `state` vier preenchido, os três são obrigatórios
  (erro no campo que faltou). `instagram` aceita `handle`, `@handle` ou URL `instagram.com/handle`
  (com ou sem `https://`/`www.`, barra final); guarda só o handle em minúsculas (`^[a-z0-9._]{1,30}$`). `about` ≤ 280.
  Ao salvar endereço completo (`addressLine`, `city`, `state`), o backend tenta geocodificação gratuita best-effort via Nominatim/OpenStreetMap (timeout 2s, desativada em `NODE_ENV=test`); falhas nunca travam nem falham o `PUT`. Se o endereço for limpo (ou alterado sem sucesso no geocoding), `latitude`/`longitude` são zeradas.

Serviços:
- `GET /api/owner/services` → `{ services: [{ id, name, durationMinutes, priceCents, active }] }`
- `POST /api/owner/services` `{ name, durationMinutes, priceCents }` → `201 { service }`
- `PATCH /api/owner/services/{id}` `{ name?, durationMinutes?, priceCents?, active? }` → `200 { service }`
- `fields`: `name`, `durationMinutes`, `priceCents`.

Boxes:
- `GET /api/owner/bays` → `{ bays: [{ id, name, active }] }`
- `POST /api/owner/bays` `{ name }` → `201 { bay }`
- `PATCH /api/owner/bays/{id}` `{ name?, active? }` → `200 { bay }`
- Desativar o último box ativo → `409 LAST_ACTIVE_BAY` (US02.4).
- Desativar com reserva futura ativa → `409` com
  `{ error: { code: "BAY_HAS_BOOKINGS", message, bookings: [{ id, startsAt, localDate, localTime, customer: { name }, service: { name } }] } }`.

Horário de funcionamento:
- `GET /api/owner/business-hours` → `{ rules: [{ weekday, opensAt, closesAt, breakStart, breakEnd }] }`
- `PUT /api/owner/business-hours` `{ rules: [...] }` (substitui a semana inteira; dia ausente = fechado) → `200 { rules }`
- `fields`: `rules.{index}.{campo}` (ex.: `rules.2.closesAt`) — única exceção às chaves planas.

Bloqueios:
- `GET /api/owner/time-off` → `{ timeOffs: [{ id, startsAt, endsAt, reason, allDay }] }` (só presentes e futuros)
- `POST /api/owner/time-off` `{ startsAt, endsAt, reason? }` ou `{ date, reason? }` para dia inteiro
  → `201 { timeOff, affectedBookings: [mesmo formato de bookings do 409 de bay] }`
- `DELETE /api/owner/time-off/{id}` → `204`
- `allDay` é `true` quando o bloqueio cobre exatamente de 00:00 local de um dia a 00:00 local de outro dia.

`whatsappNotificationsEnabled` foi removido de `GET`/`PUT /api/owner/car-wash` (US23); se vier no corpo do PUT, é ignorado (a coluna permanece sem uso).

Autenticação: `fields` do signup: `carWashName`, `slug`, `email`, `password`, `ownerWhatsapp`.

### Push (app Expo, US21)

Registra o aparelho para receber push (token Expo). Quem chama é o site dentro do WebView do app (`AppPushBridge`).

- `POST /api/push/subscriptions`
  - Corpo: `{ "pushToken": "ExponentPushToken[...]", "platform": "ios" | "android", "bookingToken"?: string }`.
  - `pushToken` deve casar com `^Expo(nent)?PushToken\[[A-Za-z0-9_-]+\]$` (até 200 caracteres).
  - Com `bookingToken` (o mesmo de `/reserva/<token>`): inscreve o aparelho naquela reserva (motorista). Sem ele, exige o cookie de sessão do dono e inscreve no lava-jato dele.
  - Idempotente: repetir só atualiza `lastSeenAt` e reativa uma inscrição desativada. Um aparelho de dono pertence a um lava-jato por vez (login em outra conta move o aparelho). Limites sem erro: até 5 aparelhos por reserva e 20 por dono; acima disso o de `lastSeenAt` mais antigo é removido.
  - Respostas: `204` sem corpo; `400 VALIDATION_ERROR`; `401 UNAUTHENTICATED` (sem `bookingToken` e sem sessão); `404 NOT_FOUND` (token de reserva inválido, expirado ou anonimizado); `429 TOO_MANY_ATTEMPTS` (300 por hora por IP — alto de propósito por causa do CGNAT das operadoras —, balde próprio do POST); `403 FORBIDDEN_ORIGIN`.
- `DELETE /api/push/subscriptions`
  - Corpo: `{ "pushToken": string, "bookingToken"?: string }`. Mesmas regras de autorização; remove a inscrição (com `bookingToken`, a da reserva; sem, a do lava-jato do dono). Idempotente: `204` mesmo se não existia. Mesmos erros do POST. Rate limit em balde próprio (`push-unsubscribe`, 30 por hora por IP), separado do POST, para o logout não tomar 429 por causa de outros aparelhos no mesmo NAT.

Envio (fila `notification`, coluna `channel`; só `PUSH` é criada): o push do motorista sai nos avisos de reserva
(`BOOKING_RECEIVED`, `BOOKING_CONFIRMED`, `REMINDER`, `CAR_READY`, `BOOKING_CANCELLED_BY_OWNER`, `BOOKING_EXPIRED`) sempre que a
reserva tem inscrição ativa, sem depender de WhatsApp. O dono recebe
`OWNER_NEW_BOOKING` e `OWNER_BOOKING_CANCELLED` (cancelamento pelo cliente), `data.url` é
`/reserva/<token>` (motorista) ou `/dashboard` (dono). Aparelho que o Expo marca como `DeviceNotRegistered` é desativado
(`disabledAt`); falha temporária segue a política de 3 tentativas (5 e 30 min). Reservas anonimizadas
(LGPD) perdem as inscrições. **Primeiro aviso por push:** ao inscrever (ou reativar) um aparelho numa reserva, o `POST` enfileira o
aviso do status atual se ainda não existir linha `PUSH` dele (`PENDING` -> `BOOKING_RECEIVED`; `CONFIRMED` -> `BOOKING_CONFIRMED`;
outros status, nada) e agenda o despacho. Idempotente (UNIQUE `booking_id, kind, channel`); reserva anonimizada não recebe.

Recibos: cada ticket aceito pelo Expo é guardado em `push_ticket`; no despacho do cron (10 min; `after()` das reservas só envia, não faz esta manutenção), tickets com mais de
15 min têm o recibo lido e os tokens com `DeviceNotRegistered` são desativados (só as inscrições com `lastSeenAt` anterior à criação do ticket; aparelho que se reinscreveu depois continua ativo). Tickets
verificados ou com mais de 24 h são apagados. Token malformado (`invalid push token`) também é desativado e, se nenhum aparelho
era enviável, o aviso fica `SKIPPED` (`no active subscription`) em vez de tentar 3 vezes.

Sessão do dono: a inscrição de dono guarda a sessão de login que a criou (`push_subscription.session_id`, FK com `ON DELETE CASCADE`).
Sessão apagada (logout, exclusão da conta), expirada (ignorada no envio e apagada no purge diário) ou removida por qualquer outro
motivo = o aparelho deixa de receber push do dono. O `POST` idempotente (a cada carga do painel no app) regrava a sessão atual.
Lembretes (`REMINDER`) são enfileirados só no despacho do cron.

### Uso a partir de páginas (server components)

Páginas renderizadas no servidor NÃO chamam a própria API por HTTP. Elas importam as funções de
`src/server/` (somente leitura para o frontend):
- `listPublicCarWashes({ query?, city?, lat?, lng?, limit?, offset? })` (só a lista), `listPublicCarWashesPage(...)` (`{ carWashes, nextOffset }`) e `listPublicCities()` (`src/server/public/carWash.ts`) → mesma lista de lava-jatos e cidades do `GET /api/public/car-washes`.
- `getPublicCarWash(slug)` → mesmo corpo do `GET /api/public/car-washes/{slug}` ou `null`.
- `getCurrentOwner()` → `{ owner, carWash }` ou `null`, lendo o cookie via `cookies()` de `next/headers`.
- `getPublicBooking(token)` (`src/server/public/booking.ts`) → mesmo corpo do `GET /api/public/bookings/{token}` ou `null`
  (também `null` quando o link expirou).
- `src/proxy.ts` responde 404 real para `/l/{slug}` de slug inexistente e `/reserva/{token}` inválido ou expirado.
- Cache da página pública: use `cacheTag(`car-wash:${slug}`)` no lookup em cache de `/l/[slug]`. O backend chama
  `revalidateTag("car-wash:{slug}", { expire: 0 })` a cada mutação do dono (perfil, serviços, boxes, horários, bloqueios, conta).
Componentes de cliente (`"use client"`) continuam chamando a API por `fetch` com caminho relativo.

## Deploy (Vercel)

Hospedagem decidida: Vercel + PostgreSQL gerenciado. Variáveis de ambiente (Production):

| Variável | Obrigatória | Uso |
|----------|-------------|-----|
| `DATABASE_URL` | sim | conexão PostgreSQL (use a URL com pooler se o provedor oferecer) |
| `BOOKING_TOKEN_SECRET` | sim | 32+ caracteres aleatórios; assina os links `/reserva/{token}` e o HMAC dos limites. Trocar invalida os links já enviados |
| `CRON_SECRET` | sim | habilita `/api/internal/maintenance`; a Vercel a envia como `Authorization: Bearer ${CRON_SECRET}` nas chamadas do cron |
| `CLIENT_IP_HEADER` / `TRUSTED_PROXY_HOPS` | não | na Vercel deixe vazias (usa `x-vercel-forwarded-for`); defina só se houver outro proxy na frente |

| `WHATSAPP_PROVIDER` | não | só para o código de verificação do perfil não ativado (US18). `log` (padrão: só registra no log, nada é enviado) ou `meta` |
| `WHATSAPP_MESSAGE_MODE` | não | `auto` (padrão: tenta `text` gratuito na janela de 24h e faz fallback para `template` em erro Meta `131047`), `template` ou `text` |
| `WHATSAPP_VERIFY_TOKEN`, `WHATSAPP_APP_SECRET` | webhook Meta | só verificação/assinatura do webhook, que não mexe mais em reservas. `WHATSAPP_VERIFY_TOKEN` habilita o desafio `GET /api/webhooks/whatsapp`; `WHATSAPP_APP_SECRET` valida `x-hub-signature-256` no `POST` |
| `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_TEMPLATE_LANG` | com `meta` | credenciais da WhatsApp Cloud API (só código de verificação, US18); idioma padrão `pt_BR` |
| `APP_BASE_URL` | sim, para os links | URL pública (ex.: `https://reservajato.com.br`); usada em links absolutos de `/reserva/{token}` (o push usa URL relativa) |

Cron de avisos: `/api/internal/notifications/dispatch` precisa rodar a cada 10 min. Plano escolhido: **Hobby** (só cron 1x/dia),
então o `vercel.json` chama 1x/dia (`0 11 * * *`) como rede de segurança e um agendador externo (cron-job.org) chama
a cada 10 min com `Authorization: Bearer <CRON_SECRET>` (ver `docs/whatsapp-setup.md`).

Cron: `vercel.json` na raiz chama `GET /api/internal/maintenance` todo dia às 06:00 UTC (purga LGPD, sessões e limites
vencidos). Migrações: rodar `npx prisma migrate deploy` no build ou no pipeline (não `migrate dev`).

### Webhook WhatsApp (Meta)

- `GET /api/webhooks/whatsapp`: verificação da Meta (`hub.mode=subscribe`, `hub.verify_token`, `hub.challenge`). Retorna `404` se `WHATSAPP_VERIFY_TOKEN` não estiver definido, `200` com o `hub.challenge` em `text/plain` se válido, ou `403`.
- `POST /api/webhooks/whatsapp`: recebe mensagens da Meta (`entry[].changes[].value.messages[]`). Exige `WHATSAPP_APP_SECRET` (`404` se ausente), limita o corpo a 256 KB (`413` se exceder) e sempre valida `x-hub-signature-256` (HMAC-SHA256, `401` se inválido). Não lê nem altera reservas (US23): após validar assinatura e JSON responde `200 { received: true, handled: 0 }`.
