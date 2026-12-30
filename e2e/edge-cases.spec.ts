/** Screens for edge cases and network failures (US01.6, US04.5, US05.9, US06.7, US07.7, US07.8, US08.6). */
import { expect, test } from "@playwright/test";
import {
  apiSlotTimes,
  bookingCard,
  bookThroughApi,
  chooseDay,
  chooseService,
  CUSTOMER_WHATSAPP_LABEL,
  dayButton,
  fillCustomer,
  goToDetails,
  loginAsOwner,
  openAgendaDay,
  openPublicPage,
  visibleSlotTimes,
} from "./support/flows";
import { NOT_READY_SLUG, PAST_CUSTOMER, PENDING_SUMMARY_HEADING, POLISHING, scenarioDays } from "./support/scenario";

const days = scenarioDays();
const OFFLINE_MESSAGE = "Sem conexão. Tente de novo";

test.describe("public page edge cases", () => {
  test("US01.6 a CarWash without services, bays or hours shows 'not accepting bookings' and no times", async ({ page }) => {
    await page.goto(`/l/${NOT_READY_SLUG}`);
    await expect(page.getByText("Este lava-jato ainda não está recebendo reservas")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Escolha o serviço" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: /^\d{2}:\d{2}$/ })).toHaveCount(0);
  });

  test("US04.5 an unknown slug shows a friendly not-found page", async ({ page }) => {
    await page.goto("/l/xyz-e2e-does-not-exist");
    await expect(page.getByRole("heading", { name: "Lava-jato não encontrado" })).toBeVisible();
    await expect(page.getByText("Confira se o link está certo e tente de novo.")).toBeVisible();
  });

  test("US05.9 a day that ran out of times sends the customer back to the days, keeping the service", async ({ page, browser }) => {
    await openPublicPage(page);
    await chooseService(page, POLISHING.name);
    await expect(dayButton(page, days.noSlots)).toBeEnabled();

    // Meanwhile the owner blocks that day, so it has no slot any more.
    const ownerContext = await browser.newContext({ viewport: { width: 360, height: 740 } });
    try {
      const ownerPage = await ownerContext.newPage();
      await loginAsOwner(ownerPage);
      const response = await ownerPage.request.post("/api/owner/time-off", { data: { date: days.noSlots } });
      expect(response.status()).toBe(201);
    } finally {
      await ownerContext.close();
    }

    await dayButton(page, days.noSlots).click();
    await expect(page.getByRole("alert").filter({ hasText: "Sem horários" })).toHaveText("Sem horários neste dia. Escolha outro dia.");
    await expect(page.getByRole("heading", { name: "Escolha o dia" })).toBeVisible();
    await expect(dayButton(page, days.noSlots)).toBeDisabled();

    // The chosen service (polishing, 180 min) is kept.
    await chooseDay(page, days.customer);
    expect(await visibleSlotTimes(page)).toEqual(["08:00", "08:20", "08:40", "09:00", "13:00", "13:20", "13:40", "14:00", "14:20", "14:40", "15:00"]);
  });

  test("US06.7 a network error keeps the data typed and never shows success without a booking", async ({ page, request }) => {
    await goToDetails(page, days.customer, "10:40");
    await fillCustomer(page, "Cliente Offline", "11933330001");

    await page.route("**/api/public/car-washes/*/bookings", (route) => route.abort("internetdisconnected"));
    await page.getByRole("button", { name: "Reservar" }).click();

    await expect(page.getByRole("alert").filter({ hasText: "conexão" })).toHaveText(OFFLINE_MESSAGE);
    await expect(page.getByRole("heading", { name: "Seus dados" })).toBeVisible();
    await expect(page.getByRole("heading", { name: PENDING_SUMMARY_HEADING })).toHaveCount(0);
    await expect(page.getByLabel("Nome", { exact: true })).toHaveValue("Cliente Offline");
    await expect(page.getByLabel(CUSTOMER_WHATSAPP_LABEL, { exact: true })).toHaveValue("(11) 93333-0001");
    expect(await apiSlotTimes(request, days.customer)).toContain("10:40"); // nothing was booked

    // Back online: the same form books normally.
    await page.unroute("**/api/public/car-washes/*/bookings");
    await page.getByRole("button", { name: "Reservar" }).click();
    await expect(page.getByRole("heading", { name: PENDING_SUMMARY_HEADING })).toBeVisible();
  });
});

test.describe("owner agenda edge cases", () => {
  test("US07.8 / US07.7 shows past days with their bookings and an empty day message", async ({ page }) => {
    await loginAsOwner(page);
    await page.getByRole("button", { name: "Dia anterior" }).click();
    const [, month, day] = days.yesterday.split("-");
    await expect(page.getByRole("heading", { level: 1 })).toContainText(`${day}/${month}`);
    await expect(bookingCard(page, PAST_CUSTOMER)).toContainText("Carro pronto");

    await page.getByRole("button", { name: "Dia anterior" }).click();
    await expect(page.getByText("Nenhuma reserva para este dia")).toBeVisible();
  });

  test("US08.6 a failed cancellation keeps showing the real status", async ({ page, request }) => {
    await bookThroughApi(request, { date: days.cancel, time: "14:00", name: "Cliente Rede", whatsapp: "11933330002" });
    await loginAsOwner(page);
    await openAgendaDay(page, days.cancel);
    const card = bookingCard(page, "Cliente Rede");

    await page.route("**/api/owner/bookings/*/cancel", (route) => route.abort("internetdisconnected"));
    await card.getByRole("button", { name: "Cancelar" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Sim, cancelar reserva" }).click();

    await expect(card.getByRole("alert")).toHaveText(OFFLINE_MESSAGE);
    await expect(card.getByText("Aguardando", { exact: true })).toBeVisible();
    await expect(card).not.toContainText("Cancelada");

    await page.unroute("**/api/owner/bookings/*/cancel");
    await page.reload();
    await openAgendaDay(page, days.cancel);
    await expect(bookingCard(page, "Cliente Rede").getByText("Aguardando", { exact: true })).toBeVisible();
  });
});
