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

async function openCharge(page: Page) {
  await page.getByTestId("sidebar-collection").click();
  await expect(page.getByTestId("collection-page")).toBeVisible();
  await expect(page.getByTestId("collection-total")).toBeVisible();
  await page.getByTestId("weapon-type-charge_blade").click();
  await expect(page.getByTestId("forge-tree").first()).toBeVisible();
}

test("armes : forgée change le %, objectif montre le chemin et la liste de courses ; mémorisé au redémarrage", async () => {
  const userDir = makeTempDir("mhapp-user-");
  let app = await launch(userDir);
  let forgedId = "";
  try {
    await openCharge(app.page);
    const before = await app.page.getByTestId("collection-total").textContent();
    const first = app.page.getByTestId("forge-node").first();
    forgedId = (await first.getAttribute("data-id"))!;
    await first.click();
    await app.page.getByTestId("forge-toggle-forged").click();
    await expect(first).toHaveClass(/forged/);
    await expect(app.page.getByTestId("collection-total")).not.toHaveText(before ?? "");
    await app.page.getByTestId("forge-node").nth(2).click();
    await app.page.getByTestId("forge-toggle-goal").click();
    await expect(app.page.getByTestId("forge-path")).toBeVisible();
    await app.page.getByTestId("open-shopping").click();
    await expect(app.page.getByTestId("shopping-line").first()).toBeVisible();
    await app.page.getByTestId("shopping-close").click();
  } finally {
    await app.close();
  }
  app = await launch(userDir);
  try {
    await openCharge(app.page);
    await expect(app.page.locator(`[data-testid="forge-node"][data-id="${forgedId}"]`)).toHaveClass(/forged/);
  } finally {
    await app.close();
  }
});

test("armures : le profil Artilleur masque les pièces Lame", async () => {
  const app = await launch();
  try {
    await app.page.getByTestId("sidebar-collection").click();
    await expect(app.page.getByTestId("collection-total")).toBeVisible();
    await app.page.getByTestId("collection-tab-armor").click();
    await expect(app.page.getByTestId("armor-set").first()).toBeVisible();
    const all = await app.page.getByTestId("armor-piece").count();
    await app.page.getByTestId("armor-hunter").selectOption("Gunner");
    await expect.poll(() => app.page.getByTestId("armor-piece").count()).toBeLessThan(all);
  } finally {
    await app.close();
  }
});

test("fiche d'une arme : Forgée et Voir dans l'arbre", async () => {
  const app = await launch();
  try {
    await app.page.keyboard.press("Control+K");
    await app.page.getByTestId("search-input").fill("galvanisecte");
    await app.page.keyboard.press("Enter");
    await expect(app.page.getByTestId("entity-name")).toHaveText("Galvanisecte");
    await app.page.getByTestId("weapon-progress-forged").click();
    await app.page.getByTestId("weapon-progress-tree").click();
    await expect(app.page.locator('[data-testid="forge-node"][data-id="mh4u:weapon:6695"]')).toHaveClass(/forged/);
  } finally {
    await app.close();
  }
});

test("armes : l'arbre tient dans la fenêtre, sa barre de défilement horizontale est visible sans faire défiler la page", async () => {
  const app = await launch();
  try {
    await app.page.getByTestId("sidebar-collection").click();
    await app.page.getByTestId("weapon-type-great_sword").click();
    await expect(app.page.getByTestId("forge-tree").first()).toBeVisible();
    const m = await app.page.evaluate(() => {
      const box = document.querySelector(".forge-scroller") as HTMLElement;
      return { bottom: box.getBoundingClientRect().bottom, vh: window.innerHeight, scrollW: box.scrollWidth, clientW: box.clientWidth };
    });
    expect(m.scrollW).toBeGreaterThan(m.clientW); // l'arbre est plus large que le cadre : il faut défiler
    expect(m.bottom).toBeLessThanOrEqual(m.vh); // le bas du cadre (et sa barre) est à l'écran
    const before = await app.page.locator(".forge-scroller").evaluate((e) => e.scrollLeft);
    await app.page.locator(".forge-scroller").evaluate((e) => e.scrollBy({ left: 400 }));
    expect(await app.page.locator(".forge-scroller").evaluate((e) => e.scrollLeft)).toBeGreaterThan(before);
  } finally {
    await app.close();
  }
});
