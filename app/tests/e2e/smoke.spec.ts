import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { launchApp } from "./harness";

test("l'appli s'ouvre", async () => {
  const userDir = mkdtempSync(join(tmpdir(), "mhapp-user-"));
  const app = await launchApp({ dataDir: join(import.meta.dirname, "..", "..", "..", "data"), userDir });
  try {
    await expect(app.page.getByTestId("app-title")).toHaveText("Monster Hunter Appli");
  } finally {
    await app.close();
  }
});
