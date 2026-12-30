import { Prisma } from "@prisma/client";
import { normalizeSearchText } from "@/lib/text";
import { ApiError } from "@/server/http";
import { db } from "@/server/db";
import { consumeHit } from "@/server/rateLimit";

export async function findCarWashBySlug(slug: string) {
  const carWash = await db.carWash.findFirst({ where: { slug, status: "ACTIVE" } });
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
  /** Rounded to 5 decimals; null when the profile has no coordinates (never 0). */
  latitude: number | null;
  longitude: number | null;
  /** `ACTIVE` car washes accept bookings; `UNCLAIMED` ones are consultation-only listings. */
  status: "ACTIVE" | "UNCLAIMED";
  /** Null for `UNCLAIMED` listings (no services/prices). */
  minPriceCents: number | null;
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
  /** Search radius in km for near-me and geocoded address fallback; default NEAR_ME_RADIUS_KM (5). */
  radiusKm?: number | null;
  /** Page size; default 24, max 48. */
  limit?: number | null;
  /** Number of results to skip (offset pagination). */
  offset?: number | null;
  /** Hashed client key for the geocoding rate limit; without it the address fallback is skipped. */
  geocodeClientKey?: string | null;
  /** Explicit opt-in (`geocode=1`): only for submitted searches, never per keystroke. */
  geocode?: boolean;
}

export interface PublicCarWashPage {
  carWashes: PublicCarWashSummary[];
  /** Offset of the next page, or null when there are no more results. */
  nextOffset: number | null;
}

export const DEFAULT_DIRECTORY_PAGE_SIZE = 24;
export const MAX_DIRECTORY_PAGE_SIZE = 48;
const MAX_SEARCH_LENGTH = 80;
const MAX_SEARCH_TOKENS = 6;
const MAX_OFFSET = 100_000;
const EARTH_RADIUS_KM = 6371;
/** word_similarity threshold that tolerates typos ("lavajto" matches "lava-jato"). */
const TYPO_SIMILARITY_THRESHOLD = 0.4;
/** Tokens shorter than this only match by substring (trigrams are too noisy). */
/** Max rows ranked in typo-tolerant mode. */
const FUZZY_CANDIDATE_CAP = 500;
const MIN_FUZZY_TOKEN_LENGTH = 4;
/** Statuses listed in the directory: ACTIVE (only when bookable) and UNCLAIMED (consultation-only, after ACTIVE). */
const DIRECTORY_STATUSES = ["ACTIVE", "UNCLAIMED"] as const;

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
export const NEAR_ME_RADIUS_KM = 5;
/** When no car wash is inside the radius, list this many of the closest ones instead. */
export const NEAR_ME_FALLBACK_COUNT = 5;

/** True when a "near me" result had to fall back to car washes outside the radius. */
export function isNearMeFallback(
  carWashes: { distanceKm: number | null }[],
  radiusKm: number = NEAR_ME_RADIUS_KM,
): boolean {
  return carWashes.length > 0 && carWashes.every((item) => item.distanceKm !== null && item.distanceKm > radiusKm);
}

const STREET_ABBREVIATIONS: Record<string, string[]> = {
  r: ["rua"],
  av: ["avenida"],
  al: ["alameda"],
  pc: ["praca"],
  pca: ["praca"],
  rod: ["rodovia"],
  tv: ["travessa"],
  bh: ["belo", "horizonte"],
};

/** A search word: matches the typed text OR (when it is a street abbreviation) every word of its expansion. */
interface SearchToken {
  raw: string;
  expansion: string[];
}

function tokenizeSearchQuery(query: string): SearchToken[] {
  return normalizeSearchText(query)
    .replace(/[.,\-/()]+/g, " ")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, MAX_SEARCH_TOKENS)
    .map((raw) => ({ raw, expansion: STREET_ABBREVIATIONS[raw] ?? [] }));
}

const ADDRESS_HINT_RE = /\d|\b(r|rua|av|avenida|al|alameda|pc|pca|praca|rod|rodovia|tv|travessa|estrada)\b/i;
/** Max car washes listed for a geocoded address (everything inside the radius, in practice). */
const GEOCODE_FALLBACK_MAX = 50;
const GEOCODE_USER_AGENT = "Reservajato-geocoder/1.0";
const GEOCODE_TIMEOUT_MS = 1500;
const GEOCODE_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const GEOCODE_CACHE_MAX_ENTRIES = 500;
const GEOCODE_MAX_PER_IP_PER_MINUTE = 20;
/** Global (per process) Nominatim pacing: at most 1 request per second; when busy, skip geocoding. */
let lastGeocodeRequestAt = 0;
const geocodeCache = new Map<string, { value: { lat: number; lng: number } | null; expiresAt: number }>();

