import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { launchApp, makeTempDir, removeTempDirs } from "./harness";

test.afterEach(removeTempDirs);
const DATA = join(import.meta.dirname, "..", "..", "..", "data");

async function launch(userDir = makeTempDir("mhapp-user-")) {
  const app = await launchApp({ dataDir: DATA, userDir });
  await expect(app.page.locator(".home")).toBeVisible();
  return app;
}

async function addGoal(page: Page) {
  await page.keyboard.press("Control+K");
  await page.getByTestId("search-input").fill("galvanisecte");
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("entity-name")).toHaveText("Galvanisecte");
  await page.getByTestId("weapon-progress-goal").click();
  await expect(page.getByTestId("weapon-progress-goal")).toHaveAttribute("aria-pressed", "true");
}

test("farm : objectif → matériaux et plan ; stock saisi et arrondi ; mémorisé au redémarrage", async () => {
  const userDir = makeTempDir("mhapp-user-");
  let app = await launch(userDir);
  let itemId = "";
  let expected = "";
  try {
    await addGoal(app.page);
    await app.page.getByTestId("sidebar-farm").click();
    await expect(app.page.getByTestId("farm-page")).toBeVisible();
    await expect(app.page.getByTestId("farm-goal-count")).toContainText("1 objectif");
    await expect(app.page.getByTestId("farm-step").first()).toBeVisible();
    const line = app.page.getByTestId("farm-line").first();
    itemId = (await line.getAttribute("data-id"))!;
    const need = Number(await line.getAttribute("data-need"));
    expected = String(Math.min(3, need));
    const qty = line.getByTestId("farm-qty");
    await qty.fill("2,6");
    await qty.press("Enter");
    await expect(app.page.locator(`[data-testid="farm-line"][data-id="${itemId}"] [data-testid="farm-qty"]`)).toHaveValue(expected);
    await app.page.getByTestId("farm-qty").first().fill("abc");
    await app.page.getByTestId("farm-qty").first().press("Enter");
    await expect(app.page.getByTestId("farm-qty").first()).toHaveAttribute("aria-invalid", "true");
  } finally {
    await app.close();
  }
  app = await launch(userDir);
  try {
    await app.page.getByTestId("sidebar-farm").click();
    await expect(app.page.locator(`[data-testid="farm-line"][data-id="${itemId}"] [data-testid="farm-qty"]`)).toHaveValue(expected);
  } finally {
    await app.close();
  }
});

test("farm : sans objectif ; accès depuis la liste de courses ; filtre 1 seul monstre", async () => {
  const app = await launch();
  try {
    await app.page.getByTestId("sidebar-farm").click();
    await expect(app.page.getByTestId("farm-empty")).toBeVisible();
    await addGoal(app.page);
    await app.page.getByTestId("sidebar-collection").click();
    await expect(app.page.getByTestId("collection-total")).toBeVisible();
    await app.page.getByTestId("open-shopping").click();
    await app.page.getByTestId("open-farm").click();
    await expect(app.page.getByTestId("farm-plan")).toBeVisible();
    await app.page.getByTestId("filter-single-monster").click();
    await expect(app.page.getByTestId("filter-single-monster")).toHaveAttribute("aria-pressed", "true");
    await expect(app.page.getByTestId("farm-total")).toBeVisible();
  } finally {
    await app.close();
  }
});
