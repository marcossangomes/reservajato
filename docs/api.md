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
- Entrada inválida (duração <= 0, `date` mal formatada, fuso inválido) lança `RangeError`.

## Endpoints HTTP

A preencher pelo backend (método, rota, corpo, respostas e erros de cada endpoint).
