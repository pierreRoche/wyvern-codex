import { useCallback, useEffect, useRef, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { error, warn } from "@tauri-apps/plugin-log";
import { openTauri } from "../data/tauriExecutor";
import { getAppPaths, tauriFileOps } from "../data/fileOps";
import { openGameDb, MissingGameDb, type GameDb } from "../data/gameDb";
import { openUserDb, SETTING_KEYS, type UserDb } from "../data/userDb";
import { buildSearchIndex, type SearchEntry } from "../data/search";

export interface AppSettings {
  showHidden: boolean;
  alwaysOnTop: boolean;
}
export interface AppNotification {
  id: number;
  text: string;
}

export interface AppData {
  status: "loading" | "ready" | "error";
  error: Error | null;
  gameDb: GameDb | null;
  games: string[];
  game: string | null;
  index: SearchEntry[];
  settings: AppSettings;
  setSetting: (key: keyof AppSettings, value: boolean) => Promise<void>;
  notifications: AppNotification[];
  dismiss: (id: number) => void;
  selectGame: (name: string) => Promise<void>;
}

const DEFAULT_SETTINGS: AppSettings = { showHidden: false, alwaysOnTop: false };

function joinPath(dir: string, name: string): string {
  return `${dir.replace(/[\/]+$/, "")}/${name}`;
}

/** Nom de jeu (« mh4u ») d'un chemin de base de jeu « …/mh4u.game.db ». */
function gameOf(path: string): string {
  const file = path.split(/[\/]/).pop() ?? path;
  return file.replace(/\.game\.db$/, "");
}

export function useAppData(): AppData {
  const [status, setStatus] = useState<AppData["status"]>("loading");
  const [err, setErr] = useState<Error | null>(null);
  const [gameDb, setGameDb] = useState<GameDb | null>(null);
  const [games, setGames] = useState<string[]>([]);
  const [game, setGame] = useState<string | null>(null);
  const [index, setIndex] = useState<SearchEntry[]>([]);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const userDb = useRef<UserDb | null>(null);
  const dataDir = useRef<string>("");
  const nextId = useRef(1);
  const started = useRef(false);

  const notify = useCallback((text: string) => {
    setNotifications((n) => [...n, { id: nextId.current++, text }]);
  }, []);

  const loadGame = useCallback(async (name: string) => {
    const gdb = await openGameDb(joinPath(dataDir.current, `${name}.game.db`), tauriFileOps, openTauri);
    const idx = await buildSearchIndex(gdb);
    setGameDb((old) => {
      void old?.close().catch(() => {});
      return gdb;
    });
    setIndex(idx);
    setGame(name);
    await userDb.current?.setSetting(SETTING_KEYS.lastGame, name);
  }, []);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    (async () => {
      try {
        const paths = await getAppPaths();
        dataDir.current = paths.dataDir;
        const opened = await openUserDb(joinPath(paths.userDir, "user.db"), tauriFileOps, openTauri);
        userDb.current = opened.db;
        if (opened.recoveredFrom !== null) {
          notify(`Fichier de progression illisible, mis de côté : ${opened.recoveredFrom}. Une nouvelle progression a été créée.`);
          await warn(`Base de progression récupérée : ${opened.recoveryCause ?? "cause inconnue"}`).catch(() => {});
          await error(`Récupération de la base de progression : ${opened.recoveryCause ?? "cause inconnue"}`).catch(() => {});
        }
        const files = await tauriFileOps.listGameDbs(paths.dataDir);
        const names = files.map(gameOf).sort();
        if (names.length === 0) throw new MissingGameDb(joinPath(paths.dataDir, "mh4u.game.db"));
        const last = await opened.db.getSetting(SETTING_KEYS.lastGame);
        const chosen = last !== null && names.includes(last) ? last : names[0];
        setGames(names);
        const hidden = (await opened.db.getSetting(SETTING_KEYS.showHidden)) === "1";
        const onTop = (await opened.db.getSetting(SETTING_KEYS.alwaysOnTop)) === "1";
        setSettings({ showHidden: hidden, alwaysOnTop: onTop });
        await getCurrentWindow().setAlwaysOnTop(onTop);
        await loadGame(chosen);
        setStatus("ready");
      } catch (e) {
        const ex = e instanceof Error ? e : new Error(String(e));
        if (ex.name !== "MissingGameDb" && ex.name !== "IncompatibleGameDb") {
          await error(`Erreur au démarrage : ${ex.message}`).catch(() => {});
        }
        setErr(ex);
        setStatus("error");
      }
    })();
  }, [loadGame, notify]);

  const setSetting = useCallback(
    async (key: keyof AppSettings, value: boolean) => {
      try {
        setSettings((s) => ({ ...s, [key]: value }));
        const dbKey = key === "showHidden" ? SETTING_KEYS.showHidden : SETTING_KEYS.alwaysOnTop;
        await userDb.current?.setSetting(dbKey, value ? "1" : "0");
        if (key === "alwaysOnTop") await getCurrentWindow().setAlwaysOnTop(value);
      } catch (e) {
        await error(`Réglage non enregistré : ${String(e)}`).catch(() => {});
        notify("Impossible d'enregistrer le réglage.");
      }
    },
    [notify],
  );

  const dismiss = useCallback((id: number) => setNotifications((n) => n.filter((x) => x.id !== id)), []);

  const selectGame = useCallback(
    async (name: string) => {
      try {
        await loadGame(name);
      } catch (e) {
        await error(`Changement de jeu impossible : ${String(e)}`).catch(() => {});
        notify(`Impossible d'ouvrir le jeu « ${name} ».`);
      }
    },
    [loadGame, notify],
  );

  return { status, error: err, gameDb, games, game, index, settings, setSetting, notifications, dismiss, selectGame };
}

