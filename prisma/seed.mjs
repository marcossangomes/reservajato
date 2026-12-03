// Idempotent seed: reference scenario P8 for the car wash "joao".
// Run with: npx prisma db seed. Plain ESM JavaScript because the local Node build has no
// TypeScript support; the hash format must match src/server/auth/password.ts.
import { randomBytes, scrypt } from "node:crypto";
import { promisify } from "node:util";
import { assertSafeDatabase } from "./scripts/dbGuard.mjs";
import { PrismaClient } from "@prisma/client";

const scryptAsync = promisify(scrypt);
const db = new PrismaClient();

async function hashPassword(password) {
  const salt = randomBytes(16);
  const key = await scryptAsync(password, salt, 64, { N: 131072, r: 8, p: 1, maxmem: 256 * 1024 * 1024 });
  return `scrypt$N=131072,r=8,p=1$${salt.toString("hex")}$${key.toString("hex")}`;
}

const carWashes = [
  {
    slug: "joao",
    name: "Lava-Jato do João",
    ownerWhatsapp: "11999990000",
    email: "dono@exemplo.com",
    profile: {
      addressLine: "Rua das Palmeiras, 450",
      neighborhood: "Vila Mariana",
      city: "São Paulo",
      state: "SP",
      latitude: -23.5895,
      longitude: -46.6347,
      instagram: "lavagemdojoao",
      whatsappNotificationsEnabled: true,
      about:
        "Lavagem completa e polimento com produtos de qualidade. Atendimento com hora marcada, sem fila.",
    },
    services: [
      { name: "Lavagem simples", durationMinutes: 40, priceCents: 4000 },
      { name: "Polimento", durationMinutes: 180, priceCents: 25000 },
    ],
    hours: { opensAt: "08:00", closesAt: "18:00", breakStart: "12:00", breakEnd: "13:00" },
  },
  {
    slug: "pinheiros-detail",
    name: "Pinheiros Auto Detail",
    ownerWhatsapp: "11988881101",
    email: "pinheiros@exemplo.com",
    profile: {
      addressLine: "Rua dos Pinheiros, 920",
      neighborhood: "Pinheiros",
      city: "São Paulo",
      state: "SP",
      latitude: -23.5667,
      longitude: -46.6908,
      instagram: "pinheirosautodetail",
      whatsappNotificationsEnabled: true,
      about: "Estética automotiva, vitrificação e higienização interna no coração de Pinheiros.",
    },
    services: [
      { name: "Lavagem técnica", durationMinutes: 60, priceCents: 7500 },
      { name: "Higienização interna", durationMinutes: 120, priceCents: 18000 },
      { name: "Vitrificação de pintura", durationMinutes: 240, priceCents: 49000 },
    ],
    hours: { opensAt: "08:00", closesAt: "19:00", breakStart: "12:00", breakEnd: "13:00" },
  },
  {
    slug: "moema-express",
    name: "Moema Express Wash",
    ownerWhatsapp: "11988881102",
    email: "moema@exemplo.com",
    profile: {
      addressLine: "Av. Bem-Te-Vi, 310",
      neighborhood: "Moema",
      city: "São Paulo",
      state: "SP",
      latitude: -23.6033,
      longitude: -46.6634,
      instagram: "moemaexpresswash",
      whatsappNotificationsEnabled: true,
      about: "Lavagem rápida com cera de carnaúba e acabamento impecável para o dia a dia.",
    },
    services: [
      { name: "Lavagem expressa", durationMinutes: 30, priceCents: 4500 },
      { name: "Lavagem com cera", durationMinutes: 60, priceCents: 8000 },
    ],
    hours: { opensAt: "08:00", closesAt: "18:00", breakStart: "12:30", breakEnd: "13:30" },
  },
  {
    slug: "tatuape-prime",
    name: "Tatuapé Prime Car",
    ownerWhatsapp: "11988881103",
    email: "tatuape@exemplo.com",
    profile: {
      addressLine: "Rua Serra de Bragança, 640",
      neighborhood: "Tatuapé",
      city: "São Paulo",
      state: "SP",
      latitude: -23.5416,
      longitude: -46.5764,
      instagram: "tatuapeprimecar",
      whatsappNotificationsEnabled: true,
      about: "Cuidado completo para carros e SUVs na Zona Leste, com produtos biodegradáveis.",
    },
    services: [
      { name: "Lavagem simples", durationMinutes: 40, priceCents: 4500 },
      { name: "Lavagem SUV", durationMinutes: 60, priceCents: 6500 },
      { name: "Polimento cristalizado", durationMinutes: 180, priceCents: 28000 },
    ],
    hours: { opensAt: "08:00", closesAt: "18:00", breakStart: "12:00", breakEnd: "13:00" },
  },
  {
    slug: "cambui-garage",
    name: "Cambuí Garage Wash",
    ownerWhatsapp: "19997772201",
    email: "cambui@exemplo.com",
    profile: {
      addressLine: "Rua Coronel Quirino, 1120",
      neighborhood: "Cambuí",
      city: "Campinas",
      state: "SP",
      latitude: -22.8935,
      longitude: -47.0528,
      instagram: "cambuigarage",
      whatsappNotificationsEnabled: true,
      about: "Lava-jato boutique no Cambuí com foco em detalhamento e proteção de pintura.",
    },
    services: [
      { name: "Lavagem detalhada", durationMinutes: 60, priceCents: 7000 },
      { name: "Hidratação de couro", durationMinutes: 80, priceCents: 13000 },
    ],
    hours: { opensAt: "08:30", closesAt: "18:30", breakStart: "12:00", breakEnd: "13:00" },
  },
  {
    slug: "centro-campinas",
    name: "Lava-Rápido Centro Campinas",
    ownerWhatsapp: "19997772202",
    email: "centrocampinas@exemplo.com",
    profile: {
      addressLine: "Av. Francisco Glicério, 780",
      neighborhood: "Centro",
      city: "Campinas",
      state: "SP",
      latitude: -22.9056,
      longitude: -47.0608,
      instagram: "lavarapidocentro",
      whatsappNotificationsEnabled: true,
      about: "Praticidade no centro de Campinas: deixe o carro limpo enquanto resolve seus compromissos.",
    },
    services: [
      { name: "Lavagem simples", durationMinutes: 40, priceCents: 3800 },
      { name: "Lavagem completa", durationMinutes: 60, priceCents: 6000 },
      { name: "Limpeza de motor", durationMinutes: 60, priceCents: 9000 },
    ],
    hours: { opensAt: "08:00", closesAt: "18:00", breakStart: "12:00", breakEnd: "13:00" },
  },
  {
    slug: "batel-studio",
    name: "Batel Auto Studio",
    ownerWhatsapp: "41996663301",
    email: "batel@exemplo.com",
    profile: {
      addressLine: "Av. do Batel, 1550",
      neighborhood: "Batel",
      city: "Curitiba",
      state: "PR",
      latitude: -25.4422,
      longitude: -49.2892,
      instagram: "batelautostudio",
      whatsappNotificationsEnabled: true,
      about: "Estúdio automotivo em Curitiba com box climatizado e atendimento com hora marcada.",
    },
    services: [
      { name: "Lavagem premium", durationMinutes: 60, priceCents: 7500 },
      { name: "Oxi-sanitização", durationMinutes: 60, priceCents: 11000 },
      { name: "Polimento técnico", durationMinutes: 200, priceCents: 32000 },
    ],
    hours: { opensAt: "08:00", closesAt: "18:00", breakStart: "12:00", breakEnd: "13:00" },
  },
  {
    slug: "savassi-clean",
    name: "Savassi Clean Car",
    ownerWhatsapp: "31995554401",
    email: "savassi@exemplo.com",
    profile: {
      addressLine: "Rua Pernambuco, 890",
      neighborhood: "Savassi",
      city: "Belo Horizonte",
      state: "MG",
      latitude: -19.9381,
      longitude: -43.9347,
      instagram: "savassicleancar",
      whatsappNotificationsEnabled: true,
      about: "Lavagem ecológica e higienização na Savassi, sem desperdício de água.",
    },
    services: [
      { name: "Lavagem ecológica", durationMinutes: 45, priceCents: 5000 },
      { name: "Higienização de estofados", durationMinutes: 120, priceCents: 17000 },
    ],
    hours: { opensAt: "08:00", closesAt: "18:00", breakStart: "12:00", breakEnd: "13:00" },
  },
];

