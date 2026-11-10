import { copyFileSync } from "node:fs";
import { spawn } from "node:child_process";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { EXE, launchApp, makeTempDir, removeTempDirs } from "./harness";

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

test("une seconde instance ne s'ouvre pas (instance unique)", async () => {
  const userDir = makeTempDir("mhapp-user-");
  const dataDir = join(import.meta.dirname, "..", "..", "..", "data");
  const app = await launchApp({ dataDir, userDir });
  try {
    await expect(app.page.getByTestId("app-title")).toHaveText("Monster Hunter Appli");
    const second = spawn(EXE, [], { env: { ...process.env, MHAPP_DATA_DIR: dataDir, MHAPP_USER_DIR: userDir }, stdio: "ignore" });
    const code = await new Promise<number | null>((res) => {
      const timer = setTimeout(() => {
        second.kill();
        res(-1);
      }, 15_000);
      second.once("exit", (c) => {
        clearTimeout(timer);
        res(c);
      });
    });
    expect(code).toBe(0); // la seconde instance s'est arrêtée d'elle-même
    await expect(app.page.getByTestId("app-title")).toHaveText("Monster Hunter Appli"); // la première tourne toujours
  } finally {
    await app.close();
  }
});

test("la base de jeu est ouverte en lecture seule (?mode=ro)", async () => {
  const userDir = makeTempDir("mhapp-user-");
  // Copie jetable : si le mode lecture seule n'était pas honoré, la vraie base ne serait pas modifiée.
  const dataDir = makeTempDir("mhapp-data-");
  copyFileSync(join(import.meta.dirname, "..", "..", "..", "data", "mh4u.game.db"), join(dataDir, "mh4u.game.db"));
  const app = await launchApp({ dataDir, userDir });
  try {
    await expect(app.page.getByTestId("app-title")).toHaveText("Monster Hunter Appli");
    await expect(app.page.locator(".home")).toBeVisible(); // bases ouvertes
    const db = `sqlite:${dataDir.split("\\").join("/")}/mh4u.game.db?mode=ro`;
    const outcome = await app.page.evaluate(async (key) => {
      const invoke = (window as unknown as { __TAURI_INTERNALS__: { invoke: (c: string, a: object) => Promise<unknown> } }).__TAURI_INTERNALS__.invoke;
      try {
        await invoke("plugin:sql|execute", { db: key, query: "CREATE TABLE zz_ecriture_interdite (x INTEGER)", values: [] });
        return "écriture acceptée";
      } catch (e) {
        return String(e);
      }
    }, db);
    expect(outcome).toMatch(/readonly|read-only|read only/i);
  } finally {
    await app.close();
  }
});
