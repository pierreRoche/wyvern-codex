// app/tests/e2e/comparator-defense.spec.ts
import { copyFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { expect, test, type Page } from "@playwright/test";
import { launchApp, makeTempDir, removeTempDirs } from "./harness";

test.afterEach(removeTempDirs);
const DATA = join(import.meta.dirname, "..", "..", "..", "data");
const TEST_DB = join(import.meta.dirname, "..", "fixtures", "test.game.db");
const VOLTO = "Volto test · Volto-hache"; // base de test : combinaison de référence 20 + 30 (coup moyen)
const DOUBLE = "mh4u:move:cb_sword_double"; // base de test : « Double taille chargée », 30 + 20
const SCHEMA_8 = "DELETE FROM motion_values WHERE kind = 'move'; ALTER TABLE motion_values DROP COLUMN kind; "
  + "ALTER TABLE motion_values DROP COLUMN mode_fr; ALTER TABLE motion_values DROP COLUMN sort_order; "
  + "ALTER TABLE motion_values DROP COLUMN name_to_confirm; DROP TABLE quest_monster_mods; "
  + "UPDATE meta SET value = '8' WHERE key = 'schema_version'";

/** Copie de la base de test dans un dossier de données temporaire, transformée par `sql` si besoin. */
function testData(sql = ""): string {
  const dir = makeTempDir("mhapp-data-");
  const path = join(dir, "mh4u.game.db");
  copyFileSync(TEST_DB, path);
  if (sql) {
    const db = new DatabaseSync(path);
    try {
      db.exec(sql);
    } finally {
      db.close();
    }
  }
  return dir;
}
const headCell = (page: Page, column = 0) =>
  page.getByTestId("results-table").locator("tbody tr").first().locator("td").nth(column + 1).locator("b");
/** Total de la case Tête (format français « 79,9 »). */
const headValue = async (page: Page) => Number(((await headCell(page).textContent()) ?? "").replace(/\s/g, "").replace(",", "."));

async function launch(dataDir: string, userDir = makeTempDir("mhapp-user-")) {
  const app = await launchApp({ dataDir, userDir });
  await expect(app.page.locator(".home")).toBeVisible();
  return app;
}

async function openComparator(page: Page, monster: string, weapon: string) {
  await page.getByTestId("sidebar-comparator").click();
  await expect(page.getByTestId("comparator-page")).toBeVisible();
  await page.getByTestId("comparator-monster").fill(monster);
  await page.getByTestId("config-weapon").first().fill(weapon);
  await expect(page.getByTestId("results-table")).toBeVisible();
}

test("coup exact et défense de quête : résultats, saisie manuelle refusée hors bornes, tout retrouvé après redémarrage", async () => {
  const dataDir = testData();
  const userDir = makeTempDir("mhapp-user-");
  let app = await launch(dataDir, userDir);
  try {
    const page = app.page;
    await openComparator(page, "Rathalos", VOLTO);
    await expect(page.getByTestId("result-move")).toHaveText("combinaison de référence");
    await expect(page.getByTestId("config-move").locator("option")).toHaveCount(4);
    const reference = await headValue(page);
    await page.getByTestId("config-move").selectOption(DOUBLE);
    await expect(page.getByTestId("result-move")).toHaveText("Double taille chargée");
    await expect.poll(() => headValue(page)).toBeCloseTo(reference * 2, 0);
    const single = await headValue(page);

    await page.getByTestId("comparator-quest").selectOption("mh4u:quest:2");
    await expect(page.getByTestId("comparator-defense-status")).toHaveText("défense de la quête");
    await expect(page.getByTestId("comparator-defense")).toHaveValue("0,7");
    await expect(page.getByTestId("results-defense")).toHaveText("défense de quête ×0,70");
    await expect.poll(() => headValue(page)).toBeCloseTo(single * 0.7, 0);

    await page.getByTestId("comparator-quest").selectOption("mh4u:quest:5");
    await expect(page.getByTestId("comparator-defense-status")).toHaveText("défense inconnue, saisis-la");
    await expect(page.getByTestId("comparator-defense")).toHaveValue("");
    await expect(page.getByTestId("results-defense")).toHaveCount(0);
    await expect.poll(() => headValue(page)).toBeCloseTo(single, 0);

    await page.getByTestId("comparator-defense").fill("0,5");
    await expect(page.getByTestId("comparator-defense-status")).toHaveText("valeur manuelle");
    await expect(page.getByTestId("results-defense")).toHaveText("défense de quête ×0,50 (valeur manuelle)");
    await expect.poll(() => headValue(page)).toBeCloseTo(single * 0.5, 0);
    for (const bad of ["3", "abc"]) {
      await page.getByTestId("comparator-defense").fill(bad);
      await expect(page.getByTestId("comparator-defense")).toHaveAttribute("aria-invalid", "true");
      await expect(page.getByTestId("results-defense")).toHaveText("défense de quête ×0,50 (valeur manuelle)");
    }
  } finally {
    await app.close();
  }
  app = await launch(dataDir, userDir);
  try {
    const page = app.page;
    await page.getByTestId("sidebar-comparator").click();
    await expect(page.getByTestId("comparator-monster")).toHaveValue("Rathalos");
    await expect(page.getByTestId("config-move")).toHaveValue(DOUBLE);
    await expect(page.getByTestId("result-move")).toHaveText("Double taille chargée");
    await expect(page.getByTestId("comparator-quest")).toHaveValue("mh4u:quest:5");
    await expect(page.getByTestId("comparator-defense")).toHaveValue("0,5");
    await expect(page.getByTestId("comparator-defense-status")).toHaveText("valeur manuelle");
    await expect(page.getByTestId("results-defense")).toHaveText("défense de quête ×0,50 (valeur manuelle)");
  } finally {
    await app.close();
  }
});

test("base de schéma 8 : combinaison de référence seulement, défense saisie à la main", async () => {
  const app = await launch(testData(SCHEMA_8));
  try {
    const page = app.page;
    await openComparator(page, "Rathalos", VOLTO);
    await expect(page.getByTestId("config-move").locator("option")).toHaveCount(1);
    await expect(page.getByTestId("result-move")).toHaveText("combinaison de référence");
    await page.getByTestId("comparator-quest").selectOption("mh4u:quest:2");
    await expect(page.getByTestId("comparator-defense-status")).toHaveText("défense inconnue, saisis-la");
    await page.getByTestId("comparator-defense").fill("0,8");
    await expect(page.getByTestId("results-defense")).toHaveText("défense de quête ×0,80 (valeur manuelle)");
    // Sans donnée de quête, la valeur saisie s'efface quand même (bouton « Effacer la valeur »).
    await page.getByTestId("comparator-defense-reset").click();
    await expect(page.getByTestId("comparator-defense")).toHaveValue("");
    await expect(page.getByTestId("comparator-defense-status")).toHaveText("défense inconnue, saisis-la");
    await expect(page.getByTestId("results-defense")).toHaveCount(0);
    await expect(page.getByTestId("comparator-defense-reset")).toHaveCount(0);
  } finally {
    await app.close();
  }
});

test("vraie base : un coup de volto-hache remplace la combinaison de référence", async () => {
  const app = await launch(DATA);
  try {
    const page = app.page;
    await openComparator(page, "Tetsucabra féroce", "Casca Daora · Volto-hache");
    const before = (await headCell(page).textContent()) ?? "";
    await page.getByTestId("config-move").selectOption({ index: 1 });
    await expect(page.getByTestId("result-move")).not.toHaveText("combinaison de référence");
    await expect(headCell(page)).not.toHaveText(before);
  } finally {
    await app.close();
  }
});
