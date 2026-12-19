import { copyFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { closeSettings, launchApp, makeTempDir, openSettings, removeTempDirs } from "./harness";

test.afterEach(removeTempDirs);

const DATA = join(import.meta.dirname, "..", "..", "..", "data");

/** Lance l'appli avec un dossier utilisateur neuf et Windows en anglais. */
export async function launchEn() {
  const app = await launchApp({ dataDir: DATA, userDir: makeTempDir("mhapp-user-"), lang: "en-US" });
  await expect(app.page.locator(".home")).toBeVisible();
  return app;
}

test("coquille et fiches génériques en anglais", async () => {
  const app = await launchEn();
  const { page } = app;
  try {
    await openSettings(page, "calculations");
    const panel = page.getByTestId("settings-panel");
    await expect(panel.getByRole("heading", { level: 2 })).toHaveText("Settings");
    await expect(panel.getByRole("heading", { level: 4 }).first()).toHaveText("Calculation assumptions");
    await expect(panel).toContainText("Body carves");
    await expect(panel).not.toContainText("Découpes");
    await expect(page.getByTestId("settings-close")).toHaveAttribute("aria-label", "Close settings");
    await closeSettings(page);
    await page.getByTestId("sidebar-quest").click();
    await expect(page.getByTestId("list-filter")).toHaveAttribute("placeholder", "Filter…");
    await page.getByTestId("list-item").first().click();
    await expect(page.getByTestId("section-Monstres")).toContainText("Monsters");
  } finally {
    await app.close();
  }
});

test("encyclopédie en anglais : fiche monstre, fiche objet, « Où l'obtenir »", async () => {
  const app = await launchEn();
  const { page } = app;
  const open = async (query: string, expected: string) => {
    await page.keyboard.press("Control+K");
    await page.getByTestId("search-input").fill(query);
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("entity-name")).toHaveText(expected);
  };
  try {
    await open("Great Jaggi", "Great Jaggi");
    const monster = page.getByTestId("monster-page");
    await expect(page.getByTestId("tab-items")).toHaveText("Items and status");
    await expect(monster).not.toContainText("Faiblesses");
    await page.getByTestId("tab-hitzones").click();
    const zones = page.getByTestId("hitzones");
    await expect(zones.locator("th").first()).toHaveText("Part");
    await expect(zones).toContainText("Cut");
    await expect(zones).toContainText("Thunder");
    await expect(zones).not.toContainText("Tranchant");
    await page.getByTestId("tab-items").click();
    await expect(monster).toContainText("Pitfall Trap");
    await expect(monster).toContainText("Status effects");
    await expect(monster).not.toContainText("Piège à fosse");

    await page.keyboard.press("Control+K");
    await page.getByTestId("search-input").fill("Rathalos Scale");
    await page.getByTestId("search-result").filter({ hasText: /^Rathalos Scale(?!\+)/ }).first().click();
    await expect(page.getByTestId("entity-name")).toHaveText("Rathalos Scale");
    const where = page.getByTestId("where-to-get");
    await expect(where.getByRole("heading", { level: 3 })).toHaveText("Where to get it");
    await expect(page.getByTestId("filter-hub-guild")).toHaveText("Guild");
    await expect(page.getByTestId("filter-rank-HR")).toHaveText("HR");
    await expect(page.getByTestId("filter-source-monsters")).toHaveText("Monsters");
    await expect(page.getByTestId("filter-available-only")).toHaveText("Available quests only");
    await expect(page.getByTestId("filters-reset")).toHaveText("Reset");
    await expect(page.getByTestId("quest-card").first()).toBeVisible();
    await expect(where).not.toContainText("Monstres");
    await expect(where).not.toContainText("Réinitialiser");
  } finally {
    await app.close();
  }
});

