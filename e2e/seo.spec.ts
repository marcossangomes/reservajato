/** SEO P0/P1 verification on the production build: robots.txt, sitemap.xml, noindex, and JSON-LD. */
import { expect, type Page, test } from "@playwright/test";
import { loginAsOwner } from "./support/flows";
import { NOT_READY_SLUG, SLUG } from "./support/scenario";

type JsonLdNode = Record<string, unknown>;

async function readJsonLdNodes(page: Page): Promise<JsonLdNode[]> {
  const rawScripts = await page
    .locator('script[type="application/ld+json"]')
    .allTextContents();
  expect(rawScripts.length).toBeGreaterThan(0);

  const nodes: JsonLdNode[] = [];
  for (const raw of rawScripts) {
    const parsed: unknown = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      for (const item of parsed) {
        if (item && typeof item === "object") {
          nodes.push(item as JsonLdNode);
        }
      }
    } else if (parsed && typeof parsed === "object") {
      const record = parsed as JsonLdNode;
      if (Array.isArray(record["@graph"])) {
        for (const item of record["@graph"]) {
          if (item && typeof item === "object") {
            nodes.push(item as JsonLdNode);
          }
        }
      } else {
        nodes.push(record);
      }
    }
  }
  return nodes;
}

function hasSchemaType(node: JsonLdNode, expectedType: string): boolean {
  const type = node["@type"];
  if (typeof type === "string") {
    return type === expectedType;
  }
  if (Array.isArray(type)) {
    return type.includes(expectedType);
  }
  return false;
}

test.describe("SEO P0 and P1 checks", () => {
  test("serves /robots.txt with disallow rules for private routes and a sitemap directive", async ({
    request,
  }) => {
    const response = await request.get("/robots.txt");
    expect(response.status()).toBe(200);

    const body = await response.text();
    expect(body).toContain("Disallow: /dashboard");
    expect(body).toContain("Disallow: /reserva/");
    expect(body).toContain("Disallow: /api/");
    expect(body).toContain("Disallow: /entrar");
    expect(body).toContain("Disallow: /cadastro");
    expect(body).toMatch(/^Sitemap:\s+https?:\/\/.+\/sitemap\.xml$/m);
  });

  test("serves /sitemap.xml with public routes and ready car washes, excluding incomplete ones", async ({
    request,
  }) => {
    const response = await request.get("/sitemap.xml");
    expect(response.status()).toBe(200);

    const xml = await response.text();
    const locs = Array.from(xml.matchAll(/<loc>([^<]+)<\/loc>/g), (match) => match[1]);
    const pathnames = locs.map((loc) => new URL(loc).pathname);

    expect(pathnames).toContain("/");
    expect(pathnames).toContain("/para-lava-jatos");
    expect(pathnames).toContain(`/l/${SLUG}`);
    expect(pathnames).not.toContain(`/l/${NOT_READY_SLUG}`);
  });

  test("sets noindex robots meta on auth pages, owner dashboard, and filtered home URLs", async ({
    page,
  }) => {
    for (const path of ["/entrar", "/cadastro", "/?q=teste"]) {
      await page.goto(path);
      const robotsContent = await page
        .locator('meta[name="robots"]')
        .first()
        .getAttribute("content");
      expect(robotsContent, `Expected noindex meta on ${path}`).toMatch(/noindex/i);
    }

    await page.goto("/");
    const homeRobotsCount = await page.locator('meta[name="robots"]').count();
    if (homeRobotsCount > 0) {
      const homeRobotsContent = await page
        .locator('meta[name="robots"]')
        .first()
        .getAttribute("content");
      expect(homeRobotsContent ?? "").not.toMatch(/noindex/i);
    }

    await loginAsOwner(page);
    await expect(page).toHaveURL(/\/dashboard/);
    const dashboardRobots = await page
      .locator('meta[name="robots"]')
      .first()
      .getAttribute("content");
    expect(dashboardRobots).toMatch(/noindex/i);
  });

  test("renders valid JSON-LD structured data on /, /para-lava-jatos, and /l/<slug>", async ({
    page,
  }) => {
    await page.goto("/");
    const homeNodes = await readJsonLdNodes(page);
    expect(homeNodes.some((node) => hasSchemaType(node, "WebSite"))).toBe(true);
    expect(homeNodes.some((node) => hasSchemaType(node, "FAQPage"))).toBe(true);

    await page.goto("/para-lava-jatos");
    const partnerNodes = await readJsonLdNodes(page);
    expect(partnerNodes.some((node) => hasSchemaType(node, "FAQPage"))).toBe(true);

    await page.goto(`/l/${SLUG}`);
    const carWashNodes = await readJsonLdNodes(page);
    const autoWashNode = carWashNodes.find((node) => hasSchemaType(node, "AutoWash"));
    expect(autoWashNode).toBeDefined();
    expect("aggregateRating" in (autoWashNode ?? {})).toBe(false);
  });
});
