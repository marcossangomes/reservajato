/** Owner dashboard on a 360px phone (US01.4, US01.5, US07, US08). */
import { expect, test } from "@playwright/test";
import {
  apiSlotTimes,
  bookThroughApi,
  bookingCard,
  chooseDay,
  chooseService,
  loginAsOwner,
  openAgendaDay,
  openPublicPage,
  visibleSlotTimes,
} from "./support/flows";
import { CANCEL_TIME, OWNER_EMAIL, scenarioDays } from "./support/scenario";

const days = scenarioDays();

test.describe("US01.4 / US01.5 owner login", () => {
  test("sends a visitor without a session from /dashboard to /entrar", async ({ page }) => {
    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/entrar$/);
    await expect(page.getByRole("heading", { name: "Entrar" })).toBeVisible();
  });

  test("shows the same generic message for a wrong password and an unknown e-mail", async ({ page }) => {
    await page.goto("/entrar");
    for (const [email, password] of [
      [OWNER_EMAIL, "wrong-password"],
      ["nobody@e2e-reservajato.test", "wrong-password"],
    ]) {
      await page.getByLabel("E-mail").fill(email);
      await page.getByLabel("Senha").fill(password);
      await page.getByRole("button", { name: "Entrar" }).click();
      await expect(page.getByRole("alert").filter({ hasText: /\S/ })).toHaveText("E-mail ou senha incorretos");
      await expect(page).toHaveURL(/\/entrar$/);
    }
  });

  test("logs in, lands on today's agenda and logs out", async ({ page }) => {
    await loginAsOwner(page);
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Hoje");
    await page.getByRole("button", { name: "Sair" }).click();
    await expect(page).toHaveURL(/\/entrar$/);
    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/entrar$/);
  });
});

test.describe("US07 / US08 owner handles the bookings of the day", () => {
  test("confirms a pending booking and then marks the car as ready", async ({ page, request }) => {
    await bookThroughApi(request, { date: days.owner, time: "09:00", name: "Cliente Confirmar", whatsapp: "11944440001" });
    await loginAsOwner(page);
    await openAgendaDay(page, days.owner);

    const card = bookingCard(page, "Cliente Confirmar");
    await expect(card).toContainText("09:00");
    await expect(card).toContainText("09:40");
    await expect(card.getByText("Aguardando", { exact: true })).toBeVisible();
    await expect(page.getByRole("status").filter({ hasText: "aguardando confirmação" })).toContainText("1 reserva");
    await expect(card.getByRole("link", { name: "Abrir WhatsApp de Cliente Confirmar" })).toHaveAttribute(
      "href",
      "https://wa.me/5511944440001",
    );
    await expect(card.getByRole("button", { name: "Carro pronto" })).toHaveCount(0); // US07.4: not from PENDING

    await card.getByRole("button", { name: "Confirmar" }).click();
    await expect(card).toContainText("Confirmada");
    await expect(page.getByRole("status").filter({ hasText: /pendente|aguardando/ })).toHaveText("Nenhuma reserva pendente");

    await card.getByRole("button", { name: "Carro pronto" }).click();
    await expect(card.getByText("Carro pronto", { exact: true })).toBeVisible();
    await expect(card.getByRole("button")).toHaveCount(0); // READY is final: no actions left

    await page.reload();
    await openAgendaDay(page, days.owner);
    await expect(bookingCard(page, "Cliente Confirmar")).toContainText("Carro pronto");
  });

  test("cancels through the dialog, shows the booking struck through and frees the public slot", async ({ page, request }) => {
    // Box 1 is booked at CANCEL_TIME by the seed, so this booking takes the last bay (Box 2).
    const booking = await bookThroughApi(request, { date: days.cancel, time: CANCEL_TIME, name: "Cliente Cancelar", whatsapp: "11944440002" });
    expect(booking.bayName).toBe("Box 2");
    expect(await apiSlotTimes(request, days.cancel)).not.toContain(CANCEL_TIME);

    await loginAsOwner(page);
    await openAgendaDay(page, days.cancel);
    const card = bookingCard(page, "Cliente Cancelar");
    await card.getByRole("button", { name: "Cancelar" }).click();

    const dialog = page.getByRole("dialog", { name: `Cancelar a reserva de Cliente Cancelar, ${CANCEL_TIME}?` });
    await expect(dialog).toBeVisible();
    await dialog.getByRole("button", { name: "Não, manter" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(card.getByText("Aguardando", { exact: true })).toBeVisible(); // one tap does not cancel

    await card.getByRole("button", { name: "Cancelar" }).click();
    await dialog.getByLabel("Motivo (opcional)").fill("Cliente desistiu");
    await dialog.getByRole("button", { name: "Sim, cancelar reserva" }).click();
    await expect(dialog).toHaveCount(0);

    await expect(card).toContainText("Cancelada");
    const time = card.getByText(`${CANCEL_TIME}–`, { exact: false });
    await expect(time).toHaveCSS("text-decoration-line", "line-through");
    await expect(card.getByRole("button", { name: "Cancelar" })).toHaveCount(0);

    // US08.2: the slot is back on the public page right away.
    const publicPage = await page.context().newPage();
    await openPublicPage(publicPage);
    await chooseService(publicPage);
    await chooseDay(publicPage, days.cancel);
    expect(await visibleSlotTimes(publicPage)).toContain(CANCEL_TIME);
  });
});
