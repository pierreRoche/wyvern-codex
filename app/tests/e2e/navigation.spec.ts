import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { closeSettings, launchApp, makeTempDir, openSettings, removeTempDirs } from "./harness";

test.afterEach(removeTempDirs);

async function openRathalos(page: Page) {
  await page.keyboard.press("Control+K");
  await page.getByTestId("search-input").fill("rathalos");
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("entity-name")).toHaveText("Rathalos");
}

async function launch(userDir = makeTempDir("mhapp-user-")) {
  const app = await launchApp({ dataDir: join(import.meta.dirname, "..", "..", "..", "data"), userDir });
  // L'écran d'accueil n'apparaît qu'une fois les bases ouvertes et les écouteurs clavier posés.
  await expect(app.page.locator(".home")).toBeVisible();
  return app;
}

test("Ctrl+K → rathalos → Entrée ouvre la fiche Rathalos", async () => {
  const app = await launch();
  try {
    await expect(app.page.getByTestId("sidebar-monster")).toBeVisible();
    await openRathalos(app.page);
  } finally {
    await app.close();
  }
});

test("matériau → fiche objet → Alt+← revient au monstre", async () => {
  const app = await launch();
  try {
    await openRathalos(app.page);
    await app.page.getByTestId("tab-drops").click();
    await app.page.getByTestId("drop-group").first().getByTestId("entity-link").first().click();
    await expect(app.page.getByTestId("entity-name")).not.toHaveText("Rathalos");
    await app.page.keyboard.press("Alt+ArrowLeft");
    await expect(app.page.getByTestId("entity-name")).toHaveText("Rathalos");
  } finally {
    await app.close();
  }
});

test("fiche monstre : faiblesses, rangs, hitzones, objets et statuts", async () => {
  const app = await launch();
  try {
    const page = app.page;
    await openRathalos(page);
    await expect(page.getByTestId("monster-page")).toBeVisible();
    await expect(page.getByTestId("weakness-dragon")).toBeVisible();
    await expect(page.getByTestId("not-capturable")).toHaveCount(0);
    await page.getByTestId("tab-drops").click();
    await expect(page.getByTestId("rank-LR")).toBeVisible();
    await page.getByTestId("rank-LR").click();
    await expect(page.getByTestId("drop-group").first()).toBeVisible();
    await page.getByTestId("tab-hitzones").click();
    await expect(page.getByTestId("hitzones")).toBeVisible();
    await expect(page.getByTestId("best-type").first()).toBeVisible();
    expect(await page.locator(".grid .best").count()).toBeGreaterThan(0);
    await page.getByTestId("tab-items").click();
    await expect(page.getByTestId("item-pitfall_trap")).toBeVisible();
    await page.getByTestId("tab-drops").click();

    await page.keyboard.press("Control+K");
    await page.getByTestId("search-input").fill("fatalis");
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("entity-name")).toHaveText(/Fatalis/);
    await expect(page.getByTestId("not-capturable")).toBeVisible();
    await expect(page.getByTestId("drop-group").filter({ hasText: "×9" }).first()).toBeVisible();
  } finally {
    await app.close();
  }
});

test("Échap ferme la palette", async () => {
  const app = await launch();
  try {
    await app.page.keyboard.press("Control+K");
    await expect(app.page.getByTestId("search-input")).toBeVisible();
    await app.page.keyboard.press("Escape");
    await expect(app.page.getByTestId("search-input")).toHaveCount(0);
  } finally {
    await app.close();
  }
});

test("contenu masqué : la liste des armes change et le choix persiste", async () => {
  const userDir = makeTempDir("mhapp-user-");
  let app = await launch(userDir);
  let before = 0;
  try {
    await app.page.getByTestId("sidebar-weapon").click();
    await expect(app.page.getByTestId("list-item").first()).toBeVisible();
    before = await app.page.getByTestId("list-item").count();
    await openSettings(app.page);
    await app.page.getByTestId("toggle-hidden").check();
    await closeSettings(app.page);
    await expect.poll(() => app.page.getByTestId("list-item").count()).toBeGreaterThan(before);
  } finally {
    await app.close();
  }
  app = await launch(userDir);
  try {
    await openSettings(app.page);
    await expect(app.page.getByTestId("toggle-hidden")).toBeChecked();
    await closeSettings(app.page);
    await app.page.getByTestId("sidebar-weapon").click();
    await expect.poll(() => app.page.getByTestId("list-item").count()).toBeGreaterThan(before);
  } finally {
    await app.close();
  }
});

