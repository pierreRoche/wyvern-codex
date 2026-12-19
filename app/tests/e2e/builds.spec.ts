import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { launchApp, makeTempDir, removeTempDirs } from "./harness";

test.afterEach(removeTempDirs);
const DATA = join(import.meta.dirname, "..", "..", "..", "data");
// Set Rathalos Rang Bas Lame : Attaque 15, Feu 7, Restaurer -10 (Kiranico).
const RATHALOS: [string, string, string][] = [
  ["Head", "Heaume Rathalos", "mh4u:armor:2240"],
  ["Body", "Cotte Rathalos", "mh4u:armor:2241"],
  ["Arms", "Avant-bras Rathalos", "mh4u:armor:2242"],
  ["Waist", "Tassette Rathalos", "mh4u:armor:2243"],
  ["Legs", "Grèves Rathalos", "mh4u:armor:2244"],
];

async function launch(userDir = makeTempDir("mhapp-user-")) {
  const app = await launchApp({ dataDir: DATA, userDir });
  await expect(app.page.locator(".home")).toBeVisible();
  return app;
}

async function openBuilds(page: Page) {
  await page.getByTestId("sidebar-builds").click();
  await expect(page.getByTestId("builds-page")).toBeVisible();
}

async function pick(page: Page, slot: string, label: string, id: string) {
  await page.getByTestId(`build-pick-${slot}`).fill(label);
  await expect(page.getByTestId(`build-row-${slot}`)).toHaveAttribute("data-id", id);
}

const skill = (page: Page, name: string) => page.getByTestId("build-skill").filter({ hasText: name });

test("builds : composer un build, ajouter un talisman, envoyer au comparateur ; retrouvé au redémarrage", async () => {
  const userDir = makeTempDir("mhapp-user-");
  let app = await launch(userDir);
  try {
    const page = app.page;
    await openBuilds(page);
    await expect(page.getByTestId("builds-empty")).toBeVisible();
    await page.getByTestId("build-new").click();
    await expect(page.getByTestId("build-select").locator("option:checked")).toHaveText("Build 1");
    for (const [slot, name, id] of RATHALOS) await pick(page, slot, name, id);
    // Un talent s'active ; un talent négatif en rouge ; distance au palier suivant ; défense et résistances.
    await expect(skill(page, "Attaque +2")).toBeVisible();
    await expect(page.locator('[data-testid="build-skill"][data-negative="true"]')).toHaveText("Restauration -");
    await expect(page.locator('[data-testid="build-tree"][data-id="mh4u:skilltree:31"]')).toHaveText("Attaque 15/20 : encore 5");
    await expect(page.getByTestId("build-defense")).toHaveText("Défense 115 → 625");
    await expect(page.getByTestId("build-res-dragon")).toHaveText("Dragon -15");
    // Talisman Attaque +5 sans emplacement : 20 points, Attaque +3.
    await page.getByTestId("talisman-add").click();
    await page.getByTestId("talisman-name").fill("Talisman test");
    await page.getByTestId("talisman-tree1").selectOption({ label: "Attaque" });
    await page.getByTestId("talisman-points1").fill("5");
    await page.getByTestId("talisman-save").click();
    await expect(page.getByTestId("talisman-item")).toHaveCount(1);
    await page.getByTestId("build-talisman").selectOption({ label: "Talisman test (Attaque +5)" });
    await expect(skill(page, "Attaque +3")).toBeVisible();
    await expect(skill(page, "Attaque +2")).toHaveCount(0);
    // Pièce non forgée : « + objectif ».
    await expect(page.getByTestId("build-unforged-Head")).toBeVisible();
    await page.getByTestId("build-goal-Head").click();
    await expect(page.getByTestId("build-goal-Head")).toHaveAttribute("aria-pressed", "true");
    // Envoi au comparateur : nouvelle configuration avec l'arme et Attaque +3.
    await pick(page, "weapon", "Casca Daora · Volto-hache", "mh4u:weapon:6705");
    await expect(page.getByTestId("build-comparator-ignored")).toContainText("Restauration -");
    // « Seulement mes pièces forgées » : restauré après redémarrage (vérifié plus bas).
    await page.getByTestId("build-forged-only").check();
    await expect(page.getByTestId("build-forged-only")).toBeChecked();
    await page.getByTestId("build-send").click();
    await expect(page.getByTestId("comparator-page")).toBeVisible();
    await expect(page.getByTestId("config-column")).toHaveCount(2);
    const column = page.getByTestId("config-column").nth(1);
    await expect(column.getByTestId("config-name")).toHaveValue("Build 1");
    await expect(column.getByTestId("config-weapon")).toHaveValue("Casca Daora · Volto-hache");
    await expect(column.getByTestId("config-modifier-mh4u:modifier:attack_up_l")).toBeChecked();
  } finally {
    await app.close();
  }
  app = await launch(userDir);
  try {
    const page = app.page;
    await openBuilds(page);
    await expect(page.getByTestId("build-select").locator("option:checked")).toHaveText("Build 1");
    await expect(page.getByTestId("build-pick-Head")).toHaveValue("Heaume Rathalos — pas encore accessible");
    await expect(page.getByTestId("talisman-item")).toHaveCount(1);
    await expect(skill(page, "Attaque +3")).toBeVisible();
    await expect(page.getByTestId("build-goal-Head")).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByTestId("build-forged-only")).toBeChecked();
    await page.getByTestId("sidebar-comparator").click();
    await expect(page.getByTestId("config-column")).toHaveCount(2);
  } finally {
    await app.close();
  }
});

