import { spawn } from "node:child_process";
import { join } from "node:path";
import { chromium, type Page } from "@playwright/test";

const EXE = join(import.meta.dirname, "..", "..", "src-tauri", "target", "debug", "app.exe");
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

export async function launchApp(opts: { dataDir: string; userDir: string }): Promise<{ page: Page; close(): Promise<void> }> {
  const port = nextPort++;
  const child = spawn(EXE, [], {
    env: {
      ...process.env,
      WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${port}`,
      MHAPP_DATA_DIR: opts.dataDir,
      MHAPP_USER_DIR: opts.userDir,
    },
    stdio: "ignore",
  });
  await waitForCdp(port);
  const browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`);
  const page = browser.contexts()[0].pages()[0];
  return {
    page,
    async close() {
      await browser.close().catch(() => {});
      child.kill();
    },
  };
}
