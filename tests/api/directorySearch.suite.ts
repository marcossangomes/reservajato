/**
 * Directory search fixes reviewed with US21 (backend round 3/4, docs/api.md GET /api/public/car-washes):
 * street abbreviations ("av", "r", "bh") and the geocoded address fallback (up to 50, no empty next page).
 * Nominatim is always a stubbed fetch: nothing leaves the machine.
 *
 * Loaded by tests/api/integration.test.ts. A skipped run is NOT an approval.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as listDirectory } from "@/app/api/public/car-washes/route";
import { createP8CarWash } from "./helpers/p8CarWash";
import { db, isTestDatabaseConfigured, resetDatabase } from "./helpers/testDatabase";

interface DirectoryBody {
  carWashes: { slug: string; distanceKm: number | null }[];
  nearMe: { radiusKm: number; fallback: boolean } | null;
  nextOffset: number | null;
}

async function search(params: string): Promise<DirectoryBody> {
  const response = await listDirectory(new Request(`http://localhost/api/public/car-washes?${params}`));
  expect(response.status).toBe(200);
  return (await response.json()) as DirectoryBody;
}

async function slugsFor(q: string): Promise<string[]> {
  return (await search(`q=${encodeURIComponent(q)}`)).carWashes.map((item) => item.slug).sort();
}

async function carWashAt(slug: string, addressLine: string, name = `Lava ${slug}`) {
  await createP8CarWash({ slug });
  await db.carWash.update({ where: { slug }, data: { name, addressLine, city: "Campinas", state: "SP" } });
}

describe.skipIf(!isTestDatabaseConfigured())("Directory search: abbreviations and geocoded fallback", () => {
  beforeEach(async () => {
    await resetDatabase();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('"av brasil" finds "Av. Brasil" and "Avenida Brasil", not "Rua Brasil"', async () => {
    await carWashAt("abbrev", "Av. Brasil, 900");
    await carWashAt("full", "Avenida Brasil, 100");
    await carWashAt("street", "Rua Brasil, 50");
    expect(await slugsFor("av brasil")).toEqual(["abbrev", "full"]);
  });

  it('"r augusta" matches "Rua Augusta" and "R. Augusta" but "r" is not a loose substring filter', async () => {
    await carWashAt("rua", "Rua Augusta, 10");
    await carWashAt("r-dot", "R. Augusta, 20");
    // Has an "r" inside other words ("car", "Parque") and "Augusta", but no street "r"/"rua".
    await carWashAt("avenue", "Avenida Augusta, 5", "Augusta Car Parque");
    expect(await slugsFor("r augusta")).toEqual(["r-dot", "rua"]);
  });

  it('"bh" expands to Belo Horizonte', async () => {
    await createP8CarWash({ slug: "bh-wash" });
    await db.carWash.update({ where: { slug: "bh-wash" }, data: { city: "Belo Horizonte", state: "MG" } });
    await createP8CarWash({ slug: "sp-wash" });
    await db.carWash.update({ where: { slug: "sp-wash" }, data: { city: "São Paulo", state: "SP" } });
    expect(await slugsFor("bh")).toEqual(["bh-wash"]);
  });

  describe("geocoded fallback", () => {
    const POINT = { lat: -22.9, lng: -47.06 };

    function mockNominatim() {
      const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
        expect(String(input)).toContain("nominatim.openstreetmap.org");
        return new Response(JSON.stringify([{ lat: String(POINT.lat), lon: String(POINT.lng) }]), { status: 200 });
      });
      vi.stubGlobal("fetch", fetchMock);
      // geocodeAddressQuery is disabled under Vitest; re-enable it for this test only.
      vi.stubEnv("VITEST", "");
      vi.stubEnv("NODE_ENV", "development");
      return fetchMock;
    }

    it("returns every car wash inside the radius (more than one page, up to 50) with no next page", async () => {
      for (let index = 0; index < 30; index++) {
        const slug = `geo-${String(index).padStart(2, "0")}`;
        await createP8CarWash({ slug });
        await db.carWash.update({
          where: { slug },
          data: { name: `Lava ${slug}`, latitude: POINT.lat + index * 0.0001, longitude: POINT.lng, city: "Campinas" },
        });
      }
      const fetchMock = mockNominatim();
      const body = await search(`q=${encodeURIComponent("rua xyzwq 123")}&geocode=1&limit=24`);
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(body.carWashes).toHaveLength(30);
      expect(body.nextOffset).toBeNull();
      expect(body.carWashes.every((item) => item.distanceKm !== null && item.distanceKm <= 5)).toBe(true);
    });

    it("without geocode=1 (typing), Nominatim is never called", async () => {
      await createP8CarWash({ slug: "geo-only" });
      const fetchMock = mockNominatim();
      const body = await search(`q=${encodeURIComponent("rua qwxyz 456")}&limit=24`);
      expect(fetchMock).not.toHaveBeenCalled();
      expect(body.carWashes).toEqual([]);
      await search(`q=${encodeURIComponent("rua qwxyz 456")}&geocode=0`);
      expect(fetchMock).not.toHaveBeenCalled();
    });
  });

  describe("radiusKm", () => {
    it("rejects invalid radiusKm values with 400 VALIDATION_ERROR", async () => {
      for (const raw of ["0", "31", "-5", "abc", "5.5"]) {
        const res = await listDirectory(
          new Request(`http://localhost/api/public/car-washes?lat=-22.91&lng=-47.06&radiusKm=${encodeURIComponent(raw)}`),
        );
        expect(res.status).toBe(400);
        const body = (await res.json()) as {
          error: { code: string; fields?: Record<string, string> };
        };
        expect(body.error.code).toBe("VALIDATION_ERROR");
        expect(body.error.fields?.radiusKm).toBeTruthy();
      }

      // Empty radiusKm is treated as omitted (defaults to 5 km).
      const emptyRes = await search("lat=-22.91&lng=-47.06&radiusKm=");
      expect(emptyRes.nearMe).toEqual({ radiusKm: 5, fallback: false });
    });

    it("filters by radiusKm when lat/lng are provided, echoes nearMe.radiusKm, and falls back when empty", async () => {
      const origin = { lat: -22.91, lng: -47.06 };
      for (const [slug, lat, lng] of [
        ["wash-2km", -22.91, -47.04],   // ~2.05 km east
        ["wash-12km", -22.91, -46.94],  // ~12.30 km east
        ["wash-25km", -22.91, -46.81],  // ~25.63 km east
      ] as const) {
        await createP8CarWash({ slug });
        await db.carWash.update({ where: { slug }, data: { latitude: lat, longitude: lng } });
      }

      // radiusKm=1: none within 1 km -> falls back to closest car washes with fallback: true.
      const fallbackBody = await search(`lat=${origin.lat}&lng=${origin.lng}&radiusKm=1`);
      expect(fallbackBody.carWashes.map((c) => c.slug)).toEqual(["wash-2km", "wash-12km", "wash-25km"]);
      expect(fallbackBody.nearMe).toEqual({ radiusKm: 1, fallback: true });

      // radiusKm=5: only wash-2km is within 5 km.
      const body5 = await search(`lat=${origin.lat}&lng=${origin.lng}&radiusKm=5`);
      expect(body5.carWashes.map((c) => c.slug)).toEqual(["wash-2km"]);
      expect(body5.nearMe).toEqual({ radiusKm: 5, fallback: false });

      // radiusKm=15: wash-2km and wash-12km are within 15 km.
      const body15 = await search(`lat=${origin.lat}&lng=${origin.lng}&radiusKm=15`);
      expect(body15.carWashes.map((c) => c.slug)).toEqual(["wash-2km", "wash-12km"]);
      expect(body15.nearMe).toEqual({ radiusKm: 15, fallback: false });

      // radiusKm=30 (upper boundary): all three are within 30 km.
      const body30 = await search(`lat=${origin.lat}&lng=${origin.lng}&radiusKm=30`);
      expect(body30.carWashes.map((c) => c.slug)).toEqual(["wash-2km", "wash-12km", "wash-25km"]);
      expect(body30.nearMe).toEqual({ radiusKm: 30, fallback: false });
    });
  });
});
