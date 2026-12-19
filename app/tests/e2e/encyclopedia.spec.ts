import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { closeSettings, launchApp, makeTempDir, removeTempDirs } from "./harness";

test.afterEach(removeTempDirs);

const DATA = join(import.meta.dirname, "..", "..", "..", "data");

async function launch(userDir = makeTempDir("mhapp-user-")) {
  const app = await launchApp({ dataDir: DATA, userDir });
  await expect(app.page.locator(".home")).toBeVisible();
  return app;
}

async function open(page: Page, query: string, expected: string) {
  await page.keyboard.press("Control+K");
  await page.getByTestId("search-input").fill(query);
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("entity-name")).toHaveText(expected);
}

test("fiche monstre : onglets et rangs", async () => {
  const app = await launch();
  try {
    await open(app.page, "rathalos", "Rathalos");
    await expect(app.page.getByTestId("monster-page")).toBeVisible();
    await expect(app.page.getByTestId("weakness-dragon")).toBeVisible();
    await app.page.getByTestId("tab-hitzones").click();
    await expect(app.page.getByTestId("hitzones")).toBeVisible();
    await app.page.getByTestId("tab-drops").click();
    await app.page.getByTestId("rank-HR").click();
    await expect(app.page.getByTestId("rank-HR")).toHaveAttribute("aria-selected", "true");
    await expect(app.page.getByTestId("drop-group").first()).toBeVisible();
    await app.page.getByTestId("tab-items").click();
    await expect(app.page.getByTestId("item-pitfall_trap")).toBeVisible();
  } finally {
    await app.close();
  }
});

test("« Où l'obtenir » : filtre, réinitialisation et mémorisation après redémarrage", async () => {
  const userDir = makeTempDir("mhapp-user-");
  let app = await launch(userDir);
  try {
    await open(app.page, "rubis rathalos", "Rubis Rathalos");
    await expect(app.page.getByTestId("quest-card").first()).toBeVisible();
    const event = app.page.getByTestId("filter-hub-event");
    await expect(event).toHaveAttribute("aria-pressed", "true");
    await event.click();
    await expect(event).toHaveAttribute("aria-pressed", "false");
    await app.page.getByTestId("filters-reset").click();
    await expect(event).toHaveAttribute("aria-pressed", "true");
    await event.click();
    await expect(event).toHaveAttribute("aria-pressed", "false");
  } finally {
    await app.close();
  }
  app = await launch(userDir);
  try {
    await open(app.page, "rubis rathalos", "Rubis Rathalos");
    await expect(app.page.getByTestId("filter-hub-event")).toHaveAttribute("aria-pressed", "false");
  } finally {
    await app.close();
  }
});

test("une hypothèse modifiée change le % affiché ; une saisie invalide est refusée", async () => {
  const app = await launch();
  try {
    await open(app.page, "rubis rathalos", "Rubis Rathalos");
    await expect(app.page.getByTestId("quest-chance").first()).toBeVisible();
    // Toutes les chances affichées : la première carte peut être à 100 % (récompense garantie).
    const chances = async () => (await app.page.getByTestId("quest-chance").allTextContents()).join("|");
    const before = await chances();
    await app.page.getByTestId("open-assumptions").click();
    await expect(app.page.getByTestId("settings-calculations")).toBeVisible();
    await app.page.getByTestId("assumption-captures").fill("10");
    await app.page.getByTestId("assumption-boxLines").fill("10");
    await expect.poll(chances).not.toBe(before);
    const after = await chances();
    await app.page.getByTestId("assumption-captures").fill("50");
    await expect(app.page.getByTestId("assumption-captures")).toHaveAttribute("aria-invalid", "true");
    expect(await chances()).toBe(after);
    await closeSettings(app.page);
  } finally {
    await app.close();
  }
});

test("quêtes masquées par les filtres : compte affiché et réinitialisation", async () => {
  const app = await launch();
  try {
    await open(app.page, "passe platinum", "Passe Platinum");
    await expect(app.page.getByTestId("quest-card")).toHaveCount(1);
    await expect(app.page.getByTestId("hidden-count")).toHaveCount(0);
    await app.page.getByTestId("filter-hub-event").click();
    await expect(app.page.getByTestId("no-match")).toBeVisible();
    await expect(app.page.getByTestId("hidden-count")).toContainText("1 quête masquée");
    await app.page.getByTestId("hidden-count").getByRole("button", { name: "Réinitialiser" }).click();
    await expect(app.page.getByTestId("quest-card")).toHaveCount(1);
  } finally {
    await app.close();
  }
});

test("« Où l'obtenir » : état de déblocage des quêtes et filtre « Seulement les quêtes disponibles »", async () => {
  const app = await launch();
  try {
    const page = app.page;
    await page.keyboard.press("Control+K");
    await page.getByTestId("search-input").fill("lancethon");
    await page.getByTestId("search-result").filter({ hasText: /^Lancethon\s*Speartuna$/ }).click();
    await expect(page.getByTestId("entity-name")).toHaveText("Lancethon");
    const card = page.getByTestId("quest-card").filter({ hasText: "Pêche au lancethon" });
    await expect(card).toHaveCount(1);
    const access = card.getByTestId("quest-access");
    await expect(access).toHaveAttribute("data-status", "locked");
    await expect(access).toContainText("🔒 à débloquer");
    await page.getByTestId("filter-available-only").click();
    await expect(page.getByTestId("filter-available-only")).toHaveAttribute("aria-pressed", "true");
    await expect(card).toHaveCount(0);
    // Les quêtes restantes sont toutes jouables.
    const statuses = await page.getByTestId("quest-access").evaluateAll((els) => els.map((e) => e.getAttribute("data-status")));
    expect(statuses.every((s) => s !== "locked")).toBe(true);
    // Le lien de la condition manquante ouvre la quête qui débloque.
    await page.getByTestId("filter-available-only").click();
    await card.getByTestId("quest-access-link").first().click();
    await expect(page.getByTestId("entity-name")).toHaveText("Mine de poissons d'or");
  } finally {
    await app.close();
  }
});

