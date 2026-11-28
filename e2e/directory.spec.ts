/** Marketplace discovery home (/) and partner page (/para-lava-jatos) on a 360px phone (US15, US17). */
import { expect, test } from "@playwright/test";
import {
  CAR_WASH_NAME,
  NOT_READY_SLUG,
  SECOND_CITY_CAR_WASH_NAME,
  SECOND_CITY_SLUG,
  SLUG,
} from "./support/scenario";

test.describe("US15 and US17 marketplace home and partner landing", () => {
  test("lists ready car washes on /, filters by city and search, and opens the booking page", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Encontre um lava-jato");
    await expect(page.locator('main a[href="/para-lava-jatos"]').first()).toBeVisible();

    const readyCard = page.locator("article").filter({ hasText: CAR_WASH_NAME });
    const secondCityCard = page.locator("article").filter({ hasText: SECOND_CITY_CAR_WASH_NAME });
    await expect(readyCard).toBeVisible();
    await expect(secondCityCard).toBeVisible();
    await expect(page.locator(`a[href="/l/${NOT_READY_SLUG}"]`)).toHaveCount(0);

    // Filter by city chip ("São Paulo/SP").
    const cityNav = page.getByRole("navigation", { name: "Cidades disponíveis" });
    await cityNav.getByRole("link", { name: /São Paulo\/SP/ }).click();
    await expect(page).toHaveURL(/city=S%C3%A3o\+Paulo|city=S%C3%A3o%20Paulo/);
    await expect(secondCityCard).toBeVisible();
    await expect(readyCard).toHaveCount(0);

    // Switch city via select ("Campinas") and submit.
    await page.getByLabel("Filtrar por cidade").selectOption("Campinas");
    await page.getByRole("button", { name: "Buscar" }).click();
    await expect(readyCard).toBeVisible();
    await expect(secondCityCard).toHaveCount(0);

    // Search with no matches, then clear filters.
    await page.getByLabel("Buscar lava-jato por bairro, nome ou serviço").fill("inexistente-xyz");
    await page.getByRole("button", { name: "Buscar" }).click();
    await expect(page.getByText("Nenhum lava-jato encontrado ainda")).toBeVisible();

    await page.getByRole("link", { name: "Limpar filtros" }).first().click();
    await expect(readyCard).toBeVisible();
    await expect(secondCityCard).toBeVisible();

    await readyCard.getByRole("link", { name: CAR_WASH_NAME }).click();
    await expect(page).toHaveURL(new RegExp(`/l/${SLUG}$`));
    await expect(page.getByRole("heading", { level: 1, name: CAR_WASH_NAME })).toBeVisible();
  });

  test("filters dynamically on typing without reload, shows suggestions, and matches address and service", async ({
    page,
  }) => {
    await page.goto("/");
    await page.evaluate(() => {
      (window as unknown as { __noReloadMarker?: boolean }).__noReloadMarker = true;
    });

    const searchInput = page.getByLabel("Buscar lava-jato por bairro, nome ou serviço");
    const readyCard = page.locator("article").filter({ hasText: CAR_WASH_NAME });
    const secondCityCard = page.locator("article").filter({ hasText: SECOND_CITY_CAR_WASH_NAME });

    // Type an addressLine term ("Paulista") without submitting: suggestions + cards update in place.
    await searchInput.fill("Paulista");
    const listbox = page.getByRole("listbox", { name: "Sugestões de lava-jatos e endereços" });
    await expect(listbox).toBeVisible();
    await expect(listbox.getByRole("option", { name: new RegExp(SECOND_CITY_CAR_WASH_NAME) })).toBeVisible();
    await expect(secondCityCard).toBeVisible();
    await expect(readyCard).toHaveCount(0);
    await expect(page).toHaveURL(/\?q=Paulista/);

    // Clear search and type a service name ("Polimento") exclusive to CAR_WASH_NAME.
    await page.getByRole("button", { name: "Limpar busca" }).click();
    await expect(readyCard).toBeVisible();
    await expect(secondCityCard).toBeVisible();

    await searchInput.fill("Polimento");
    await expect(readyCard).toBeVisible();
    await expect(secondCityCard).toHaveCount(0);

    // Select suggestion to fill the input and dismiss dropdown.
    await listbox.getByRole("option", { name: new RegExp(CAR_WASH_NAME) }).click();
    await expect(searchInput).toHaveValue(CAR_WASH_NAME);
    await expect(listbox).toHaveCount(0);
    await expect(readyCard).toBeVisible();

    // Confirm no full page reload occurred during dynamic search.
    const markerIntact = await page.evaluate(
      () => (window as unknown as { __noReloadMarker?: boolean }).__noReloadMarker === true,
    );
    expect(markerIntact).toBe(true);

    // Selecting a city that does not match the query offers "Buscar em todas as cidades".
    await page.getByLabel("Filtrar por cidade").selectOption("Campinas");
    await searchInput.fill("Paulista");
    await expect(secondCityCard).toHaveCount(0);
    const searchAllCitiesButton = page
      .getByRole("button", { name: "Buscar em todas as cidades" })
      .first();
    await expect(searchAllCitiesButton).toBeVisible();
    await searchAllCitiesButton.click();
    await expect(secondCityCard).toBeVisible();
  });

  test("orders by geolocation with 'Perto de mim', displays distance in km, and renders Google Maps link", async ({
    context,
    page,
  }) => {
    await context.grantPermissions(["geolocation"]);
    // ~1.6 km from CAR_WASH_NAME (Campinas) and ~82 km from SECOND_CITY_CAR_WASH_NAME (São Paulo).
    await context.setGeolocation({ latitude: -22.92, longitude: -47.06 });

    // Location was already allowed, so the page uses it on load (no click needed).
    await page.goto("/");

    await expect(page.getByRole("button", { name: "Remover filtro de localização" })).toBeVisible();
    await expect(page.getByRole("heading", { level: 2, name: "Lava-jatos perto de você" })).toBeVisible();

    const cards = page.locator("section[aria-labelledby='directory-heading'] article");
    // Only car washes within 30 km are listed: the São Paulo one (~82 km) is left out.
    await expect(cards).toHaveCount(1);
    await expect(cards.nth(0)).toContainText(CAR_WASH_NAME);
    await expect(cards.nth(0)).toContainText(/a \d+,\d+ km/);
    await expect(page.getByText(/Estes são os mais próximos/)).toHaveCount(0);

    // Validate "Ver no mapa" Google Maps link on the first card.
    const mapLink = cards.nth(0).getByRole("link", { name: /Ver no mapa/ });
    await expect(mapLink).toBeVisible();
    await expect(mapLink).toHaveAttribute("target", "_blank");
    await expect(mapLink).toHaveAttribute("rel", /noopener/);
    await expect(mapLink).toHaveAttribute(
      "href",
      new RegExp(`^https://www\\.google\\.com/maps/search/\\?api=1&query=.*${encodeURIComponent("Rua das Flores")}`),
    );

  });

  test("with location allowed, a search lists every match ordered by distance like a map search", async ({
    context,
    page,
  }) => {
    await context.grantPermissions(["geolocation"]);
    // In Campinas: the E2E car wash is ~1.6 km away and the São Paulo one ~82 km away.
    await context.setGeolocation({ latitude: -22.92, longitude: -47.06 });
    await page.goto("/");
    await expect(page.getByRole("button", { name: "Remover filtro de localização" })).toBeVisible();

    await page.getByRole("combobox").or(page.locator("input[type=search]")).first().fill("lava-jato");
    const cards = page.locator("section[aria-labelledby='directory-heading'] article");
    // No 30 km cut when searching: both appear, closest first, each with its distance.
    await expect(cards).toHaveCount(2);
    await expect(cards.nth(0)).toContainText(CAR_WASH_NAME);
    await expect(cards.nth(1)).toContainText(SECOND_CITY_CAR_WASH_NAME);
    await expect(cards.nth(0)).toContainText(/a \d+,\d+ km/);
    await expect(cards.nth(1)).toContainText(/a \d+,\d+ km/);
  });

  test("'Perto de mim' far from every car wash shows the closest ones with a notice", async ({ context, page }) => {
    await context.grantPermissions(["geolocation"]);
    // Salvador: every fixture car wash is more than 1,000 km away.
    await context.setGeolocation({ latitude: -12.9714, longitude: -38.5014 });

    // Location was already allowed, so the page uses it on load (no click needed).
    await page.goto("/");

    await expect(page.getByText(/Nenhum lava-jato no Reservajato a até 30 km de você ainda/)).toBeVisible();
    const cards = page.locator("section[aria-labelledby='directory-heading'] article");
    await expect(cards.first()).toContainText(/a \d{1,3}(\.\d{3})*,\d+ km/);
    await expect(cards.filter({ hasText: SECOND_CITY_CAR_WASH_NAME }).getByRole("link", { name: SECOND_CITY_CAR_WASH_NAME })).toHaveAttribute(
      "href",
      `/l/${SECOND_CITY_SLUG}`,
    );
  });

  test("renders the B2B partner page at /para-lava-jatos", async ({ page }) => {
    await page.goto("/para-lava-jatos");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Seu lava-jato na plataforma");
    await expect(page.getByRole("link", { name: "Criar conta grátis" }).first()).toHaveAttribute("href", "/cadastro");
  });
});
