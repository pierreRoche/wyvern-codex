import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { closeSettings, launchApp, makeTempDir, openSettings, removeTempDirs } from "./harness";

test.afterEach(removeTempDirs);

const DATA = join(import.meta.dirname, "..", "..", "..", "data");

async function launch(userDir: string, lang: string) {
  const app = await launchApp({ dataDir: DATA, userDir, lang });
  await expect(app.page.locator(".home")).toBeVisible();
  return app;
}

test("Windows en anglais : appli en anglais, recherche d'un nom français", async () => {
  const app = await launch(makeTempDir("mhapp-user-"), "en-US");
  const { page } = app;
  try {
    await expect(page.getByTestId("sidebar-monster")).toContainText("Monsters");
    await openSettings(page);
    await expect(page.getByTestId("lang-en")).toHaveAttribute("aria-pressed", "true");
    await closeSettings(page);
    expect(await page.evaluate(() => document.documentElement.lang)).toBe("en");
    await page.keyboard.press("Control+K");
    await page.getByTestId("search-input").fill("grand jaggi");
    await expect(page.getByTestId("search-result").first()).toContainText("Great Jaggi");
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("entity-name")).toHaveText("Great Jaggi");
  } finally {
    await app.close();
  }
});

test("le choix FR / EN change l'appli tout de suite et est retenu", async () => {
  const userDir = makeTempDir("mhapp-user-");
  let app = await launch(userDir, "en-US");
  try {
    const { page } = app;
    await expect(page.locator(".home")).toContainText("Pick a category");
    await page.keyboard.press("Control+K");
    await page.getByTestId("search-input").fill("great jaggi");
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("entity-name")).toHaveText("Great Jaggi");
    await openSettings(page);
    await page.getByTestId("lang-fr").click();
    await closeSettings(page);
    await expect(page.getByTestId("sidebar-monster")).toContainText("Monstres");
    await expect(page.getByTestId("entity-name")).toHaveText("Grand Jaggi");
    expect(await page.evaluate(() => document.documentElement.lang)).toBe("fr");
  } finally {
    await app.close();
  }
  app = await launch(userDir, "en-US"); // Windows toujours en anglais : le choix enregistré l'emporte
  try {
    await expect(app.page.getByTestId("sidebar-monster")).toContainText("Monstres");
  } finally {
    await app.close();
  }
});