test("armures : catégorie de la barre latérale, fiche, objectif visible dans le farm et lien retour vers la fiche", async () => {
  const app = await launch();
  try {
    await app.page.getByTestId("sidebar-armor").click();
    await expect(app.page.getByTestId("list-item").first()).toBeVisible();
    await app.page.getByTestId("list-filter").fill("Heaume Rathalos");
    await app.page.getByTestId("list-item").filter({ hasText: /^Heaume Rathalos$/ }).click();
    await expect(app.page.getByTestId("entity-name")).toHaveText("Heaume Rathalos");
    await expect(app.page.getByTestId("section-Matériaux").getByTestId("entity-link").first()).toBeVisible();
    await expect(app.page.getByTestId("section-Talents")).toBeVisible();
    await app.page.getByTestId("armor-progress-goal").click();
    await expect(app.page.getByTestId("armor-progress-goal")).toHaveAttribute("aria-pressed", "true");
    await app.page.getByTestId("sidebar-farm").click();
    const goal = app.page.getByTestId("farm-goal");
    await expect(goal).toContainText("Heaume Rathalos");
    await expect(goal).toContainText("Armure");
    await goal.getByTestId("entity-link").click();
    await expect(app.page.getByTestId("entity-name")).toHaveText("Heaume Rathalos");
  } finally {
    await app.close();
  }
});

test("boutons de navigation : retour désactivé au lancement", async () => {
  const app = await launch();
  try {
    await expect(app.page.getByTestId("nav-back")).toBeDisabled();
    await expect(app.page.getByTestId("nav-forward")).toBeDisabled();
  } finally {
    await app.close();
  }
});

test("Alt+← depuis la quête du farm retrouve la position de défilement", async () => {
  const app = await launch();
  try {
    const page = app.page;
    await page.keyboard.press("Control+K");
    await page.getByTestId("search-input").fill("galvanisecte");
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("entity-name")).toHaveText("Galvanisecte");
    await page.getByTestId("weapon-progress-goal").click();
    await expect(page.getByTestId("weapon-progress-goal")).toHaveAttribute("aria-pressed", "true");
    await page.getByTestId("sidebar-farm").click();
    await expect(page.getByTestId("farm-step").first()).toBeVisible();
    const link = page.getByTestId("farm-step").last().getByTestId("entity-link");
    await link.scrollIntoViewIfNeeded();
    await page.locator("main").evaluate((m) => { m.scrollTop = m.scrollHeight; });
    await link.scrollIntoViewIfNeeded();
    const before = await page.locator("main").evaluate((m) => m.scrollTop);
    expect(before).toBeGreaterThan(100);
    await link.click();
    await expect(page.getByTestId("farm-page")).toHaveCount(0);
    await page.keyboard.press("Alt+ArrowLeft");
    await expect(page.getByTestId("farm-page")).toBeVisible();
    await expect.poll(() => page.locator("main").evaluate((m) => m.scrollTop)).toBeGreaterThan(before - 40);
    expect(await page.locator("main").evaluate((m) => m.scrollTop)).toBeLessThan(before + 40);
  } finally {
    await app.close();
  }
});

test("nav-back retrouve l'onglet de la fiche monstre", async () => {
  const app = await launch();
  try {
    const page = app.page;
    await openRathalos(page);
    await page.getByTestId("tab-drops").click();
    await page.getByTestId("drop-group").first().getByTestId("entity-link").first().click();
    await expect(page.getByTestId("entity-name")).not.toHaveText("Rathalos");
    await page.getByTestId("nav-back").click();
    await expect(page.getByTestId("entity-name")).toHaveText("Rathalos");
    await expect(page.getByTestId("tab-drops")).toHaveAttribute("aria-selected", "true");
    // Le « dernier onglet utilisé » ne doit pas l'emporter sur l'onglet de l'entrée d'historique.
    await page.getByTestId("nav-forward").click();
    await page.keyboard.press("Control+K");
    await page.getByTestId("search-input").fill("fatalis");
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("entity-name")).toHaveText(/Fatalis/);
    await page.getByTestId("tab-hitzones").click();
    await page.getByTestId("nav-back").click();
    await page.getByTestId("nav-back").click();
    await expect(page.getByTestId("entity-name")).toHaveText("Rathalos");
    await expect(page.getByTestId("tab-drops")).toHaveAttribute("aria-selected", "true");
  } finally {
    await app.close();
  }
});

