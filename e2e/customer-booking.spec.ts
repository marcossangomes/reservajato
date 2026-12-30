/** Customer booking flow on a 360px phone (US04, US05, US06). */
import { expect, test } from "@playwright/test";
import {
  chooseDay,
  chooseService,
  chooseSlot,
  CUSTOMER_WHATSAPP_LABEL,
  dayButton,
  fillCustomer,
  goToDetails,
  openPublicPage,
  slotButton,
  visibleSlotTimes,
} from "./support/flows";
import {
  CONFLICT_TIME,
  OVERDUE_PENDING_BOOKING_ID,
  OWNER_WHATSAPP,
  PENDING_SUMMARY_HEADING,
  SIMPLE_WASH,
  manageTokenFor,
  scenarioDays,
} from "./support/scenario";

const days = scenarioDays();

test.describe("US04 / US05 / US06 customer books on the phone", () => {
  test("books a simple wash and sees the summary with the owner WhatsApp link", async ({ page }) => {
    await openPublicPage(page);
    await expect(page.getByText("Lava-jato E2E", { exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: /Lavagem simples/ })).toContainText("40 min");
    await expect(page.getByRole("button", { name: /Lavagem simples/ })).toContainText("R$ 40,00");
    await expect(page.getByRole("button", { name: /Polimento/ })).toContainText("3 h");

    await chooseService(page);
    await chooseDay(page, days.customer);

    // US05.1: opening time is offered, lunch break is not.
    const times = await visibleSlotTimes(page);
    expect(times[0]).toBe("08:00");
    expect(times).toContain("11:20");
    expect(times).not.toContain("11:40");
    expect(times).not.toContain("12:20");
    expect(times).toContain("13:00");
    expect(times).not.toContain("17:40");

    await chooseSlot(page, "09:00");
    await fillCustomer(page, "Maria E2E", "11988887777");
    await expect(page.getByLabel(CUSTOMER_WHATSAPP_LABEL, { exact: true })).toHaveValue("(11) 98888-7777");
    await page.getByRole("button", { name: "Reservar" }).click();

    await expect(page.getByRole("heading", { name: PENDING_SUMMARY_HEADING })).toBeVisible();
    const summary = page.getByRole("region", { name: "Resumo da reserva" });
    await expect(summary.getByText("Aguardando confirmação do lava-jato")).toBeVisible();
    await expect(summary.getByText(/O lava-jato precisa confirmar até/)).toBeVisible();
    await expect(summary.getByText(`${SIMPLE_WASH.name} (40 min)`)).toBeVisible();
    await expect(summary.getByText("09:00", { exact: true })).toBeVisible();
    await expect(summary.getByText("R$ 40,00")).toBeVisible();
    const whatsapp = page.getByRole("link", { name: "Falar com o lava-jato no WhatsApp" });
    await expect(whatsapp).toHaveAttribute("href", new RegExp(`^https://wa\\.me/55${OWNER_WHATSAPP}\\?text=`));
  });

  test("shows Sunday disabled as Fechado and does not offer days beyond the window", async ({ page }) => {
    await openPublicPage(page);
    await chooseService(page);

    const sunday = dayButton(page, days.sunday);
    await expect(sunday).toBeDisabled();
    await expect(sunday).toContainText("Fechado");
    await expect(page.getByRole("listitem").getByRole("button")).toHaveCount(15); // US04.2: today + 14
    await expect(dayButton(page, days.customer)).toBeEnabled();
  });

  test("keeps the customer on the form with a field error when the WhatsApp is too short", async ({ page }) => {
    await goToDetails(page, days.customer, "10:00");
    await fillCustomer(page, "Maria E2E", "11 9888");
    await page.getByRole("button", { name: "Reservar" }).click();

    await expect(page.getByText("Informe o WhatsApp com DDD (10 ou 11 números).")).toBeVisible();
    await expect(page.getByLabel(CUSTOMER_WHATSAPP_LABEL, { exact: true })).toHaveAttribute("aria-invalid", "true");
    await expect(page.getByRole("heading", { name: "Seus dados" })).toBeVisible();
    await expect(page.getByRole("heading", { name: PENDING_SUMMARY_HEADING })).toHaveCount(0);
  });

  test("keeps the chosen service when going back from the slots to the days", async ({ page }) => {
    await openPublicPage(page);
    await chooseService(page, "Polimento");
    await chooseDay(page, days.customer);
    expect(await visibleSlotTimes(page)).toEqual(["08:00", "08:20", "08:40", "09:00", "13:00", "13:20", "13:40", "14:00", "14:20", "14:40", "15:00"]);
    await page.getByRole("button", { name: /Voltar/ }).click();
    await expect(page.getByRole("heading", { name: "Escolha o dia" })).toBeVisible();
    await chooseDay(page, days.customer);
    expect(await visibleSlotTimes(page)).not.toContain("15:20");
  });

  test("US06.3 shows 'Esse horário acabou de ser reservado' and fresh slots when another customer took the last bay first", async ({ page, browser }) => {
    // Box 1 is already booked at CONFLICT_TIME by the seed: Box 2 is the only free bay.
    await goToDetails(page, days.conflict, CONFLICT_TIME);
    await fillCustomer(page, "Cliente Lento", "11966660001");

    const otherContext = await browser.newContext({
      viewport: { width: 360, height: 740 },
      isMobile: true,
      hasTouch: true,
      locale: "pt-BR",
      timezoneId: "America/Sao_Paulo",
    });
    try {
      const other = await otherContext.newPage();
      await goToDetails(other, days.conflict, CONFLICT_TIME);
      await fillCustomer(other, "Cliente Rapido", "11966660002");
      await other.getByRole("button", { name: "Reservar" }).click();
      await expect(other.getByRole("heading", { name: PENDING_SUMMARY_HEADING })).toBeVisible();
    } finally {
      await otherContext.close();
    }

    await page.getByRole("button", { name: "Reservar" }).click();
    await expect(page.getByRole("alert").filter({ hasText: "Esse horário" })).toContainText("Esse horário acabou de ser reservado");
    await expect(page.getByRole("heading", { name: "Escolha o horário" })).toBeVisible();
    await expect(slotButton(page, CONFLICT_TIME)).toHaveCount(0);
    expect(await visibleSlotTimes(page)).toContain("08:00");
  });
});

