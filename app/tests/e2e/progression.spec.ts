// app/tests/e2e/progression.spec.ts
import { copyFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { expect, test, type Page } from "@playwright/test";
import { launchApp, makeTempDir, removeTempDirs } from "./harness";

test.afterEach(removeTempDirs);
const DATA = join(import.meta.dirname, "..", "..", "..", "data");
const TEST_DB = join(import.meta.dirname, "..", "fixtures", "test.game.db");
const q = (n: number) => `mh4u:quest:${n}`;

async function launch(userDir = makeTempDir("mhapp-user-")) {
  const app = await launchApp({ dataDir: DATA, userDir });
  await expect(app.page.locator(".home")).toBeVisible();
  return app;
}

async function openProgression(page: Page) {
  await page.getByTestId("sidebar-progression").click();
  await expect(page.getByTestId("progression-page")).toBeVisible();
}

test("progression : raccourci « J'en suis à » → prochaine étape", async () => {
  const app = await launch();
  try {
    await openProgression(app.page);
    await expect(app.page.getByTestId("progression-tab-caravan")).toHaveAttribute("aria-selected", "true");
    await expect(app.page.getByTestId("progression-empty")).toBeVisible();
    await expect(app.page.getByTestId("progression-level")).toContainText("Caravane ★1");
    await app.page.getByTestId("progression-shortcut-level").selectOption("3");
    await app.page.getByTestId("progression-shortcut").click();
    await expect(app.page.getByTestId("progression-shortcut-confirm")).toContainText("seront cochées");
    await app.page.getByTestId("progression-shortcut-ok").click();
    await expect(app.page.getByTestId("progression-level")).toContainText("Caravane ★3");
    await expect(app.page.getByTestId("progression-empty")).toHaveCount(0);
    await expect(app.page.getByTestId("progression-keys")).toBeVisible();
    await app.page.getByTestId("progression-rules-toggle").click();
    await expect(app.page.getByTestId("progression-rules")).toContainText("★1 → ★2");
  } finally {
    await app.close();
  }
});

test("progression : cocher une quête débloque les suivantes ; fiche de quête ; retrouvé au redémarrage", async () => {
  const userDir = makeTempDir("mhapp-user-");
  let app = await launch(userDir);
  try {
    await openProgression(app.page);
    // Fiche d'une leçon de Caravane ★1 : la chaîne remonte aux deux quêtes clés.
    await app.page
      .locator(`[data-testid="progression-level-1"] [data-testid="progression-quest"][data-id="${q(3)}"] [data-testid="progression-open"]`)
      .click();
    await expect(app.page.getByTestId("quest-unlock")).toBeVisible();
    const chain = app.page.getByTestId("quest-chain-quest");
    await expect(chain).toHaveCount(2);
    await expect(chain.nth(0)).toHaveAttribute("data-id", q(1));
    await expect(chain.nth(1)).toHaveAttribute("data-id", q(2));
    // Première quête cochée depuis sa fiche ; elle débloque la seconde.
    await chain.nth(0).getByRole("button").click();
    await expect(app.page.getByTestId("quest-done")).not.toBeChecked();
    await app.page.getByTestId("quest-done").check();
    await expect(app.page.getByTestId("quest-done")).toBeChecked();
    await expect(app.page.locator(`[data-testid="quest-dependent"][data-id="${q(2)}"]`)).toBeVisible();
    // Seconde quête cochée depuis la progression : la leçon apparaît dans « Nouvellement débloquées ».
    await openProgression(app.page);
    await expect(app.page.locator(`[data-testid="progression-newly"] [data-id="${q(3)}"]`)).toHaveCount(0);
    // Une quête clé cochée quitte aussitôt « Quêtes clés restantes » : click() plutôt que check(), qui attendrait la case détachée.
    await app.page.locator(`[data-testid="progression-keys"] [data-id="${q(2)}"] [data-testid="progression-done"]`).click();
    await expect(app.page.locator(`[data-testid="progression-newly"] [data-id="${q(3)}"]`)).toBeVisible();
    const rank = app.page.getByTestId("progression-hunter-rank");
    await rank.fill("abc");
    await rank.press("Enter");
    await expect(app.page.getByTestId("progression-hunter-rank-error")).toHaveText("Entier de 1 à 999");
    await rank.fill("12");
    await expect(app.page.getByTestId("progression-hunter-rank-error")).toHaveCount(0);
    await rank.press("Enter");
    await app.page.getByTestId("progression-tab-guild").click();
    await expect(app.page.getByTestId("progression-level")).toContainText("Guilde ★1");
  } finally {
    await app.close();
  }
  app = await launch(userDir);
  try {
    await openProgression(app.page);
    await expect(app.page.getByTestId("progression-tab-guild")).toHaveAttribute("aria-selected", "true");
    await expect(app.page.getByTestId("progression-hunter-rank")).toHaveValue("12");
    await app.page.getByTestId("progression-tab-caravan").click();
    await expect(app.page.locator(`[data-testid="progression-quest"][data-id="${q(1)}"]`).first()).toHaveAttribute("data-status", "done");
    await expect(app.page.locator(`[data-testid="progression-newly"] [data-id="${q(3)}"]`)).toBeVisible();
  } finally {
    await app.close();
  }
});

test("ancienne base sans règles de déblocage → « base à mettre à jour », le reste fonctionne", async () => {
  const dataDir = makeTempDir("mhapp-data-");
  const dbPath = join(dataDir, "mh4u.game.db");
  copyFileSync(TEST_DB, dbPath);
  const db = new DatabaseSync(dbPath);
  try {
    db.exec("DROP TABLE quest_unlocks; DROP TABLE star_unlocks; UPDATE meta SET value = '5' WHERE key = 'schema_version'");
  } finally {
    db.close();
  }
  const app = await launchApp({ dataDir, userDir: makeTempDir("mhapp-user-") });
  try {
    await expect(app.page.locator(".home")).toBeVisible();
    await app.page.getByTestId("sidebar-progression").click();
    await expect(app.page.getByTestId("progression-outdated")).toContainText("à mettre à jour");
    await app.page.getByTestId("sidebar-collection").click();
    await expect(app.page.getByTestId("collection-page")).toBeVisible();
  } finally {
    await app.close();
  }
});

test("progression : Guilde, « J'en suis à G★1 » coche les quêtes clés et urgentes de ★1 à ★7", async () => {
  const app = await launch();
  try {
    await openProgression(app.page);
    await app.page.getByTestId("progression-tab-guild").click();
    await expect(app.page.getByTestId("progression-tab-guild")).toHaveAttribute("aria-selected", "true");
    await app.page.getByTestId("progression-shortcut-level").selectOption({ label: "G★1" });
    await app.page.getByTestId("progression-shortcut").click();
    await expect(app.page.getByTestId("progression-shortcut-confirm")).toContainText("seront cochées");
    await app.page.getByTestId("progression-shortcut-ok").click();
    await expect(app.page.getByTestId("progression-level")).toContainText("Guilde G★1");
  } finally {
    await app.close();
  }
});

test("progression : raccourci au premier niveau → message explicite", async () => {
  const app = await launch();
  try {
    await openProgression(app.page);
    await app.page.getByTestId("progression-tab-guild").click();
    await app.page.getByTestId("progression-shortcut-level").selectOption({ label: "★1" });
    await app.page.getByTestId("progression-shortcut").click();
    await expect(app.page.getByTestId("progression-shortcut-confirm")).toContainText("Guilde ★1 est le premier niveau");
  } finally {
    await app.close();
  }
});
