/** US14 WhatsApp notices on a 360px phone: opt-in at step 4 and opt-out on /reserva. */
import { expect, test } from "@playwright/test";
import { type Page } from "@playwright/test";
import { fillCustomer, goToDetails, loginAsOwner } from "./support/flows";
import { addDays, todayLocal, weekdayOf } from "./support/scenario";

const OPT_IN_LABEL = "Quero receber avisos desta reserva pelo WhatsApp";

/** An open day after the ones scenarioDays() hands out, so this spec never collides with them. */
function whatsappDay(): string {
  const open: string[] = [];
  for (let offset = 1; offset <= 14; offset++) {
    const date = addDays(todayLocal(), offset);
    if (weekdayOf(date) !== 0) open.push(date);
  }
  return open[7] ?? open[open.length - 1];
}

test.describe("US14 WhatsApp notices", () => {
  test("opt-in is unchecked at step 4; with it checked, /reserva lets the customer stop the notices", async ({ page }) => {
    // A different slot on the retry, because the first attempt may have booked it already.
    const time = test.info().retry === 0 ? "14:00" : "14:40";
    await goToDetails(page, whatsappDay(), time);

    // US14.1: unchecked by default.
    const optIn = page.getByRole("checkbox", { name: OPT_IN_LABEL });
    await expect(optIn).toBeVisible();
    await expect(optIn).not.toBeChecked();

    await fillCustomer(page, "Cliente Aviso E2E", "11977776666");
    await optIn.check();
    const created = page.waitForResponse(
      (response) => response.url().includes("/bookings") && response.request().method() === "POST",
    );
    await page.getByRole("button", { name: "Reservar" }).click();
    const response = await created;
    expect(response.status()).toBe(201);
    expect(response.request().postDataJSON()).toMatchObject({ whatsappOptIn: true });

    await page.getByRole("link", { name: "Ver minha reserva" }).click();
    await expect(page).toHaveURL(/\/reserva\//);

    // US14.7: stop the notices from the private link, no login.
    const stop = page.getByRole("button", { name: "Parar avisos pelo WhatsApp" });
    await expect(stop).toBeVisible();
    await stop.click();
    await expect(page.getByText("Avisos pelo WhatsApp desligados")).toBeVisible();

    // The revocation is stored: it survives a reload.
    await page.reload();
    await expect(page.getByRole("button", { name: "Parar avisos pelo WhatsApp" })).toHaveCount(0);
  });

  test("US14.8 owner turns notices off in Configurações and the checkbox disappears from step 4", async ({ page }) => {
    await loginAsOwner(page);
    const toggle = await openNoticesSwitch(page);
    await expect(toggle).toHaveAttribute("aria-checked", "true"); // on by default
    try {
      await setNotices(page, false);

      const publicPage = await page.context().newPage();
      await goToDetails(publicPage, whatsappDay(), "15:00");
      await expect(publicPage.getByLabel("Nome", { exact: true })).toBeVisible();
      await expect(publicPage.getByRole("checkbox", { name: OPT_IN_LABEL })).toHaveCount(0);
      await publicPage.close();
    } finally {
      // Shared seeded CarWash: always turn notices back on.
      await openNoticesSwitch(page);
      await setNotices(page, true);
    }
  });

  test("US14.14 /privacidade explains WhatsApp notices, the consent basis and how to stop", async ({ page }) => {
    await page.goto("/privacidade");
    const paragraph = page.getByText(/^Avisos por WhatsApp:/);
    await expect(paragraph).toBeVisible();
    await expect(paragraph).toContainText("consentimento");
    await expect(paragraph).toContainText("parar a qualquer momento pelo link da sua reserva");
  });
});

async function openNoticesSwitch(page: Page) {
  await page.goto("/dashboard/configuracoes");
  await expect(page.getByRole("heading", { name: "Configurações", level: 1 })).toBeVisible();
  await page.getByRole("tab", { name: "Dados do lava-jato" }).click();
  const toggle = page.getByRole("switch", { name: "Enviar avisos por WhatsApp aos clientes" });
  await expect(toggle).toBeVisible();
  return toggle;
}

async function setNotices(page: Page, enabled: boolean) {
  const toggle = page.getByRole("switch", { name: "Enviar avisos por WhatsApp aos clientes" });
  if ((await toggle.getAttribute("aria-checked")) !== String(enabled)) await toggle.click();
  await expect(toggle).toHaveAttribute("aria-checked", String(enabled));
  await page.getByRole("button", { name: "Salvar" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Dados salvos." })).toBeVisible();
}