/**
 * Best-effort Nominatim (OpenStreetMap, ODbL) fallback when a user searches an address that has no
 * exact car-wash text match. Only runs when a rate-limit client key is given (public API route);
 * limit exceeded, timeout or any failure just means "no geocoding". Disabled in tests (offline).
 */
async function geocodeAddressQuery(
  query: string,
  city: string | null | undefined,
  clientKey: string | null | undefined,
): Promise<{ lat: number; lng: number } | null> {
  if (process.env.NODE_ENV === "test" || process.env.VITEST) return null;
  if (!clientKey) return null;
  if (!ADDRESS_HINT_RE.test(normalizeSearchText(query))) return null;
  const fullQuery = [query, city, "Brasil"].filter(Boolean).join(", ");
  const cacheKey = normalizeSearchText(fullQuery);
  const now = Date.now();
  const cached = geocodeCache.get(cacheKey);
  if (cached && cached.expiresAt > now) return cached.value;
  try {
    await consumeHit(`geocode:ip:${clientKey}`, GEOCODE_MAX_PER_IP_PER_MINUTE, 60_000);
    // OSMF policy: max 1 req/s overall. No queueing: when busy, just continue without geocoding.
    if (Date.now() - lastGeocodeRequestAt < 1000) return null;
    lastGeocodeRequestAt = Date.now();
    const params = new URLSearchParams({ q: fullQuery, format: "jsonv2", countrycodes: "br", limit: "1" });
    const response = await fetch(`https://nominatim.openstreetmap.org/search?${params.toString()}`, {
      headers: { "User-Agent": GEOCODE_USER_AGENT, Accept: "application/json" },
      signal: AbortSignal.timeout(GEOCODE_TIMEOUT_MS),
    });
    if (!response.ok) return null;
    const data = (await response.json()) as { lat?: string; lon?: string }[];
    const hit = Array.isArray(data) ? data[0] : undefined;
    const lat = Number(hit?.lat);
    const lng = Number(hit?.lon);
    const value = hit && isValidCoordinates(lat, lng) && lat >= -34 && lat <= 6 && lng >= -74 && lng <= -34 ? { lat, lng } : null;
    if (geocodeCache.size >= GEOCODE_CACHE_MAX_ENTRIES) {
      const oldest = geocodeCache.keys().next().value;
      if (oldest !== undefined) geocodeCache.delete(oldest);
    }
    geocodeCache.set(cacheKey, { value, expiresAt: now + GEOCODE_CACHE_TTL_MS });
    return value;
  } catch {
    return null;
  }
}

/** Escapes LIKE wildcards so user input is matched literally. */
function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (char) => `\\${char}`);
}

/** Rounds a coordinate to 5 decimals (about 1 m); null stays null. */
function roundCoordinate(value: number | null): number | null {
  return typeof value === "number" && Number.isFinite(value) ? Math.round(value * 1e5) / 1e5 : null;
}

interface DirectoryRow {
  id: string;
  slug: string;
  name: string;
  address_line: string | null;
  neighborhood: string | null;
  city: string | null;
  state: string | null;
  about: string | null;
  status: "ACTIVE" | "UNCLAIMED";
  latitude: number | null;
  longitude: number | null;
  distance_km: number | null;
}

const acceptingBookingsWhere = {
  services: { some: { active: true } },
  bays: { some: { active: true } },
  businessHours: { some: {} },
};

/**
 * Directory visibility: bookable ACTIVE profiles (`car_wash.bookable`, kept by DB triggers: active service +
 * active bay + business hours), plus every UNCLAIMED profile.
 */
const directoryVisibleSql = Prisma.sql`(cw.status IN (${Prisma.join(DIRECTORY_STATUSES.map((status) => Prisma.sql`${status}::"car_wash_status"`))}) AND ((cw.status = 'ACTIVE'::"car_wash_status" AND cw.bookable) OR cw.status = 'UNCLAIMED'::"car_wash_status"))`;

