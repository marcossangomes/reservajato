/**
 * US22 (PWA on iPhone: manifest, icons, meta tags, install hint) and US21 site side of the app bridge
 * (booking-created / booking-viewed / owner-signed-in messages and the push subscription POST),
 * on a 360px phone. The app is simulated with window.ReservajatoApp + window.ReactNativeWebView.
 */
import { expect, test, type BrowserContext, type Page, type Request } from "@playwright/test";
import { bookThroughApi, chooseService, fillCustomer, goToDetails, loginAsOwner, openPublicPage, PUBLIC_PATH } from "./support/flows";
import { CAR_WASH_NAME, PENDING_SUMMARY_HEADING, TIME_ZONE, addDays, localIso, todayLocal, weekdayOf } from "./support/scenario";

const IPHONE_SAFARI =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1";
const IPHONE_CHROME =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1";
const ANDROID_CHROME =
  "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";
const DESKTOP_CHROME =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const ANDROID_APP = `${ANDROID_CHROME} ReservajatoApp/1.0.0`;

const HINT_TEXT = /Adicionar à Tela de Início/;
const HINT_CLOSE = "Fechar dica de instalação";
const HINT_STORAGE_KEY = "reservajato:install-hint-dismissed-at";
const DAY_MS = 86_400_000;
const CUSTOMER_TOKEN = "ExponentPushToken[e2eCustomerDevice01]";
const OWNER_TOKEN = "ExponentPushToken[e2eOwnerDevice01]";

/** Open days after the ones the other specs use, so this spec never collides with them. */
function pwaDay(index: number): string {
  const open: string[] = [];
  for (let offset = 1; offset <= 14; offset++) {
    const date = addDays(todayLocal(), offset);
    if (weekdayOf(date) !== 0) open.push(date);
  }
  return open[Math.min(8 + index, open.length - 1)];
}

/** Simulates the Reservajato app WebView: injected info + a postMessage recorder. */
async function simulateApp(context: BrowserContext, pushToken: string | null): Promise<void> {
  await context.addInitScript((token) => {
    const messages: string[] = [];
    (window as unknown as { __appMessages: string[] }).__appMessages = messages;
    (window as unknown as { ReservajatoApp: unknown }).ReservajatoApp = { platform: "android", appVersion: "1.0.0", pushToken: token };
    (window as unknown as { ReactNativeWebView: unknown }).ReactNativeWebView = { postMessage: (m: string) => messages.push(m) };
  }, pushToken);
}

async function appMessages(page: Page): Promise<Record<string, unknown>[]> {
  const raw = await page.evaluate(() => (window as unknown as { __appMessages?: string[] }).__appMessages ?? []);
  return raw.map((message) => JSON.parse(message) as Record<string, unknown>);
}

function isPushCall(request: Request, method: string): boolean {
  return request.url().endsWith("/api/push/subscriptions") && request.method() === method;
}

async function pushSubscriptionCount(pushToken: string): Promise<number> {
  const { db } = await import("../tests/api/helpers/testDatabase");
  return db.pushSubscription.count({ where: { pushToken } });
}

