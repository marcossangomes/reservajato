// Idempotent seed: reference scenario P8 for the car wash "joao".
// Run with: npx prisma db seed. Plain ESM JavaScript because the local Node build has no
// TypeScript support; the hash format must match src/server/auth/password.ts.
import { randomBytes, scrypt } from "node:crypto";
import { promisify } from "node:util";
import { PrismaClient } from "@prisma/client";

const scryptAsync = promisify(scrypt);
const db = new PrismaClient();

async function hashPassword(password) {
  const salt = randomBytes(16);
  const key = await scryptAsync(password, salt, 64, { N: 131072, r: 8, p: 1, maxmem: 256 * 1024 * 1024 });
  return `scrypt$N=131072,r=8,p=1$${salt.toString("hex")}$${key.toString("hex")}`;
}

const profile = {
  addressLine: "Rua das Palmeiras, 450",
  neighborhood: "Vila Mariana",
  city: "São Paulo",
  state: "SP",
  instagram: "lavajatodojoao",
  whatsappNotificationsEnabled: true,
  about:
    "Lavagem completa e polimento com produtos de qualidade. Atendimento com hora marcada, sem fila.",
};

async function main() {
  const carWash = await db.carWash.upsert({
    where: { slug: "joao" },
    create: {
      slug: "joao",
      name: "Lava-Jato do João",
      timezone: "America/Sao_Paulo",
      ownerWhatsapp: "11999990000",
      ...profile,
    },
    update: profile,
  });

  const email = "dono@exemplo.com";
  const owner = await db.owner.findUnique({ where: { email } });
  if (!owner) {
    await db.owner.create({
      data: { email, passwordHash: await hashPassword("senha123"), carWashId: carWash.id },
    });
  }

  const services = [
    { name: "Lavagem simples", durationMinutes: 40, priceCents: 4000 },
    { name: "Polimento", durationMinutes: 180, priceCents: 25000 },
  ];
  for (const service of services) {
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
    const rule = { opensAt: "08:00", closesAt: "18:00", breakStart: "12:00", breakEnd: "13:00" };
    await db.businessHours.upsert({
      where: { carWashId_weekday: { carWashId: carWash.id, weekday } },
      create: { carWashId: carWash.id, weekday, ...rule },
      update: rule,
    });
  }
}

main()
  .then(() => console.log("Seed complete"))
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
