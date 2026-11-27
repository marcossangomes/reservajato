/** Owner settings reflected on the public page (US02.1, US03.3, US04.2). */
import { expect, test } from "@playwright/test";
import { chooseService, dayButton, loginAsOwner, openPublicPage } from "./support/flows";
import { scenarioDays } from "./support/scenario";

const days = scenarioDays();

test.describe("owner settings show up on the public page", () => {
  test.beforeEach(async ({ page }) => {
    await loginAsOwner(page);
    await page.getByRole("navigation", { name: "Menu" }).getByRole("link", { name: "Configurações" }).click();
    await expect(page.getByRole("heading", { name: "Configurações", level: 1 })).toBeVisible();
  });

  test("US02.1 creates a new service and the customer sees it with duration and price", async ({ page }) => {
    const serviceName = `Cera E2E ${Date.now()}`;
    await page.getByRole("tab", { name: "Serviços" }).click();
    await page.getByRole("button", { name: "Novo serviço" }).click();
    await page.getByLabel("Nome do serviço").fill(serviceName);
    await page.getByLabel("Duração (minutos)").fill("60");
    await page.getByLabel("Preço (R$)").fill("80,00");
    await page.getByRole("button", { name: "Salvar" }).click();
    await expect(page.getByRole("listitem").filter({ hasText: serviceName })).toContainText("R$ 80,00");

    const publicPage = await page.context().newPage();
    await openPublicPage(publicPage);
    const service = publicPage.getByRole("button", { name: new RegExp(serviceName) });
    await expect(service).toContainText("1 h");
    await expect(service).toContainText("R$ 80,00");
  });

  test("US03.3 blocks a whole day and the public page shows it as Fechado", async ({ page }) => {
    await page.getByRole("tab", { name: "Bloqueios" }).click();
    await page.getByLabel("Dia", { exact: true }).fill(days.block);
    await expect(page.getByLabel("Dia inteiro")).toBeChecked();
    await page.getByLabel("Motivo (opcional)").fill("Feriado E2E");
    await page.getByRole("button", { name: "Adicionar" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Bloqueio salvo" })).toBeVisible();
    await expect(page.getByRole("listitem").filter({ hasText: "Feriado E2E" })).toContainText("Dia inteiro");

    const publicPage = await page.context().newPage();
    await openPublicPage(publicPage);
    await chooseService(publicPage);
    const blocked = dayButton(publicPage, days.block);
    await expect(blocked).toBeDisabled();
    await expect(blocked).toContainText("Fechado");
  });
});
