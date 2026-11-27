/** Basic mobile accessibility at 360px: no horizontal scroll, touch targets of at least 44px (P10, US04.6). */
import { expect, test } from "@playwright/test";
import {
  chooseDay,
  chooseService,
  chooseSlot,
  expectNoHorizontalOverflow,
  expectTouchTargets,
  loginAsOwner,
  openPublicPage,
} from "./support/flows";
import { scenarioDays } from "./support/scenario";

const days = scenarioDays();

test.describe("P10 / US04.6 mobile layout at 360px", () => {
  test("public booking steps fit the screen and have large touch targets", async ({ page }) => {
    await openPublicPage(page);
    await expectNoHorizontalOverflow(page, "service step");
    await expectTouchTargets(page, "service step");

    await chooseService(page);
    await expectNoHorizontalOverflow(page, "day step");
    await expectTouchTargets(page, "day step");

    await chooseDay(page, days.customer);
    await expectNoHorizontalOverflow(page, "slot step");
    await expectTouchTargets(page, "slot step");

    await chooseSlot(page, "16:00");
    await expectNoHorizontalOverflow(page, "details step");
    await expectTouchTargets(page, "details step");

    // US04.6: the submit button is visible (sticky), not hidden behind another component.
    const submit = page.getByRole("button", { name: "Reservar" });
    await expect(submit).toBeInViewport();
  });

  test("login, agenda and settings fit the screen and have large touch targets", async ({ page }) => {
    await page.goto("/entrar");
    await expectNoHorizontalOverflow(page, "login");
    await expectTouchTargets(page, "login");

    await loginAsOwner(page);
    await expectNoHorizontalOverflow(page, "agenda");
    await expectTouchTargets(page, "agenda");

    await page.getByRole("navigation", { name: "Menu" }).getByRole("link", { name: "Configurações" }).click();
    await expect(page.getByRole("heading", { name: "Configurações", level: 1 })).toBeVisible();
    for (const tab of ["Serviços", "Boxes", "Horários", "Bloqueios"]) {
      await page.getByRole("tab", { name: tab }).click();
      await expect(page.getByRole("tab", { name: tab })).toHaveAttribute("aria-selected", "true");
      await expect(page.getByRole("tabpanel")).not.toContainText("Carregando...");
      await expectNoHorizontalOverflow(page, `settings / ${tab}`);
      await expectTouchTargets(page, `settings / ${tab}`);
    }
  });
});
