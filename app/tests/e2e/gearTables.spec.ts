import { join } from "node:path";
import { expect, test, type Locator } from "@playwright/test";
import { launchApp, makeTempDir, removeTempDirs } from "./harness";

test.afterEach(removeTempDirs);
const DATA = join(import.meta.dirname, "..", "..", "..", "data");

async function launch(userDir = makeTempDir("mhapp-user-")) {
  const app = await launchApp({ dataDir: DATA, userDir });
  await expect(app.page.locator(".home")).toBeVisible();
  return app;
}

const numbers = async (cells: Locator) => (await cells.allTextContents()).map((t) => Number(t.replace("−", "-").replace(/[^\d-]/g, "")));
const isDescending = (xs: number[]) => xs.every((x, i) => i === 0 || xs[i - 1] >= x);

test("armes : rareté et élément filtrés, tri par affinité, état mémorisé, fiche ouverte", async () => {
  const userDir = makeTempDir("mhapp-user-");
  let app = await launch(userDir);
  try {
    const page = app.page;
    await page.getByTestId("sidebar-weapon").click();
    await expect(page.getByTestId("gear-row").first()).toBeVisible();
    await page.getByTestId("gear-rarity-min").selectOption("10");
    await page.getByTestId("gear-element-filter").selectOption("fire");
    await expect(page.getByTestId("gear-count")).toHaveText(/^\d+ résultats?$/);
    const elements = await page.getByTestId("gear-element").allTextContents();
    expect(elements.length).toBeGreaterThan(0);
    expect(elements.every((t) => t.includes("Feu"))).toBe(true);
    await page.getByTestId("gear-th-affinity").click();
    await expect(page.getByTestId("gear-sort")).toHaveValue("affinity");
    expect(isDescending(await numbers(page.locator('[data-testid="gear-row"] td:nth-child(5)')))).toBe(true);
    await page.getByTestId("gear-th-affinity").click();
    await expect(page.getByTestId("gear-sort-dir")).toHaveText("↑ croissant");
  } finally {
    await app.close();
  }
  app = await launch(userDir);
  try {
    const page = app.page;
    await page.getByTestId("sidebar-weapon").click();
    await expect(page.getByTestId("gear-rarity-min")).toHaveValue("10");
    await expect(page.getByTestId("gear-element-filter")).toHaveValue("fire");
    await expect(page.getByTestId("gear-sort")).toHaveValue("affinity");
    const first = page.getByTestId("list-item").first();
    const name = await first.textContent();
    await first.click();
    await expect(page.getByTestId("entity-name")).toHaveText(name!);
    await page.getByTestId("sidebar-weapon").click();
    await page.getByTestId("gear-reset").click();
    await expect(page.getByTestId("gear-rarity-min")).toHaveValue("1");
  } finally {
    await app.close();
  }
});

test("armures : talent filtré (colonne Points), défense élémentaire, mes armures", async () => {
  const app = await launch();
  try {
    const page = app.page;
    await page.getByTestId("sidebar-armor").click();
    await expect(page.getByTestId("gear-row").first()).toBeVisible();
    await page.getByTestId("gear-skill").fill("Expert");
    await expect(page.getByTestId("gear-sort")).toHaveValue("skill");
    const points = await numbers(page.getByTestId("gear-points"));
    expect(points.length).toBeGreaterThan(50);
    expect(points.every((p) => p > 0)).toBe(true);
    expect(isDescending(points)).toBe(true);
    await page.getByTestId("gear-skill").fill("");
    await expect(page.getByTestId("gear-points")).toHaveCount(0);

    await page.getByTestId("gear-sort").selectOption("res");
    await page.getByTestId("gear-res-sort-water").click();
    await page.getByTestId("gear-res-sort-thunder").click();
    await page.getByTestId("gear-res-sort-ice").click();
    await page.getByTestId("gear-res-sort-dragon").click();
    const totals = await numbers(page.getByTestId("gear-res-total"));
    expect(isDescending(totals)).toBe(true);
    // Seul le feu est coché : le total vaut la colonne Feu.
    expect(await numbers(page.locator('[data-testid="gear-row"] td:nth-child(5)'))).toEqual(totals);

    await page.getByTestId("list-filter").fill("Heaume Rathalos");
    await page.getByTestId("list-item").filter({ hasText: /^Heaume Rathalos$/ }).click();
    await page.getByTestId("armor-progress-goal").click();
    await page.getByTestId("sidebar-armor").click();
    await page.getByTestId("list-filter").fill("");
    await page.getByTestId("gear-mine").selectOption("goal");
    await expect(page.getByTestId("gear-row")).toHaveCount(1);
    await expect(page.getByTestId("gear-row")).toContainText("★");
  } finally {
    await app.close();
  }
});