test("fiche monstre en anglais : états de hitzone et conditions de drop viennent de la base", async () => {
  const app = await launchEn();
  const { page } = app;
  try {
    await page.keyboard.press("Control+K");
    await page.getByTestId("search-input").fill("Brute Tigrex");
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("entity-name")).toHaveText("Brute Tigrex");
    const monster = page.getByTestId("monster-page");
    await page.getByTestId("tab-hitzones").click();
    await expect(page.getByTestId("hitzone-state-enraged")).toHaveText("Enraged");
    await expect(monster).not.toContainText("Enragé");
    await page.getByTestId("tab-drops").click();
    await expect(monster).toContainText("Tail Carve");
    await expect(monster).toContainText("Carve");
    await expect(monster).not.toContainText("Dépecer");
    await expect(monster).not.toContainText("Blesser");
  } finally {
    await app.close();
  }
});

test("listes d'équipement et collection en anglais", async () => {
  const app = await launchEn();
  const { page } = app;
  try {
    await page.getByTestId("sidebar-weapon").click();
    const table = page.getByTestId("weapon-table-page");
    await expect(page.getByTestId("gear-row").first()).toBeVisible();
    await expect(page.getByTestId("gear-th-rarity")).toHaveText("Rarity");
    await expect(page.getByTestId("gear-th-affinity")).toHaveText(/^Affinity/);
    await expect(page.getByTestId("gear-count")).toHaveText(/^\d+ results?$/);
    await expect(page.getByTestId("gear-reset")).toHaveText("Reset");
    await expect(table).toContainText("My weapons");
    await expect(table).not.toContainText("Rareté");
    await page.getByTestId("gear-element-filter").selectOption("fire");
    expect((await page.getByTestId("gear-element").allTextContents()).every((t) => t.includes("Fire"))).toBe(true);

    await page.getByTestId("sidebar-armor").click();
    const armor = page.getByTestId("armor-table-page");
    await expect(page.getByTestId("gear-row").first()).toBeVisible();
    await expect(page.getByTestId("gear-th-defense")).toHaveText("Defense");
    await expect(armor).toContainText("Blademaster / Gunner");
    await expect(armor).toContainText("My armor");
    await expect(armor).not.toContainText("Résistance");

    await page.getByTestId("sidebar-collection").click();
    await expect(page.getByTestId("collection-tab-weapons")).toHaveText("Weapons");
    await expect(page.getByTestId("collection-tab-armor")).toHaveText("Armor");
    await expect(page.getByTestId("collection-total")).toContainText("weapons crafted");
    await page.getByTestId("weapon-type-charge_blade").click();
    await expect(page.getByTestId("forge-tree").first()).toBeVisible();
    await page.getByTestId("forge-node").nth(2).click();
    await expect(page.getByTestId("forge-toggle-forged")).toContainText("Crafted");
    await page.getByTestId("forge-toggle-goal").click();
    await expect(page.getByTestId("forge-path")).toContainText("Craft");
    await expect(page.getByTestId("forge-path-total")).toContainText("Total:");
    await page.getByTestId("open-shopping").click();
    const shopping = page.getByTestId("shopping-panel");
    await expect(shopping.getByRole("heading", { level: 2 })).toHaveText("Shopping list");
    await expect(page.getByTestId("shopping-zenny")).toContainText("Zenny:");
    await expect(shopping).not.toContainText("Zennys");
    await page.getByTestId("shopping-close").click();
    await page.getByTestId("collection-tab-armor").click();
    await expect(page.getByTestId("armor-total")).toContainText("pieces crafted");
    await expect(page.getByTestId("armor-gender")).toContainText("Female");
    await expect(page.getByTestId("collection-page")).toContainText("No set");
    await expect(page.getByTestId("collection-page")).not.toContainText("Sans set");
    await expect(page.getByTestId("collection-page")).toContainText("Low Rank");
    await expect(page.getByTestId("collection-page")).not.toContainText("Rang inférieur");
  } finally {
    await app.close();
  }
});

