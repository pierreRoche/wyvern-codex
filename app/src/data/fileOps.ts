import { invoke } from "@tauri-apps/api/core";

export interface FileOps {
  exists(path: string): Promise<boolean>;
  listGameDbs(dir: string): Promise<string[]>;
  quarantine(path: string): Promise<string>;
  backup(path: string, suffix: string): Promise<string>;
}

export interface AppPaths {
  dataDir: string;
  userDir: string;
  /** Langue système imposée (MHAPP_LANG, tests) ; null : langue de la WebView. */
  lang: string | null;
}

export const tauriFileOps: FileOps = {
  exists: (path) => invoke<boolean>("file_exists", { path }),
  listGameDbs: (dir) => invoke<string[]>("list_game_dbs", { dir }),
  quarantine: (path) => invoke<string>("quarantine_file", { path }),
  backup: (path, suffix) => invoke<string>("backup_file", { path, suffix }),
};

export function getAppPaths(): Promise<AppPaths> {
  return invoke<AppPaths>("app_paths");
}

/** Joint un dossier et un nom de fichier, quel que soit le séparateur (Windows : « \ ») du dossier. */
export function joinPath(dir: string, name: string): string {
  return `${dir.replace(/[\\/]+$/, "")}/${name}`;
}
