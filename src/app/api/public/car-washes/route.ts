import { clientKey, consumeHit } from "@/server/rateLimit";
import { ApiError, handle, json } from "@/server/http";
import {
  MAX_DIRECTORY_PAGE_SIZE,
  NEAR_ME_RADIUS_KM,
  isNearMeFallback,
  listPublicCarWashesPage,
  listPublicCities,
} from "@/server/public/carWash";

function parseCoordinate(raw: string | null, min: number, max: number): number | null {
  if (raw === null || raw.trim() === "") return null;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed < min || parsed > max) return NaN;
  return parsed;
}

const MAX_OFFSET = 100_000;

function parsePageInt(raw: string | null, field: string, min: number, max: number): number | null {
  if (raw === null || raw.trim() === "") return null;
  const parsed = Number(raw);
  if (!Number.isInteger(parsed) || parsed < min || parsed > max) {
    throw new ApiError(400, "VALIDATION_ERROR", "Paginação inválida.", {
      [field]: `Deve ser um inteiro entre ${min} e ${max}.`,
    });
  }
  return parsed;
}

export async function GET(request: Request) {
  return handle(request, async () => {
    const ipKey = await clientKey(request);
    await consumeHit(`directory:ip:${ipKey}`, 120, 60_000);
    const { searchParams } = new URL(request.url);
    const query = searchParams.get("q");
    const city = searchParams.get("city");
    const rawLat = searchParams.get("lat");
    const rawLng = searchParams.get("lng");

    const lat = parseCoordinate(rawLat, -90, 90);
    const lng = parseCoordinate(rawLng, -180, 180);

    if ((lat === null) !== (lng === null)) {
      const missingField = lat === null ? "lat" : "lng";
      throw new ApiError(400, "VALIDATION_ERROR", "Informe latitude e longitude juntas.", {
        [missingField]: "Coordenada obrigatória quando a outra é informada.",
      });
    }

    const fields: Record<string, string> = {};
    if (lat !== null && Number.isNaN(lat)) fields.lat = "Latitude deve estar entre -90 e 90.";
    if (lng !== null && Number.isNaN(lng)) fields.lng = "Longitude deve estar entre -180 e 180.";
    if (Object.keys(fields).length > 0) {
      throw new ApiError(400, "VALIDATION_ERROR", "Coordenadas inválidas.", fields);
    }

    const radiusKm = parsePageInt(searchParams.get("radiusKm"), "radiusKm", 1, 30);
    const limit = parsePageInt(searchParams.get("limit"), "limit", 1, MAX_DIRECTORY_PAGE_SIZE);
    const offset = parsePageInt(searchParams.get("offset"), "offset", 0, MAX_OFFSET);

    const [{ carWashes, nextOffset }, cities] = await Promise.all([
      listPublicCarWashesPage({ query, city, lat, lng, radiusKm, limit, offset, geocodeClientKey: ipKey, geocode: searchParams.get("geocode") === "1" }),
      listPublicCities(),
    ]);
    const pureNearMe = lat !== null && !query?.trim() && !city?.trim();
    const effectiveRadiusKm = radiusKm ?? NEAR_ME_RADIUS_KM;
    const nearMe = pureNearMe
      ? { radiusKm: effectiveRadiusKm, fallback: isNearMeFallback(carWashes, effectiveRadiusKm) }
      : null;
    return json({ carWashes, cities, nearMe, nextOffset });
  });
}