/**
 * Lists car washes ready to accept bookings, searched in Postgres (trigram index on `search_text`).
 * Each query word matches by substring or, for typos, by trigram word similarity. With valid
 * `lat`/`lng` it orders by distance (Haversine, `distanceKm`); otherwise by name > service > address
 * relevance. Paginated with `limit`/`offset`; `nextOffset` is null on the last page.
 */
export async function listPublicCarWashes(
  options?: string | ListPublicCarWashesOptions | null,
): Promise<PublicCarWashSummary[]> {
  return (await listPublicCarWashesPage(options)).carWashes;
}

export async function listPublicCarWashesPage(
  options?: string | ListPublicCarWashesOptions | null,
): Promise<PublicCarWashPage> {
  const opts: ListPublicCarWashesOptions = typeof options === "string" ? { query: options } : (options ?? {});
  const hasUserCoords = isValidCoordinates(opts.lat, opts.lng);
  const lat = hasUserCoords ? (opts.lat as number) : null;
  const lng = hasUserCoords ? (opts.lng as number) : null;
  const radiusKm = opts.radiusKm ?? NEAR_ME_RADIUS_KM;
  const query = opts.query?.trim().slice(0, MAX_SEARCH_LENGTH) ?? "";
  const cityKey = opts.city?.trim() ? normalizeSearchText(opts.city.trim().slice(0, MAX_SEARCH_LENGTH)) : "";
  const tokens = query ? tokenizeSearchQuery(query) : [];
  const limit = Math.min(
    MAX_DIRECTORY_PAGE_SIZE,
    Math.max(1, Math.floor(Number.isFinite(opts.limit) ? (opts.limit as number) : DEFAULT_DIRECTORY_PAGE_SIZE)),
  );
  const offset = Math.min(MAX_OFFSET, Math.max(0, Math.floor(Number.isFinite(opts.offset) ? (opts.offset as number) : 0)));

  const baseWhere: Prisma.Sql[] = [directoryVisibleSql];
  if (cityKey) baseWhere.push(Prisma.sql`cw.city_key = ${cityKey}`);
  /** Token filters: substring only (fast, uses the trigram index) or substring OR typo-tolerant similarity. */
  const tokenFilters = (fuzzy: boolean): Prisma.Sql[] =>
    tokens.map(({ raw, expansion }) => {
      const rawFilter =
        fuzzy && raw.length >= MIN_FUZZY_TOKEN_LENGTH
          ? Prisma.sql`${raw} <% cw.search_text`
          : Prisma.sql`cw.search_text LIKE ${`%${escapeLike(raw)}%`}`;
      if (expansion.length === 0) return rawFilter;
      // Abbreviation: the stored text may have "av." or "avenida". The raw form only matches as a whole word
      // (Postgres word-boundary regex), otherwise "r" or "al" would match almost every row.
      const rawWord = `\\m${raw.replace(/[^\p{L}\p{N}\s]/gu, "\\$&")}\\M`;
      const expanded = Prisma.join(expansion.map((word) => Prisma.sql`cw.search_text LIKE ${`%${escapeLike(word)}%`}`), " AND ");
      return Prisma.sql`(cw.search_text ~ ${rawWord} OR (${expanded}))`;
    });
  const hasFuzzyTokens = tokens.some((token) => token.raw.length >= MIN_FUZZY_TOKEN_LENGTH);

  const distanceSql = hasUserCoords
    ? Prisma.sql`CASE WHEN cw.latitude IS NULL OR cw.longitude IS NULL THEN NULL ELSE
        2 * ${EARTH_RADIUS_KM}::float8 * asin(least(1, sqrt(
          power(sin(radians(cw.latitude - ${lat}::float8) / 2), 2) +
          cos(radians(${lat}::float8)) * cos(radians(cw.latitude)) * power(sin(radians(cw.longitude - ${lng}::float8) / 2), 2)
        ))) END`
    : Prisma.sql`NULL::float8`;

  const relevanceSql = (fuzzy: boolean) =>
    tokens.length > 0
      ? Prisma.join(
          tokens.flatMap((t) => (t.expansion.length > 0 ? t.expansion : [t.raw])).map((token) => {
            const like = `%${escapeLike(token)}%`;
            return Prisma.sql`(CASE WHEN cw.name_key LIKE ${like} THEN 4 ELSE 0 END
              + CASE WHEN cw.service_key LIKE ${like} THEN 2 ELSE 0 END
              + CASE WHEN cw.search_text LIKE ${like} THEN 1 ELSE 0 END
              ${fuzzy && token.length >= MIN_FUZZY_TOKEN_LENGTH ? Prisma.sql`+ word_similarity(${token}, cw.name_key)` : Prisma.empty})`;
          }),
          " + ",
        )
      : Prisma.sql`0`;

  const pureNearMe = hasUserCoords && tokens.length === 0 && !cityKey;
  const runPage = async (
    extraWhere: Prisma.Sql[],
    rowLimit: number,
    rowOffset: number,
    nearestFirst: boolean,
    fuzzy = false,
  ) => {
    const candidateWhere = Prisma.join([...baseWhere, ...tokenFilters(fuzzy)], " AND ");
    // Fuzzy mode ranks a bounded candidate set (trigram index scan stops early) instead of every similar row.
    const fromSql = fuzzy
      ? Prisma.sql`(SELECT * FROM "car_wash" cw WHERE ${candidateWhere} LIMIT ${FUZZY_CANDIDATE_CAP}::int) cw`
      : Prisma.sql`"car_wash" cw`;
    const whereSql = fuzzy
      ? Prisma.join([Prisma.sql`TRUE`, ...extraWhere], " AND ")
      : Prisma.join([candidateWhere, ...extraWhere], " AND ");
    // ACTIVE profiles always come before UNCLAIMED ones, whatever the distance or relevance.
    const orderSql = nearestFirst
      ? Prisma.sql`ORDER BY (cw.status <> 'ACTIVE'::"car_wash_status"), ll_to_earth(cw.latitude, cw.longitude) <-> ll_to_earth(${lat}::float8, ${lng}::float8), cw.name_key, cw.id`
      : hasUserCoords
        ? Prisma.sql`ORDER BY (cw.status <> 'ACTIVE'::"car_wash_status"), distance_km ASC NULLS LAST, cw.name_key, cw.id`
        : Prisma.sql`ORDER BY (cw.status <> 'ACTIVE'::"car_wash_status"), relevance DESC, cw.name_key, cw.id`;
    const [, rows] = await db.$transaction([
      db.$executeRaw`SELECT set_config('pg_trgm.word_similarity_threshold', ${String(TYPO_SIMILARITY_THRESHOLD)}, true)`,
      db.$queryRaw<DirectoryRow[]>(Prisma.sql`
        SELECT cw.id, cw.slug, cw.name, cw.address_line, cw.neighborhood, cw.city, cw.state, cw.about, cw.latitude, cw.longitude, cw.status::text AS status,
               ${distanceSql} AS distance_km, (${relevanceSql(fuzzy)})::float8 AS relevance
        FROM ${fromSql}
        WHERE ${whereSql}
        ${orderSql}
        LIMIT ${rowLimit}::int OFFSET ${rowOffset}::int`),
    ]);
    return rows;
  };

  let rows: DirectoryRow[];
  let hasMore = false;
  let pageSize = limit;
  if (pureNearMe) {
    // Pure "near me": only inside the radius; when nothing is that close, the closest few (offset 0 only).
    const withCoords = Prisma.sql`cw.latitude IS NOT NULL AND cw.longitude IS NOT NULL`;
    // Bounding box (index-friendly, slightly generous) + exact Haversine check below.
    const box = Prisma.sql`earth_box(ll_to_earth(${lat}::float8, ${lng}::float8), ${radiusKm * 1100}::float8) @> ll_to_earth(cw.latitude, cw.longitude)`;
    const fetched = await runPage([withCoords, box], limit + 1, offset, false);
    const inRadius = fetched.filter((row) => row.distance_km !== null && row.distance_km <= radiusKm);
    if (inRadius.length === 0 && offset === 0) {
      rows = await runPage([withCoords], NEAR_ME_FALLBACK_COUNT, 0, true);
    } else {
      rows = inRadius;
      hasMore = rows.length > limit;
    }
  } else {
    // Typo tolerance is the expensive path, so it only kicks in when exact substring matching finds
    // fewer than one page of results (typically a misspelled query).
    let fuzzy = false;
    if (hasFuzzyTokens) {
      const probe = await db.$queryRaw<{ one: number }[]>(Prisma.sql`
        SELECT 1 AS one FROM "car_wash" cw
        WHERE ${Prisma.join([...baseWhere, ...tokenFilters(false)], " AND ")}
        LIMIT ${limit}::int`);
      fuzzy = probe.length < limit;
    }
    rows = await runPage([], limit + 1, offset, false, fuzzy);
    hasMore = rows.length > limit;

    // If an address-like query (2+ tokens) had no text match and no user GPS was passed,
    // geocode the typed address and return nearby car washes within radiusKm.
    if (rows.length === 0 && offset === 0 && !hasUserCoords && tokens.length >= 2) {
      const addressCoords = await geocodeAddressQuery(query, opts.city, opts.geocode ? opts.geocodeClientKey : null);
      if (addressCoords) {
        const addrDistanceSql = Prisma.sql`CASE WHEN cw.latitude IS NULL OR cw.longitude IS NULL THEN NULL ELSE
          2 * ${EARTH_RADIUS_KM}::float8 * asin(least(1, sqrt(
            power(sin(radians(cw.latitude - ${addressCoords.lat}::float8) / 2), 2) +
            cos(radians(${addressCoords.lat}::float8)) * cos(radians(cw.latitude)) * power(sin(radians(cw.longitude - ${addressCoords.lng}::float8) / 2), 2)
          ))) END`;
        const withCoords = Prisma.sql`cw.latitude IS NOT NULL AND cw.longitude IS NOT NULL`;
        const box = Prisma.sql`earth_box(ll_to_earth(${addressCoords.lat}::float8, ${addressCoords.lng}::float8), ${radiusKm * 1100}::float8) @> ll_to_earth(cw.latitude, cw.longitude)`;
        const nearWhere = Prisma.join([...baseWhere, withCoords, box], " AND ");
        const nearRows = await db.$queryRaw<DirectoryRow[]>(Prisma.sql`
          SELECT cw.id, cw.slug, cw.name, cw.address_line, cw.neighborhood, cw.city, cw.state, cw.about, cw.latitude, cw.longitude, cw.status::text AS status,
                 ${addrDistanceSql} AS distance_km, 0::float8 AS relevance
          FROM "car_wash" cw
          WHERE ${nearWhere}
          ORDER BY (cw.status <> 'ACTIVE'::"car_wash_status"), distance_km ASC NULLS LAST, cw.name_key, cw.id
          LIMIT ${GEOCODE_FALLBACK_MAX}::int`);
        const inRadius = nearRows.filter((row) => row.distance_km !== null && row.distance_km <= radiusKm);
        rows = inRadius.length > 0 ? inRadius : [];
        // The geocoded fallback only runs for the first page and returns everything inside the radius
        // (up to GEOCODE_FALLBACK_MAX), so there is no next page to request.
        hasMore = false;
        pageSize = GEOCODE_FALLBACK_MAX;
      }
    }
  }
  const pageRows = rows.slice(0, pageSize);

  const services = pageRows.some((row) => row.status === "ACTIVE")
    ? await db.service.findMany({
        where: { carWashId: { in: pageRows.filter((row) => row.status === "ACTIVE").map((row) => row.id) }, active: true },
        orderBy: [{ priceCents: "asc" }, { createdAt: "asc" }],
        select: { id: true, carWashId: true, name: true, durationMinutes: true, priceCents: true },
      })
    : [];
  const servicesByCarWash = new Map<string, typeof services>();
  for (const service of services) {
    const list = servicesByCarWash.get(service.carWashId);
    if (list) list.push(service);
    else servicesByCarWash.set(service.carWashId, [service]);
  }

  const carWashes = pageRows.map((row): PublicCarWashSummary => {
    const list = servicesByCarWash.get(row.id) ?? [];
    return {
      slug: row.slug,
      name: row.name,
      addressLine: row.address_line,
      neighborhood: row.neighborhood,
      city: row.city,
      state: row.state,
      about: row.about,
      distanceKm: row.distance_km !== null ? Math.round(row.distance_km * 10) / 10 : null,
      latitude: roundCoordinate(row.latitude),
      longitude: roundCoordinate(row.longitude),
      status: row.status,
      minPriceCents: row.status === "UNCLAIMED" ? null : (list[0]?.priceCents ?? 0),
      serviceCount: row.status === "UNCLAIMED" ? 0 : list.length,
      services: (row.status === "UNCLAIMED" ? [] : list).slice(0, 3).map(({ id, name, durationMinutes, priceCents }) => ({ id, name, durationMinutes, priceCents })),
    };
  });
  return { carWashes, nextOffset: hasMore ? offset + limit : null };
}

