import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { launchApp, makeTempDir, removeTempDirs } from "./harness";

test.afterEach(removeTempDirs);
const DATA = join(import.meta.dirname, "..", "..", "..", "data");

async function launch(userDir = makeTempDir("mhapp-user-")) {
  const app = await launchApp({ dataDir: DATA, userDir });
  await expect(app.page.locator(".home")).toBeVisible();
  return app;
}

async function addGoal(page: Page) {
  await page.keyboard.press("Control+K");
  await page.getByTestId("search-input").fill("galvanisecte");
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("entity-name")).toHaveText("Galvanisecte");
  await page.getByTestId("weapon-progress-goal").click();
  await expect(page.getByTestId("weapon-progress-goal")).toHaveAttribute("aria-pressed", "true");
}

test("farm : objectif → matériaux et plan ; stock saisi et arrondi ; mémorisé au redémarrage", async () => {
  const userDir = makeTempDir("mhapp-user-");
  let app = await launch(userDir);
  let itemId = "";
  let expected = "";
  try {
    await addGoal(app.page);
    await app.page.getByTestId("sidebar-farm").click();
    await expect(app.page.getByTestId("farm-page")).toBeVisible();
    await expect(app.page.getByTestId("farm-goal-count")).toHaveText("(1 pris en compte sur 1)");
    await expect(app.page.getByTestId("farm-step").first()).toBeVisible();
    const totalBefore = Number(await app.page.getByTestId("farm-total").getAttribute("data-runs"));
    const line = app.page.getByTestId("farm-line").first();
    itemId = (await line.getAttribute("data-id"))!;
    const need = Number(await line.getAttribute("data-need"));
    expected = String(Math.min(3, need));
    const qty = line.getByTestId("farm-qty");
    await qty.fill("2,6");
    await qty.press("Enter");
    await expect(app.page.locator(`[data-testid="farm-line"][data-id="${itemId}"] [data-testid="farm-qty"]`)).toHaveValue(expected);
    // Stock saisi → plan plus court.
    await expect.poll(async () => Number(await app.page.getByTestId("farm-total").getAttribute("data-runs"))).toBeLessThan(totalBefore);
    await app.page.getByTestId("farm-margin").selectOption("large");
    await expect(app.page.getByTestId("farm-margin")).toHaveValue("large");
    await app.page.getByTestId("farm-qty").first().fill("abc");
    await app.page.getByTestId("farm-qty").first().press("Enter");
    await expect(app.page.getByTestId("farm-qty").first()).toHaveAttribute("aria-invalid", "true");
  } finally {
    await app.close();
  }
  app = await launch(userDir);
  try {
    await app.page.getByTestId("sidebar-farm").click();
    await expect(app.page.locator(`[data-testid="farm-line"][data-id="${itemId}"] [data-testid="farm-qty"]`)).toHaveValue(expected);
    await expect(app.page.getByTestId("farm-margin")).toHaveValue("large");
  } finally {
    await app.close();
  }
});

test("farm : sans objectif ; accès depuis la liste de courses ; filtre 1 seul monstre", async () => {
  const app = await launch();
  try {
    await app.page.getByTestId("sidebar-farm").click();
    await expect(app.page.getByTestId("farm-empty")).toBeVisible();
    await addGoal(app.page);
    await app.page.getByTestId("sidebar-collection").click();
    await expect(app.page.getByTestId("collection-total")).toBeVisible();
    await app.page.getByTestId("open-shopping").click();
    await app.page.getByTestId("open-farm").click();
    await expect(app.page.getByTestId("farm-plan")).toBeVisible();
    await expect(app.page.getByTestId("farm-step").first()).toBeVisible();
    const stepNames = () => app.page.locator('[data-testid="farm-step"] > [data-testid="entity-link"]').allTextContents();
    const before = await stepNames();
    await app.page.getByTestId("filter-single-monster").click();
    await expect(app.page.getByTestId("filter-single-monster")).toHaveAttribute("aria-pressed", "true");
    await expect(app.page.getByTestId("farm-total")).toBeVisible();
    // Le filtre « 1 seul monstre » change le plan de la Galvanisecte.
    await expect.poll(stepNames).not.toEqual(before);
  } finally {
    await app.close();
  }
});

test("farm : flèches ±1 et case « J'ai tout » sur une ligne de stock", async () => {
  const app = await launch();
  try {
    await addGoal(app.page);
    await app.page.getByTestId("sidebar-farm").click();
    const first = app.page.getByTestId("farm-line").first();
    const itemId = (await first.getAttribute("data-id"))!;
    const need = Number(await first.getAttribute("data-need"));
    const line = app.page.locator(`[data-testid="farm-line"][data-id="${itemId}"]`);
    const qty = line.getByTestId("farm-qty");
    await expect(qty).toHaveValue("0");
    await expect(line.getByTestId("farm-qty-down")).toBeDisabled();
    await line.getByTestId("farm-qty-up").click();
    await expect(qty).toHaveValue("1");
    if (need > 1) {
      await line.getByTestId("farm-qty-up").click();
      await expect(qty).toHaveValue("2");
      await line.getByTestId("farm-qty-down").click();
      await expect(qty).toHaveValue("1");
    }
    // « J'ai tout » : quantité = besoin, ligne complète ; décocher rend la quantité d'avant.
    await line.getByTestId("farm-all").check();
    await expect(qty).toHaveValue(String(need));
    await expect(line.getByTestId("farm-line-status")).toHaveText("✓ complet");
    await expect(line.getByTestId("farm-qty-up")).toBeDisabled();
    await line.getByTestId("farm-all").uncheck();
    await expect(qty).toHaveValue(need > 1 ? "1" : "0");
  } finally {
    await app.close();
  }
});

