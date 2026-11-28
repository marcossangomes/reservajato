/**
 * In-memory fake of the owner API, ONLY for development without the backend.
 * Used by client components only. Server components read the real database through
 * src/server; the mock covers just the session check in the dashboard layout.
 * Enabled with NEXT_PUBLIC_USE_MOCK_API=1 (off by default). State resets on reload.
 * Login: any e-mail with a password of 8+ characters works; signup slug "joao" answers 409.
 */
import {
  ApiError,
  OwnerApiError,
  type AffectedBooking,
  type BookingAction,
  type BookingStatus,
  type CarWashProfile,
  type CarWashProfileInput,
  type BusinessHoursRule,
  type CreateTimeOffInput,
  type DayAgenda,
  type OwnerBay,
  type OwnerBooking,
  type OwnerService,
  type Session,
  type SignupInput,
  type TimeOff,
} from "./api";

const delay = (ms = 350) => new Promise((resolve) => setTimeout(resolve, ms));
const pad = (n: number) => String(n).padStart(2, "0");

let session: Session | null = {
  owner: { email: "dono@exemplo.com" },
  carWash: {
    slug: "joao",
    name: "Lava-jato do João",
    ownerWhatsapp: "11988887777",
    timezone: "America/Sao_Paulo",
  },
};

export async function mockMe(): Promise<Session | null> {
  await delay(100);
  return session;
}

export async function mockLogin(email: string, password: string): Promise<Session> {
  await delay();
  if (password.length < 8) {
    throw new OwnerApiError(401, "UNAUTHENTICATED", "E-mail ou senha incorretos", undefined, []);
  }
  session = {
    owner: { email },
    carWash: { slug: "joao", name: "Lava-jato do João", ownerWhatsapp: "11988887777", timezone: "America/Sao_Paulo" },
  };
  return session;
}

export async function mockSignup(input: SignupInput): Promise<Session> {
  await delay();
  if (input.slug === "joao") {
    throw new OwnerApiError(409, "SLUG_TAKEN", "Esse endereço já está em uso", { slug: "Esse endereço já está em uso" }, []);
  }
  session = {
    owner: { email: input.email },
    carWash: { slug: input.slug, name: input.carWashName, ownerWhatsapp: input.ownerWhatsapp, timezone: "America/Sao_Paulo" },
  };
  return session;
}

export async function mockLogout(): Promise<void> {
  await delay(100);
  session = null;
}

function requireSession() {
  if (!session) throw new ApiError(401, "UNAUTHENTICATED", "");
}

// ---- bookings: seeded for "today" (device date, fine for a mock) ----

const now = new Date();
const todayKey = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;

function seedBooking(
  id: string, time: string, endTime: string, status: BookingStatus, name: string, bay: string, service: string,
  plate: string | null, carModel: string | null,
): OwnerBooking {
  return {
    id, status,
    startsAt: new Date(`${todayKey}T${time}:00-03:00`).toISOString(),
    endsAt: new Date(`${todayKey}T${endTime}:00-03:00`).toISOString(),
    localTime: time, localEndTime: endTime,
    bay: { id: bay, name: bay }, service: { id: service, name: service },
    customer: { name, whatsapp: "11988887777" },
    cancelledBy: null,
    pendingExpiresAt: status === "PENDING" ? new Date(Date.now() + 2 * 3600_000).toISOString() : null,
    whatsappOptIn: id !== "b3",
    plate, carModel,
  };
}

const bookings: OwnerBooking[] = [
  seedBooking("b1", "09:00", "09:40", "PENDING", "Maria", "Box 1", "Lavagem simples", "ABC1D23", "Gol"),
  seedBooking("b2", "10:20", "13:20", "CONFIRMED", "Carlos", "Box 2", "Polimento", null, "Civic"),
  seedBooking("b3", "14:00", "14:40", "PENDING", "Ana", "Box 1", "Lavagem simples", "ABC1234", null),
  seedBooking("b4", "15:00", "15:40", "CANCELLED", "Pedro", "Box 1", "Lavagem simples", null, null),
];

export async function mockGetAgenda(date: string): Promise<DayAgenda> {
  await delay();
  requireSession();
  const list = date === todayKey ? bookings.map((b) => ({ ...b })) : [];
  return { date, pendingCount: list.filter((b) => b.status === "PENDING").length, bookings: list };
}

