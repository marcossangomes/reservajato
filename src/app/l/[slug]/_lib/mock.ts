/**
 * In-memory fake of the public API, ONLY for development without the backend.
 * Enabled with NEXT_PUBLIC_USE_MOCK_API=1 (off by default).
 * Slugs: "joao" (works), "pausado" (not accepting bookings), "abandonado" (UNCLAIMED),
 * "pendente" (CLAIM_PENDING), anything else = 404.
 * The first booking for 10:00 answers 409 SLOT_TAKEN to exercise that flow.
 */
import {
  ApiError,
  type Booking,
  type CarWashData,
  type CreateBookingInput,
  type Day,
  type Slot,
} from "./api";

const services = [
  { id: "s1", name: "Lavagem simples", durationMinutes: 40, priceCents: 4000 },
  { id: "s2", name: "Lavagem completa", durationMinutes: 90, priceCents: 8000 },
  { id: "s3", name: "Polimento", durationMinutes: 180, priceCents: 25000 },
];

const delay = (ms = 400) => new Promise((resolve) => setTimeout(resolve, ms));

function pad(n: number) {
  return String(n).padStart(2, "0");
}

export async function mockGetCarWash(slug: string): Promise<CarWashData | null> {
  await delay(200);
  if (slug === "abandonado" || slug === "pendente") {
    return {
      carWash: {
        slug,
        name: slug === "abandonado" ? "Lava-jato Abandonado" : "Lava-jato Pendente",
        status: slug === "abandonado" ? "UNCLAIMED" : "CLAIM_PENDING",
        interestCount: 3,
        ownerWhatsapp: null,
        acceptingBookings: false,
        addressLine: "Av. Brasil, 500",
        neighborhood: "Centro",
        city: "Belo Horizonte",
        state: "MG",
      },
      services: [],
      businessHours: [],
    };
  }
  if (slug !== "joao" && slug !== "pausado") return null;
  return {
    carWash: {
      slug,
      name: slug === "joao" ? "Lava-jato do João" : "Lava-jato Pausado",
      ownerWhatsapp: "11988887777",
      timezone: "America/Sao_Paulo",
      acceptingBookings: slug === "joao",
      autoConfirmBookings: false,
      addressLine: "Rua das Palmeiras, 120",
      neighborhood: "Vila Mariana",
      city: "São Paulo",
      state: "SP",
      instagram: "lavagemdojoao",
      about:
        "Lavagem e estética automotiva com atendimento rápido e capricho. Trabalhamos com produtos de qualidade e cuidamos do seu carro como se fosse nosso.",
      businessHours: [
        ...[1, 2, 3, 4, 5].map((weekday) => ({
          weekday,
          opensAt: "08:00",
          closesAt: "18:00",
          breakStart: "12:00",
          breakEnd: "13:00",
        })),
        { weekday: 6, opensAt: "08:00", closesAt: "14:00", breakStart: null, breakEnd: null },
      ],
    },
    services,
  };
}

export async function mockGetDays(): Promise<Day[]> {
  await delay();
  const days: Day[] = [];
  const base = new Date();
  for (let i = 0; i < 15; i++) {
    const d = new Date(base.getFullYear(), base.getMonth(), base.getDate() + i);
    const weekday = d.getDay();
    days.push({
      date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`,
      weekday,
      status: weekday === 0 ? "closed" : i === 0 || i === 3 ? "full" : "available",
    });
  }
  return days;
}

export async function mockGetSlots(
  _slug: string,
  _serviceId: string,
  date: string,
): Promise<Slot[]> {
  await delay();
  const times: string[] = [];
  for (let minutes = 8 * 60; minutes <= 17 * 60; minutes += 20) {
    if (minutes >= 11 * 60 + 40 && minutes < 13 * 60) continue;
    times.push(`${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`);
  }
  return times.map((localTime) => {
    const startsAt = new Date(`${date}T${localTime}:00-03:00`);
    return {
      startsAt: startsAt.toISOString(),
      endsAt: new Date(startsAt.getTime() + 40 * 60000).toISOString(),
      localTime,
    };
  });
}

const bookingsByKey = new Map<string, Booking>();
let conflictServed = false;

export async function mockCreateBooking(
  _slug: string,
  input: CreateBookingInput,
): Promise<Booking> {
  await delay(700);
  const existing = bookingsByKey.get(input.idempotencyKey);
  if (existing) return existing;

  const digits = input.customer.whatsapp;
  if (!input.customer.name.trim() || !/^\d{10,11}$/.test(digits)) {
    throw new ApiError(400, "VALIDATION_ERROR", "Confira os dados.", {
      whatsapp: "WhatsApp inválido.",
    });
  }
  if (input.startsAt.includes("T13:00") && !conflictServed) {
    // 10:00 local = 13:00 UTC
    conflictServed = true;
    throw new ApiError(409, "SLOT_TAKEN", "Esse horário acabou de ser reservado. Escolha outro.");
  }

  const service = services.find((s) => s.id === input.serviceId)!;
  const startsAt = new Date(input.startsAt);
  const local = new Date(startsAt.getTime() - 3 * 3600000);
  const booking: Booking = {
    id: crypto.randomUUID(),
    status: "PENDING",
    manageToken: `mock-${crypto.randomUUID()}`,
    pendingExpiresAt: new Date(Date.now() + 2 * 3600_000).toISOString(),
    startsAt: input.startsAt,
    endsAt: new Date(startsAt.getTime() + service.durationMinutes * 60000).toISOString(),
    localDate: `${local.getUTCFullYear()}-${pad(local.getUTCMonth() + 1)}-${pad(local.getUTCDate())}`,
    localTime: `${pad(local.getUTCHours())}:${pad(local.getUTCMinutes())}`,
    bayName: "Box 1",
    service: {
      name: service.name,
      durationMinutes: service.durationMinutes,
      priceCents: service.priceCents,
    },
  };
  bookingsByKey.set(input.idempotencyKey, booking);
  return booking;
}