test.describe("US05.10 the phone timezone does not change the times", () => {
  test.use({ timezoneId: "Asia/Tokyo" });

  test("shows Sao Paulo times on a phone set to Asia/Tokyo", async ({ page }) => {
    await openPublicPage(page);
    await chooseService(page);
    await chooseDay(page, days.timezone);
    const times = await visibleSlotTimes(page);
    expect(times[0]).toBe("08:00");
    expect(times).not.toContain("12:20");
    await chooseSlot(page, "08:20");
    await fillCustomer(page, "Cliente Tokyo", "11955550001");
    await page.getByRole("button", { name: "Reservar" }).click();
    await expect(page.getByRole("heading", { name: PENDING_SUMMARY_HEADING })).toBeVisible();
    await expect(page.getByRole("region", { name: "Resumo da reserva" }).getByText("08:20", { exact: true })).toBeVisible();
  });
});

test.describe("US16 expired PENDING booking on /reserva/[token]", () => {
  test("displays the expired status and reason when confirmation deadline has passed", async ({ page }) => {
    await page.goto(`/reserva/${manageTokenFor(OVERDUE_PENDING_BOOKING_ID)}`);
    await expect(page.getByText("Expirada", { exact: true })).toBeVisible();
    await expect(
      page.getByText("O lava-jato não confirmou a tempo e o horário foi liberado. Você pode fazer uma nova reserva."),
    ).toBeVisible();
  });
});
