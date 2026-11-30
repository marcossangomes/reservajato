// Synthetic load for directory search benchmarks.
// Usage: DATABASE_URL=postgresql://.../reservajato_test node prisma/scripts/seed-perf.mjs [count] [--clean]
// Refuses to run unless the database name ends with _test or _perf.
import { PrismaClient } from "@prisma/client";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is required");
const dbName = new URL(url).pathname.replace(/^\//, "");
if (!/_(test|perf)$/.test(dbName)) {
  throw new Error(`Refusing to run: database "${dbName}" must end with _test or _perf`);
}

const db = new PrismaClient({ datasources: { db: { url } } });
const args = process.argv.slice(2);
const clean = args.includes("--clean");
const count = Number(args.find((a) => /^\d+$/.test(a)) ?? 150000);

if (clean) {
  const removed = await db.$executeRaw`DELETE FROM car_wash WHERE source = 'seed-perf'`;
  console.log(`removed ${removed} synthetic car washes`);
  await db.$disconnect();
  process.exit(0);
}

const cities = [
  ["São Paulo", "SP", -23.55, -46.63], ["Rio de Janeiro", "RJ", -22.91, -43.17], ["Belo Horizonte", "MG", -19.92, -43.94],
  ["Curitiba", "PR", -25.43, -49.27], ["Porto Alegre", "RS", -30.03, -51.23], ["Salvador", "BA", -12.97, -38.51],
  ["Fortaleza", "CE", -3.73, -38.52], ["Recife", "PE", -8.05, -34.88], ["Brasília", "DF", -15.78, -47.93],
  ["Goiânia", "GO", -16.68, -49.25], ["Manaus", "AM", -3.12, -60.02], ["Belém", "PA", -1.46, -48.5],
  ["Campinas", "SP", -22.91, -47.06], ["Florianópolis", "SC", -27.6, -48.55], ["Vitória", "ES", -20.32, -40.34],
  ["São Luís", "MA", -2.53, -44.3], ["Natal", "RN", -5.79, -35.21], ["Campo Grande", "MS", -20.47, -54.62],
  ["Joinville", "SC", -26.3, -48.85], ["Ribeirão Preto", "SP", -21.18, -47.81], ["Uberlândia", "MG", -18.92, -48.28],
  ["Londrina", "PR", -23.31, -51.16], ["Juiz de Fora", "MG", -21.76, -43.35], ["Santos", "SP", -23.96, -46.33],
];
const prefixes = ["Lava Jato", "Lava-Jato", "Auto Lavagem", "Lavagem", "Estética Automotiva", "Car Wash", "Lava Rápido", "Centro Automotivo"];
const names = ["Brilho", "Reluz", "Express", "do João", "da Maria", "Premium", "Master", "Sol", "Ouro", "Diamante", "Central", "Total", "Ágata", "Turbo", "Nova Era", "Água Viva", "Espuma", "Cristal", "Top", "Ipiranga"];
const hoods = ["Centro", "Jardim América", "Vila Nova", "Boa Vista", "São José", "Santa Cruz", "Industrial", "Cidade Nova", "Jardim das Flores", "Bela Vista", "Alto da Boa Vista", "Parque Industrial"];
const streets = ["Rua das Palmeiras", "Avenida Brasil", "Rua XV de Novembro", "Avenida Paulista", "Rua Sete de Setembro", "Rua da Paz", "Avenida Getúlio Vargas"];
const pick = (list, i, salt) => list[(i * 7919 + salt * 104729 + (i >> 3)) % list.length];
const rand = (i, salt) => ((Math.sin(i * 12.9898 + salt * 78.233) * 43758.5453) % 1 + 1) % 1;

const CHUNK = 5000;
const started = Date.now();
for (let from = 0; from < count; from += CHUNK) {
  const rows = [];
  for (let i = from; i < Math.min(count, from + CHUNK); i++) {
    const [city, state, lat, lng] = pick(cities, i, 1);
    rows.push({
      id: `perf_${i}`,
      slug: `perf-${i}`,
      name: `${pick(prefixes, i, 2)} ${pick(names, i, 3)} ${i % 997}`,
      address: `${pick(streets, i, 4)}, ${(i % 2000) + 1}`,
      hood: pick(hoods, i, 5),
      city, state,
      lat: lat + (rand(i, 1) - 0.5) * 0.4,
      lng: lng + (rand(i, 2) - 0.5) * 0.4,
      status: i % 10 === 0 ? "ACTIVE" : "UNCLAIMED",
    });
  }
  await db.$executeRaw`
    INSERT INTO car_wash (id, slug, name, owner_whatsapp, address_line, neighborhood, city, state, latitude, longitude,
                          status, source, source_id, imported_at, updated_at)
    SELECT r.id, r.slug, r.name, '5500000000000', r.address, r.hood, r.city, r.state, r.lat, r.lng,
           r.status::"car_wash_status", 'seed-perf', r.id, now(), now()
    FROM jsonb_to_recordset(${JSON.stringify(rows)}::jsonb)
      AS r(id text, slug text, name text, address text, hood text, city text, state text, lat float8, lng float8, status text)`;
}

// Every ACTIVE synthetic car wash gets one service, a bay and hours so it is bookable.
await db.$executeRaw`
  INSERT INTO service (id, car_wash_id, name, duration_minutes, price_cents, active, updated_at)
  SELECT 'svc_' || id, id, (ARRAY['Lavagem simples','Lavagem completa','Polimento','Higienização'])[1 + (length(name) % 4)], 40, 4000, true, now()
  FROM car_wash WHERE source = 'seed-perf' AND status = 'ACTIVE'`;
await db.$executeRaw`
  INSERT INTO bay (id, car_wash_id, name, active)
  SELECT 'bay_' || id, id, 'Box 1', true FROM car_wash WHERE source = 'seed-perf' AND status = 'ACTIVE'`;
await db.$executeRaw`
  INSERT INTO business_hours (id, car_wash_id, weekday, opens_at, closes_at)
  SELECT 'bh_' || id || '_' || d, id, d, '08:00', '18:00' FROM car_wash, generate_series(1, 6) d
  WHERE source = 'seed-perf' AND status = 'ACTIVE'`;
await db.$executeRaw`UPDATE car_wash SET id = id WHERE source = 'seed-perf' AND status = 'ACTIVE'`;
await db.$executeRaw`ANALYZE car_wash`;
console.log(`seeded ${count} car washes in ${((Date.now() - started) / 1000).toFixed(1)}s`);
await db.$disconnect();