/** Lists distinct cities of car washes accepting bookings, sorted by count descending then name. */
let citiesCache: { at: number; value: PublicCitySummary[] } | null = null;
const CITIES_CACHE_MS = 60_000;

export async function listPublicCities(): Promise<PublicCitySummary[]> {
  if (process.env.NODE_ENV === "test") return queryPublicCities();
  if (citiesCache && Date.now() - citiesCache.at < CITIES_CACHE_MS) return citiesCache.value;
  const value = await queryPublicCities();
  citiesCache = { at: Date.now(), value };
  return value;
}

/** Test helper: drops the short-lived cities memo. */
export function clearPublicCitiesCache(): void {
  citiesCache = null;
}

async function queryPublicCities(): Promise<PublicCitySummary[]> {
  const rows = await db.$queryRaw<{ city: string; state: string | null; count: bigint }[]>(Prisma.sql`
    SELECT min(cw.city) AS city, nullif(upper(btrim(cw.state)), '') AS state, count(*) AS count
    FROM "car_wash" cw
    WHERE ${directoryVisibleSql}
      AND cw.city_key IS NOT NULL
    GROUP BY cw.city_key, nullif(upper(btrim(cw.state)), '')
    ORDER BY count(*) DESC, min(cw.city) ASC`);
  return rows
    .map((row) => ({ city: row.city.trim(), state: row.state, count: Number(row.count) }))
    .sort((a, b) => b.count - a.count || a.city.localeCompare(b.city, "pt-BR"));
}

