import { useState } from "react";
import { error } from "@tauri-apps/plugin-log";
import { tauriUserDataFiles } from "../../data/userDataFiles";
import type { UserDb } from "../../data/userDb";
import { useI18n } from "../../i18n";
import { exportFlow, importFlow, resetFlow, type DataFlowDeps } from "./dataFlows";

export function DataSection({ userDb, game, notify }: { userDb: UserDb | null; game: string | null; notify: (text: string) => void }) {
  const { t } = useI18n();
  const d = t.settings.data;
  const [busy, setBusy] = useState(false);

  async function run(flow: (deps: DataFlowDeps) => Promise<void>) {
    if (busy) return;
    setBusy(true);
    try {
      await flow({
        userDb, files: tauriUserDataFiles, texts: d, notify,
        log: (message) => error(message),
        confirm: (text) => window.confirm(text),
        reload: () => window.location.reload(),
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <p className="muted">{d.hint}</p>
      <p>
        <button data-testid="data-export" disabled={busy} onClick={() => void run(exportFlow)}>{d.export}</button>{" "}
        <button data-testid="data-import" disabled={busy} onClick={() => void run(importFlow)}>{d.import}</button>{" "}
        <button data-testid="data-reset" disabled={busy} onClick={() => void run((deps) => resetFlow(deps, game))}>{d.reset}</button>
      </p>
    </>
  );
}
