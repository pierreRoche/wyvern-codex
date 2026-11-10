import { execSync } from "node:child_process";

export default function globalSetup(): void {
  if (process.env.E2E_SKIP_BUILD === "1") return;
  execSync("npm run tauri build -- --debug --no-bundle", { stdio: "inherit" });
}