test("builds : « Essayer dans un build » depuis la collection, « seulement mes pièces forgées », cohérence du profil", async () => {
  const app = await launch();
  try {
    const page = app.page;
    await page.getByTestId("sidebar-collection").click();
    await expect(page.getByTestId("collection-total")).toBeVisible();
    await page.getByTestId("collection-tab-armor").click();
    await page.getByTestId("armor-forged-mh4u:armor:2240").click();
    await expect(page.getByTestId("armor-forged-mh4u:armor:2240")).toHaveAttribute("aria-pressed", "true");
    await page.getByTestId("armor-try-mh4u:armor:2241").click();
    await expect(page.getByTestId("builds-page")).toBeVisible();
    await expect(page.getByTestId("build-pick-Body")).toHaveValue("Cotte Rathalos");
    const heads = page.locator("#build-list-Head option");
    await expect.poll(() => heads.count()).toBeGreaterThan(1);
    await page.getByTestId("build-forged-only").check();
    await expect(heads).toHaveCount(1);
    await expect(heads.first()).toHaveAttribute("value", "Heaume Rathalos — pas encore accessible");
    await pick(page, "Head", "Heaume Rathalos", "mh4u:armor:2240");
    await expect(page.getByTestId("build-unforged-Head")).toHaveCount(0);
    await expect(page.getByTestId("build-unforged-Body")).toBeVisible();
    await page.getByTestId("build-recipe-Body").click();
    await expect(page.getByTestId("build-recipe-list-Body").getByRole("button").first()).toBeVisible();
    await page.getByTestId("build-hunter").selectOption("Gunner");
    await expect(heads).toHaveCount(0);
    await expect(page.getByTestId("build-warning").filter({ hasText: "« Cotte Rathalos » : pièce réservée aux Lames." })).toHaveCount(1);
  } finally {
    await app.close();
  }
});

test("builds : joyau retiré quand la pièce change ; dupliquer, renommer, supprimer", async () => {
  const app = await launch();
  try {
    const page = app.page;
    await openBuilds(page);
    await page.getByTestId("build-new").click();
    await pick(page, "Arms", "Avant-bras Rathalos", "mh4u:armor:2242");
    await page.getByTestId("build-jewel-add-Arms").selectOption("mh4u:decoration:1631");
    await expect(page.getByTestId("build-jewel-Arms")).toHaveCount(1);
    await expect(page.getByTestId("build-jewel-add-Arms")).toHaveCount(0);
    await pick(page, "Arms", "Avant-bras Kut-Ku", "mh4u:armor:2142");
    await expect(page.getByTestId("build-jewel-Arms")).toHaveCount(0);
    await expect(page.getByTestId("build-warning").filter({ hasText: "Joyau « Joyau Attaque 1 » retiré (Bras) : plus de place." })).toHaveCount(1);
    const checked = page.getByTestId("build-select").locator("option:checked");
    await page.getByTestId("build-duplicate").click();
    await expect(checked).toHaveText("Build 1 (copie)");
    await page.getByTestId("build-rename").click();
    await page.getByTestId("build-rename-input").fill("Mon build");
    await page.getByTestId("build-rename-ok").click();
    await expect(checked).toHaveText("Mon build");
    await expect(page.getByTestId("build-pick-Arms")).toHaveValue("Avant-bras Kut-Ku — pas encore accessible");
    await page.getByTestId("build-delete").click();
    await expect(page.getByTestId("build-delete-confirm")).toContainText("Mon build");
    await page.getByTestId("build-delete-ok").click();
    await expect(page.getByTestId("build-select").locator("option")).toHaveCount(1);
    await expect(checked).toHaveText("Build 1");
  } finally {
    await app.close();
  }
});

test("builds : l'assembleur signale une pièce pas encore accessible et un joyau de recette inconnue", async () => {
  const app = await launch();
  try {
    const page = app.page;
    await openBuilds(page);
    await page.getByTestId("build-new").click();
    // Progression vide : une partie des pièces demande une quête pas encore faite.
    const marked = page.locator("#build-list-Head option[value$=' — pas encore accessible']").first();
    await expect(marked).toBeAttached();
    const label = (await marked.getAttribute("value")) ?? "";
    const name = label.replace(" — pas encore accessible", "");
    await page.getByTestId("build-pick-Head").fill(label);
    await expect(page.getByTestId("build-craft-Head")).toHaveText("pas encore accessible");
    // Le champ garde le libellé de la liste, et le nom seul reste accepté à la saisie.
    await expect(page.getByTestId("build-pick-Head")).toHaveValue(label);
    await page.getByTestId("build-clear-Head").click();
    await page.getByTestId("build-pick-Head").fill(name);
    await expect(page.getByTestId("build-craft-Head")).toHaveText("pas encore accessible");
    // Joyau de recette inconnue, dans la liste d'ajout d'une pièce à emplacements.
    await pick(page, "Arms", "Avant-bras Rathalos", "mh4u:armor:2242");
    const unknown = page.getByTestId("build-jewel-add-Arms").locator("option", { hasText: "— recette inconnue" }).first();
    await expect(unknown).toBeAttached();
    const jewelId = (await unknown.getAttribute("value")) ?? "";
    await page.getByTestId("build-jewel-add-Arms").selectOption(jewelId);
    await expect(page.getByTestId("build-jewel-craft-Arms")).toHaveText("recette inconnue");
    await expect(page.getByTestId("build-jewel-Arms")).toHaveAttribute("title", "recette inconnue");
  } finally {
    await app.close();
  }
});
