import { ApiError, handle, json } from "@/server/http";
import {
  NEAR_ME_RADIUS_KM,
  isNearMeFallback,
  listPublicCarWashes,
  listPublicCities,
} from "@/server/public/carWash";

function parseCoordinate(raw: string | null, min: number, max: number): number | null {
  if (raw === null || raw.trim() === "") return null;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed < min || parsed > max) return NaN;
  return parsed;
}

export async function GET(request: Request) {
  return handle(request, async () => {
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

    const [carWashes, cities] = await Promise.all([
      listPublicCarWashes({ query, city, lat, lng }),
      listPublicCities(),
    ]);
    const pureNearMe = lat !== null && !query?.trim() && !city?.trim();
    const nearMe = pureNearMe ? { radiusKm: NEAR_ME_RADIUS_KM, fallback: isNearMeFallback(carWashes) } : null;
    return json({ carWashes, cities, nearMe });
  });
}
