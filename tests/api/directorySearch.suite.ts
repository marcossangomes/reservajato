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
});
