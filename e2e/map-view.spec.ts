/**
 * US19: "Lista | Mapa" on the search home (/) on a 360px phone.
 *
 * OpenStreetMap tiles are never fetched from the real server: every test routes
 * tile.openstreetmap.org to an empty 1x1 PNG, except the failure test, which aborts them.
 */
import { expect, test, type Page } from "@playwright/test";
import { CAR_WASH_NAME, SLUG } from "./support/scenario";

const UNCLAIMED_SLUG = "e2e-map-unclaimed-bh";
const UNCLAIMED_NAME = "Lava Jato Mapa Sem Dono";
const UNCLAIMED_CNPJ = "11222333000181";
const TILE_PATTERN = "https://tile.openstreetmap.org/**";
// Smallest valid transparent PNG (1x1).
const EMPTY_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=",
  "base64",
);

// Seeded here (not in the global setup) and removed afterwards, so the other specs keep their data.
test.beforeAll(async () => {
  const { db } = await import("../tests/api/helpers/testDatabase");
  await db.carWash.deleteMany({ where: { slug: UNCLAIMED_SLUG } });
  await db.carWash.create({
    data: {
      slug: UNCLAIMED_SLUG,
      name: UNCLAIMED_NAME,
      ownerWhatsapp: "",
      addressLine: "Rua dos Mapas, 10",
      neighborhood: "Funcionários",
      city: "Belo Horizonte",
      state: "MG",
      latitude: -19.93,
      longitude: -43.94,
      status: "UNCLAIMED",
      source: "receita",
      sourceId: UNCLAIMED_CNPJ,
      cnpj: UNCLAIMED_CNPJ,
      officialPhone: "31987651111",
      importedAt: new Date(),
    },
  });
});

test.afterAll(async () => {
  const { db } = await import("../tests/api/helpers/testDatabase");
  await db.carWash.deleteMany({ where: { slug: UNCLAIMED_SLUG } });
});

/** Serves an empty PNG for every OSM tile and records the tile requests. */
async function stubTiles(page: Page): Promise<string[]> {
  const requested: string[] = [];
  await page.route(TILE_PATTERN, async (route) => {
    requested.push(route.request().url());
    await route.fulfill({ status: 200, contentType: "image/png", body: EMPTY_PNG });
  });
  return requested;
}

/** Uncaught client-side exceptions (a crash shows Next's "This page couldn't load"). */
function collectPageErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(`${error.name}: ${error.message}`));
  return errors;
}

function pin(page: Page, name: string) {
  return page.locator(`.leaflet-marker-icon[aria-label^="${name},"]`);
}

function mapRegion(page: Page) {
  return page.getByRole("region", { name: "Mapa dos lava-jatos" });
}

