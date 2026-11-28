/** API integration tests for the public car wash directory (US15). */
import { beforeEach, describe, expect, it } from "vitest";
import { GET as listDirectory } from "@/app/api/public/car-washes/route";
import { createP8CarWash } from "./helpers/p8CarWash";
import { db, isTestDatabaseConfigured, resetDatabase } from "./helpers/testDatabase";

describe.skipIf(!isTestDatabaseConfigured())("US15 public car wash directory", () => {
  beforeEach(async () => {
    await resetDatabase();
  });

  it("lists only car washes ready to accept bookings and filters by q", async () => {
    await createP8CarWash({ slug: "centro-wash" });
    await db.carWash.update({
      where: { slug: "centro-wash" },
      data: { name: "Lava-jato do Centro", city: "Campinas", neighborhood: "Cambuí", state: "SP" },
    });

    // Incomplete CarWash (no services, bays or hours) must not appear.
    await db.carWash.create({
      data: {
        slug: "incompleto",
        name: "Lava-jato Incompleto",
        ownerWhatsapp: "11988887777",
        city: "Campinas",
      },
    });

    const allRes = await listDirectory(new Request("http://localhost/api/public/car-washes"));
    expect(allRes.status).toBe(200);
    const allBody = (await allRes.json()) as {
      carWashes: { slug: string; minPriceCents: number; serviceCount: number; city: string | null }[];
    };
    expect(allBody.carWashes).toHaveLength(1);
    expect(allBody.carWashes[0]).toMatchObject({
      slug: "centro-wash",
      city: "Campinas",
      minPriceCents: 4000,
      serviceCount: 2,
    });
    expect(allBody.carWashes[0]).not.toHaveProperty("ownerWhatsapp");
    expect(allBody.carWashes[0]).not.toHaveProperty("ownerEmail");
    expect(allBody.carWashes[0]).not.toHaveProperty("owners");
    expect(allBody.carWashes[0]).not.toHaveProperty("customers");

    const byCityRes = await listDirectory(new Request("http://localhost/api/public/car-washes?q=campinas"));
    expect(byCityRes.status).toBe(200);
    const byCity = (await byCityRes.json()) as { carWashes: { slug: string }[] };
    expect(byCity.carWashes.map((c) => c.slug)).toEqual(["centro-wash"]);

    const byServiceRes = await listDirectory(new Request("http://localhost/api/public/car-washes?q=polishing"));
    const byService = (await byServiceRes.json()) as { carWashes: { slug: string }[] };
    expect(byService.carWashes.map((c) => c.slug)).toEqual(["centro-wash"]);

    const emptyRes = await listDirectory(new Request("http://localhost/api/public/car-washes?q=curitiba"));
    const emptyBody = (await emptyRes.json()) as { carWashes: unknown[] };
    expect(emptyBody.carWashes).toEqual([]);
  });

  it("supports accent-insensitive q search, exact city filter, and returns cities summary", async () => {
    await createP8CarWash({ slug: "sp-moema" });
    await db.carWash.update({
      where: { slug: "sp-moema" },
      data: { name: "Brilho Moema", city: "São Paulo", neighborhood: "Moema", state: "SP" },
    });

    await createP8CarWash({ slug: "campinas-cambui" });
    await db.carWash.update({
      where: { slug: "campinas-cambui" },
      data: { name: "Água Viva", city: "Campinas", neighborhood: "Cambuí", state: "SP" },
    });

    // Incomplete CarWash in Curitiba must not appear in carWashes or cities.
    await db.carWash.create({
      data: {
        slug: "incompleto-curitiba",
        name: "Incompleto",
        ownerWhatsapp: "11988887778",
        city: "Curitiba",
        state: "PR",
      },
    });

    // Accent-insensitive query ("sao paulo" -> "São Paulo") + exact city filter ("Campinas").
    const spQueryRes = await listDirectory(
      new Request("http://localhost/api/public/car-washes?q=sao%20paulo"),
    );
    expect(spQueryRes.status).toBe(200);
    const spQueryBody = (await spQueryRes.json()) as {
      carWashes: { slug: string; city: string | null }[];
      cities: { city: string; state: string | null; count: number }[];
    };
    expect(spQueryBody.carWashes.map((c) => c.slug)).toEqual(["sp-moema"]);
    expect(spQueryBody.cities).toEqual([
      { city: "Campinas", state: "SP", count: 1 },
      { city: "São Paulo", state: "SP", count: 1 },
    ]);

    const campinasFilterRes = await listDirectory(
      new Request("http://localhost/api/public/car-washes?city=Campinas"),
    );
    expect(campinasFilterRes.status).toBe(200);
    const campinasFilterBody = (await campinasFilterRes.json()) as { carWashes: { slug: string }[] };
    expect(campinasFilterBody.carWashes.map((c) => c.slug)).toEqual(["campinas-cambui"]);

    // Accent-insensitive exact city filter ("sao paulo" -> "São Paulo").
    const spCityRes = await listDirectory(
      new Request("http://localhost/api/public/car-washes?city=sao%20paulo"),
    );
    const spCityBody = (await spCityRes.json()) as { carWashes: { slug: string }[] };
    expect(spCityBody.carWashes.map((c) => c.slug)).toEqual(["sp-moema"]);

    // Combining q ("sao paulo") and city ("Campinas") yields no matches.
    const combinedEmptyRes = await listDirectory(
      new Request("http://localhost/api/public/car-washes?q=sao%20paulo&city=Campinas"),
    );
    const combinedEmptyBody = (await combinedEmptyRes.json()) as { carWashes: unknown[] };
    expect(combinedEmptyBody.carWashes).toEqual([]);
  });

  it("matches addressLine in q and returns addressLine with null distanceKm when coordinates are omitted", async () => {
    await createP8CarWash({ slug: "rua-flores" });
    await db.carWash.update({
      where: { slug: "rua-flores" },
      data: {
        name: "Brilho Express",
        addressLine: "Rua José Bonifácio, 450",
        neighborhood: "Centro",
        city: "Campinas",
        state: "SP",
      },
    });

    await createP8CarWash({ slug: "av-brasil" });
    await db.carWash.update({
      where: { slug: "av-brasil" },
      data: {
        name: "Auto Spa",
        addressLine: "Av. Brasil, 900",
        neighborhood: "Jardim Chapadão",
        city: "Campinas",
        state: "SP",
      },
    });

    const res = await listDirectory(
      new Request("http://localhost/api/public/car-washes?q=jose%20bonifacio"),
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      carWashes: { slug: string; addressLine: string | null; distanceKm: number | null }[];
    };
    expect(body.carWashes).toHaveLength(1);
    expect(body.carWashes[0]).toMatchObject({
      slug: "rua-flores",
      addressLine: "Rua José Bonifácio, 450",
      distanceKm: null,
    });
  });

  it("near me lists only car washes within the radius, closest first, with nearMe.fallback false", async () => {
    await createP8CarWash({ slug: "far-wash" });
    await db.carWash.update({
      where: { slug: "far-wash" },
      data: {
        name: "Lava-jato Paulista",
        city: "São Paulo",
        state: "SP",
        latitude: -23.5614,
        longitude: -46.6559,
      },
    });

    await createP8CarWash({ slug: "no-coords-wash" });
    await db.carWash.update({
      where: { slug: "no-coords-wash" },
      data: {
        name: "Lava-jato Sem Coordenadas",
        city: "Campinas",
        state: "SP",
        latitude: null,
        longitude: null,
      },
    });

    await createP8CarWash({ slug: "near-wash" });
    await db.carWash.update({
      where: { slug: "near-wash" },
      data: {
        name: "Lava-jato Cambuí",
        city: "Campinas",
        state: "SP",
        latitude: -22.9056,
        longitude: -47.0608,
      },
    });

    // User in Campinas, ~0.5 km from near-wash and ~84 km from far-wash.
    const res = await listDirectory(
      new Request("http://localhost/api/public/car-washes?lat=-22.91&lng=-47.06"),
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      carWashes: { slug: string; distanceKm: number | null }[];
      nearMe: { radiusKm: number; fallback: boolean } | null;
    };
    // far-wash (~84 km) is outside the 30 km radius; no-coords-wash has no known distance.
    expect(body.carWashes.map((c) => c.slug)).toEqual(["near-wash"]);
    expect(body.carWashes[0].distanceKm!).toBeGreaterThanOrEqual(0);
    expect(body.carWashes[0].distanceKm!).toBeLessThan(2);
    expect(body.nearMe).toEqual({ radiusKm: 30, fallback: false });

    // Without coordinates every matching car wash is listed and nearMe is null.
    const plain = await listDirectory(new Request("http://localhost/api/public/car-washes"));
    const plainBody = (await plain.json()) as { carWashes: { slug: string }[]; nearMe: unknown };
    expect(plainBody.carWashes.map((c) => c.slug)).toEqual(
      expect.arrayContaining(["near-wash", "far-wash", "no-coords-wash"]),
    );
    expect(plainBody.nearMe).toBeNull();
  });

  it("a search with coordinates lists every match ordered by distance, without the near-me radius", async () => {
    for (const [slug, lat, lng] of [
      ["map-far", -23.5614, -46.6559],
      ["map-near", -22.9056, -47.0608],
    ] as const) {
      await createP8CarWash({ slug });
      await db.carWash.update({ where: { slug }, data: { name: `Rede Brilho ${slug}`, latitude: lat, longitude: lng } });
    }
    const res = await listDirectory(
      new Request("http://localhost/api/public/car-washes?q=brilho&lat=-22.91&lng=-47.06"),
    );
    const body = (await res.json()) as {
      carWashes: { slug: string; distanceKm: number | null }[];
      nearMe: unknown;
    };
    expect(body.carWashes.map((c) => c.slug)).toEqual(["map-near", "map-far"]);
    expect(body.carWashes[1].distanceKm!).toBeGreaterThan(30);
    expect(body.nearMe).toBeNull();
  });

  it("near me falls back to the closest car washes with nearMe.fallback true when none is within the radius", async () => {
    for (const [slug, lat, lng] of [
      ["sp-wash", -23.5614, -46.6559],
      ["campinas-wash", -22.9056, -47.0608],
    ] as const) {
      await createP8CarWash({ slug });
      await db.carWash.update({ where: { slug }, data: { latitude: lat, longitude: lng } });
    }
    await createP8CarWash({ slug: "unknown-wash" });
    await db.carWash.update({ where: { slug: "unknown-wash" }, data: { latitude: null, longitude: null } });

    // User in Salvador: every car wash is more than 1,000 km away.
    const res = await listDirectory(
      new Request("http://localhost/api/public/car-washes?lat=-12.9714&lng=-38.5014"),
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      carWashes: { slug: string; distanceKm: number | null }[];
      nearMe: { radiusKm: number; fallback: boolean } | null;
    };
    // Campinas (~1,425 km) is closer to Salvador than São Paulo (~1,455 km).
    expect(body.carWashes.map((c) => c.slug)).toEqual(["campinas-wash", "sp-wash"]);
    expect(body.carWashes.every((c) => c.distanceKm! > 30)).toBe(true);
    expect(body.nearMe).toEqual({ radiusKm: 30, fallback: true });
  });

  it("returns 400 VALIDATION_ERROR for incomplete or invalid lat/lng parameters", async () => {
    const cases: { url: string; expectedFields: string[] }[] = [
      { url: "http://localhost/api/public/car-washes?lat=-22.9", expectedFields: ["lng"] },
      { url: "http://localhost/api/public/car-washes?lng=-47.0", expectedFields: ["lat"] },
      { url: "http://localhost/api/public/car-washes?lat=91&lng=-47.0", expectedFields: ["lat"] },
      { url: "http://localhost/api/public/car-washes?lat=-22.9&lng=-181", expectedFields: ["lng"] },
      { url: "http://localhost/api/public/car-washes?lat=abc&lng=xyz", expectedFields: ["lat", "lng"] },
    ];

    for (const { url, expectedFields } of cases) {
      const res = await listDirectory(new Request(url));
      expect(res.status).toBe(400);
      const body = (await res.json()) as {
        error: { code: string; fields?: Record<string, string> };
      };
      expect(body.error.code).toBe("VALIDATION_ERROR");
      for (const field of expectedFields) {
        expect(body.error.fields?.[field]).toBeTruthy();
      }
    }

    // Empty lat/lng parameters are ignored.
    const emptyRes = await listDirectory(new Request("http://localhost/api/public/car-washes?lat=&lng="));
    expect(emptyRes.status).toBe(200);
  });
});
