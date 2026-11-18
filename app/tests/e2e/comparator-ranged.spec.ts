// app/tests/e2e/comparator-ranged.spec.ts
import { copyFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { expect, test, type Page } from "@playwright/test";
import { launchApp, makeTempDir, removeTempDirs } from "./harness";

test.afterEach(removeTempDirs);
const DATA = join(import.meta.dirname, "..", "..", "..", "data");
const TEST_DB = join(import.meta.dirname, "..", "fixtures", "test.game.db");
const LBG = "Fusarbalète croix · Fusarbalète léger"; // mh4u:weapon:6868, GHS « Normal2 4 »
const BOW = "Arc de chasse I · Arc"; // mh4u:weapon:7160, quatre niveaux de charge, enrobage de puissance
const LONG_SWORD = "Katana de fer · Épée longue";
const NORMAL_2 = "mh4u:shot:normal_2";

/** Impacts de Munit. normale NV2 lus dans la vraie base (valeurs de la recherche) : première composante et autres. */
function normal2Hits(): { first: number; others: number } {
  const db = new DatabaseSync(join(DATA, "mh4u.game.db"), { readOnly: true });
  try {
    const row = db.prepare("SELECT hits FROM ranged_shots WHERE id = ?").get(NORMAL_2) as { hits: string };
    const hits = JSON.parse(row.hits) as { count: number }[];
    return { first: hits[0].count, others: hits.slice(1).reduce((t, h) => t + h.count, 0) };
  } finally {
    db.close();
  }
}
const impacts = (n: number) => `par tir complet : ${n} impact${n > 1 ? "s" : ""}`;
const headCell = (page: Page, column: number) =>
  page.getByTestId("results-table").locator("tbody tr").first().locator("td").nth(column + 1).locator("b");

async function launch(userDir = makeTempDir("mhapp-user-"), dataDir = DATA) {
  const app = await launchApp({ dataDir, userDir });
  await expect(app.page.locator(".home")).toBeVisible();
  return app;
}

async function openComparator(page: Page, monster: string) {
  await page.getByTestId("sidebar-comparator").click();
  await expect(page.getByTestId("comparator-page")).toBeVisible();
  await page.getByTestId("comparator-monster").fill(monster);
}

test("fusarbalète : munition, résultats, nombre d'impacts, hors distance ; retrouvé après redémarrage", async () => {
  const userDir = makeTempDir("mhapp-user-");
  const n2 = normal2Hits();
  let app = await launch(userDir);
  try {
    const page = app.page;
    await openComparator(page, "Tetsucabra féroce");
    await page.getByTestId("config-weapon").first().fill(LBG);
    await expect(page.getByTestId("config-shot")).toBeVisible();
    await page.getByTestId("config-shot").selectOption(NORMAL_2);
    await expect(page.getByTestId("results-table")).toBeVisible();
    await expect(page.getByTestId("result-impacts")).toHaveText(impacts(n2.first + n2.others));
    const before = (await headCell(page, 0).textContent()) ?? "";
    await page.getByTestId("config-hits").fill(String(n2.first + 1));
    await expect(page.getByTestId("result-impacts")).toHaveText(impacts(n2.first + 1 + n2.others));
    await expect(headCell(page, 0)).not.toHaveText(before);
    const withHits = (await headCell(page, 0).textContent()) ?? "";
    await page.getByTestId("config-out-of-range").check();
    await expect(headCell(page, 0)).not.toHaveText(withHits);
  } finally {
    await app.close();
  }
  app = await launch(userDir);
  try {
    const page = app.page;
    await page.getByTestId("sidebar-comparator").click();
    await expect(page.getByTestId("comparator-monster")).toHaveValue("Tetsucabra féroce");
    await expect(page.getByTestId("config-weapon").first()).toHaveValue(LBG);
    await expect(page.getByTestId("config-shot")).toHaveValue(NORMAL_2);
    await expect(page.getByTestId("config-hits")).toHaveValue(String(n2.first + 1));
    await expect(page.getByTestId("config-out-of-range")).toBeChecked();
    await expect(page.getByTestId("result-impacts")).toHaveText(impacts(n2.first + 1 + n2.others));
  } finally {
    await app.close();
  }
});

test("arc et épée longue côte à côte : niveau de charge, enrobage, talents filtrés ; arc retrouvé après redémarrage", async () => {
  const userDir = makeTempDir("mhapp-user-");
  let app = await launch(userDir);
  try {
    const page = app.page;
    await openComparator(page, "Tetsucabra féroce");
    await page.getByTestId("config-weapon").first().fill(BOW);
    await expect(page.getByTestId("config-charge")).toBeVisible();
    await page.getByTestId("config-charge").selectOption("3");
    await page.getByTestId("config-coating").selectOption("mh4u:coating:power");
    await page.getByTestId("config-add").click();
    await page.getByTestId("config-weapon").nth(1).fill(LONG_SWORD);
    await expect(headCell(page, 0)).toBeVisible();
    await expect(headCell(page, 1)).toBeVisible();
    await expect(page.getByTestId("result-impacts")).toHaveCount(1);
    const bow = page.getByTestId("config-column").nth(0);
    const sword = page.getByTestId("config-column").nth(1);
    await expect(bow.getByTestId("config-modifier-mh4u:modifier:sharpness_plus_1")).toHaveCount(0);
    await expect(bow.getByTestId("config-modifier-mh4u:modifier:normal_up")).toHaveCount(1);
    await expect(bow.getByTestId("config-modifier-mh4u:modifier:artillery_novice")).toHaveCount(0);
    await expect(sword.getByTestId("config-modifier-mh4u:modifier:sharpness_plus_1")).toHaveCount(1);
    await expect(sword.getByTestId("config-modifier-mh4u:modifier:normal_up")).toHaveCount(0);
    await expect(bow.getByTestId("config-sharpness-0")).toHaveCount(0);
    await headCell(page, 0).click();
    await expect(page.getByTestId("result-detail")).toContainText("par tir complet");
  } finally {
    await app.close();
  }
  app = await launch(userDir);
  try {
    const page = app.page;
    await page.getByTestId("sidebar-comparator").click();
    await expect(page.getByTestId("config-weapon").first()).toHaveValue(BOW);
    await expect(page.getByTestId("config-charge").first()).toHaveValue("3");
    await expect(page.getByTestId("config-coating").first()).toHaveValue("mh4u:coating:power");
    await expect(page.getByTestId("config-weapon").nth(1)).toHaveValue(LONG_SWORD);
  } finally {
    await app.close();
  }
});

test("fusarbalète : changer de munition remet le nombre d'impacts par défaut", async () => {
  const n2 = normal2Hits();
  const app = await launch();
  try {
    const page = app.page;
    await openComparator(page, "Tetsucabra féroce");
    await page.getByTestId("config-weapon").first().fill(LBG);
    await page.getByTestId("config-shot").selectOption(NORMAL_2);
    await page.getByTestId("config-hits").fill(String(n2.first + 2));
    await expect(page.getByTestId("result-impacts")).toHaveText(impacts(n2.first + 2 + n2.others));
    const other = await page.getByTestId("config-shot").locator("option").evaluateAll(
      (o, current) => (o as HTMLOptionElement[]).map((x) => x.value).find((v) => v !== current), NORMAL_2);
    expect(other).toBeTruthy();
    await page.getByTestId("config-shot").selectOption(other!);
    await expect(page.getByTestId("config-hits")).toHaveValue("");
    await page.getByTestId("config-shot").selectOption(NORMAL_2);
    await expect(page.getByTestId("result-impacts")).toHaveText(impacts(n2.first + n2.others));
  } finally {
    await app.close();
  }
});

test("assembleur : un build d'arc envoyé au comparateur garde son arc", async () => {
  const app = await launch();
  try {
    const page = app.page;
    await page.getByTestId("sidebar-builds").click();
    await expect(page.getByTestId("builds-page")).toBeVisible();
    await page.getByTestId("build-new").click();
    await page.getByTestId("build-hunter").selectOption("Gunner");
    await page.getByTestId("build-pick-weapon").fill(BOW);
    await expect(page.getByTestId("build-row-weapon")).toHaveAttribute("data-id", "mh4u:weapon:7160");
    await page.getByTestId("build-send").click();
    await expect(page.getByTestId("comparator-page")).toBeVisible();
    const column = page.getByTestId("config-column").nth(1);
    await expect(column.getByTestId("config-weapon")).toHaveValue(BOW);
    await expect(column.getByTestId("config-charge")).toBeVisible();
  } finally {
    await app.close();
  }
});

test("ancienne base sans tables de tir → « base à mettre à jour » pour l'arme à distance, le corps à corps fonctionne", async () => {
  const dataDir = makeTempDir("mhapp-data-");
  const dbPath = join(dataDir, "mh4u.game.db");
  copyFileSync(TEST_DB, dbPath);
  const db = new DatabaseSync(dbPath);
  try {
    db.exec("DROP TABLE weapon_shots; DROP TABLE weapon_coatings; DROP TABLE ranged_shots; DROP TABLE ranged_coatings; "
      + "ALTER TABLE modifiers DROP COLUMN scope; "
      + "DELETE FROM rules_constants WHERE key IN ('critical_distance', 'bow_charge', 'ranged_star_note'); "
      + "UPDATE meta SET value = '7' WHERE key = 'schema_version'");
  } finally {
    db.close();
  }
  const app = await launch(makeTempDir("mhapp-user-"), dataDir);
  try {
    const page = app.page;
    await openComparator(page, "Rathalos");
    await page.getByTestId("config-weapon").first().fill("Fusarbalète test · Fusarbalète léger");
    await expect(page.getByTestId("config-outdated")).toContainText("base à mettre à jour");
    await page.getByTestId("config-add").click();
    await page.getByTestId("config-weapon").nth(1).fill("Volto test · Volto-hache");
    await expect(page.getByTestId("results-table")).toBeVisible();
    await expect(headCell(page, 1)).toBeVisible();
  } finally {
    await app.close();
  }
});
