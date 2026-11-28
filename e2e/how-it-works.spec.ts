/** Interactive operation walkthrough (/como-funciona) on a 360px phone. */
import { expect, test } from "@playwright/test";

test.describe("How it works walkthrough (/como-funciona)", () => {
  test("loads with 200, navigates all 5 steps, switches role filters, and toggles playback without console errors", async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];

    page.on("console", (msg) => {
      if (msg.type() === "error") {
        consoleErrors.push(msg.text());
      }
    });
    page.on("pageerror", (error) => {
      pageErrors.push(error.message);
    });

    const response = await page.goto("/como-funciona");
    expect(response?.status()).toBe(200);

    await expect(page.getByRole("heading", { level: 1 })).toContainText(
      "Como funciona a operação do Reservajato passo a passo",
    );

    const tablist = page.getByRole("tablist", { name: "Etapas da operação" });
    const tabs = tablist.getByRole("tab");
    await expect(tabs).toHaveCount(5);
    await expect(tabs.nth(0)).toHaveAttribute("aria-selected", "true");

    // Click through steps 2 to 5 and verify tab selection and tabpanel update.
    for (let index = 1; index < 5; index += 1) {
      await tabs.nth(index).click();
      await expect(tabs.nth(index)).toHaveAttribute("aria-selected", "true");
      await expect(page.getByRole("tabpanel")).toHaveAttribute(
        "aria-labelledby",
        `walkthrough-tab-${index + 1}`,
      );
    }

    // Return to step 1.
    await tabs.nth(0).click();
    await expect(tabs.nth(0)).toHaveAttribute("aria-selected", "true");

    // Toggle role filters.
    for (const roleLabel of ["Motorista", "Lava-jato", "Bastidores", "Todos os papéis"]) {
      const roleButton = page.getByRole("button", { name: roleLabel, exact: true });
      await roleButton.click();
      await expect(roleButton).toHaveAttribute("aria-pressed", "true");
    }

    // Pause and resume playback.
    const playButton = page.getByRole("button", { name: "Reproduzir passo a passo" });
    await playButton.click();
    const pauseButton = page.getByRole("button", { name: "Pausar" });
    await expect(pauseButton).toHaveAttribute("aria-pressed", "true");

    await pauseButton.click();
    await expect(page.getByRole("button", { name: "Reproduzir passo a passo" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