test.describe("US22.1-3 manifest, icons and iPhone meta tags", () => {
  test("serves a valid manifest whose icons all exist", async ({ request }) => {
    const response = await request.get("/manifest.webmanifest");
    expect(response.status()).toBe(200);
    expect(response.headers()["content-type"]).toContain("application/manifest+json");
    const manifest = (await response.json()) as {
      name: string;
      short_name: string;
      display: string;
      start_url: string;
      scope: string;
      theme_color: string;
      background_color: string;
      icons: { src: string; sizes: string; type: string; purpose?: string }[];
    };
    expect(manifest).toMatchObject({ name: "Reservajato", display: "standalone", start_url: "/", scope: "/" });
    expect(manifest.short_name.length).toBeGreaterThan(0);
    expect(manifest.short_name.length).toBeLessThanOrEqual(12);
    expect(manifest.theme_color).toMatch(/^#[0-9a-f]{6}$/i);
    expect(manifest.background_color).toMatch(/^#[0-9a-f]{6}$/i);

    const any = manifest.icons.filter((icon) => (icon.purpose ?? "any").split(" ").includes("any"));
    expect(any.map((icon) => icon.sizes)).toEqual(expect.arrayContaining(["192x192", "512x512"]));
    expect(manifest.icons.some((icon) => icon.purpose?.split(" ").includes("maskable"))).toBe(true);
    for (const icon of manifest.icons) {
      const file = await request.get(icon.src);
      expect(file.status(), icon.src).toBe(200);
      expect(file.headers()["content-type"], icon.src).toBe("image/png");
    }
  });

  test("the <head> links the manifest, the 180px apple-touch-icon, the app title and theme-color", async ({ page, request }) => {
    await page.goto("/");
    await expect(page.locator('link[rel="manifest"]')).toHaveAttribute("href", "/manifest.webmanifest");
    const appleIcon = await page.locator('link[rel="apple-touch-icon"]').getAttribute("href");
    expect(appleIcon).toBeTruthy();
    const iconResponse = await request.get(appleIcon!);
    expect(iconResponse.status()).toBe(200);
    // PNG IHDR: width and height at bytes 16-23.
    const png = await iconResponse.body();
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([180, 180]);
    // Color type 2 (RGB, no alpha): no transparent corners on the Home Screen.
    expect(png[25]).toBe(2);

    await expect(page.locator('meta[name="apple-mobile-web-app-title"]')).toHaveAttribute("content", "Reservajato");
    await expect(page.locator('meta[name="apple-mobile-web-app-status-bar-style"]')).toHaveAttribute("content", /default|black|black-translucent/);
    await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute("content", /^#[0-9a-f]{6}$/i);
    // US22.3 names apple-mobile-web-app-capable explicitly (Next only emits mobile-web-app-capable by itself).
    await expect(page.locator('meta[name="apple-mobile-web-app-capable"]')).toHaveCount(1);
    await expect(page.locator('meta[name="apple-mobile-web-app-capable"]')).toHaveAttribute("content", "yes");
  });
});

test.describe("US22.5/6 install hint on iPhone Safari", () => {
  test.use({ userAgent: IPHONE_SAFARI });

  test("shows on the search page and the car wash page, never on step 4; the booking bar also hides on step 4", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByText(HINT_TEXT)).toBeVisible();
    await expect(page.getByText("Compartilhar", { exact: true })).toBeVisible();

    await openPublicPage(page);
    await expect(page.getByText(HINT_TEXT)).toBeVisible();
    const bookingBar = page.getByRole("link", { name: "Ir para a reserva: escolher serviço, dia e horário" });
    await expect(bookingBar).toBeVisible();

    await chooseService(page);
    await page.getByRole("listitem").getByRole("button").filter({ hasNotText: /Fechado/ }).first().click();
    await expect(page.getByRole("heading", { name: "Escolha o horário" })).toBeVisible();
    await page.getByRole("button", { name: /^\d{2}:\d{2}$/ }).first().click();
    await expect(page.getByRole("heading", { name: "Seus dados" })).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("data-booking-step", "details");

    // Both checked even if one fails (they share the same html[data-booking-step] rule).
    await expect.soft(page.getByText(HINT_TEXT), "install hint on step 4").toBeHidden();
    await expect.soft(bookingBar, "booking bar on step 4").toBeHidden();
  });

  test("only on search and car wash pages: not on the institutional pages nor on /reserva/<token>", async ({ page, request }) => {
    // Sanity: the same browser does see it on the search page, so a 0 count below is meaningful.
    await page.goto("/");
    await expect(page.getByText(HINT_TEXT)).toBeVisible();

    const booking = await bookThroughApi(request, { date: pwaDay(3), time: test.info().retry === 0 ? "15:00" : "15:40", name: "Cliente Dica", whatsapp: "11966662222" });
    for (const path of ["/para-lava-jatos", "/como-funciona", "/entrar", `/reserva/${booking.manageToken}`]) {
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
      await page.waitForLoadState("networkidle");
      await expect(page.getByText(HINT_TEXT), `install hint on ${path.startsWith("/reserva/") ? "/reserva/<token>" : path}`).toHaveCount(0);
      await expect(page.locator(".install-hint")).toHaveCount(0);
    }
  });

  test("closing hides it for 30 days (stored on the device only); after 30 days it comes back", async ({ page, context }) => {
    await page.goto("/");
    await page.getByRole("button", { name: HINT_CLOSE }).click();
    await expect(page.getByText(HINT_TEXT)).toBeHidden();
    const stored = await page.evaluate((key) => window.localStorage.getItem(key), HINT_STORAGE_KEY);
    expect(Number(stored)).toBeGreaterThan(Date.now() - 60_000);
    expect((await context.cookies()).map((cookie) => cookie.name)).not.toContain(HINT_STORAGE_KEY);

    await page.reload();
    await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
    await expect(page.getByText(HINT_TEXT)).toBeHidden();

    await page.evaluate(([key, value]) => window.localStorage.setItem(key, value), [HINT_STORAGE_KEY, String(Date.now() - 29 * DAY_MS)]);
    await page.reload();
    await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
    await expect(page.getByText(HINT_TEXT)).toBeHidden();

    await page.evaluate(([key, value]) => window.localStorage.setItem(key, value), [HINT_STORAGE_KEY, String(Date.now() - 31 * DAY_MS)]);
    await page.reload();
    await expect(page.getByText(HINT_TEXT)).toBeVisible();
  });

  test("a storage failure does not break the page", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.addInitScript(() => {
      Storage.prototype.setItem = () => {
        throw new DOMException("QuotaExceededError");
      };
      Storage.prototype.getItem = () => {
        throw new DOMException("SecurityError");
      };
    });
    await page.goto("/");
    await page.getByRole("button", { name: HINT_CLOSE }).click();
    await expect(page.getByText(HINT_TEXT)).toBeHidden();
    expect(errors).toEqual([]);
  });

  test("already installed (standalone) does not see it", async ({ page }) => {
    await page.addInitScript(() => Object.defineProperty(navigator, "standalone", { value: true }));
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
    await expect(page.getByText(HINT_TEXT)).toBeHidden();
  });

  test("inside the Android app (window.ReservajatoApp) it never shows, even with an iPhone UA", async ({ page, context }) => {
    await simulateApp(context, null);
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
    await expect(page.getByText(HINT_TEXT)).toBeHidden();
  });
});

