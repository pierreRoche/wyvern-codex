import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { launchApp, makeTempDir, removeTempDirs } from "./harness";

test.afterEach(removeTempDirs);

test("l'appli s'ouvre", async () => {
  const userDir = makeTempDir("mhapp-user-");
  const app = await launchApp({ dataDir: join(import.meta.dirname, "..", "..", "..", "data"), userDir });
  try {
    await expect(app.page.getByTestId("app-title")).toHaveText("Monster Hunter Appli");
  } finally {
    await app.close();
  }
});
