import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { launchApp, makeTempDir, removeTempDirs } from "./harness";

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
    await page.getByTestId("sidebar-assumptions").click();
    const panel = page.getByTestId("assumptions-panel");
    await expect(panel.getByRole("heading", { level: 2 })).toHaveText("Calculation assumptions");
    await expect(panel).toContainText("Body carves");
    await expect(panel).not.toContainText("Découpes");
    await expect(page.getByTestId("assumptions-close")).toHaveText("Close");
    await page.getByTestId("assumptions-close").click();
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
