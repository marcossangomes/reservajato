/** Reusable user steps and checks for the E2E specs (roles and labels only). */
import { expect, type APIRequestContext, type Locator, type Page } from "@playwright/test";
import { OWNER_EMAIL, OWNER_PASSWORD, SIMPLE_WASH, SLUG, dayLabel, localIso, offsetFromToday } from "./scenario";

export const PUBLIC_PATH = `/l/${SLUG}`;

/** Button of a day on the public page ("30/nov"), found by its visible date. */
export function dayButton(page: Page, date: string): Locator {
  return page
    .getByRole("listitem")
    .filter({ has: page.getByText(dayLabel(date), { exact: true }) })
    .getByRole("button");
}

export function slotButton(page: Page, time: string): Locator {
  return page.getByRole("button", { name: time, exact: true });
}

export async function openPublicPage(page: Page): Promise<void> {
  await page.goto(PUBLIC_PATH);
  await expect(page.getByRole("heading", { name: "Escolha o serviço" })).toBeVisible();
}

export async function chooseService(page: Page, serviceName = SIMPLE_WASH.name): Promise<void> {
  await page.getByRole("button", { name: new RegExp(serviceName) }).click();
  await expect(page.getByRole("heading", { name: "Escolha o dia" })).toBeVisible();
}

export async function chooseDay(page: Page, date: string): Promise<void> {
  await dayButton(page, date).click();
  await expect(page.getByRole("heading", { name: "Escolha o horário" })).toBeVisible();
}

export async function chooseSlot(page: Page, time: string): Promise<void> {
  await slotButton(page, time).click();
  await expect(page.getByRole("heading", { name: "Seus dados" })).toBeVisible();
}

/** Label of the customer's WhatsApp field at step 4: a contact for the owner, not a notice channel (US23.6). */
export const CUSTOMER_WHATSAPP_LABEL = "WhatsApp para contato";

export async function fillCustomer(page: Page, name: string, whatsapp: string): Promise<void> {
  await page.getByLabel("Nome", { exact: true }).fill(name);
  await page.getByLabel(CUSTOMER_WHATSAPP_LABEL, { exact: true }).fill(whatsapp);
}

/** Opens the public page and goes straight to the details step of `date` at `time`. */
export async function goToDetails(page: Page, date: string, time: string, serviceName = SIMPLE_WASH.name) {
  await openPublicPage(page);
  await chooseService(page, serviceName);
  await chooseDay(page, date);
  await chooseSlot(page, time);
}

/** Local "HH:mm" of every slot button currently shown. */
export async function visibleSlotTimes(page: Page): Promise<string[]> {
  const texts = await page.getByRole("button", { name: /^\d{2}:\d{2}$/ }).allTextContents();
  return texts.map((text) => text.trim());
}

export async function loginAsOwner(page: Page): Promise<void> {
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill(OWNER_EMAIL);
  await page.getByLabel("Senha").fill(OWNER_PASSWORD);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByRole("status").filter({ hasText: /reserva|Nenhuma/ })).toBeVisible();
}

/** Moves the owner agenda from today to `date` with the "Próximo dia" button. */
export async function openAgendaDay(page: Page, date: string): Promise<void> {
  const [, month, day] = date.split("-");
  for (let index = 0; index < offsetFromToday(date); index++) {
    await page.getByRole("button", { name: "Próximo dia" }).click();
  }
  await expect(page.getByRole("heading", { level: 1 })).toContainText(`${day}/${month}`);
  await expect(page.getByRole("status").filter({ hasText: /reserva|Nenhuma/ })).toBeVisible();
}

/** Card of a booking in the owner agenda, found by the customer name. */
export function bookingCard(page: Page, customerName: string): Locator {
  return page.getByRole("listitem").filter({ hasText: customerName });
}

/** Creates a booking through the public API, like another customer would. */
export async function bookThroughApi(
  request: APIRequestContext,
  options: { date: string; time: string; name: string; whatsapp: string; serviceName?: string },
) {
  const carWash = await request.get(`/api/public/car-washes/${SLUG}`);
  expect(carWash.ok()).toBe(true);
  const { services } = (await carWash.json()) as { services: { id: string; name: string }[] };
  const service = services.find((item) => item.name === (options.serviceName ?? SIMPLE_WASH.name));
  if (!service) throw new Error("E2E setup: service not found");
  const response = await request.post(`/api/public/car-washes/${SLUG}/bookings`, {
    data: {
      serviceId: service.id,
      startsAt: localIso(options.date, options.time),
      customer: { name: options.name, whatsapp: options.whatsapp },
      idempotencyKey: crypto.randomUUID(),
    },
  });
  expect(response.status(), await response.text()).toBe(201);
  return ((await response.json()) as { booking: { id: string; bayName: string; manageToken: string } }).booking;
}

/** Local "HH:mm" of the public slots of a day, straight from the API. */
export async function apiSlotTimes(request: APIRequestContext, date: string, serviceName = SIMPLE_WASH.name) {
  const carWash = await request.get(`/api/public/car-washes/${SLUG}`);
  const { services } = (await carWash.json()) as { services: { id: string; name: string }[] };
  const service = services.find((item) => item.name === serviceName)!;
  const response = await request.get(`/api/public/car-washes/${SLUG}/slots?serviceId=${service.id}&date=${date}`);
  const { slots } = (await response.json()) as { slots: { localTime: string }[] };
  return slots.map((slot) => slot.localTime);
}

/** No horizontal scroll at 360px. */
export async function expectNoHorizontalOverflow(page: Page, screen: string): Promise<void> {
  const widths = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  expect(widths.scrollWidth, `${screen}: horizontal overflow`).toBeLessThanOrEqual(widths.clientWidth);
}

/** Every visible button (and link styled as an action) is at least 44px tall. */
export async function expectTouchTargets(page: Page, screen: string): Promise<void> {
  const small = await page.evaluate(() => {
    const found: string[] = [];
    for (const element of Array.from(document.querySelectorAll<HTMLElement>("button, a[href], [role=tab]"))) {
      const rect = element.getBoundingClientRect();
      const style = window.getComputedStyle(element);
      if (rect.width === 0 || rect.height === 0 || style.visibility === "hidden") continue;
      if (rect.height < 44) found.push(`${element.tagName.toLowerCase()} "${(element.textContent ?? "").trim() || element.getAttribute("aria-label")}" ${Math.round(rect.height)}px`);
    }
    return found;
  });
  expect(small, `${screen}: touch targets under 44px`).toEqual([]);
}
