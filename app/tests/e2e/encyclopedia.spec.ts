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
    await expect(app.page.getByTestId("assumptions-panel")).toBeVisible();
    await app.page.getByTestId("assumption-captures").fill("10");
    await app.page.getByTestId("assumption-boxLines").fill("10");
    await expect.poll(chances).not.toBe(before);
    const after = await chances();
    await app.page.getByTestId("assumption-captures").fill("50");
    await expect(app.page.getByTestId("assumption-captures")).toHaveAttribute("aria-invalid", "true");
    expect(await chances()).toBe(after);
    await app.page.getByTestId("assumptions-close").click();
    await expect(app.page.getByTestId("assumptions-panel")).toHaveCount(0);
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