test("farm : section Objectifs, écarter un objectif du farm (mémorisé) puis le retirer", async () => {
  const userDir = makeTempDir("mhapp-user-");
  let app = await launch(userDir);
  try {
    await addGoal(app.page);
    await app.page.getByTestId("sidebar-farm").click();
    const goal = app.page.getByTestId("farm-goal");
    await expect(goal).toHaveCount(1);
    await expect(goal).toContainText("Galvanisecte");
    await expect(app.page.getByTestId("farm-line").first()).toBeVisible();
    await goal.getByTestId("farm-goal-include").uncheck();
    await expect(app.page.getByTestId("farm-goal-count")).toHaveText("(0 pris en compte sur 1)");
    await expect(app.page.getByTestId("farm-none-included")).toBeVisible();
    await expect(app.page.getByTestId("farm-line")).toHaveCount(0);
  } finally {
    await app.close();
  }
  app = await launch(userDir);
  try {
    await app.page.getByTestId("sidebar-farm").click();
    await expect(app.page.getByTestId("farm-goal-include")).not.toBeChecked();
    await app.page.getByTestId("farm-goal-include").check();
    await expect(app.page.getByTestId("farm-line").first()).toBeVisible();
    await app.page.getByTestId("farm-goal-remove").click();
    await expect(app.page.getByTestId("farm-goal")).toHaveCount(0);
    await expect(app.page.getByTestId("farm-empty")).toBeVisible();
  } finally {
    await app.close();
  }
});

test("farm : matériau d'échange → matériau à donner, échange à débloquer, puis débloqué", async () => {
  const app = await launch();
  try {
    const page = app.page;
    const line = (id: string) => page.locator(`[data-testid="farm-line"][data-id="mh4u:item:${id}"]`);
    // Diadème Miralis : 4 Écailles (contre 4 Remparts Gogmazios) et 2 Fonderies Dire Miralis (contre 2 Lacéreurs).
    await page.keyboard.press("Control+K");
    await page.getByTestId("search-input").fill("Diadème Miralis");
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("entity-name")).toHaveText("Diadème Miralis");
    await page.getByTestId("armor-progress-goal").click();
    await page.getByTestId("sidebar-farm").click();
    await expect(line("1074")).toHaveAttribute("data-need", "4");
    await expect(line("1077")).toHaveAttribute("data-need", "2");
    await expect(line("1074").getByTestId("farm-line-note")).toContainText("4 à échanger contre Écaille Dire Miralis");
    await expect(line("1219").getByTestId("farm-line-note")).toHaveText("par échange");
    const unlocks = page.getByTestId("farm-unlock");
    await expect(unlocks).toHaveCount(1); // les deux échanges s'ouvrent par la même quête
    await expect(unlocks).toContainText("Avancé : Dieu destructeur");
    await expect(page.getByTestId("farm-step").first()).toBeVisible();
    await expect(page.getByTestId("farm-unreachable-quest").filter({ hasText: "Dire Miralis" })).toHaveCount(0);
    // Échange fait en jeu, matériau reçu saisi en premier : le matériau donné reste affiché, à baisser.
    const set = async (id: string, qty: string) => {
      await line(id).getByTestId("farm-qty").fill(qty);
      await line(id).getByTestId("farm-qty").press("Enter");
    };
    await set("1074", "4");
    await set("1219", "4");
    await expect(line("1074")).toHaveAttribute("data-need", "0");
    await expect(line("1074").getByTestId("farm-qty")).toHaveValue("4");
    await expect(line("1074").getByTestId("farm-line-status")).toContainText("4 en trop");
    await set("1074", "1");
    await expect(line("1074").getByTestId("farm-line-status")).toContainText("1 en trop");
    await set("1074", "0");
    await expect(line("1074")).toHaveCount(0);
    await set("1219", "0");
    await expect(line("1074")).toHaveAttribute("data-need", "4");
    // Deux matériaux reçus déjà en stock : deux de moins à donner.
    await line("1219").getByTestId("farm-qty").fill("2");
    await line("1219").getByTestId("farm-qty").press("Enter");
    await expect(line("1074")).toHaveAttribute("data-need", "2");
    // Quête cochée « faite » : plus rien à débloquer.
    await unlocks.getByTestId("trade-quest").click();
    await page.getByTestId("quest-done").check();
    await expect(page.getByTestId("quest-done")).toBeChecked();
    await page.getByTestId("sidebar-farm").click();
    await expect(line("1074")).toHaveAttribute("data-need", "2");
    await expect(page.getByTestId("farm-plan")).toBeVisible();
    await expect(page.getByTestId("farm-unlock")).toHaveCount(0);
    // Tout est en stock sauf les matériaux reçus : il ne reste qu'à échanger.
    await expect(page.getByTestId("farm-trade-ready")).toHaveCount(0);
    const ids = await page.getByTestId("farm-line").evaluateAll((els) => els.map((e) => e.getAttribute("data-id") ?? ""));
    for (const id of ids.map((x) => x.replace("mh4u:item:", "")).filter((x) => x !== "1219" && x !== "1220")) {
      await line(id).getByTestId("farm-all").check();
    }
    await expect(page.getByTestId("farm-trade-ready")).toBeVisible();
    await expect(page.getByTestId("farm-step")).toHaveCount(0);
  } finally {
    await app.close();
  }
});