const allowed: Record<BookingAction, [BookingStatus[], BookingStatus]> = {
  confirm: [["PENDING"], "CONFIRMED"],
  ready: [["CONFIRMED"], "READY"],
  cancel: [["PENDING", "CONFIRMED"], "CANCELLED"],
};

export async function mockChangeStatus(id: string, action: BookingAction) {
  await delay(500);
  requireSession();
  const booking = bookings.find((b) => b.id === id);
  if (!booking) throw new ApiError(404, "NOT_FOUND", "Reserva não encontrada.");
  const [from, to] = allowed[action];
  if (!from.includes(booking.status)) {
    throw new ApiError(409, "INVALID_TRANSITION", "Essa reserva não pode mudar para este status.");
  }
  booking.status = to;
  return { ...booking };
}

// ---- services ----

const services: OwnerService[] = [
  { id: "s1", name: "Lavagem simples", durationMinutes: 40, priceCents: 4000, active: true },
  { id: "s2", name: "Polimento", durationMinutes: 180, priceCents: 25000, active: true },
];

function validateService(input: { durationMinutes?: number; priceCents?: number }) {
  if (input.durationMinutes !== undefined && (input.durationMinutes < 1 || input.durationMinutes > 480)) {
    throw new OwnerApiError(400, "VALIDATION_ERROR", "Confira os campos.", { durationMinutes: "A duração deve ser entre 1 e 480 minutos." }, []);
  }
  if (input.priceCents !== undefined && input.priceCents < 0) {
    throw new OwnerApiError(400, "VALIDATION_ERROR", "Confira os campos.", { priceCents: "O preço não pode ser negativo." }, []);
  }
}

export async function mockListServices() { await delay(); requireSession(); return services.map((s) => ({ ...s })); }
export async function mockCreateService(input: Omit<OwnerService, "id" | "active">) {
  await delay(); requireSession(); validateService(input);
  const created = { ...input, id: crypto.randomUUID(), active: true };
  services.push(created);
  return { ...created };
}
export async function mockUpdateService(id: string, patch: Partial<Omit<OwnerService, "id">>) {
  await delay(); requireSession(); validateService(patch);
  const service = services.find((s) => s.id === id);
  if (!service) throw new ApiError(404, "NOT_FOUND", "Serviço não encontrado.");
  Object.assign(service, patch);
  return { ...service };
}

// ---- bays ----

const bays: OwnerBay[] = [
  { id: "Box 1", name: "Box 1", active: true },
  { id: "Box 2", name: "Box 2", active: true },
];

export async function mockListBays() { await delay(); requireSession(); return bays.map((b) => ({ ...b })); }
export async function mockCreateBay(name: string) {
  await delay(); requireSession();
  const created = { id: crypto.randomUUID(), name, active: true };
  bays.push(created);
  return { ...created };
}
export async function mockUpdateBay(id: string, patch: { name?: string; active?: boolean }) {
  await delay(); requireSession();
  const bay = bays.find((b) => b.id === id);
  if (!bay) throw new ApiError(404, "NOT_FOUND", "Box não encontrado.");
  if (patch.active === false) {
    const affected = bookings.filter((b) => b.bay.id === id && (b.status === "PENDING" || b.status === "CONFIRMED"));
    if (affected.length > 0) {
      throw new OwnerApiError(409, "BAY_HAS_BOOKINGS", "Este box tem reservas futuras. Cancele-as antes de desativar.", undefined,
        affected.map((b) => ({ id: b.id, startsAt: b.startsAt, localDate: todayKey, localTime: b.localTime, status: b.status, customer: b.customer, service: b.service })));
    }
  }
  Object.assign(bay, patch);
  return { ...bay };
}

// ---- business hours ----

let hours: BusinessHoursRule[] = [1, 2, 3, 4, 5, 6].map((weekday) => ({
  weekday, opensAt: "08:00", closesAt: "18:00", breakStart: "12:00", breakEnd: "13:00",
}));