test("comparateur en anglais : titre, configuration, résultats, défense de quête", async () => {
  const app = await launchEn();
  const { page } = app;
  try {
    await page.getByTestId("sidebar-comparator").click();
    const cmp = page.getByTestId("comparator-page");
    await expect(cmp.getByRole("heading", { level: 2 })).toHaveText("Damage comparator");
    await expect(page.getByTestId("config-add")).toHaveText("Add a setup");
    await expect(page.getByTestId("config-name")).toHaveValue("Setup 1");
    await expect(cmp).not.toContainText("Comparateur");
    await expect(cmp).not.toContainText("Ajouter");
    // Premier monstre et première arme proposés par les listes de suggestions.
    const firstOption = (id: string) => page.locator(`datalist[id="${id}"] option`).first().getAttribute("value");
    await page.getByTestId("comparator-monster").fill((await firstOption("comparator-monsters"))!);
    await page.getByTestId("config-weapon").first().fill((await firstOption("weapons-c1"))!);
    await expect(page.getByTestId("results-table")).toBeVisible();
    await expect(page.getByTestId("results-table")).toContainText("Part average");
    await expect(page.getByTestId("results-table")).not.toContainText("Moyenne des parties");
    await page.getByTestId("comparator-defense").fill("0.7");
    await expect(page.getByTestId("results-defense")).toHaveText("quest defense ×0.70 (manual value)");
    await expect(page.getByTestId("comparator-defense-status")).toHaveText("manual value");
    await page.getByTestId("config-duplicate").first().click();
    await expect(page.getByTestId("config-name").nth(1)).toHaveValue("Setup 1 (copy)");
    await expect(page.getByTestId("config-duplicate").first()).toHaveText("Duplicate");
    // Mode d'un coup : le libellé anglais vient de la base de jeu.
    await expect(page.getByTestId("config-move").first().locator('optgroup[label="Basic attacks"]')).toHaveCount(1);
    await expect(page.getByTestId("config-move").first()).not.toContainText("Coups de base");
  } finally {
    await app.close();
  }
});

test("farm et progression en anglais : titres, onglets, raccourci, fiche de quête", async () => {
  const app = await launchEn();
  const { page } = app;
  try {
    await page.getByTestId("sidebar-farm").click();
    const farm = page.getByTestId("farm-page");
    await expect(farm.getByRole("heading", { level: 2 })).toHaveText("Farm");
    await expect(page.getByTestId("farm-empty")).toContainText("No goals");
    await expect(farm).not.toContainText("Aucun objectif");
    await expect(farm).not.toContainText("Ajouter");

    await page.getByTestId("sidebar-progression").click();
    const prog = page.getByTestId("progression-page");
    await expect(prog.getByRole("heading", { level: 2 })).toHaveText("Progress");
    await expect(page.getByTestId("progression-tab-caravan")).toHaveText("Caravan");
    await expect(page.getByTestId("progression-tab-guild")).toHaveText("Guild");
    await expect(page.getByTestId("progression-next")).toContainText("Next step");
    await expect(page.getByTestId("progression-shortcut")).toHaveText("Apply");
    await expect(page.getByTestId("progression-empty")).toContainText("No quest ticked");
    await expect(prog).not.toContainText("Prochaine étape");
    await expect(prog).not.toContainText("Rang de chasseur");
    await page.getByTestId("progression-shortcut").click();
    await expect(page.getByTestId("progression-shortcut-confirm")).toContainText("first level");
    await page.getByTestId("progression-shortcut-cancel").click();
    await expect(page.getByTestId("progression-shortcut-confirm")).toHaveCount(0);

    await page.getByTestId("progression-open").first().click();
    await expect(page.getByTestId("quest-unlock")).toContainText("How to unlock it");
    await expect(page.getByTestId("quest-unlock")).not.toContainText("Comment la débloquer");
    // Condition d'ouverture venue de la base, en anglais.
    await page.keyboard.press("Control+K");
    await page.getByTestId("search-input").fill("Hammer It Out");
    await page.getByTestId("search-result").filter({ hasText: /^Hammer It Out/ }).first().click();
    await expect(page.getByTestId("entity-name")).toHaveText("Hammer It Out");
    const unlock = page.getByTestId("quest-unlock");
    await expect(unlock).toContainText(/Hunter Rank \d+ or higher/);
    await expect(unlock).not.toContainText("Rang de chasseur");
    await expect(page.getByTestId("quest-done").locator("..")).toContainText("Quest done");
    await expect(page.getByTestId("quest-unlocks-next")).toContainText("Unlocks");
  } finally {
    await app.close();
  }
});

