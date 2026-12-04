import { invoke } from "@tauri-apps/api/core";
import { open, save } from "@tauri-apps/plugin-dialog";
import { error } from "@tauri-apps/plugin-log";
import { backupFileName, parseUserData, serializeUserData } from "../../data/userData";
import { getAppPaths, tauriFileOps } from "../../data/fileOps";
import { RestoreFailedError, type UserDb } from "../../data/userDb";
import { useI18n } from "../../i18n";

const JSON_FILTERS = [{ name: "JSON", extensions: ["json"] }];

export function DataSection({ userDb, game, notify }: { userDb: UserDb | null; game: string | null; notify: (text: string) => void }) {
  const { t } = useI18n();
  const d = t.settings.data;

  async function fail(message: string, e: unknown) {
    await error(`${message} : ${String(e)}`).catch(() => {});
    notify(message);
  }

  async function exportData() {
    if (!userDb) return notify(d.unavailable);
    try {
      const path = await save({ defaultPath: backupFileName(new Date()), filters: JSON_FILTERS });
      if (path === null) return;
      const dump = await userDb.dumpAll();
      await invoke("export_user_data", { path, json: serializeUserData(dump.settings, dump.progress, new Date()) });
      notify(d.exported);
    } catch (e) {
      await fail(d.exportFailed, e);
    }
  }

  async function importData() {
    if (!userDb) return notify(d.unavailable);
    try {
      const path = await open({ multiple: false, filters: JSON_FILTERS });
      if (path === null) return;
      const parsed = parseUserData(await invoke<string>("import_user_data", { path }));
      if (!parsed) return notify(d.invalidFile);
      if (!window.confirm(d.confirmImport)) return;
      const { userDir } = await getAppPaths();
      const backup = await tauriFileOps.backup(`${userDir.replace(/[\/]+$/, "")}/user.db`, "avant-import");
      try {
        await userDb.replaceAll(parsed);
      } catch (e) {
        if (e instanceof RestoreFailedError) await fail(d.importRestoreFailed(backup), e);
        else await fail(d.importFailedRestored, e);
        return;
      }
      window.location.reload();
    } catch (e) {
      await fail(d.importFailed, e);
    }
  }

  async function resetGame() {
    if (!userDb || !game) return notify(d.unavailable);
    if (!window.confirm(d.confirmReset(game.toUpperCase()))) return;
    try {
      await userDb.resetGame(game);
      window.location.reload();
    } catch (e) {
      await fail(d.resetFailed, e);
    }
  }

  return (
    <>
      <p className="muted">{d.hint}</p>
      <p>
        <button data-testid="data-export" onClick={() => void exportData()}>{d.export}</button>{" "}
        <button data-testid="data-import" onClick={() => void importData()}>{d.import}</button>{" "}
        <button data-testid="data-reset" onClick={() => void resetGame()}>{d.reset}</button>
      </p>
    </>
  );
}