export async function mockGetHours() { await delay(); requireSession(); return hours.map((r) => ({ ...r })); }
export async function mockSaveHours(rules: BusinessHoursRule[]) {
  await delay(); requireSession();
  for (const [index, rule] of rules.entries()) {
    if (rule.opensAt >= rule.closesAt) {
      throw new OwnerApiError(400, "VALIDATION_ERROR", "A abertura deve ser antes do fechamento.",
        { [`rules.${index}.closesAt`]: "Fechamento deve ser depois da abertura." }, []);
    }
  }
  hours = rules.map((r) => ({ ...r }));
  return hours;
}

// ---- time off ----

const timeOffs: TimeOff[] = [];

export async function mockListTimeOff() { await delay(); requireSession(); return timeOffs.map((t) => ({ ...t })); }
export async function mockCreateTimeOff(input: CreateTimeOffInput) {
  await delay(); requireSession();
  const timeOff: TimeOff =
    "date" in input
      ? { id: crypto.randomUUID(), startsAt: new Date(`${input.date}T00:00:00-03:00`).toISOString(), endsAt: new Date(`${input.date}T23:59:59-03:00`).toISOString(), reason: input.reason, allDay: true }
      : { id: crypto.randomUUID(), startsAt: input.startsAt, endsAt: input.endsAt, reason: input.reason, allDay: false };
  timeOffs.push(timeOff);
  const affectedBookings: AffectedBooking[] = bookings
    .filter((b) => b.status !== "CANCELLED" && b.startsAt < timeOff.endsAt && b.endsAt > timeOff.startsAt)
    .map((b) => ({ id: b.id, startsAt: b.startsAt, localTime: b.localTime, status: b.status, customer: b.customer, service: b.service }));
  return { timeOff, affectedBookings };
}
export async function mockDeleteTimeOff(id: string) {
  await delay(); requireSession();
  const index = timeOffs.findIndex((t) => t.id === id);
  if (index >= 0) timeOffs.splice(index, 1);
}

// ---- car wash profile ----

let profile: CarWashProfile = {
  slug: "joao",
  name: "Lava-jato do João",
  ownerWhatsapp: "11988887777",
  timezone: "America/Sao_Paulo",
  autoConfirmBookings: false,
  whatsappNotificationsEnabled: true,
  addressLine: "Rua das Palmeiras, 120",
  neighborhood: "Vila Mariana",
  city: "São Paulo",
  state: "SP",
  instagram: "lavagemdojoao",
  about: "Lavagem e estética automotiva com atendimento rápido e capricho.",
};

export async function mockGetProfile(): Promise<CarWashProfile> {
  await delay();
  requireSession();
  return { ...profile };
}

export async function mockSaveProfile(input: CarWashProfileInput): Promise<CarWashProfile> {
  await delay();
  requireSession();
  const clean = (value?: string) => value?.trim() || null;
  const addressParts = [clean(input.addressLine), clean(input.city), clean(input.state)];
  const filled = addressParts.filter(Boolean).length;
  if (filled > 0 && filled < 3) {
    const fields: Record<string, string> = {};
    if (!addressParts[0]) fields.addressLine = "Informe a rua e o número.";
    if (!addressParts[1]) fields.city = "Informe a cidade.";
    if (!addressParts[2]) fields.state = "Informe o estado (UF).";
    throw new ApiError(400, "VALIDATION_ERROR", "Confira os dados.", fields);
  }
  profile = {
    ...profile,
    name: input.name.trim(),
    ownerWhatsapp: input.ownerWhatsapp,
    autoConfirmBookings: input.autoConfirmBookings,
    whatsappNotificationsEnabled: input.whatsappNotificationsEnabled,
    addressLine: addressParts[0],
    neighborhood: clean(input.neighborhood),
    city: addressParts[1],
    state: addressParts[2]?.toUpperCase() ?? null,
    instagram: clean(input.instagram)?.replace(/^.*instagram\.com\//i, "").replace(/^@/, "").replace(/\/.*$/, "") ?? null,
    about: clean(input.about),
  };
  return { ...profile };
}

export async function mockDeleteAccount(password: string): Promise<void> {
  await delay();
  requireSession();
  if (password.length < 8) {
    throw new OwnerApiError(401, "UNAUTHENTICATED", "Senha incorreta.", { password: "Senha incorreta." }, []);
  }
  session = null;
}
