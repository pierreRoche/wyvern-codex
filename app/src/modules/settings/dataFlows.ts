import type { UserDataFiles } from "../../data/userDataFiles";
import { backupFileName, parseUserData, serializeUserData } from "../../data/userData";
import { RestoreFailedError, type UserDb } from "../../data/userDb";
import type { settingsFr } from "../../i18n/areas/settings";

type DataTexts = typeof settingsFr.data;

export interface DataFlowDeps {
  userDb: UserDb | null;
  files: UserDataFiles;
  texts: DataTexts;
  notify: (text: string) => void;
  /** Journalise l'échec technique (le message affiché reste celui du dictionnaire). */
  log: (message: string) => Promise<void>;
  confirm: (text: string) => boolean;
  reload: () => void;
  now?: () => Date;
}

async function fail(deps: DataFlowDeps, message: string, e: unknown) {
  await deps.log(`${message} : ${String(e)}`).catch(() => {});
  deps.notify(message);
}

export async function exportFlow(deps: DataFlowDeps): Promise<void> {
  const { userDb, files, texts: d } = deps;
  if (!userDb) return deps.notify(d.unavailable);
  try {
    const now = deps.now?.() ?? new Date();
    const dump = await userDb.dumpAll();
    if (await files.exportFile(serializeUserData(dump.settings, dump.progress, now), backupFileName(now))) deps.notify(d.exported);
  } catch (e) {
    await fail(deps, d.exportFailed, e);
  }
}

export async function importFlow(deps: DataFlowDeps): Promise<void> {
  const { userDb, files, texts: d } = deps;
  if (!userDb) return deps.notify(d.unavailable);
  try {
    const text = await files.importFile();
    if (text === null) return;
    const parsed = parseUserData(text);
    if (!parsed) return deps.notify(d.invalidFile);
    if (!deps.confirm(d.confirmImport)) return;
    const backup = await files.backupBeforeImport();
    try {
      await userDb.replaceAll(parsed);
    } catch (e) {
      if (e instanceof RestoreFailedError) await fail(deps, d.importRestoreFailed(backup), e);
      else await fail(deps, d.importFailedRestored, e);
      return;
    }
    deps.reload();
  } catch (e) {
    await fail(deps, d.importFailed, e);
  }
}

export async function resetFlow(deps: DataFlowDeps, game: string | null): Promise<void> {
  const { userDb, texts: d } = deps;
  if (!userDb || !game) return deps.notify(d.unavailable);
  if (!deps.confirm(d.confirmReset(game.toUpperCase()))) return;
  try {
    await userDb.resetGame(game);
    deps.reload();
  } catch (e) {
    await fail(deps, d.resetFailed, e);
  }
}