for (const [label, userAgent] of [
  ["desktop Chrome", DESKTOP_CHROME],
  ["Android Chrome", ANDROID_CHROME],
  ["Chrome on iPhone", IPHONE_CHROME],
  ["the Android app", ANDROID_APP],
] as const) {
  test.describe(`US22.5 no install hint on ${label}`, () => {
    test.use({ userAgent });
    test("not on the search page nor on the car wash page", async ({ page }) => {
      await page.goto("/");
      await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
      await expect(page.getByText(HINT_TEXT)).toHaveCount(0);
      await page.goto(PUBLIC_PATH);
      await expect(page.getByRole("heading", { name: "Escolha o serviço" })).toBeVisible();
      await expect(page.getByText(HINT_TEXT)).toHaveCount(0);
    });
  });
}

test.describe("US21.3/5/8 app bridge on the site", () => {
  test.use({ userAgent: ANDROID_APP });

  test("confirmation sends booking-created and registers the device; /reserva sends booking-viewed", async ({ page, context }) => {
    await simulateApp(context, CUSTOMER_TOKEN);
    const time = test.info().retry === 0 ? "15:00" : "15:40";
    const day = pwaDay(0);
    await goToDetails(page, day, time);
    await fillCustomer(page, "Cliente App E2E", "11966665555");

    const subscription = page.waitForRequest((request) => isPushCall(request, "POST"));
    const subscriptionResponse = page.waitForResponse((response) => isPushCall(response.request(), "POST"));
    await page.getByRole("button", { name: "Reservar" }).click();
    await expect(page.getByRole("heading", { name: PENDING_SUMMARY_HEADING })).toBeVisible();

    const body = (await subscription).postDataJSON() as { pushToken: string; platform: string; bookingToken: string };
    expect(body).toMatchObject({ pushToken: CUSTOMER_TOKEN, platform: "android" });
    expect(body.bookingToken).toMatch(/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/);
    expect((await subscriptionResponse).status()).toBe(204);
    expect(await pushSubscriptionCount(CUSTOMER_TOKEN)).toBeGreaterThanOrEqual(1);

    const created = (await appMessages(page)).filter((message) => message.type === "booking-created");
    expect(created).toEqual([
      {
        type: "booking-created",
        bookingToken: body.bookingToken,
        carWashName: CAR_WASH_NAME,
        startsAt: localIso(day, time),
        timezone: TIME_ZONE,
      },
    ]);

    const viewedPost = page.waitForResponse((response) => isPushCall(response.request(), "POST"));
    await page.getByRole("link", { name: "Ver minha reserva" }).click();
    await expect(page).toHaveURL(new RegExp(`/reserva/${body.bookingToken.replace(".", "\\.")}$`));
    expect((await viewedPost).status()).toBe(204);
    await expect.poll(async () => (await appMessages(page)).find((message) => message.type === "booking-viewed")).toMatchObject({
      type: "booking-viewed",
      bookingToken: body.bookingToken,
      carWashName: CAR_WASH_NAME,
      startsAt: localIso(day, time),
      timezone: TIME_ZONE,
      status: "PENDING",
    });
    // Idempotent: still one subscription for this device on this booking.
    expect(await pushSubscriptionCount(CUSTOMER_TOKEN)).toBe(1);
  });

  test("a token that arrives later (reservajato:push-token) is registered then", async ({ page, context, request }) => {
    await simulateApp(context, null);
    const booking = await bookThroughApi(request, { date: pwaDay(1), time: test.info().retry === 0 ? "15:00" : "15:40", name: "Cliente Token Tardio", whatsapp: "11966664444" });
    const posts: string[] = [];
    page.on("request", (req) => {
      if (isPushCall(req, "POST")) posts.push(req.postData() ?? "");
    });
    await page.goto(`/reserva/${booking.manageToken}`);
    await expect.poll(async () => (await appMessages(page)).some((message) => message.type === "booking-viewed")).toBe(true);
    expect(posts).toEqual([]);

    const late = "ExponentPushToken[e2eLateDevice01]";
    const response = page.waitForResponse((res) => isPushCall(res.request(), "POST"));
    await page.evaluate((pushToken) => window.dispatchEvent(new CustomEvent("reservajato:push-token", { detail: { pushToken } })), late);
    expect((await response).status()).toBe(204);
    expect(JSON.parse(posts[0])).toEqual({ pushToken: late, platform: "android", bookingToken: booking.manageToken });
  });

  test("outside the app nothing is posted to a WebView and no device is registered", async ({ page, request }) => {
    const booking = await bookThroughApi(request, { date: pwaDay(2), time: test.info().retry === 0 ? "15:00" : "15:40", name: "Cliente Navegador", whatsapp: "11966663333" });
    await page.addInitScript(() => {
      const messages: string[] = [];
      (window as unknown as { __appMessages: string[] }).__appMessages = messages;
      (window as unknown as { ReactNativeWebView: unknown }).ReactNativeWebView = { postMessage: (m: string) => messages.push(m) };
    });
    let pushCalls = 0;
    page.on("request", (req) => {
      if (req.url().includes("/api/push/")) pushCalls++;
    });
    await page.goto(`/reserva/${booking.manageToken}`);
    await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
    await page.waitForLoadState("networkidle");
    expect(await appMessages(page)).toEqual([]);
    expect(pushCalls).toBe(0);
  });

  test("owner: dashboard sends owner-signed-in and registers the device; logout sends owner-signed-out and the session cascade removes the device", async ({ page, context }) => {
    await simulateApp(context, OWNER_TOKEN);
    const registered = page.waitForResponse((response) => isPushCall(response.request(), "POST"));
    await loginAsOwner(page);
    const post = await registered;
    expect(post.status()).toBe(204);
    expect(post.request().postDataJSON()).toEqual({ pushToken: OWNER_TOKEN, platform: "android" });
    await expect.poll(async () => (await appMessages(page)).some((message) => message.type === "owner-signed-in")).toBe(true);
    expect(await pushSubscriptionCount(OWNER_TOKEN)).toBe(1);

    const deletes: string[] = [];
    page.on("request", (req) => {
      if (isPushCall(req, "DELETE")) deletes.push(req.postData() ?? "");
    });
    await page.evaluate(() => {
      // Keep the messages across the client-side navigation to /entrar.
      (window as unknown as { __keep: string[] }).__keep = (window as unknown as { __appMessages: string[] }).__appMessages;
    });
    await page.getByRole("button", { name: "Sair" }).click();
    await expect(page).toHaveURL(/\/entrar$/);
    const kept = await page.evaluate(() => (window as unknown as { __keep?: string[]; __appMessages: string[] }).__keep ?? (window as unknown as { __appMessages: string[] }).__appMessages);
    expect(kept.map((message) => JSON.parse(message).type)).toContain("owner-signed-out");
    // US21.15: no DELETE from the site; the subscription is gone because it is tied to the deleted session.
    expect(deletes).toEqual([]);
    await expect.poll(() => pushSubscriptionCount(OWNER_TOKEN)).toBe(0);
  });
});
