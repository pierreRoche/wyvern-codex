import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { launchApp } from "./harness";

async function openRathalos(page: Page) {
  await page.keyboard.press("Control+K");
  await page.getByTestId("search-input").fill("rathalos");
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("entity-name")).toHaveText("Rathalos");
}

async function launch(userDir = mkdtempSync(join(tmpdir(), "mhapp-user-"))) {
  const app = await launchApp({ dataDir: join(import.meta.dirname, "..", "..", "..", "data"), userDir });
  // L'écran d'accueil n'apparaît qu'une fois les bases ouvertes et les écouteurs clavier posés.
  await expect(app.page.locator(".home")).toBeVisible();
  return app;
}

test("Ctrl+K → rathalos → Entrée ouvre la fiche Rathalos", async () => {
  const app = await launch();
  try {
    await expect(app.page.getByTestId("sidebar-monster")).toBeVisible();
    await openRathalos(app.page);
  } finally {
    await app.close();
  }
});

test("matériau → fiche objet → Alt+← revient au monstre", async () => {
  const app = await launch();
  try {
    await openRathalos(app.page);
    await app.page.getByTestId("section-Drops").getByTestId("entity-link").first().click();
    await expect(app.page.getByTestId("entity-name")).not.toHaveText("Rathalos");
    await app.page.keyboard.press("Alt+ArrowLeft");
    await expect(app.page.getByTestId("entity-name")).toHaveText("Rathalos");
  } finally {
    await app.close();
  }
});

test("Échap ferme la palette", async () => {
  const app = await launch();
  try {
    await app.page.keyboard.press("Control+K");
    await expect(app.page.getByTestId("search-input")).toBeVisible();
    await app.page.keyboard.press("Escape");
    await expect(app.page.getByTestId("search-input")).toHaveCount(0);
  } finally {
    await app.close();
  }
});

test("contenu masqué : la liste des armes change et le choix persiste", async () => {
  const userDir = mkdtempSync(join(tmpdir(), "mhapp-user-"));
  let app = await launch(userDir);
  let before = 0;
  try {
    await app.page.getByTestId("sidebar-weapon").click();
    await expect(app.page.getByTestId("list-item").first()).toBeVisible();
    before = await app.page.getByTestId("list-item").count();
    await app.page.getByTestId("toggle-hidden").check();
    await expect.poll(() => app.page.getByTestId("list-item").count()).toBeGreaterThan(before);
  } finally {
    await app.close();
  }
  app = await launch(userDir);
  try {
    await expect(app.page.getByTestId("toggle-hidden")).toBeChecked();
    await app.page.getByTestId("sidebar-weapon").click();
    await expect.poll(() => app.page.getByTestId("list-item").count()).toBeGreaterThan(before);
  } finally {
    await app.close();
  }
});

test("écran d'erreur quand la base de jeu est absente", async () => {
  const userDir = mkdtempSync(join(tmpdir(), "mhapp-user-"));
  const dataDir = mkdtempSync(join(tmpdir(), "mhapp-data-"));
  const app = await launchApp({ dataDir, userDir });
  try {
    await expect(app.page.getByTestId("error-screen")).toBeVisible();
    await expect(app.page.getByTestId("error-message")).toContainText("pipeline build mh4u");
  } finally {
    await app.close();
  }
});
