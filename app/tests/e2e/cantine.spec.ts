import { copyFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { expect, test, type Page } from "@playwright/test";
import { launchApp, makeTempDir, removeTempDirs } from "./harness";

test.afterEach(removeTempDirs);
const DATA = join(import.meta.dirname, "..", "..", "..", "data");
const TEST_DB = join(import.meta.dirname, "..", "fixtures", "test.game.db");
const CARVER_HI = "mh4u:felyne_skill:11";
const POPO = "mh4u:food_ingredient:2"; // Popo Tongue (nom anglais affiché : pas de nom français), débloqué par la quête GHS 214 (Guilde ★2)
const POPO_QUEST = "mh4u:quest:214";

/** Noms et compteurs lus dans la vraie base : les noms français viennent de la recherche, pas de ce test. */
function realFacts() {
  const db = new DatabaseSync(join(DATA, "mh4u.game.db"), { readOnly: true });
  try {
    const one = (sql: string, ...params: string[]) => (db.prepare(sql).get(...params) as { v: unknown }).v;
    return {
      carver: String(one("SELECT name_fr AS v FROM felyne_skills WHERE id = ?", CARVER_HI)),
      attackUp: String(one("SELECT name_fr AS v FROM food_labels WHERE kind = 'bonus' AND name_en = ?", "Attack Up")),
      popo: String(one("SELECT name_en AS v FROM food_ingredients WHERE id = ?", POPO)),
      dailyCombo: db.prepare("SELECT category1, category2, cooking FROM food_combos WHERE bonus = 'Daily Skill' ORDER BY id LIMIT 1").get() as { category1: string; category2: string; cooking: string },
      base: Number(one("SELECT COUNT(*) AS v FROM food_ingredients WHERE unlock_quest_id IS NULL")),
      total: Number(one("SELECT COUNT(*) AS v FROM food_ingredients")),
    };
  } finally {
    db.close();
  }
}

async function launch(userDir = makeTempDir("mhapp-user-")) {
  const app = await launchApp({ dataDir: DATA, userDir });
  await expect(app.page.locator(".home")).toBeVisible();
  return app;
}

async function openCanteen(page: Page) {
  await page.getByTestId("sidebar-canteen").click();
  await expect(page.getByTestId("canteen-page")).toBeVisible();
}

test("cantine : chercher un talent → combinaisons ; composer un repas", async () => {
  const facts = realFacts();
  const app = await launch();
  try {
    await openCanteen(app.page);
    await expect(app.page.getByTestId("canteen-tab-search")).toHaveAttribute("aria-selected", "true");
    await app.page.getByTestId("canteen-skill-search").fill(facts.carver);
    await app.page.locator(`[data-testid="canteen-skill-option"][data-id="${CARVER_HI}"]`).click();
    const detail = app.page.getByTestId("canteen-skill-detail");
    await expect(detail).toHaveAttribute("data-id", CARVER_HI);
    await expect(detail).toContainText(facts.carver);
    // Dépeceur +1 : aucune combinaison directe ; atteint uniquement par la section « talent du jour », ouverte par défaut.
    await expect(app.page.getByTestId("canteen-no-combo")).toBeVisible();
    const daily = detail.getByTestId("canteen-daily-combos");
    await expect(daily).toBeVisible();
    await expect(daily).toHaveAttribute("open", "");
    await expect(daily.getByTestId("canteen-combo").first()).toBeVisible();
    await expect(detail.locator('[data-testid="canteen-combo"]:not([data-via="daily"])')).toHaveCount(0);
    // Le libellé « Talent du jour » est non vérifié dans la vraie base : marqué dans la liste des repas.
    await expect(daily).toContainText("Talent du jour (non vérifié)");
    // La règle « Talents améliorés » est absente de la vraie base : affichée comme inconnue, sans chiffre inventé.
    await expect(app.page.getByTestId("canteen-rules")).toBeVisible();
    await expect(app.page.getByTestId("canteen-rules")).toContainText("inconnu (règle non trouvée, non vérifié)");
    await expect(app.page.getByTestId("canteen-rule-daily")).toBeVisible();

    await app.page.getByTestId("canteen-tab-compose").click();
    await app.page.getByTestId("canteen-cat1").selectOption("Meat");
    await app.page.getByTestId("canteen-cat2").selectOption("Fish");
    await app.page.getByTestId("canteen-cooking").selectOption("Saute");
    await expect(app.page.getByTestId("canteen-meal")).toHaveAttribute("data-id", "mh4u:food_combo:5");
    await expect(app.page.getByTestId("canteen-meal-bonus")).toContainText(facts.attackUp);
    await expect(app.page.getByTestId("canteen-meal-skill")).toHaveCount(2);
    // Ordre des catégories indifférent.
    await app.page.getByTestId("canteen-cat1").selectOption("Fish");
    await app.page.getByTestId("canteen-cat2").selectOption("Meat");
    await expect(app.page.getByTestId("canteen-meal")).toHaveAttribute("data-id", "mh4u:food_combo:5");
    // Un repas dont le bonus est « Talent du jour » : ce libellé est non vérifié dans la vraie base.
    await app.page.getByTestId("canteen-cat1").selectOption(facts.dailyCombo.category1);
    await app.page.getByTestId("canteen-cat2").selectOption(facts.dailyCombo.category2);
    await app.page.getByTestId("canteen-cooking").selectOption(facts.dailyCombo.cooking);
    await expect(app.page.getByTestId("canteen-meal-bonus")).toContainText("Talent du jour (non vérifié)");
  } finally {
    await app.close();
  }
});

test("cantine : cocher dans la Progression la quête d'un ingrédient → ingrédient débloqué", async () => {
  const facts = realFacts();
  const app = await launch();
  try {
    await openCanteen(app.page);
    await app.page.getByTestId("canteen-tab-ingredients").click();
    const popo = app.page.locator(`[data-testid="canteen-ingredient"][data-id="${POPO}"]`);
    const names = await app.page.locator('[data-testid="canteen-ingredient"]').allInnerTexts();
    expect(names).toHaveLength(facts.total);
    for (const n of names) expect(n.replace(/^[✓✗]\s*/, "").trim()).not.toBe("");
    await expect(popo).toHaveAttribute("data-unlocked", "false");
    await expect(popo).toContainText(facts.popo);
    await expect(popo).toContainText("nom FR à confirmer");
    await expect(app.page.getByTestId("canteen-ingredients-count")).toHaveText(`${facts.base} / ${facts.total} débloqués`);

    await app.page.getByTestId("sidebar-progression").click();
    await app.page.getByTestId("progression-tab-guild").click();
    const level = app.page.locator(`details:has([data-testid="progression-quest"][data-id="${POPO_QUEST}"])`);
    if (!(await level.evaluate((d) => (d as HTMLDetailsElement).open))) await level.locator("summary").click();
    const box = level.locator(`[data-testid="progression-quest"][data-id="${POPO_QUEST}"] [data-testid="progression-done"]`);
    await box.click();
    await expect(box).toBeChecked();

    await openCanteen(app.page);
    await app.page.getByTestId("canteen-tab-ingredients").click();
    await expect(popo).toHaveAttribute("data-unlocked", "true");
    await expect(app.page.getByTestId("canteen-ingredients-count")).toHaveText(`${facts.base + 1} / ${facts.total} débloqués`);
    // Fiche de la quête : « Débloque l'ingrédient : … ».
    await popo.getByTestId("canteen-ingredient-quest").click();
    await expect(app.page.getByTestId("quest-canteen-unlock")).toContainText(`Débloque l'ingrédient : ${facts.popo} (nom FR à confirmer)`);
  } finally {
    await app.close();
  }
});

test("ancienne base sans tables de cantine → « base à mettre à jour », le reste fonctionne", async () => {
  const dataDir = makeTempDir("mhapp-data-");
  const dbPath = join(dataDir, "mh4u.game.db");
  copyFileSync(TEST_DB, dbPath);
  const db = new DatabaseSync(dbPath);
  try {
    db.exec("DROP TABLE food_combos; DROP TABLE food_rules; DROP TABLE food_labels; DROP TABLE food_ingredients; "
      + "DROP TABLE felyne_skills; UPDATE meta SET value = '6' WHERE key = 'schema_version'");
  } finally {
    db.close();
  }
  const app = await launchApp({ dataDir, userDir: makeTempDir("mhapp-user-") });
  try {
    await expect(app.page.locator(".home")).toBeVisible();
    await app.page.getByTestId("sidebar-canteen").click();
    await expect(app.page.getByTestId("canteen-outdated")).toContainText("à mettre à jour");
    await app.page.getByTestId("sidebar-progression").click();
    await expect(app.page.getByTestId("progression-page")).toBeVisible();
  } finally {
    await app.close();
  }
});
