#!/usr/bin/env node
// Geocodes car_wash rows missing latitude/longitude using Nominatim (OpenStreetMap).
//
// OPERATIONS ONLY: run manually, never from the app, CI or a request path.
// Data is ODbL: the stored coordinates require OSM attribution (the map already shows it).
// Follows https://operations.osmfoundation.org/policies/nominatim/ :
//   - at most 1 request per second, strictly sequential (no concurrency);
//   - identifying generic User-Agent (no personal e-mail);
//   - in-memory cache so the same address is never requested twice in one run;
//   - restricted to Brazil (countrycodes=br) and validated against the Brazil bbox.
// For bulk runs prefer a self-hosted Nominatim or a paid provider instead of the public server.
//
// Usage:
//   node prisma/scripts/geocode-car-washes.mjs [--city "Belo Horizonte"] [--limit 200] [--dry-run] [--allow-remote]
import { PrismaClient } from "@prisma/client";
import { assertSafeDatabase } from "./dbGuard.mjs";

const NOMINATIM_URL = "https://nominatim.openstreetmap.org/search";
const USER_AGENT = "Reservajato-geocoder/1.0";
const MIN_INTERVAL_MS = 1100; // a bit above 1 s to stay safely under the limit
const BRAZIL_BBOX = { minLat: -34, maxLat: 6, minLng: -74, maxLng: -34 };

function parseArgs(argv) {
  const args = { city: null, limit: 500, dryRun: false };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--city") args.city = argv[++i];
    else if (arg === "--limit") args.limit = Math.max(1, Number(argv[++i]) || 500);
    else if (arg === "--dry-run") args.dryRun = true;
    else throw new Error(`Unknown argument: ${arg}`);
  }
  return args;
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function isValidBrazilCoord(lat, lng) {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= BRAZIL_BBOX.minLat &&
    lat <= BRAZIL_BBOX.maxLat &&
    lng >= BRAZIL_BBOX.minLng &&
    lng <= BRAZIL_BBOX.maxLng
  );
}

let lastRequestAt = 0;

/** Sequential, rate-limited request; returns the first valid Brazilian coordinate or null. */
async function queryNominatim(searchParams) {
  const params = new URLSearchParams({
    ...searchParams,
    format: "jsonv2",
    countrycodes: "br",
    limit: "1",
  });
  for (let attempt = 1; attempt <= 3; attempt++) {
    const wait = lastRequestAt + MIN_INTERVAL_MS - Date.now();
    if (wait > 0) await sleep(wait);
    lastRequestAt = Date.now();
    try {
      const response = await fetch(`${NOMINATIM_URL}?${params.toString()}`, {
        headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
        signal: AbortSignal.timeout(10000),
      });
      if (response.status === 429 || response.status >= 500) {
        await sleep(attempt * 5000);
        continue;
      }
      if (!response.ok) return null;
      const data = await response.json();
      const hit = Array.isArray(data) ? data[0] : null;
      if (!hit) return null;
      const lat = Number(hit.lat);
      const lng = Number(hit.lon);
      if (!isValidBrazilCoord(lat, lng)) return null;
      return { lat: Number(lat.toFixed(6)), lng: Number(lng.toFixed(6)) };
    } catch {
      if (attempt < 3) await sleep(attempt * 2000);
    }
  }
  return null;
}

const cache = new Map();

async function cached(key, run) {
  if (cache.has(key)) return cache.get(key);
  const value = await run();
  cache.set(key, value);
  return value;
}

async function geocodeRow(row) {
  if (row.addressLine && row.city) {
    // Structured query first (street = "<address line>"), then free text as fallback.
    const structured = { street: row.addressLine, city: row.city, country: "Brasil" };
    if (row.state) structured.state = row.state;
    const key = `s|${JSON.stringify(structured)}`;
    const coords = await cached(key, () => queryNominatim(structured));
    if (coords) return coords;

    const freeText = [row.addressLine, row.neighborhood, row.city, row.state, "Brasil"].filter(Boolean).join(", ");
    const freeCoords = await cached(`q|${freeText}`, () => queryNominatim({ q: freeText }));
    if (freeCoords) return freeCoords;
  }
  if (row.neighborhood && row.city) {
    const area = [row.neighborhood, row.city, row.state, "Brasil"].filter(Boolean).join(", ");
    return cached(`q|${area}`, () => queryNominatim({ q: area }));
  }
  return null;
}

async function main() {
  const argv = process.argv.slice(2);
  assertSafeDatabase(argv.includes("--allow-remote"), "geocode");
  const args = parseArgs(argv.filter((arg) => arg !== "--allow-remote"));
  const db = new PrismaClient();
  try {
    const where = {
      status: { not: "REMOVED" },
      OR: [{ latitude: null }, { longitude: null }],
      ...(args.city ? { city: { contains: args.city, mode: "insensitive" } } : {}),
    };
    const rows = await db.carWash.findMany({
      where,
      take: args.limit,
      select: { id: true, addressLine: true, neighborhood: true, city: true, state: true },
    });
    console.log(`Found ${rows.length} car washes without coordinates${args.dryRun ? " (dry run)" : ""}.`);
    if (rows.length === 0) return;

    let updated = 0;
    let notFound = 0;
    for (const [i, row] of rows.entries()) {
      const coords = await geocodeRow(row);
      if (coords) {
        if (args.dryRun) console.log(`[dry-run] ${row.id} -> ${coords.lat}, ${coords.lng}`);
        else {
          await db.carWash.update({ where: { id: row.id }, data: { latitude: coords.lat, longitude: coords.lng } });
        }
        updated += 1;
      } else {
        notFound += 1;
      }
      const processed = i + 1;
      if (processed % 50 === 0 || processed === rows.length) {
        console.log(`Progress: ${processed}/${rows.length} (updated=${updated}, notFound=${notFound})`);
      }
    }
    console.log(JSON.stringify({ total: rows.length, updated, notFound, dryRun: args.dryRun }));
  } finally {
    await db.$disconnect();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
