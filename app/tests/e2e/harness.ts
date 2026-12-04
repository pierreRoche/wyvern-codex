import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium, type Page } from "@playwright/test";

export const EXE = join(import.meta.dirname, "..", "..", "src-tauri", "target", "debug", "app.exe");
let nextPort = 9400;

async function waitForCdp(port: number): Promise<void> {
  for (let i = 0; i < 150; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json/version`);
      if (res.ok) return;
    } catch {
      // pas encore prêt
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`Port de débogage ${port} indisponible`);
}

export async function launchApp(opts: { dataDir: string; userDir: string; lang?: string }): Promise<{ page: Page; close(): Promise<void> }> {
  const port = nextPort++;
  const child = spawn(EXE, [], {
    env: {
      ...process.env,
      WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${port}`,
      MHAPP_DATA_DIR: opts.dataDir,
      MHAPP_USER_DIR: opts.userDir,
      MHAPP_LANG: opts.lang ?? "fr-FR",
    },
    stdio: "ignore",
  });
  const exited = new Promise<void>((res) => child.once("exit", () => res()));
  await waitForCdp(port);
  const browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`);
  const page = browser.contexts()[0].pages()[0];
  return {
    page,
    async close() {
      await browser.close().catch(() => {});
      child.kill();
      // Attendre la fin du processus : l'instance unique doit être libérée avant le test suivant.
      await Promise.race([exited, new Promise((r) => setTimeout(r, 10_000))]);
    },
  };
}

const tempDirs: string[] = [];

/** Dossier temporaire supprimé par `removeTempDirs` (à appeler dans afterEach). */
export function makeTempDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

export function removeTempDirs(): void {
  for (const dir of tempDirs.splice(0)) {
    try {
      rmSync(dir, { recursive: true, force: true });
    } catch {
      // Windows peut garder des fichiers verrouillés un instant après l'arrêt de l'appli
    }
  }
}

/** Ouvre le panneau Paramètres (bouton ⚙ de la barre latérale) ; `section` : amène cette section en vue. */
export async function openSettings(page: Page, section?: "general" | "display" | "calculations" | "data" | "about"): Promise<void> {
  await page.getByTestId("open-settings").click();
  await page.getByTestId("settings-panel").waitFor();
  if (section) await page.getByTestId(`settings-${section}`).scrollIntoViewIfNeeded();
}

/** Ferme le panneau Paramètres par son bouton ✕ et attend sa disparition. */
export async function closeSettings(page: Page): Promise<void> {
  await page.getByTestId("settings-close").click();
  await page.getByTestId("settings-panel").waitFor({ state: "detached" });
}