test("builds en anglais : assembleur, talismans, onglet de recherche", async () => {
  const app = await launchEn();
  const { page } = app;
  try {
    await page.getByTestId("sidebar-builds").click();
    const builds = page.getByTestId("builds-page");
    await expect(builds.getByRole("heading", { level: 2 })).toHaveText("Builds");
    await expect(page.getByTestId("builds-tab-assembler")).toHaveText("Assembler");
    await expect(page.getByTestId("builds-tab-search")).toHaveText("Search");
    await expect(page.getByTestId("builds-empty")).toContainText("No build");
    await page.getByTestId("build-new").click();
    await expect(page.getByTestId("build-new")).toHaveText("New");
    await expect(page.getByTestId("build-duplicate")).toHaveText("Duplicate");
    await expect(page.getByTestId("build-row-weapon")).toContainText("Weapon");
    await expect(page.getByTestId("build-row-Head")).toContainText("Head");
    await expect(page.getByTestId("build-result")).toContainText("Active skills");
    await expect(page.getByTestId("build-send")).toHaveText("Send to the comparator");
    await page.getByTestId("build-delete").click();
    await expect(page.getByTestId("build-delete-confirm")).toContainText("This cannot be undone");
    await page.getByTestId("build-delete-cancel").click();
    await expect(page.getByTestId("talismans")).toContainText("My talismans");
    await page.getByTestId("talisman-add").click();
    await page.getByTestId("talisman-save").click();
    await expect(page.getByTestId("talisman-error")).toHaveText("Choose the main skill.");
    await page.getByTestId("builds-tab-search").click();
    await expect(page.getByTestId("search-run")).toHaveText("Search");
    await expect(page.getByTestId("search-need-skill")).toContainText("Pick at least one wanted skill");
    await expect(builds).not.toContainText("Rechercher");
    await expect(builds).not.toContainText("Assembleur");
    await expect(builds).not.toContainText("Talents");
  } finally {
    await app.close();
  }
});

test("cantine en anglais : onglets, recherche de talent, ingrédients sans badge « nom FR à confirmer »", async () => {
  const app = await launchEn();
  const { page } = app;
  try {
    await page.getByTestId("sidebar-canteen").click();
    const canteen = page.getByTestId("canteen-page");
    await expect(canteen.getByRole("heading", { level: 2 })).toHaveText("Canteen");
    await expect(page.getByTestId("canteen-tab-search")).toHaveText("Find a skill");
    await expect(page.getByTestId("canteen-tab-compose")).toHaveText("Compose a meal");
    await expect(page.getByTestId("canteen-tab-ingredients")).toHaveText("Ingredients");
    await expect(page.getByTestId("canteen-skill-search")).toHaveAttribute("placeholder", "Skill name");
    await page.getByTestId("canteen-skill-search").fill("carver");
    await page.locator('[data-testid="canteen-skill-option"][data-id="mh4u:felyne_skill:11"]').click();
    const detail = page.getByTestId("canteen-skill-detail");
    await expect(detail.getByRole("heading", { level: 3 })).toHaveText("Felyne Carver (Hi)");
    await expect(detail.getByTestId("canteen-daily-combos")).toContainText("Possible via the daily skill");
    await expect(canteen).toContainText("Canteen rules");
    await expect(canteen).not.toContainText("Possible via le talent du jour");
    await expect(canteen).not.toContainText("non vérifié");
    await expect(page.getByTestId("canteen-rules")).toContainText("Ingredient level");

    await page.getByTestId("canteen-tab-ingredients").click();
    await expect(page.getByTestId("canteen-ingredients-count")).toHaveText(/^\d+ \/ 24 unlocked$/);
    const popo = page.locator('[data-testid="canteen-ingredient"][data-id="mh4u:food_ingredient:2"]');
    await expect(popo).toContainText("Popo Tongue");
    await expect(popo).toContainText("level");
    await expect(popo).not.toContainText("nom FR à confirmer");
    await expect(popo).not.toContainText("FR name to confirm");
    await expect(canteen).not.toContainText("débloqués");
  } finally {
    await app.close();
  }
});

