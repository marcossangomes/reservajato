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
  `409 SLUG_TAKEN`, `409 EMAIL_TAKEN`, `409 INVALID_TRANSITION`, `422 SLOT_UNAVAILABLE`.
- Chaves de `error.fields` são planas, com o nome do campo do formulário: `name`, `whatsapp`,
  `plate`, `carModel`, `serviceId`, `startsAt` (nunca `customer.name`).
- `weekday`: 0 = domingo … 6 = sábado (igual a `Date#getDay()`).
- Telefones (`whatsapp`, `ownerWhatsapp`): só dígitos, DDD + número (10–11 dígitos), sem DDI.
  O link do WhatsApp é montado no frontend como `https://wa.me/55{digits}`.
- Placa (`plate`): enviada e guardada normalizada, maiúsculas sem hífen nem espaço
  (`ABC1234` ou `ABC1D23`). O backend aceita também com hífen/minúsculas e normaliza.

### Público (cliente, sem login)

`GET /api/public/car-washes/{slug}`
→ `200 { carWash: { slug, name, ownerWhatsapp, timezone, acceptingBookings }, services: [{ id, name, durationMinutes, priceCents }] }`
→ `404 NOT_FOUND`. `acceptingBookings` é `false` se faltar `Service` ativo, `Bay` ativo ou `BusinessHours` (US01.6).
Com `acceptingBookings: false`: `days` devolve todos `closed`, `slots` devolve `[]` e `POST bookings` → `422 SLOT_UNAVAILABLE`.

Não há endpoint público de leitura de reserva no MVP (recarregar a tela de confirmação perde o
resumo; o cliente recebe o link do WhatsApp do dono). Fica no backlog.

`GET /api/public/car-washes/{slug}/days?serviceId={id}`
→ `200 { days: [{ date: "2026-12-07", weekday: 1, status: "available" | "closed" | "full" }] }`
Sempre hoje + 14 dias (15 itens). `closed` = sem `BusinessHours` ou `TimeOff` de dia inteiro;
`full` = aberto mas sem `AvailableSlot` para o serviço (inclui hoje depois do expediente).

`GET /api/public/car-washes/{slug}/slots?serviceId={id}&date=YYYY-MM-DD`
→ `200 { slots: [{ startsAt, endsAt, localTime: "09:00" }] }` (pode ser lista vazia)
→ `400 VALIDATION_ERROR` para data mal formatada, `404 NOT_FOUND` para serviço inexistente/inativo.

`POST /api/public/car-washes/{slug}/bookings`
Corpo: `{ serviceId, startsAt, customer: { name, whatsapp }, plate?, carModel?, idempotencyKey }`
(`whatsapp` só dígitos com DDD, 10–11; `idempotencyKey` um UUID gerado pelo navegador por tentativa de reserva).
→ `201 { booking: { id, status: "PENDING", startsAt, endsAt, localDate, localTime, bayName, service: { name, durationMinutes, priceCents } } }`
→ mesmo `idempotencyKey` repetido → `200` com a mesma reserva (US06.5).
→ `409 SLOT_TAKEN` (perdeu a corrida), `422 SLOT_UNAVAILABLE` (horário nunca foi válido: fechado,
almoço, passado, fora da granularidade, fora da janela), `400 VALIDATION_ERROR` (campos).
→ `404 NOT_FOUND` se o `serviceId` não existe, está inativo ou é de outro lava-jato.
→ `400 VALIDATION_ERROR` com `fields.idempotencyKey` se a chave já foi usada em outro lava-jato.

### Dono (login com cookie de sessão `httpOnly`)

`POST /api/auth/signup` `{ carWashName, slug, email, password, ownerWhatsapp }` → `201 { owner, carWash }` + cookie
`POST /api/auth/login` `{ email, password }` → `200 { owner, carWash }` + cookie; erro `401` "E-mail ou senha incorretos".
`POST /api/auth/logout` → `204`. `GET /api/auth/me` → `200 { owner, carWash }` ou `401`.

Todas as rotas abaixo exigem sessão (`401` sem ela) e só enxergam o `CarWash` do dono (`404` para dados de outro).

`GET /api/owner/bookings?date=YYYY-MM-DD`
→ `200 { date, pendingCount, bookings: [{ id, status, startsAt, endsAt, localTime, localEndTime, bay: { id, name }, service: { id, name }, customer: { name, whatsapp }, plate, carModel }] }` (ordenado por início; inclui canceladas).
`POST /api/owner/bookings/{id}/confirm` · `/ready` · `/cancel` (corpo opcional `{ reason }` no cancel)
→ `200 { booking }` com o status novo; `409 INVALID_TRANSITION` se a transição não é permitida.

Cada reserva do dono traz também `localDate` e `cancelReason` (`null` se não cancelada).
`confirm`: só de `PENDING`; `ready`: só de `CONFIRMED`; `cancel`: de `PENDING`/`CONFIRMED`. O `UPDATE` é
condicional ao status, então duas abas simultâneas: uma ganha, a outra recebe `409`.
`confirm` / `ready` / `cancel` devolvem `{ booking }` completo, no mesmo formato de um item da lista acima.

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

Autenticação: `fields` do signup: `carWashName`, `slug`, `email`, `password`, `ownerWhatsapp`.

### Uso a partir de páginas (server components)

Páginas renderizadas no servidor NÃO chamam a própria API por HTTP. Elas importam as funções de
`src/server/` (somente leitura para o frontend):
- `getPublicCarWash(slug)` → mesmo corpo do `GET /api/public/car-washes/{slug}` ou `null`.
- `getCurrentOwner()` → `{ owner, carWash }` ou `null`, lendo o cookie via `cookies()` de `next/headers`.
Componentes de cliente (`"use client"`) continuam chamando a API por `fetch` com caminho relativo.