async function seedCarWash(entry) {
  const carWash = await db.carWash.upsert({
    where: { slug: entry.slug },
    create: {
      slug: entry.slug,
      name: entry.name,
      timezone: "America/Sao_Paulo",
      ownerWhatsapp: entry.ownerWhatsapp,
      ...entry.profile,
    },
    update: { name: entry.name, ...entry.profile },
  });

  const owner = await db.owner.findUnique({ where: { email: entry.email } });
  if (!owner) {
    await db.owner.create({
      data: { email: entry.email, passwordHash: await hashPassword("senha123"), carWashId: carWash.id },
    });
  }

  for (const service of entry.services) {
    const existing = await db.service.findFirst({
      where: { carWashId: carWash.id, name: service.name },
    });
    if (!existing) await db.service.create({ data: { ...service, carWashId: carWash.id } });
  }

  for (const name of ["Box 1", "Box 2"]) {
    const existing = await db.bay.findFirst({ where: { carWashId: carWash.id, name } });
    if (!existing) await db.bay.create({ data: { name, carWashId: carWash.id } });
  }

  // Monday (1) to Saturday (6); Sunday (0) is closed.
  for (let weekday = 1; weekday <= 6; weekday++) {
    await db.businessHours.upsert({
      where: { carWashId_weekday: { carWashId: carWash.id, weekday } },
      create: { carWashId: carWash.id, weekday, ...entry.hours },
      update: entry.hours,
    });
  }
}

async function main() {
  assertSafeDatabase(process.argv.includes("--allow-remote"), "seed");
  for (const entry of carWashes) {
    await seedCarWash(entry);
  }
}

main()
  .then(() => console.log("Seed complete"))
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
