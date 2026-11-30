/** US18: unclaimed profile page and the start of the activation flow (/ativar) on a 360px phone. */
import { expect, test } from "@playwright/test";

const UNCLAIMED_SLUG = "e2e-unclaimed-bh";
const UNCLAIMED_NAME = "Lava Jato Sem Dono E2E";
const UNCLAIMED_CNPJ = "12345678000195";
const OFFICIAL_PHONE = "31987654325";
const OFFICIAL_EMAIL = "joao@dominio.com";
// R12-5: the import generates slugs of up to 60 characters; this one has 55.
const LONG_SLUG = "lava-jato-e-estetica-automotiva-do-joao-savassi-bh-e2e";
const LONG_CNPJ = "98765432000110";

// Seeded here (not in the global setup) and removed afterwards, so the directory specs keep their data.
test.beforeAll(async () => {
  const { db } = await import("../tests/api/helpers/testDatabase");
  await db.carWashClaim.deleteMany({ where: { carWash: { slug: { in: [UNCLAIMED_SLUG, LONG_SLUG] } } } });
  await db.carWash.deleteMany({ where: { slug: { in: [UNCLAIMED_SLUG, LONG_SLUG] } } });
  await db.carWash.create({
    data: {
      slug: LONG_SLUG,
      name: "Lava Jato Slug Longo E2E",
      ownerWhatsapp: "",
      addressLine: "Rua dos Testes, 200",
      neighborhood: "Savassi",
      city: "Belo Horizonte",
      state: "MG",
      status: "UNCLAIMED",
      source: "receita",
      sourceId: LONG_CNPJ,
      cnpj: LONG_CNPJ,
      officialPhone: OFFICIAL_PHONE,
      importedAt: new Date(),
    },
  });
  await db.carWash.create({
    data: {
      slug: UNCLAIMED_SLUG,
      name: UNCLAIMED_NAME,
      ownerWhatsapp: "",
      addressLine: "Rua dos Testes, 100",
      neighborhood: "Savassi",
      city: "Belo Horizonte",
      state: "MG",
      status: "UNCLAIMED",
      source: "receita",
      sourceId: UNCLAIMED_CNPJ,
      cnpj: UNCLAIMED_CNPJ,
      officialPhone: OFFICIAL_PHONE,
      officialEmail: OFFICIAL_EMAIL,
      importedAt: new Date(),
    },
  });
});

test.afterAll(async () => {
  const { db } = await import("../tests/api/helpers/testDatabase");
  await db.carWashClaim.deleteMany({ where: { carWash: { slug: { in: [UNCLAIMED_SLUG, LONG_SLUG] } } } });
  await db.carWash.deleteMany({ where: { slug: { in: [UNCLAIMED_SLUG, LONG_SLUG] } } });
  await db.rateLimitHit.deleteMany({ where: { bucket: { startsWith: "claim-" } } });
});

test.describe("US18 unclaimed profile and activation", () => {
  test("shows the badge, no booking flow and no contact, and counts interest", async ({ page }) => {
    const response = await page.goto(`/l/${UNCLAIMED_SLUG}`);
    expect(response?.status()).toBe(200);

    await expect(page.getByRole("heading", { level: 1 })).toHaveText(UNCLAIMED_NAME);
    await expect(page.getByText("Este lava-jato ainda não aceita reservas online")).toBeVisible();
    await expect(page.getByRole("link", { name: "Ver no mapa" })).toBeVisible();
    await expect(page.getByText("É o dono? Ative grátis este perfil")).toBeVisible();
    await expect(page.getByRole("link", { name: "Remover meu negócio" })).toBeVisible();

    // Kept out of Google.
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);

    // No booking flow and no official contact on the page.
    const html = await page.content();
    expect(html).not.toContain(OFFICIAL_PHONE);
    expect(html).not.toContain(OFFICIAL_EMAIL);
    expect(html).not.toContain(UNCLAIMED_CNPJ);
    await expect(page.locator('a[href^="https://wa.me/"]')).toHaveCount(0);
    await expect(page.getByRole("button", { name: /Ver horários|Escolher horário/i })).toHaveCount(0);

    const wantToBook = page.getByRole("button", { name: "Quero reservar aqui" });
    await expect(wantToBook).toBeVisible();
    await wantToBook.click();
    await expect(page.getByText("Avisaremos o lava-jato que você quer reservar")).toBeVisible();
    await expect(wantToBook).toBeDisabled();

    // No horizontal scroll at 360px.
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });

  test("/ativar rejects a wrong CNPJ and advances to the code step with the masked official phone", async ({ page }) => {
    await page.goto(`/l/${UNCLAIMED_SLUG}`);
    await page.getByRole("link", { name: "Ativar meu perfil" }).click();
    await expect(page).toHaveURL(new RegExp(`/ativar/${UNCLAIMED_SLUG}$`));
    await expect(page.getByText("Passo 1 de", { exact: false })).toBeVisible();

    const cnpj = page.getByLabel("CNPJ do lava-jato");
    await expect(cnpj).toHaveAttribute("inputmode", "numeric");
    await cnpj.fill("98.765.432/0001-10");
    await page.getByRole("button", { name: "Continuar" }).click();
    await expect(page.getByText("Esse CNPJ não é o deste lava-jato", { exact: false })).toBeVisible();
    expect(await page.content()).not.toContain("****");

    await cnpj.fill("12.345.678/0001-95");
    await page.getByRole("button", { name: "Continuar" }).click();
    await expect(page.getByText("Enviamos um código para (31) 9****-**25")).toBeVisible();
    await expect(page.getByText("Passo 2 de", { exact: false })).toBeVisible();
    const code = page.getByLabel("Código de 6 dígitos");
    await expect(code).toBeVisible();
    await expect(code).toHaveAttribute("inputmode", "numeric");
    // R12-12: a new code can only be asked for after the 15-minute validity, with an M:SS countdown.
    const resend = page.getByRole("button", { name: /Pedir outro código em 1[45]:\d{2}/ });
    await expect(resend).toBeVisible();
    await expect(resend).toBeDisabled();

    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });

  test("R12-5: a 41-60 character imported slug opens /l/<slug> and a slug over 80 is a 404", async ({ page }) => {
    expect(LONG_SLUG.length).toBeGreaterThan(40);
    expect(LONG_SLUG.length).toBeLessThanOrEqual(60);
    const response = await page.goto(`/l/${LONG_SLUG}`);
    expect(response?.status()).toBe(200);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Lava Jato Slug Longo E2E");

    const tooLong = await page.request.get(`/l/${"a".repeat(81)}`);
    expect(tooLong.status()).toBe(404);
  });
});