test("apparition aléatoire : quête de dragon ancien marquée, badge, filtre, correction mémorisée", async () => {
  const userDir = makeTempDir("mhapp-user-");
  let app = await launch(userDir);
  try {
    const page = app.page;
    await open(page, "tempête glacée", "Avancé : Tempête glacée");
    await expect(page.getByTestId("quest-random-toggle")).toBeChecked();
    // Une récompense de la quête : la carte de la quête porte le badge, et le filtre la retire.
    await page.getByTestId("section-Récompenses").getByTestId("entity-link").first().click();
    const card = page.getByTestId("quest-card").filter({ hasText: "Avancé : Tempête glacée" });
    await expect(card.getByTestId("quest-random")).toBeVisible();
    await page.getByTestId("filter-hide-random").click();
    await expect(card).toHaveCount(0);
    await page.getByTestId("filter-hide-random").click();
    await expect(card).toHaveCount(1);
    await card.locator(".quest-card-head > [data-testid=\"entity-link\"]").click();
    await expect(page.getByTestId("entity-name")).toHaveText("Avancé : Tempête glacée");
    await page.getByTestId("quest-random-toggle").uncheck();
  } finally {
    await app.close();
  }
  app = await launch(userDir);
  try {
    await open(app.page, "tempête glacée", "Avancé : Tempête glacée");
    await expect(app.page.getByTestId("quest-random-toggle")).not.toBeChecked();
  } finally {
    await app.close();
  }
});

test("liste des objets : noms répartis en plusieurs colonnes", async () => {
  const app = await launch();
  try {
    await app.page.getByTestId("sidebar-item").click();
    await expect(app.page.getByTestId("list-item").first()).toBeVisible();
    const xs = await app.page.getByTestId("list-item").evaluateAll((els) =>
      els.map((el) => Math.round(el.getBoundingClientRect().x)));
    expect(new Set(xs).size).toBeGreaterThan(1);
  } finally {
    await app.close();
  }
});

test("arbre de talent : depuis une armure, jusqu'au talent activé ; trouvable par Ctrl+K et dans la liste des talents", async () => {
  const app = await launch();
  try {
    const { page } = app;
    await open(page, "avant-bras nerscylla x", "Avant-bras Nerscylla X");
    await page.getByTestId("section-Talents").getByTestId("entity-link").filter({ hasText: "Châtiment" }).click();
    await expect(page.getByTestId("entity-name")).toHaveText("Châtiment");
    await expect(page.getByTestId("section-Pièces d'armure")).toContainText("Avant-bras Nerscylla X");
    await expect(page.getByTestId("section-Joyaux")).toContainText("Joy Châtiment 1");
    await page.getByTestId("section-Talents activés").getByTestId("entity-link").filter({ hasText: "Maîtrise" }).click();
    await expect(page.getByTestId("entity-name")).toHaveText("Maîtrise");

    await open(page, "chatiment", "Châtiment");

    await page.getByTestId("sidebar-skill").click();
    await page.getByTestId("list-filter").fill("chatiment");
    await expect(page.getByText("Maîtrise (Châtiment)")).toBeVisible();
  } finally {
    await app.close();
  }
});

test("Camelot wyvérien : matériau reçu, déblocage, meilleures quêtes ; matériau donné", async () => {
  const app = await launch();
  try {
    const page = app.page;
    await open(page, "Écaille Dire Miralis", "Écaille Dire Miralis");
    const trade = page.getByTestId("trade-received");
    await expect(trade).toContainText("Rempart Gogmazios");
    await expect(page.getByTestId("no-source")).toHaveCount(0);
    await expect(trade.getByTestId("trade-unlock")).toHaveAttribute("data-open", "false");
    await expect(trade.getByTestId("trade-unlock")).toContainText("Avancé : Dieu destructeur");
    await expect(trade.getByTestId("quest-card").first()).toBeVisible();
    expect(await trade.getByTestId("quest-card").count()).toBeLessThanOrEqual(3);
    // Chaîne de quêtes repliée, puis dépliée.
    await expect(trade.getByTestId("quest-unlock-chain")).toBeHidden();
    await trade.getByTestId("trade-chain").locator("summary").click();
    await expect(trade.getByTestId("quest-unlock-chain")).toBeVisible();
    // Quête cochée « faite » : l'échange est débloqué.
    await trade.getByTestId("trade-quest").click();
    await page.getByTestId("quest-done").check();
    await expect(page.getByTestId("quest-done")).toBeChecked();
    // La case cochée garde le focus et Alt+← est ignoré dans un champ : on le rend d'abord.
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await page.keyboard.press("Alt+ArrowLeft");
    await expect(page.getByTestId("trade-unlock")).toHaveAttribute("data-open", "true");
    // Dans l'autre sens.
    await page.getByTestId("trade-offer").click();
    await expect(page.getByTestId("entity-name")).toHaveText("Rempart Gogmazios");
    await expect(page.getByTestId("trade-given")).toContainText("Écaille Dire Miralis");
  } finally {
    await app.close();
  }
});
