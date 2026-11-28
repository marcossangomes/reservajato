import { ApiError } from "@/server/http";
import { db } from "@/server/db";

export async function findCarWashBySlug(slug: string) {
  const carWash = await db.carWash.findUnique({ where: { slug } });
  if (!carWash) throw new ApiError(404, "NOT_FOUND", "Lava-jato não encontrado.");
  return carWash;
}

export async function findActiveService(carWashId: string, serviceId: string) {
  const service = await db.service.findFirst({ where: { id: serviceId, carWashId, active: true } });
  if (!service) throw new ApiError(404, "NOT_FOUND", "Serviço não encontrado.");
  return service;
}

export interface PublicCarWashSummary {
  slug: string;
  name: string;
  addressLine: string | null;
  neighborhood: string | null;
  city: string | null;
  state: string | null;
  about: string | null;
  distanceKm: number | null;
  minPriceCents: number;
  serviceCount: number;
  services: {
    id: string;
    name: string;
    durationMinutes: number;
    priceCents: number;
  }[];
}

export interface PublicCitySummary {
  city: string;
  state: string | null;
  count: number;
}

export interface ListPublicCarWashesOptions {
  query?: string | null;
  city?: string | null;
  lat?: number | null;
  lng?: number | null;
}

const MAX_DIRECTORY_RESULTS = 24;
const MAX_SEARCH_LENGTH = 80;
const EARTH_RADIUS_KM = 6371;

function isValidCoordinates(lat: number | null | undefined, lng: number | null | undefined): boolean {
  return (
    typeof lat === "number" &&
    typeof lng === "number" &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}

/** "Near me" radius: only car washes up to this distance are listed when the customer shares location. */
export const NEAR_ME_RADIUS_KM = 30;
/** When no car wash is inside the radius, list this many of the closest ones instead. */
export const NEAR_ME_FALLBACK_COUNT = 5;

/** True when a "near me" result had to fall back to car washes outside the radius. */
export function isNearMeFallback(carWashes: { distanceKm: number | null }[]): boolean {
  return carWashes.length > 0 && carWashes.every((item) => item.distanceKm !== null && item.distanceKm > NEAR_ME_RADIUS_KM);
}

function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(a)));
}

function normalizeSearch(value: string): string {
  return value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .trim();
}

const acceptingBookingsWhere = {
  services: { some: { active: true } },
  bays: { some: { active: true } },
  businessHours: { some: {} },
};

/**
 * Lists car washes ready to accept bookings (`acceptingBookings: true`), optionally filtered by
 * multi-word accent-insensitive query (name, addressLine, city, neighborhood, state or active service name)
 * and/or exact city (case/accent-insensitive). When valid `lat`/`lng` are provided, computes
 * `distanceKm` via Haversine and sorts closest first (entries without coordinates go last).
 */
export async function listPublicCarWashes(
  options?: string | ListPublicCarWashesOptions | null,
): Promise<PublicCarWashSummary[]> {
  const rawQuery = typeof options === "string" ? options : options?.query;
  const rawCity = typeof options === "string" ? undefined : options?.city;
  const rawLat = typeof options === "string" ? undefined : options?.lat;
  const rawLng = typeof options === "string" ? undefined : options?.lng;
  const hasUserCoords = isValidCoordinates(rawLat, rawLng);
  const query = rawQuery?.trim().slice(0, MAX_SEARCH_LENGTH) ?? "";
  const cityFilter = rawCity?.trim().slice(0, MAX_SEARCH_LENGTH) ?? "";
  const normalizedCity = cityFilter ? normalizeSearch(cityFilter) : "";
  const queryTokens = query ? normalizeSearch(query).split(/\s+/).filter(Boolean) : [];

  const rows = await db.carWash.findMany({
    where: acceptingBookingsWhere,
    select: {
      slug: true,
      name: true,
      addressLine: true,
      neighborhood: true,
      city: true,
      state: true,
      latitude: true,
      longitude: true,
      about: true,
      services: {
        where: { active: true },
        orderBy: [{ priceCents: "asc" }, { createdAt: "asc" }],
        select: { id: true, name: true, durationMinutes: true, priceCents: true },
      },
    },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  });

  const filtered = rows
    .filter((row) => {
      if (row.services.length === 0) return false;
      if (normalizedCity) {
        if (!row.city || normalizeSearch(row.city) !== normalizedCity) return false;
      }
      if (queryTokens.length > 0) {
        const haystack = normalizeSearch(
          [row.name, row.addressLine, row.city, row.neighborhood, row.state, ...row.services.map((s) => s.name)]
            .filter(Boolean)
            .join(" "),
        );
        if (!queryTokens.every((token) => haystack.includes(token))) return false;
      }
      return true;
    })
    .map((row) => {
      const rawDistanceKm =
        hasUserCoords && row.latitude !== null && row.longitude !== null
          ? haversineKm(rawLat as number, rawLng as number, row.latitude, row.longitude)
          : null;
      return {
        row,
        rawDistanceKm,
      };
    });

  let selected = filtered;
  if (hasUserCoords) {
    filtered.sort((a, b) => {
      if (a.rawDistanceKm === null && b.rawDistanceKm === null) return 0;
      if (a.rawDistanceKm === null) return 1;
      if (b.rawDistanceKm === null) return -1;
      return a.rawDistanceKm - b.rawDistanceKm;
    });
    // A search (query or city) with location works like a map search: every match, closest first.
    // A pure "near me" (no query, no city) only shows car washes within the radius; when none is
    // that close, it falls back to the closest few (see isNearMeFallback).
    if (queryTokens.length === 0 && !normalizedCity) {
      const located = filtered.filter((item) => item.rawDistanceKm !== null);
      const nearby = located.filter((item) => (item.rawDistanceKm as number) <= NEAR_ME_RADIUS_KM);
      selected = nearby.length > 0 ? nearby : located.slice(0, NEAR_ME_FALLBACK_COUNT);
    }
  }

  return selected.slice(0, MAX_DIRECTORY_RESULTS).map(({ row, rawDistanceKm }) => ({
    slug: row.slug,
    name: row.name,
    addressLine: row.addressLine,
    neighborhood: row.neighborhood,
    city: row.city,
    state: row.state,
    about: row.about,
    distanceKm: rawDistanceKm !== null ? Math.round(rawDistanceKm * 10) / 10 : null,
    minPriceCents: row.services[0].priceCents,
    serviceCount: row.services.length,
    services: row.services.slice(0, 3),
  }));
}