test.describe("US19 map view on the search home", () => {
  test("US19.1/2/5 the list is the default and loads neither Leaflet nor tiles; the counter says 'encontrados'", async ({
    page,
  }) => {
    const tiles = await stubTiles(page);
    await page.goto("/");

    const toggle = page.getByRole("group", { name: "Modo de visualização" });
    await expect(toggle.getByRole("button", { name: "Lista" })).toHaveAttribute("aria-pressed", "true");
    await expect(toggle.getByRole("button", { name: "Mapa" })).toHaveAttribute("aria-pressed", "false");
    await expect(page.locator("article").filter({ hasText: CAR_WASH_NAME })).toBeVisible();

    // US19.5: "N lava-jatos encontrados", N = cards in the list; never "prontos para reservar".
    const cards = await page.locator("main article").count();
    expect(cards).toBeGreaterThan(1);
    await expect(page.getByText(`${cards} lava-jatos encontrados`, { exact: true })).toBeVisible();
    await expect(page.getByText(/prontos para reservar/i)).toHaveCount(0);

    // US19.2: nothing of the map was downloaded (Leaflet sets window.L when its chunk runs).
    await page.waitForLoadState("networkidle");
    expect(await page.evaluate(() => typeof (window as unknown as { L?: unknown }).L)).toBe("undefined");
    await expect(page.locator(".leaflet-container")).toHaveCount(0);
    expect(tiles).toEqual([]);

    // Toggle buttons are at least 44 px tall (touch target).
    const box = await toggle.getByRole("button", { name: "Mapa" }).boundingBox();
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
  });

  test("US19.1/12 switches to Mapa without reloading (?view=map), shows the © OpenStreetMap attribution and goes back to the list", async ({
    page,
  }) => {
    const tiles = await stubTiles(page);
    const pageErrors = collectPageErrors(page);
    await page.goto("/");
    await page.evaluate(() => {
      (window as unknown as { __noReloadMarker?: boolean }).__noReloadMarker = true;
    });

    await page.getByRole("button", { name: "Mapa", exact: true }).click();
    await expect(page).toHaveURL(/[?&]view=map/);
    await expect(page.getByRole("button", { name: "Mapa", exact: true })).toHaveAttribute("aria-pressed", "true");
    await expect(mapRegion(page)).toBeVisible();
    expect(await page.evaluate(() => (window as unknown as { __noReloadMarker?: boolean }).__noReloadMarker)).toBe(true);
    // Leaflet and tiles only now (lazy), and only from the stub.
    expect(await page.evaluate(() => typeof (window as unknown as { L?: unknown }).L)).toBe("object");
    await expect.poll(() => tiles.length).toBeGreaterThan(0);
    // Pins and groups (all results, unfiltered): recorded to compare with the second opening below.
    const markers = page.locator(".leaflet-marker-icon");
    await expect.poll(() => markers.count()).toBeGreaterThan(0);
    const firstOpenMarkers = await markers.evaluateAll((items) => items.map((item) => item.getAttribute("aria-label")).sort());

    const attribution = page.locator(".leaflet-control-attribution");
    await expect(attribution).toBeVisible();
    await expect(attribution).toContainText("© OpenStreetMap");
    await expect(attribution.getByRole("link", { name: "OpenStreetMap" })).toHaveAttribute(
      "href",
      "https://www.openstreetmap.org/copyright",
    );
    await expect(attribution).toBeInViewport();

    await page.getByRole("button", { name: "Lista", exact: true }).click();
    await expect(page).not.toHaveURL(/view=map/);
    await expect(page.locator("article").filter({ hasText: CAR_WASH_NAME })).toBeVisible();
    expect(await page.evaluate(() => (window as unknown as { __noReloadMarker?: boolean }).__noReloadMarker)).toBe(true);

    // Opening the map a second time (remount) works too.
    await page.getByRole("button", { name: "Mapa", exact: true }).click();
    await expect(mapRegion(page)).toBeVisible();
    await expect
      .poll(() => markers.evaluateAll((items) => items.map((item) => item.getAttribute("aria-label")).sort()))
      .toEqual(firstOpenMarkers);
    expect(pageErrors).toEqual([]);
  });

  test("US19.4/6 direct access to ?view=map: the ACTIVE pin opens a card with 'Ver horários livres'; Esc closes it and gives focus back to the pin", async ({
    page,
  }) => {
    await stubTiles(page);
    await page.goto("/?city=Campinas&view=map");
    await expect(mapRegion(page)).toBeVisible();

    const activePin = pin(page, CAR_WASH_NAME);
    await expect(activePin).toHaveCount(1);
    await expect(activePin).toHaveAttribute("aria-label", `${CAR_WASH_NAME}, aceita reservas online`);
    await activePin.click();

    const card = page.getByRole("dialog", { name: CAR_WASH_NAME });
    await expect(card).toBeVisible();
    await expect(card.getByRole("link", { name: "Ver horários livres" })).toHaveAttribute("href", `/l/${SLUG}`);
    await expect(card.getByText("A partir de")).toBeVisible();
    await expect(card.getByRole("link", { name: "Ver perfil" })).toHaveCount(0);
    // No location shared: no distance.
    await expect(card.getByText(/de você/)).toHaveCount(0);
    await expect(card).toBeInViewport();

    await page.keyboard.press("Escape");
    await expect(card).toHaveCount(0);
    await expect
      .poll(() => page.evaluate(() => document.activeElement?.getAttribute("aria-label") ?? ""))
      .toBe(`${CAR_WASH_NAME}, aceita reservas online`);

    // The close button also closes it.
    await activePin.click();
    await expect(card).toBeVisible();
    await card.getByRole("button", { name: "Fechar" }).click();
    await expect(card).toHaveCount(0);
  });

  test("US19.4/7 the UNCLAIMED pin opens a card with the badge and 'Ver perfil', never 'Ver horários livres' nor a contact", async ({
    page,
  }) => {
    await stubTiles(page);
    await page.goto(`/?q=${encodeURIComponent(UNCLAIMED_NAME)}&view=map`);
    await expect(mapRegion(page)).toBeVisible();

    const unclaimedPin = pin(page, UNCLAIMED_NAME);
    await expect(unclaimedPin).toHaveCount(1);
    await expect(unclaimedPin).toHaveAttribute("aria-label", `${UNCLAIMED_NAME}, ainda não aceita reservas online`);
    await unclaimedPin.click();

    const card = page.getByRole("dialog", { name: UNCLAIMED_NAME });
    await expect(card).toBeVisible();
    await expect(card.getByText("Ainda não aceita reservas online")).toBeVisible();
    await expect(card.getByRole("link", { name: "Ver perfil" })).toHaveAttribute("href", `/l/${UNCLAIMED_SLUG}`);
    await expect(card.getByRole("link", { name: "Ver horários livres" })).toHaveCount(0);
    expect(await card.innerText()).not.toContain("31987651111");

    await page.keyboard.press("Escape");
    await expect(card).toHaveCount(0);
    await expect
      .poll(() => page.evaluate(() => document.activeElement?.getAttribute("aria-label") ?? ""))
      .toBe(`${UNCLAIMED_NAME}, ainda não aceita reservas online`);
  });

  test("US19.3 blocked tiles show 'Não foi possível carregar o mapa.' with 'Tentar de novo'; the list keeps working and retry recovers", async ({
    page,
  }) => {
    const pageErrors = collectPageErrors(page);
    let blockTiles = true;
    await page.route(TILE_PATTERN, async (route) => {
      if (blockTiles) await route.abort("blockedbyclient");
      else await route.fulfill({ status: 200, contentType: "image/png", body: EMPTY_PNG });
    });
    await page.goto("/?view=map");

    const failure = page.getByRole("alert").filter({ hasText: "Não foi possível carregar o mapa." });
    await expect(failure).toBeVisible();
    await expect(failure.getByRole("button", { name: "Tentar de novo" })).toBeVisible();
    await expect(page.getByRole("group", { name: "Modo de visualização" })).toBeVisible();
    // US19.12 / docs/design/map-view.md "Falha": the map was mounted (Leaflet ran, tiles failed),
    // so the "© OpenStreetMap" attribution stays visible next to the failure card.
    await expect(page.getByRole("link", { name: "OpenStreetMap" })).toBeVisible();

    // "Ver lista" in the failure card goes back to a working list.
    await failure.getByRole("button", { name: "Ver lista" }).click();
    await expect(page.locator("article").filter({ hasText: CAR_WASH_NAME })).toBeVisible();
    await expect(page).not.toHaveURL(/view=map/);

    // Back to the map, still failing; then the network recovers and "Tentar de novo" brings the map.
    await page.getByRole("button", { name: "Mapa", exact: true }).click();
    await expect(page.getByRole("heading", { name: /couldn.t load/i })).toHaveCount(0);
    expect(pageErrors).toEqual([]);
    await expect(failure).toBeVisible();
    blockTiles = false;
    await failure.getByRole("button", { name: "Tentar de novo" }).click();
    await expect(failure).toHaveCount(0);
    await expect(mapRegion(page)).toBeVisible();
    await expect(page.locator(".leaflet-control-attribution")).toContainText("© OpenStreetMap");
    expect(pageErrors).toEqual([]);
  });

  test("US19.5b pins follow the search with the map open, without leaving the Mapa tab", async ({ page }) => {
    await stubTiles(page);
    await page.goto("/?view=map");
    await expect(mapRegion(page)).toBeVisible();

    await page.getByLabel("Buscar lava-jato por bairro, nome ou serviço").fill(UNCLAIMED_NAME);
    await expect(pin(page, UNCLAIMED_NAME)).toHaveCount(1);
    await expect(pin(page, CAR_WASH_NAME)).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Mapa", exact: true })).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByText("1 lava-jato encontrado", { exact: true })).toBeVisible();

    await page.getByLabel("Buscar lava-jato por bairro, nome ou serviço").fill("inexistente-xyz-mapa");
    await expect(page.getByText("Nenhum lava-jato encontrado", { exact: true })).toBeVisible();
  });

  test("R13-12 the dynamic search never asks the API to geocode; only a submitted search sends geocode=1", async ({ page }) => {
    const directoryCalls: string[] = [];
    page.on("request", (request) => {
      if (request.url().includes("/api/public/car-washes?") || request.url().endsWith("/api/public/car-washes")) {
        directoryCalls.push(request.url());
      }
    });
    await page.goto("/");
    await page.waitForLoadState("networkidle"); // hydrated: typing now drives the client-side search
    const searchInput = page.getByLabel("Buscar lava-jato por bairro, nome ou serviço");

    // A query that matches, so the server never needs the external geocoder even with geocode=1.
    await searchInput.pressSequentially(CAR_WASH_NAME, { delay: 30 });
    await expect.poll(() => directoryCalls.length).toBeGreaterThan(0);
    await expect(page.locator("article").filter({ hasText: CAR_WASH_NAME })).toBeVisible();
    expect(directoryCalls.filter((url) => new URL(url).searchParams.get("geocode") === "1")).toEqual([]);

    const typedCalls = directoryCalls.length;
    await page.getByRole("button", { name: "Buscar" }).click();
    await expect.poll(() => directoryCalls.length).toBeGreaterThan(typedCalls);
    expect(directoryCalls.slice(typedCalls).some((url) => new URL(url).searchParams.get("geocode") === "1")).toBe(true);
  });
});
