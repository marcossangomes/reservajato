/**
 * US23 on a 360px phone: booking notices only by push in the app, no WhatsApp opt-in anywhere.
 * Replaces the US14 spec (WhatsApp opt-in at step 4 and opt-out on /reserva), superseded on 08/12.
 * Playwright runs in a plain browser, so this is the "outside the app" case of US23.6.
 */
import { expect, test } from "@playwright/test";
import { CUSTOMER_WHATSAPP_LABEL, fillCustomer, goToDetails, loginAsOwner } from "./support/flows";
import { addDays, todayLocal, weekdayOf } from "./support/scenario";

const OLD_OPT_IN_LABEL = "Quero receber avisos desta reserva pelo WhatsApp";
const TRACKING_HINT = "Acompanhe sua reserva pelo link da próxima tela.";
/** A promise of booking notices by WhatsApp, in any of the wordings the site used. */
const WHATSAPP_NOTICE_PROMISE = /avisos?[^.]{0,40}\b(por|pelo|no) WhatsApp/i;

/**
 * Sentences that promise booking notices by WhatsApp. A negation ("Não enviamos avisos de reserva por
 * WhatsApp", as /privacidade says) is the opposite of a promise and does not count.
 */
function whatsAppNoticePromises(text: string): string[] {
  const global = new RegExp(WHATSAPP_NOTICE_PROMISE.source, "gi");
  return [...text.matchAll(global)]
    .filter((match) => !/\bn[ãa]o\b[^.]{0,30}$/i.test(text.slice(Math.max(0, (match.index ?? 0) - 40), match.index)))
    .map((match) => match[0]);
}

/** An open day after the ones scenarioDays() hands out, so this spec never collides with them. */
function noticesDay(): string {
  const open: string[] = [];
  for (let offset = 1; offset <= 14; offset++) {
    const date = addDays(todayLocal(), offset);
    if (weekdayOf(date) !== 0) open.push(date);
  }
  return open[7] ?? open[open.length - 1];
}

test.describe("US23 booking notices only by push", () => {
  test("US23.6/8/11 step 4 has no WhatsApp opt-in, shows the tracking hint, and /reserva has no 'stop notices'", async ({ page }) => {
    // A different slot on the retry, because the first attempt may have booked it already.
    const time = test.info().retry === 0 ? "14:00" : "14:40";
    await goToDetails(page, noticesDay(), time);

    // US23.6: no opt-in checkbox; outside the app, one discreet line; no Play Store link.
    await expect(page.getByRole("checkbox", { name: OLD_OPT_IN_LABEL })).toHaveCount(0);
    await expect(page.getByRole("checkbox", { name: /WhatsApp/i })).toHaveCount(0);
    await expect(page.getByText(TRACKING_HINT, { exact: true })).toBeVisible();
    await expect(page.locator('a[href*="play.google.com"]')).toHaveCount(0);

    // US23.11: the customer's WhatsApp stays as a contact field for the owner.
    await expect(page.getByLabel(CUSTOMER_WHATSAPP_LABEL, { exact: true })).toBeVisible();
    await fillCustomer(page, "Cliente Push E2E", "11977776666");

    const created = page.waitForResponse(
      (response) => response.url().includes("/bookings") && response.request().method() === "POST",
    );
    await page.getByRole("button", { name: "Reservar" }).click();
    const response = await created;
    expect(response.status()).toBe(201);
    // Nothing asks for WhatsApp consent any more.
    expect(response.request().postDataJSON()?.whatsappOptIn ?? false).toBe(false);

    await page.getByRole("link", { name: "Ver minha reserva" }).click();
    await expect(page).toHaveURL(/\/reserva\//);
    // US23.8: the private link no longer offers to stop WhatsApp notices.
    await expect(page.getByRole("button", { name: /Parar avisos/i })).toHaveCount(0);
    expect(whatsAppNoticePromises(await page.locator("body").innerText())).toEqual([]);
  });

  test("US23.9 Configurações has no 'send WhatsApp notices' switch", async ({ page }) => {
    await loginAsOwner(page);
    await page.goto("/dashboard/configuracoes");
    await expect(page.getByRole("heading", { name: "Configurações", level: 1 })).toBeVisible();
    await page.getByRole("tab", { name: "Dados do lava-jato" }).click();
    await expect(page.getByRole("button", { name: "Salvar" })).toBeVisible();
    await expect(page.getByRole("switch", { name: /avisos por WhatsApp/i })).toHaveCount(0);
  });

  test("US23.12 public pages no longer promise booking notices by WhatsApp", async ({ page }) => {
    for (const path of ["/", "/para-lava-jatos", "/como-funciona", "/privacidade"]) {
      await page.goto(path);
      await expect(page.locator("h1").first()).toBeVisible();
      const text = await page.locator("body").innerText();
      expect(whatsAppNoticePromises(text), path).toEqual([]);
    }
  });
});
