import { copyFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { expect, test } from "@playwright/test";
import { launchApp, makeTempDir, removeTempDirs } from "./harness";

const REAL_DATA = join(import.meta.dirname, "..", "..", "..", "data");
const TEST_DB = join(import.meta.dirname, "..", "fixtures", "test.game.db");

test.afterEach(removeTempDirs);

test("sans base de jeu → écran « base absente »", async () => {
  const dataDir = makeTempDir("mhapp-data-");
  const userDir = makeTempDir("mhapp-user-");
  const app = await launchApp({ dataDir, userDir });
  try {
    await expect(app.page.getByTestId("error-screen")).toContainText("Base de jeu absente");
    await expect(app.page.getByTestId("error-message")).toContainText("pipeline build mh4u");
  } finally {
    await app.close();
  }
});

test("écran d'erreur : les paramètres (langue, jeu) restent accessibles", async () => {
  const dataDir = makeTempDir("mhapp-data-");
  const userDir = makeTempDir("mhapp-user-");
  const app = await launchApp({ dataDir, userDir });
  try {
    await expect(app.page.getByTestId("error-screen")).toBeVisible();
    await app.page.getByTestId("open-settings").click();
    await expect(app.page.getByTestId("settings-panel")).toBeVisible();
    await app.page.getByTestId("lang-en").click();
    await expect(app.page.getByTestId("error-screen")).toContainText("Game database missing");
  } finally {
    await app.close();
  }
});

test("base d'une autre version → écran d'incompatibilité", async () => {
  const dataDir = makeTempDir("mhapp-data-");
  const userDir = makeTempDir("mhapp-user-");
  const dbPath = join(dataDir, "mh4u.game.db");
  copyFileSync(TEST_DB, dbPath);
  const db = new DatabaseSync(dbPath);
  try {
    db.exec("UPDATE meta SET value = '1' WHERE key = 'schema_version'");
  } finally {
    db.close();
  }
  const app = await launchApp({ dataDir, userDir });
  try {
    await expect(app.page.getByTestId("error-screen")).toContainText("Base de jeu incompatible");
    await expect(app.page.getByTestId("error-message")).toContainText("attendu 10");
  } finally {
    await app.close();
  }
});

test("user.db corrompu → mis de côté, message, appli utilisable", async () => {
  const userDir = makeTempDir("mhapp-user-");
  writeFileSync(join(userDir, "user.db"), "pas une base sqlite");
  const app = await launchApp({ dataDir: REAL_DATA, userDir });
  try {
    await expect(app.page.getByTestId("notification")).toContainText("mis de côté");
    await expect(app.page.locator(".home")).toBeVisible();
    await app.page.keyboard.press("Control+K");
    await app.page.getByTestId("search-input").fill("rathalos");
    await app.page.keyboard.press("Enter");
    await expect(app.page.getByTestId("entity-name")).toHaveText("Rathalos");
    expect(readdirSync(userDir).some((f) => f.startsWith("user.db.corrupt-"))).toBe(true);
  } finally {
    await app.close();
  }
});
