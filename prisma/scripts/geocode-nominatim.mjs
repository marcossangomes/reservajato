#!/usr/bin/env node
// Geocodes imported car washes without coordinates using the public Nominatim API.
// Pilot use only: 1 request/second (usage policy), results cached in a local file.
//
// Usage: node prisma/scripts/geocode-nominatim.mjs --limit 50 [--city "Belo Horizonte"] [--cache <file>] [--allow-remote]
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { PrismaClient } from "@prisma/client";

const USER_AGENT = "reservajato-geocoder";
const REQUEST_INTERVAL_MS = 1100;

function parseArgs(argv) {
  const args = { limit: 20, allowRemote: false };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--limit") args.limit = Number(argv[++i]);
    else if (argv[i] === "--city") args.city = argv[++i];
    else if (argv[i] === "--cache") args.cache = argv[++i];
    else if (argv[i] === "--allow-remote") args.allowRemote = true;
    else throw new Error(`Unknown argument: ${argv[i]}`);
  }
  if (!Number.isInteger(args.limit) || args.limit < 1) throw new Error("--limit must be a positive integer");
  return args;
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const url = process.env.DATABASE_URL ?? "";
  if (!args.allowRemote && url && !/@(localhost|127\.0\.0\.1)[:/]/.test(url)) {
    throw new Error("Refusing to write to a non-local database (pass --allow-remote to override).");
  }
  const cachePath = args.cache ?? join(homedir(), ".cache", "reservajato", "geocode-cache.json");
  let cache = {};
  try {
    cache = JSON.parse(await readFile(cachePath, "utf8"));
  } catch {
    cache = {};
  }
  const db = new PrismaClient();
  try {
    const rows = await db.carWash.findMany({
      where: { source: "receita", status: "UNCLAIMED", latitude: null, addressLine: { not: null }, ...(args.city ? { city: { equals: args.city, mode: "insensitive" } } : {}) },
      select: { id: true, addressLine: true, neighborhood: true, city: true, state: true },
      orderBy: { createdAt: "asc" },
      take: args.limit,
    });
    let found = 0;
    let missed = 0;
    for (const row of rows) {
      const query = [row.addressLine, row.neighborhood, row.city, row.state, "Brasil"].filter(Boolean).join(", ");
      if (!(query in cache)) {
        const response = await fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=br&q=${encodeURIComponent(query)}`, {
          headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
        });
        if (!response.ok) throw new Error(`Nominatim responded ${response.status}; stopping`);
        const [hit] = await response.json();
        cache[query] = hit ? { lat: Number(hit.lat), lng: Number(hit.lon) } : null;
        await mkdir(dirname(cachePath), { recursive: true });
        await writeFile(cachePath, JSON.stringify(cache));
        await sleep(REQUEST_INTERVAL_MS);
      }
      const point = cache[query];
      if (point && Number.isFinite(point.lat) && Number.isFinite(point.lng)) {
        await db.carWash.update({ where: { id: row.id }, data: { latitude: point.lat, longitude: point.lng } });
        found++;
      } else missed++;
    }
    console.log(JSON.stringify({ processed: rows.length, found, missed }));
  } finally {
    await db.$disconnect();
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
