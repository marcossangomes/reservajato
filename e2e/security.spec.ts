/**
 * Security and privacy flows on a 360px phone (US11, SEC-03, SEC-05 / LGPD).
 * Contract: docs/api.md. Seed: e2e/global-setup.ts.
 */
import { expect, test } from "@playwright/test";
import {
  apiSlotTimes,
  bookThroughApi,
  bookingCard,
  goToDetails,
  fillCustomer,
  loginAsOwner,
  openAgendaDay,
} from "./support/flows";
import {
  EXPIRED_BOOKING_ID,
  OWNER_WHATSAPP,
  PENDING_SUMMARY_HEADING,
  manageTokenFor,
  scenarioDays,
} from "./support/scenario";

const days = scenarioDays();
// Neutral on purpose (SEC-21): it does not confirm that the number already has bookings.
const TOO_MANY_ACTIVE_MESSAGE =
  "Não foi possível concluir esta reserva online. Fale com o lava-jato pelo WhatsApp para agendar.";

test.describe("US11 private booking link", () => {
  test("customer opens the link from the summary, cancels, frees the slot and the owner sees 'Cancelada pelo cliente'", async ({
    page,
    request,
  }) => {
    await goToDetails(page, days.timezone, "15:00");
    await fillCustomer(page, "Cliente Link", "11921210001");
    await page.getByRole("button", { name: "Reservar" }).click();
    await expect(page.getByRole("heading", { name: PENDING_SUMMARY_HEADING })).toBeVisible();

    await page.getByRole("link", { name: "Ver minha reserva" }).click();
    await expect(page).toHaveURL(/\/reserva\/[^/]+$/);
    await expect(page.getByRole("heading", { name: "Sua reserva", level: 1 })).toBeVisible();
    await expect(page.getByText("Olá, Cliente Link.", { exact: false })).toBeVisible();
    // US11.3: the private page never shows the customer's WhatsApp.
    await expect(page.getByText("11921210001")).toHaveCount(0);
    await expect(page.getByText("(11) 92121-0001")).toHaveCount(0);
    expect(await apiSlotTimes(request, days.timezone)).toContain("15:00"); // Box 2 is still free

    await page.getByRole("button", { name: "Cancelar reserva" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await dialog.getByRole("button", { name: "Sim, cancelar reserva" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Reserva cancelada" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Cancelar reserva" })).toHaveCount(0);

    // US11.8: the owner sees who cancelled.
    await loginAsOwner(page);
    await openAgendaDay(page, days.timezone);
    await expect(bookingCard(page, "Cliente Link")).toContainText("Cancelada pelo cliente");
  });

  test("US11.2 / US11.5 shows the status and the cancel question with the texts of the acceptance criteria", async ({
    page,
  }) => {
    await goToDetails(page, days.timezone, "16:00");
    await fillCustomer(page, "Cliente Textos", "11921210003");
    await page.getByRole("button", { name: "Reservar" }).click();
    await page.getByRole("link", { name: "Ver minha reserva" }).click();
    await expect(page.getByRole("heading", { name: "Sua reserva", level: 1 })).toBeVisible();

    await expect(page.getByText("Aguardando confirmação", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Cancelar reserva" }).click();
    await expect(page.getByRole("dialog", { name: "Cancelar sua reserva de 16:00?" })).toBeVisible();
    await page.getByRole("dialog").getByRole("button", { name: "Sim, cancelar reserva" }).click();
    await expect(page.getByText("Cancelada pelo cliente", { exact: true })).toBeVisible();
  });

  test("US11.4 / SEC-05 a link whose booking ended more than 30 days ago answers 404 with a friendly page", async ({ page, request }) => {
    // The helper must build exactly the tokens the server builds, or this test would pass for the wrong reason.
    const live = await bookThroughApi(request, { date: days.timezone, time: "17:00", name: "Cliente Token", whatsapp: "11921210004" });
    expect(manageTokenFor(live.id)).toBe(live.manageToken);
    expect((await page.goto(`/reserva/${live.manageToken}`))?.status()).toBe(200);

    const response = await page.goto(`/reserva/${manageTokenFor(EXPIRED_BOOKING_ID)}`);
    expect(response?.status()).toBe(404);
    await expect(page.getByRole("heading", { name: "Link expirado ou inválido" })).toBeVisible();
    await expect(page.getByText("Cliente Expirado")).toHaveCount(0);
  });

  test("US11.4 a malformed token answers 404 with the same page", async ({ page }) => {
    const response = await page.goto("/reserva/not-a-real-token");
    expect(response?.status()).toBe(404);
    await expect(page.getByRole("heading", { name: "Link expirado ou inválido" })).toBeVisible();
  });
});

test.describe("SEC-03 limit of active bookings per WhatsApp", () => {
  test("the 4th active booking of the same WhatsApp keeps the form and offers the car wash WhatsApp", async ({ page, request }) => {
    const whatsapp = "11921210002";
    for (const time of ["15:00", "15:40", "16:20"]) {
      await bookThroughApi(request, { date: days.owner, time, name: "Cliente Limite", whatsapp });
    }

    await goToDetails(page, days.customer, "15:20");
    await fillCustomer(page, "Cliente Limite", whatsapp);
    await page.getByRole("button", { name: "Reservar" }).click();

    const alert = page.getByRole("alert").filter({ hasText: "Não foi possível concluir" });
    await expect(alert).toContainText(TOO_MANY_ACTIVE_MESSAGE);
    await expect(alert.getByRole("link", { name: "Falar com o lava-jato no WhatsApp" })).toHaveAttribute(
      "href",
      new RegExp(`^https://wa\\.me/55${OWNER_WHATSAPP}`),
    );
    await expect(page.getByRole("heading", { name: "Seus dados" })).toBeVisible();
    await expect(page.getByLabel("Nome", { exact: true })).toHaveValue("Cliente Limite");
    expect(await apiSlotTimes(request, days.customer)).toContain("15:20");
  });
});

test.describe("SEC-05 / LGPD owner deletes the account", () => {
  test("asks for the password, rejects a wrong one, then deletes everything and takes the page down", async ({ page }) => {
    const slug = `e2e-delete-${Date.now()}`;
    const password = "delete-me-123";
    const signup = await page.request.post("/api/auth/signup", {
      data: {
        carWashName: "Lava-jato Apagar",
        slug,
        email: `${slug}@e2e-reservajato.test`,
        password,
        ownerWhatsapp: "11999990002",
      },
    });
    expect(signup.status(), await signup.text()).toBe(201);
    expect((await page.request.get(`/l/${slug}`)).status()).toBe(200);

    await page.goto("/dashboard/configuracoes");
    await page.getByRole("tab", { name: "Dados do lava-jato" }).click();
    await page.getByRole("button", { name: "Excluir minha conta" }).click();
    const dialog = page.getByRole("dialog", { name: "Excluir a conta e todos os dados?" });
    await expect(dialog).toBeVisible();

    await dialog.getByLabel("Sua senha").fill("wrong-password-1");
    await dialog.getByRole("button", { name: "Sim, excluir tudo" }).click();
    await expect(dialog.getByText("Senha incorreta.")).toBeVisible();
    await expect(page).toHaveURL(/\/dashboard\/configuracoes$/); // not treated as an expired session

    await dialog.getByLabel("Sua senha").fill(password);
    await dialog.getByRole("button", { name: "Sim, excluir tudo" }).click();
    await expect(page).toHaveURL(/\/$/);

    expect((await page.request.get(`/l/${slug}`)).status()).toBe(404);
    expect((await page.request.get("/api/auth/me")).status()).toBe(401);
    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/entrar$/);
  });
});
