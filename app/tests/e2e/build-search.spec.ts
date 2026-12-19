// app/tests/e2e/build-search.spec.ts
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { launchApp, makeTempDir, removeTempDirs } from "./harness";

test.afterEach(removeTempDirs);
const DATA = join(import.meta.dirname, "..", "..", "..", "data");

async function launch(userDir: string) {
  const app = await launchApp({ dataDir: DATA, userDir });
  await expect(app.page.locator(".home")).toBeVisible();
  return app;
}

async function openSearch(page: Page) {
  await page.getByTestId("sidebar-builds").click();
  await expect(page.getByTestId("builds-page")).toBeVisible();
  await page.getByTestId("builds-tab-search").click();
  await expect(page.getByTestId("search-tab")).toBeVisible();
}

async function addSkill(page: Page, label: string) {
  const before = await page.getByTestId("search-skill").count();
  await page.getByTestId("search-skill-add").fill(label);
  await expect(page.getByTestId("search-skill")).toHaveCount(before + 1);
}

test("recherche : demande → résultats → « Ouvrir dans l'assembleur » (mêmes talents) ; demande retrouvée au redémarrage", async () => {
  const userDir = makeTempDir("mhapp-user-");
  let app = await launch(userDir);
  try {
    const page = app.page;
    await openSearch(page);
    await expect(page.getByTestId("search-run")).toBeDisabled();
    await expect(page.getByTestId("search-need-skill")).toBeVisible();
    await page.getByTestId("search-rank").selectOption("G");
    // La Progression est vide : le filtre « fabricable » (actif par défaut) écarterait tout ce qui demande une quête.
    await page.getByTestId("search-craftable-only").uncheck();
    await addSkill(page, "Attaque +3 (Attaque 20)");
    await expect(page.getByTestId("search-need-skill")).toHaveCount(0);
    await page.getByTestId("search-run").click();
    await expect(page.getByTestId("search-status")).toHaveAttribute("data-state", "complete");
    await expect(page.getByTestId("search-status")).toHaveText("50 builds trouvés.");
    await expect(page.getByTestId("search-result")).toHaveCount(50);
    const first = page.getByTestId("search-result").first();
    await expect(first.getByTestId("search-result-defense")).toHaveText("Défense 600 → 780");
    const skills = await first.getByTestId("search-result-skill").allTextContents();
    expect(skills).toContain("Attaque +3");
    await first.getByTestId("search-open").click();
    await expect(page.getByTestId("build-select").locator("option:checked")).toHaveText("Recherche 1");
    await expect(page.getByTestId("build-pick-Head")).toHaveValue("Tête Wroth");
    await expect(page.getByTestId("build-skill")).toHaveText(skills);
  } finally {
    await app.close();
  }
  app = await launch(userDir);
  try {
    const page = app.page;
    await openSearch(page);
    await expect(page.getByTestId("search-rank")).toHaveValue("G");
    await expect(page.getByTestId("search-skill")).toHaveText(["Attaque +3 (Attaque 20)×"]);
    await expect(page.getByTestId("search-result")).toHaveCount(0);
    await page.getByTestId("builds-tab-assembler").click();
    await expect(page.getByTestId("build-select").locator("option:checked")).toHaveText("Recherche 1");
  } finally {
    await app.close();
  }
});

test("recherche : annulation d'une recherche longue ; diagnostic d'une demande impossible", async () => {
  const app = await launch(makeTempDir("mhapp-user-"));
  try {
    const page = app.page;
    await openSearch(page);
    // Cinq talents, tous les rangs, aucun talent négatif, tri par nombre de joyaux : recherche qui dure bien plus que le clic sur « Annuler ».
    for (const label of ["Attaque +2 (Attaque 15)", "Œil critique +1 (Expert 10)", "Tranchant + (Tranchant 10)", "Garde +1 (Garde 10)", "Esquive + (Esquive 10)"]) {
      await addSkill(page, label);
    }
    await page.getByTestId("search-craftable-only").uncheck();
    await page.getByTestId("search-no-negative").check();
    await page.getByTestId("search-sort").selectOption("jewels");
    await page.getByTestId("search-run").click();
    // Le bouton « Annuler » doit exister (recherche en cours) et le clic doit avoir lieu : pas de repli sur une recherche terminée.
    await page.getByTestId("search-cancel").click({ timeout: 5_000 });
    const status = page.getByTestId("search-status");
    await expect(status).toHaveAttribute("data-state", "cancelled");
    await expect(status).toContainText("Recherche annulée : résultats partiels");
    await expect(page.getByTestId("search-cancel")).toHaveCount(0);
    await expect(page.getByTestId("search-run")).toBeEnabled();
    // Demande impossible : Vision critique (Expert 30) en Rang Bas.
    for (let n = await page.getByTestId("search-skill-remove").count(); n > 0; n--) await page.getByTestId("search-skill-remove").first().click();
    await page.getByTestId("search-no-negative").uncheck();
    await page.getByTestId("search-rank").selectOption("LR");
    await addSkill(page, "Vision critique (Expert 30)");
    await page.getByTestId("search-run").click();
    await expect(page.getByTestId("search-status")).toHaveText("Aucun build ne répond à la demande.");
    await expect(page.getByTestId("search-diagnosis-line")).toHaveText(["Vision critique (Expert 30) impossible avec ces filtres : au mieux 28 points."]);
  } finally {
    await app.close();
  }
});