/** Ouvre la quête du farm de Galvanisecte, défilée en bas, puis la fiche d'un lien : renvoie la position de départ. */
async function farmScrolledThenOpenLink(page: Page): Promise<number> {
  await page.keyboard.press("Control+K");
  await page.getByTestId("search-input").fill("galvanisecte");
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("entity-name")).toHaveText("Galvanisecte");
  await page.getByTestId("weapon-progress-goal").click();
  await expect(page.getByTestId("weapon-progress-goal")).toHaveAttribute("aria-pressed", "true");
  await page.getByTestId("sidebar-farm").click();
  await expect(page.getByTestId("farm-step").first()).toBeVisible();
  const link = page.getByTestId("farm-step").last().getByTestId("entity-link");
  await link.scrollIntoViewIfNeeded();
  await page.locator("main").evaluate((m) => { m.scrollTop = m.scrollHeight; });
  await link.scrollIntoViewIfNeeded();
  const before = await page.locator("main").evaluate((m) => m.scrollTop);
  expect(before).toBeGreaterThan(100);
  await link.click();
  await expect(page.getByTestId("farm-page")).toHaveCount(0);
  return before;
}

const scrollTop = (page: Page) => page.locator("main").evaluate((m) => m.scrollTop);

test("une nouvelle navigation s'ouvre en haut de page", async () => {
  const app = await launch();
  try {
    const page = app.page;
    await farmScrolledThenOpenLink(page);
    await expect.poll(() => scrollTop(page)).toBeLessThan(5);
  } finally {
    await app.close();
  }
});

test("suivant (Alt+→) retrouve la position de défilement", async () => {
  const app = await launch();
  try {
    const page = app.page;
    await farmScrolledThenOpenLink(page);
    await page.keyboard.press("Alt+ArrowLeft");
    await expect(page.getByTestId("farm-page")).toBeVisible();
    await expect.poll(() => scrollTop(page)).toBeGreaterThan(100);
    // On quitte le farm sans rien changer, puis on y revient : la position rangée à la sortie est rendue.
    await page.locator("main").evaluate((m) => { m.scrollTop = Math.floor(m.scrollTop / 2); });
    const mid = await scrollTop(page);
    await page.keyboard.press("Alt+ArrowRight");
    await expect(page.getByTestId("farm-page")).toHaveCount(0);
    await page.keyboard.press("Alt+ArrowLeft");
    await expect(page.getByTestId("farm-page")).toBeVisible();
    await expect.poll(() => scrollTop(page)).toBeGreaterThan(mid - 40);
    expect(await scrollTop(page)).toBeLessThan(mid + 40);
  } finally {
    await app.close();
  }
});

test("Alt+← est ignoré quand le focus est dans un champ de saisie", async () => {
  const app = await launch();
  try {
    const page = app.page;
    await openRathalos(page);
    await page.getByTestId("sidebar-weapon").click();
    await expect(page.getByTestId("list-item").first()).toBeVisible();
    await page.getByTestId("list-filter").focus();
    await page.keyboard.press("Alt+ArrowLeft");
    await expect(page.getByTestId("list-filter")).toBeVisible();
    await expect(page.getByTestId("entity-name")).toHaveCount(0);
    await page.getByTestId("list-filter").blur();
    await page.keyboard.press("Alt+ArrowLeft");
    await expect(page.getByTestId("entity-name")).toHaveText("Rathalos");
  } finally {
    await app.close();
  }
});

test("le bouton latéral de la souris revient en arrière, l'autre avance", async () => {
  const app = await launch();
  try {
    const page = app.page;
    await openRathalos(page);
    await page.evaluate(() => window.dispatchEvent(new MouseEvent("mouseup", { button: 3, bubbles: true, cancelable: true })));
    await expect(page.locator(".home")).toBeVisible();
    await page.evaluate(() => window.dispatchEvent(new MouseEvent("mouseup", { button: 4, bubbles: true, cancelable: true })));
    await expect(page.getByTestId("entity-name")).toHaveText("Rathalos");
  } finally {
    await app.close();
  }
});

test("la restauration du défilement s'arrête quand l'utilisateur défile à la molette", async () => {
  const app = await launch();
  try {
    const page = app.page;
    await farmScrolledThenOpenLink(page);
    // Le retour déclenche la restauration ; on la coupe tout de suite par un événement molette, puis on
    // revient en haut : plus aucun redimensionnement ne doit ramener `main` à la position rangée.
    await page.evaluate(() => {
      const main = document.querySelector("main")!;
      new MutationObserver((_, o) => {
        main.dispatchEvent(new WheelEvent("wheel", { deltaY: -1, bubbles: true }));
        o.disconnect();
      }).observe(main, { childList: true });
    });
    await page.keyboard.press("Alt+ArrowLeft");
    await expect(page.getByTestId("farm-page")).toBeVisible();
    await page.locator("main").evaluate((m) => { m.scrollTop = 0; });
    await page.waitForTimeout(600);
    expect(await scrollTop(page)).toBeLessThan(5);
  } finally {
    await app.close();
  }
});
