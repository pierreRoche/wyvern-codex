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
    await expect(page.getByTestId("build-pick-Head")).toHaveValue("Heaume Rathalos");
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
    // Pièce forgée : jamais signalée, même si ses matériaux ne sont pas encore accessibles (Progression vide).
    await expect(heads.first()).toHaveAttribute("value", "Heaume Rathalos");
    await pick(page, "Head", "Heaume Rathalos", "mh4u:armor:2240");
    await expect(page.getByTestId("build-unforged-Head")).toHaveCount(0);
    await expect(page.getByTestId("build-craft-Head")).toHaveCount(0);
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
    await expect(page.getByTestId("build-pick-Arms")).toHaveValue("Avant-bras Kut-Ku");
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
    // Choisi par le libellé avec mention, le champ affiche le nom seul ; le badge porte la mention.
    await expect(page.getByTestId("build-pick-Head")).toHaveValue(name);
    // Même pièce choisie à nouveau par son libellé : le champ revient au nom seul.
    await page.getByTestId("build-pick-Head").fill("x");
    await page.getByTestId("build-pick-Head").fill(label);
    await expect(page.getByTestId("build-pick-Head")).toHaveValue(name);
    await page.getByTestId("build-clear-Head").click();
    await page.getByTestId("build-pick-Head").fill(name);
    await expect(page.getByTestId("build-craft-Head")).toHaveText("pas encore accessible");
    await expect(page.getByTestId("build-pick-Head")).toHaveValue(name);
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

/** Noms (sans mention) des options de la liste d'un emplacement. */
async function optionNames(page: Page, slot: string) {
  const values = await page.locator(`#build-list-${slot} option`).evaluateAll((os) => os.map((o) => o.getAttribute("value") ?? ""));
  return values.map((v) => v.split(" — ")[0]);
}

test("builds : saisie au clavier à travers le nom d'une autre pièce marquée ; mention « événement »", async () => {
  const app = await launch();
  try {
    const page = app.page;
    await openBuilds(page);
    await page.getByTestId("build-new").click();
    const names = await optionNames(page, "Head");
    // Un nom qui est le début d'un autre nom : la saisie passe par la première pièce avant d'atteindre la seconde.
    // La plus courte doit porter une mention : c'est elle que la saisie traverse.
    const values = await page.locator("#build-list-Head option").evaluateAll((os) => os.map((o) => o.getAttribute("value") ?? ""));
    const marked = new Set(values.filter((v) => v.includes(" — ")).map((v) => v.split(" — ")[0]));
    const short = names.find((n) => marked.has(n) && names.some((m) => m !== n && m.startsWith(`${n} `)));
    expect(short).toBeTruthy();
    const long = names.find((m) => m !== short && m.startsWith(`${short} `))!;
    const input = page.getByTestId("build-pick-Head");
    await input.pressSequentially(long, { delay: 20 });
    await expect(page.getByTestId("build-row-Head")).toHaveAttribute("data-id", /.+/);
    await expect(input).toHaveValue(long);
    await expect(page.getByTestId("build-pick-Head")).toHaveValue(long);

    // Pièce d'événement réelle : mention « événement » (elle l'emporte sur « pas encore accessible »).
    let found = false;
    for (const slot of ["Head", "Body", "Arms", "Waist", "Legs"]) {
      const ev = page.locator(`#build-list-${slot} option[value$=' — événement']`).first();
      if ((await ev.count()) === 0) continue;
      const label = (await ev.getAttribute("value")) ?? "";
      await page.getByTestId(`build-pick-${slot}`).fill(label);
      await expect(page.getByTestId(`build-craft-${slot}`)).toHaveText("événement");
      await expect(page.getByTestId(`build-pick-${slot}`)).toHaveValue(label.replace(" — événement", ""));
      found = true;
      break;
    }
    expect(found).toBe(true);
  } finally {
    await app.close();
  }
});

test("builds : une pièce du Camelot wyvérien devient accessible quand la quête de l'échange est faite", async () => {
  const app = await launch();
  try {
    const page = app.page;
    const option = (value: string) => page.locator(`#build-list-Head option[value="${value}"]`);
    await openBuilds(page);
    await page.getByTestId("build-new").click();
    await expect(option("Heaume Arzuros — pas encore accessible")).toBeAttached();
    await page.keyboard.press("Control+K");
    await page.getByTestId("search-input").fill("Primate primaire");
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("entity-name")).toHaveText("Primate primaire");
    await page.getByTestId("quest-done").check();
    await expect(page.getByTestId("quest-done")).toBeChecked();
    await page.getByTestId("sidebar-builds").click();
    await expect(option("Heaume Arzuros — pas encore accessible")).toHaveCount(0);
    await expect(page.locator('#build-list-Head option[value^="Heaume Arzuros"]')).toBeAttached();
  } finally {
    await app.close();
  }
});