test("tour de l'appli en anglais : aucun mot repère français dans chaque écran", async () => {
  const app = await launchEn();
  const { page } = app;
  try {
    const frenchWords = ["Chargement", "Aucun", "Ajouter", "Supprimer", "Quêtes", "Objectifs", "Matériaux"];
    const entries = [
      "monster", "item", "weapon", "armor", "skill", "quest", "comparator", "collection", "farm", "progression", "builds", "canteen",
    ];
    const MARKERS: Record<string, string> = {
      monster: '[data-testid="list-item"]', item: '[data-testid="list-item"]', weapon: '[data-testid="list-item"]',
      armor: '[data-testid="list-item"]', skill: '[data-testid="list-item"]', quest: '[data-testid="list-item"]',
      comparator: '[data-testid="comparator-page"]', collection: '[data-testid="collection-page"]', farm: '[data-testid="farm-page"]',
      progression: '[data-testid="progression-page"]', builds: '[data-testid="builds-page"]', canteen: '[data-testid="canteen-page"]',
    };
    for (const entry of entries) {
      await page.getByTestId(`sidebar-${entry}`).click();
      await expect(page.getByTestId(`sidebar-${entry}`)).toHaveClass(/active/);
      await expect(page.locator("main")).toBeVisible();
      // Un test négatif passe sur un écran encore vide : on attend d'abord le contenu chargé (un repère positif par écran).
      await expect(page.locator("main").locator(MARKERS[entry]).first(), `${entry} : écran chargé`).toBeVisible();
      await expect(page.locator("main")).not.toContainText("Loading…");
      await expect(page.locator("main")).not.toContainText("Chargement");
      for (const word of frenchWords) {
        await expect(page.locator("main"), `${entry} : « ${word} »`).not.toContainText(word);
      }
    }
    // Les hypothèses de calcul s'ouvrent dans un panneau, hors de `main`.
    await openSettings(page, "calculations");
    const panel = page.getByTestId("settings-panel");
    await expect(panel).toContainText("Calculation assumptions");
    for (const word of frenchWords) await expect(panel, `assumptions : « ${word} »`).not.toContainText(word);
  } finally {
    await app.close();
  }
});

test("changement de langue en direct : les coups du comparateur passent en anglais sans quitter la page", async () => {
  const dataDir = makeTempDir("mhapp-data-");
  copyFileSync(join(import.meta.dirname, "..", "fixtures", "test.game.db"), join(dataDir, "mh4u.game.db"));
  const app = await launchApp({ dataDir, userDir: makeTempDir("mhapp-user-") });
  const { page } = app;
  try {
    await expect(page.locator(".home")).toBeVisible();
    await page.getByTestId("sidebar-comparator").click();
    await page.getByTestId("comparator-monster").fill("Rathalos");
    await page.getByTestId("config-weapon").first().fill("Volto test · Volto-hache");
    await expect(page.getByTestId("results-table")).toBeVisible();
    const move = page.getByTestId("config-move");
    await expect(move.locator("option", { hasText: "Double taille chargée" })).toHaveCount(1);
    await move.selectOption("mh4u:move:cb_sword_double");
    await expect(page.getByTestId("result-move")).toHaveText("Double taille chargée");
    await openSettings(page);
    await page.getByTestId("lang-en").click();
    await closeSettings(page);
    await expect(page.getByTestId("comparator-page")).toBeVisible();
    await expect(move.locator("option", { hasText: "Sword: Charged Double Slash" })).toHaveCount(1);
    await expect(page.getByTestId("result-move")).toHaveText("Sword: Charged Double Slash");
    await expect(move).toHaveValue("mh4u:move:cb_sword_double");
  } finally {
    await app.close();
  }
});

test("builds en anglais : mention « not yet available » sur une pièce choisie", async () => {
  const app = await launchEn();
  const { page } = app;
  try {
    await page.getByTestId("sidebar-builds").click();
    await page.getByTestId("build-new").click();
    const marked = page.locator("#build-list-Head option[value$=' — not yet available']").first();
    await expect(marked).toBeAttached();
    const label = (await marked.getAttribute("value")) ?? "";
    await page.getByTestId("build-pick-Head").fill(label);
    await expect(page.getByTestId("build-craft-Head")).toHaveText("not yet available");
    await expect(page.getByTestId("build-pick-Head")).toHaveValue(label.replace(" — not yet available", ""));
  } finally {
    await app.close();
  }
});