/** Lists slugs and `updatedAt` of car washes ready to accept bookings, for sitemap generation. */
export async function listIndexableCarWashSlugs(): Promise<{ slug: string; updatedAt: Date }[]> {
  return db.carWash.findMany({
    where: { ...acceptingBookingsWhere, status: "ACTIVE" },
    select: { slug: true, updatedAt: true },
    orderBy: { createdAt: "asc" },
  });
}

/** Public car wash payload (same body as the public GET), or null when the slug does not exist or was removed. */
export async function getPublicCarWash(slug: string) {
  const carWash = await db.carWash.findFirst({
    where: { slug, status: { in: ["ACTIVE", "UNCLAIMED", "CLAIM_PENDING"] } },
  });
  if (!carWash) return null;
  if (carWash.status !== "ACTIVE") {
    // Consultation-only profile: no contact data, schedule or services; never bookable.
    return {
      carWash: {
        slug: carWash.slug,
        name: carWash.name,
        addressLine: carWash.addressLine,
        neighborhood: carWash.neighborhood,
        city: carWash.city,
        state: carWash.state,
        status: "UNCLAIMED" as const,
        acceptingBookings: false as const,
        ownerWhatsapp: null,
        instagram: null,
        about: null,
        interestCount: carWash.interestCount,
      },
      businessHours: [] as PublicBusinessHours[],
      services: [] as PublicService[],
    };
  }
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
      status: "ACTIVE" as const,
      ownerWhatsapp: carWash.ownerWhatsapp as string | null,
      timezone: carWash.timezone,
      addressLine: carWash.addressLine,
      neighborhood: carWash.neighborhood,
      city: carWash.city,
      state: carWash.state,
      instagram: carWash.instagram,
      about: carWash.about,
      autoConfirmBookings: carWash.autoConfirmBookings,
      acceptingBookings: services.length > 0 && bayCount > 0 && hours.length > 0,
    },
    businessHours: hours.map((h): PublicBusinessHours => ({
      weekday: h.weekday,
      opensAt: h.opensAt,
      closesAt: h.closesAt,
      breakStart: h.breakStart,
      breakEnd: h.breakEnd,
    })),
    services: services.map((s): PublicService => ({
      id: s.id,
      name: s.name,
      durationMinutes: s.durationMinutes,
      priceCents: s.priceCents,
    })),
  };
}

interface PublicBusinessHours {
  weekday: number;
  opensAt: string;
  closesAt: string;
  breakStart: string | null;
  breakEnd: string | null;
}

interface PublicService {
  id: string;
  name: string;
  durationMinutes: number;
  priceCents: number;
}