/** Lists distinct cities of car washes accepting bookings, sorted by count descending then name. */
export async function listPublicCities(): Promise<PublicCitySummary[]> {
  const rows = await db.carWash.findMany({
    where: {
      ...acceptingBookingsWhere,
      city: { not: null },
    },
    select: { city: true, state: true },
  });

  const grouped = new Map<string, PublicCitySummary>();
  for (const row of rows) {
    const city = row.city?.trim();
    if (!city) continue;
    const state = row.state?.trim().toUpperCase() || null;
    const key = `${normalizeSearch(city)}|${state ?? ""}`;
    const existing = grouped.get(key);
    if (existing) {
      existing.count += 1;
    } else {
      grouped.set(key, { city, state, count: 1 });
    }
  }

  return Array.from(grouped.values()).sort(
    (a, b) => b.count - a.count || a.city.localeCompare(b.city, "pt-BR"),
  );
}

/** Lists slugs and `updatedAt` of car washes ready to accept bookings, for sitemap generation. */
export async function listIndexableCarWashSlugs(): Promise<{ slug: string; updatedAt: Date }[]> {
  return db.carWash.findMany({
    where: acceptingBookingsWhere,
    select: { slug: true, updatedAt: true },
    orderBy: { createdAt: "asc" },
  });
}

/** Public car wash payload (same body as the public GET), or null when the slug does not exist. */
export async function getPublicCarWash(slug: string) {
  const carWash = await db.carWash.findUnique({ where: { slug } });
  if (!carWash) return null;
  const [services, bayCount, hours] = await Promise.all([
    db.service.findMany({
      where: { carWashId: carWash.id, active: true },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    }),
    db.bay.count({ where: { carWashId: carWash.id, active: true } }),
    db.businessHours.findMany({ where: { carWashId: carWash.id }, orderBy: { weekday: "asc" } }),
  ]);
  return {
    carWash: {
      slug: carWash.slug,
      name: carWash.name,
      ownerWhatsapp: carWash.ownerWhatsapp,
      timezone: carWash.timezone,
      addressLine: carWash.addressLine,
      neighborhood: carWash.neighborhood,
      city: carWash.city,
      state: carWash.state,
      instagram: carWash.instagram,
      about: carWash.about,
      autoConfirmBookings: carWash.autoConfirmBookings,
      whatsappNotificationsEnabled: carWash.whatsappNotificationsEnabled,
      acceptingBookings: services.length > 0 && bayCount > 0 && hours.length > 0,
    },
    businessHours: hours.map((h) => ({
      weekday: h.weekday,
      opensAt: h.opensAt,
      closesAt: h.closesAt,
      breakStart: h.breakStart,
      breakEnd: h.breakEnd,
    })),
    services: services.map((s) => ({
      id: s.id,
      name: s.name,
      durationMinutes: s.durationMinutes,
      priceCents: s.priceCents,
    })),
  };
}
