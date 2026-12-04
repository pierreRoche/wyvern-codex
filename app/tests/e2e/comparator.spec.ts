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

async function setup(page: Page) {
  await page.getByTestId("sidebar-comparator").click();
  await expect(page.getByTestId("comparator-page")).toBeVisible();
  await page.getByTestId("comparator-monster").fill("Tetsucabra féroce");
  await page.getByTestId("config-weapon").first().fill("Casca Daora · Volto-hache");
  await expect(page.getByTestId("results-table")).toBeVisible();
}

test("comparateur : monstre, deux armes, meilleure case, détail", async () => {
  const app = await launch();
  try {
    await setup(app.page);
    await app.page.getByTestId("config-duplicate").first().click();
    await expect(app.page.getByTestId("config-column")).toHaveCount(2);
    await app.page.getByTestId("config-weapon").nth(1).fill("Galvanisecte · Volto-hache");
    await expect(app.page.getByTestId("result-best").first()).toBeVisible();
    await app.page.getByTestId("result-best").first().click();
    await expect(app.page.getByTestId("result-detail")).toBeVisible();
  } finally {
    await app.close();
  }
});

test("comparateur : configuration nommée et mémorisation après redémarrage", async () => {
  const userDir = makeTempDir("mhapp-user-");
  let app = await launch(userDir);
  try {
    await setup(app.page);
    await app.page.getByTestId("config-save").first().click();
    await app.page.getByTestId("config-save-name").fill("VH glace anti-Tetsu");
    await app.page.getByTestId("config-save-confirm").click();
    await expect(app.page.getByTestId("config-load").first().locator("option", { hasText: "VH glace anti-Tetsu" })).toHaveCount(1);
  } finally {
    await app.close();
  }
  app = await launch(userDir);
  try {
    await app.page.getByTestId("sidebar-comparator").click();
    await expect(app.page.getByTestId("comparator-monster")).toHaveValue("Tetsucabra féroce");
    await expect(app.page.getByTestId("config-weapon").first()).toHaveValue("Casca Daora · Volto-hache");
    await expect(app.page.getByTestId("results-table")).toBeVisible();
    await app.page.getByTestId("config-add").click();
    await app.page.getByTestId("config-load").nth(1).selectOption("VH glace anti-Tetsu");
    await expect(app.page.getByTestId("config-name").nth(1)).toHaveValue("VH glace anti-Tetsu");
  } finally {
    await app.close();
  }
});

test("fiche monstre → « Comparer sur ce monstre »", async () => {
  const app = await launch();
  try {
    await app.page.keyboard.press("Control+K");
    await app.page.getByTestId("search-input").fill("tetsucabra feroce");
    await app.page.keyboard.press("Enter");
    await expect(app.page.getByTestId("entity-name")).toHaveText("Tetsucabra féroce");
    await app.page.getByTestId("compare-monster").click();
    await expect(app.page.getByTestId("comparator-monster")).toHaveValue("Tetsucabra féroce");
  } finally {
    await app.close();
  }
});

test("comparateur : vider le champ arme retire l'arme de la configuration", async () => {
  const app = await launch();
  try {
    await setup(app.page);
    const weapon = app.page.getByTestId("config-weapon").first();
    await weapon.fill("");
    await expect(weapon).toHaveValue("");
    await expect(app.page.getByTestId("results-table")).toHaveCount(0);
    await expect(app.page.getByText("Choisir un monstre et au moins une arme")).toBeVisible();
    await expect(app.page.getByTestId("config-sharpness-0")).toHaveCount(0);
  } finally {
    await app.close();
  }
});

test("comparateur : morpho-hache sans option de fiole, indication affichée", async () => {
  const app = await launch();
  try {
    await app.page.getByTestId("sidebar-comparator").click();
    await app.page.getByTestId("config-weapon").first().fill("Hache en os · Morpho-hache");
    await expect(app.page.getByTestId("config-hint")).toBeVisible();
    await app.page.getByTestId("config-option").selectOption({ index: 1 });
    await expect(app.page.getByTestId("config-hint")).toHaveCount(0);
  } finally {
    await app.close();
  }
});

test("comparateur : sections talents, objets et repas repliées, cases en colonnes", async () => {
  const app = await launch();
  try {
    await setup(app.page);
    const sections = app.page.getByTestId("config-column").first().locator("details");
    const n = await sections.count();
    expect(n).toBeGreaterThanOrEqual(3);
    for (let i = 0; i < n; i++) await expect(sections.nth(i)).not.toHaveAttribute("open", /.*/);
    await sections.first().locator("summary").click();
    const boxes = sections.first().locator(".multi-col");
    await expect(boxes).toHaveCount(1);
    expect(await boxes.evaluate((el) => getComputedStyle(el).columnWidth)).not.toBe("auto");
  } finally {
    await app.close();
  }
});
