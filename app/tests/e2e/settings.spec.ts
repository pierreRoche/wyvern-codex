import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { closeSettings, launchApp, makeTempDir, openSettings, removeTempDirs } from "./harness";

test.afterEach(removeTempDirs);

async function launch() {
  const app = await launchApp({ dataDir: join(import.meta.dirname, "..", "..", "..", "data"), userDir: makeTempDir("mhapp-user-") });
  await expect(app.page.locator(".home")).toBeVisible();
  return app;
}

test("⚙ ouvre le panneau avec ses sections, ✕ le ferme", async () => {
  const app = await launch();
  try {
    const { page } = app;
    await openSettings(page);
    for (const id of ["general", "display", "calculations", "data", "about"]) {
      await expect(page.getByTestId(`settings-${id}`)).toHaveCount(1);
    }
    await closeSettings(page);
  } finally {
    await app.close();
  }
});

test("lang-en dans le panneau passe l'appli en anglais", async () => {
  const app = await launch();
  try {
    const { page } = app;
    await openSettings(page);
    await page.getByTestId("lang-en").click();
    await expect(page.getByTestId("sidebar-monster")).toContainText("Monsters");
  } finally {
    await app.close();
  }
});

test("toggle-hidden est dans le panneau et plus dans l'en-tête", async () => {
  const app = await launch();
  try {
    const { page } = app;
    await expect(page.locator("header").getByTestId("toggle-hidden")).toHaveCount(0);
    await expect(page.locator("header").getByTestId("toggle-on-top")).toHaveCount(0);
    await expect(page.locator("header").getByTestId("game-selector")).toHaveCount(0);
    await openSettings(page);
    await page.getByTestId("toggle-hidden").check();
    await expect(page.getByTestId("toggle-hidden")).toBeChecked();
  } finally {
    await app.close();
  }
});

test("Échap et clic sur le fond ferment le panneau", async () => {
  const app = await launch();
  try {
    const { page } = app;
    await openSettings(page);
    await page.getByTestId("settings-general").click();
    await expect(page.getByTestId("settings-panel")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("settings-panel")).toHaveCount(0);
    await openSettings(page);
    await page.mouse.click(5, 300);
    await expect(page.getByTestId("settings-panel")).toHaveCount(0);
  } finally {
    await app.close();
  }
});

test("le lien « hypothèses » d'une fiche objet ouvre la section Calculs", async () => {
  const app = await launch();
  try {
    const { page } = app;
    await page.keyboard.press("Control+K");
    await page.getByTestId("search-input").fill("rubis rathalos");
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("entity-name")).toHaveText("Rubis Rathalos");
    await page.getByTestId("open-assumptions").click();
    await expect(page.getByTestId("settings-panel")).toBeVisible();
    await expect(page.getByTestId("settings-calculations")).toBeVisible();
    await expect(page.getByTestId("assumption-captures")).toBeVisible();
  } finally {
    await app.close();
  }
});

test("À propos affiche la version", async () => {
  const app = await launch();
  try {
    const { page } = app;
    await page.getByTestId("open-about").click();
    await expect(page.getByTestId("settings-about")).toBeVisible();
    await expect(page.getByTestId("about-version")).toHaveText(/\d+\.\d+/);
    await expect(page.getByTestId("about-contact")).toContainText("studio.roche.officiel@gmail.com");
    await expect(page.getByTestId("about-source")).toContainText("github.com/pierreRoche/wyvern-codex");
  } finally {
    await app.close();
  }
});

test("la section Données montre exporter, importer et réinitialiser", async () => {
  const app = await launch();
  try {
    const { page } = app;
    await openSettings(page);
    const data = page.getByTestId("settings-data");
    for (const id of ["data-export", "data-import", "data-reset"]) {
      await expect(data.getByTestId(id)).toBeVisible();
    }
  } finally {
    await app.close();
  }
});

test("Ctrl+K et Alt+flèches sont sans effet tant que le panneau est ouvert", async () => {
  const app = await launch();
  try {
    const { page } = app;
    await page.getByTestId("sidebar-monster").click();
    await expect(page.getByTestId("nav-back")).toBeEnabled();
    await openSettings(page);
    await page.keyboard.press("Control+K");
    await expect(page.getByTestId("search-input")).toHaveCount(0);
    await page.keyboard.press("Alt+ArrowLeft");
    await expect(page.getByTestId("settings-panel")).toBeVisible();
    await expect(page.locator(".home")).toHaveCount(0);
    await closeSettings(page);
    await expect(page.locator(".home")).toHaveCount(0);
    await page.keyboard.press("Alt+ArrowLeft");
    await expect(page.locator(".home")).toBeVisible();
  } finally {
    await app.close();
  }
});
