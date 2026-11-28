export interface Coordinates {
  latitude: number;
  longitude: number;
}

export interface AddressInput {
  addressLine: string;
  neighborhood?: string | null;
  city: string;
  state: string;
}

const NOMINATIM_SEARCH_URL = "https://nominatim.openstreetmap.org/search";
const GEOCODE_TIMEOUT_MS = 2000;

/**
 * Best-effort free geocoding using OpenStreetMap Nominatim.
 * Never throws and is disabled when `NODE_ENV === "test"`.
 */
export async function geocodeBrazilianAddress(address: AddressInput): Promise<Coordinates | null> {
  if (process.env.NODE_ENV === "test") return null;

  const query = [address.addressLine, address.neighborhood, address.city, address.state, "Brasil"]
    .map((part) => part?.trim())
    .filter(Boolean)
    .join(", ");

  if (!query) return null;

  const url = new URL(NOMINATIM_SEARCH_URL);
  url.searchParams.set("format", "json");
  url.searchParams.set("limit", "1");
  url.searchParams.set("countrycodes", "br");
  url.searchParams.set("q", query);

  try {
    const response = await fetch(url, {
      method: "GET",
      headers: {
        "User-Agent": "Reservajato/1.0",
        Accept: "application/json",
      },
      redirect: "error",
      signal: AbortSignal.timeout(GEOCODE_TIMEOUT_MS),
    });
    if (!response.ok) return null;

    const payload: unknown = await response.json();
    if (!Array.isArray(payload) || payload.length === 0) return null;

    const first = payload[0] as { lat?: unknown; lon?: unknown } | null;
    if (!first || typeof first !== "object") return null;

    const latitude = typeof first.lat === "string" || typeof first.lat === "number" ? Number(first.lat) : NaN;
    const longitude = typeof first.lon === "string" || typeof first.lon === "number" ? Number(first.lon) : NaN;

    if (
      !Number.isFinite(latitude) ||
      !Number.isFinite(longitude) ||
      latitude < -90 ||
      latitude > 90 ||
      longitude < -180 ||
      longitude > 180
    ) {
      return null;
    }

    return { latitude, longitude };
  } catch {
    return null;
  }
}