test("recherche : cases de fabrication, nombre d'écartés, rappel Progression, diagnostic des filtres lancés", async () => {
  const app = await launch(makeTempDir("mhapp-user-"));
  try {
    const page = app.page;
    await openSearch(page);
    await expect(page.getByTestId("search-craftable-only")).toBeChecked();
    await expect(page.getByTestId("search-no-event")).toBeChecked();
    await expect(page.getByTestId("search-excluded")).toContainText("écartés");
    await expect(page.getByTestId("search-tick-progression")).toBeVisible();
    await page.getByTestId("search-craftable-only").uncheck();
    await expect(page.getByTestId("search-tick-progression")).toHaveCount(0);
    await page.getByTestId("search-no-event").uncheck();
    await expect(page.getByTestId("search-excluded")).toHaveCount(0);
    await page.getByTestId("search-craftable-only").check();
    // Demande impossible : le diagnostic cite les filtres de la recherche lancée, pas les cases changées ensuite.
    await page.getByTestId("search-rank").selectOption("LR");
    await addSkill(page, "Vision critique (Expert 30)");
    await page.getByTestId("search-run").click();
    await expect(page.getByTestId("search-status")).toHaveText("Aucun build ne répond à la demande.");
    await expect(page.getByTestId("search-diag-craft")).toContainText("Filtres de fabrication actifs");
    await page.getByTestId("search-craftable-only").uncheck();
    await expect(page.getByTestId("search-diag-craft")).toContainText("Filtres de fabrication actifs");
  } finally {
    await app.close();
  }
});

test("recherche : Progression vide, aucune pièce de fin de jeu ; décocher « fabricable » la fait revenir", async () => {
  const app = await launch(makeTempDir("mhapp-user-"));
  try {
    const page = app.page;
    await openSearch(page);
    // « Affliction +1 (Affliction 10) », tous rangs : sur la vraie base, 50 résultats avec le filtre dont aucune pièce de fin de jeu,
    // 50 sans le filtre dont 31 en portent (Nerscylla X et Z, armures impériales, Mizuha et fantasque X : matériaux de quêtes pas encore débloquées).
    const lateGame = /(Nerscylla|impériale|Mizuha|fantasque) [XZ]/;
    await expect(page.getByTestId("search-craftable-only")).toBeChecked();
    await expect(page.getByTestId("search-no-event")).toBeChecked();
    // La Progression est chargée quand la ligne des écartés est calculée.
    await expect(page.getByTestId("search-excluded")).toContainText("écartés");
    await addSkill(page, "Affliction +1 (Affliction 10)");
    await page.getByTestId("search-run").click();
    await expect(page.getByTestId("search-status")).toHaveAttribute("data-state", "complete");
    const filtered = await page.getByTestId("search-result").allTextContents();
    // Sans résultat, l'assertion négative serait vide.
    expect(filtered.length).toBeGreaterThan(0);
    expect(filtered.some((t) => lateGame.test(t))).toBe(false);

    await page.getByTestId("search-craftable-only").uncheck();
    await page.getByTestId("search-run").click();
    await expect(page.getByTestId("search-status")).toHaveAttribute("data-state", "complete");
    await expect(page.getByTestId("search-result").first()).toBeVisible();
    const all = await page.getByTestId("search-result").allTextContents();
    expect(all.length).toBeGreaterThan(0);
    expect(all.some((t) => lateGame.test(t))).toBe(true);
  } finally {
    await app.close();
  }
});

test("recherche : une pièce forgée n'est jamais écartée, même sans quête cochée dans Progression", async () => {
  const app = await launch(makeTempDir("mhapp-user-"));
  try {
    const page = app.page;
    await openSearch(page);
    const excludedPieces = async () => {
      const text = (await page.getByTestId("search-excluded").textContent()) ?? "";
      return Number(/^(\d+) pi/.exec(text)?.[1]);
    };
    await expect(page.getByTestId("search-excluded")).toContainText("écartés");
    const before = await excludedPieces();
    expect(before).toBeGreaterThan(0);
    // « Heaume Rathalos » demande une quête pas encore faite : écarté tant qu'il n'est pas forgé.
    await page.getByTestId("sidebar-collection").click();
    await expect(page.getByTestId("collection-total")).toBeVisible();
    await page.getByTestId("collection-tab-armor").click();
    await page.getByTestId("armor-forged-mh4u:armor:2240").click();
    await expect(page.getByTestId("armor-forged-mh4u:armor:2240")).toHaveAttribute("aria-pressed", "true");
    await openSearch(page);
    await expect(page.getByTestId("search-excluded")).toContainText("écartés");
    await expect.poll(excludedPieces).toBe(before - 1);
  } finally {
    await app.close();
  }
});
