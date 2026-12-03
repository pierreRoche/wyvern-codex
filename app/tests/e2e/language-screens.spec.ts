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
