import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { error, warn } from "@tauri-apps/plugin-log";
import { openTauri, openTauriReadOnly } from "../data/tauriExecutor";
import { getAppPaths, tauriFileOps } from "../data/fileOps";
import { openGameDb, MissingGameDb, type GameDb } from "../data/gameDb";
import { gameSettingsStore, openUserDb, SETTING_KEYS, type GameSettingsStore, type ProgressStore, type UserDb } from "../data/userDb";
import { buildSearchIndex, type SearchEntry } from "../data/search";
import { createGameLoader } from "./gameLoader";
import { shouldCloseLoaded } from "./ownership";
import { detectLang, systemLang, type Lang } from "../i18n/lang";
import { MESSAGES } from "../i18n";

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
  gameSettings: GameSettingsStore | null;
  progressStore: ProgressStore | null;
  userDb: UserDb | null;
  notify: (text: string) => void;
  lang: Lang;
  setLang: (lang: Lang) => Promise<void>;
}

const DEFAULT_SETTINGS: AppSettings = { showHidden: false, alwaysOnTop: false };

function joinPath(dir: string, name: string): string {
  return `${dir.replace(/[\\/]+$/, "")}/${name}`;
}

/** Nom de jeu (« mh4u ») d'un chemin de base de jeu « …/mh4u.game.db ». */
function gameOf(path: string): string {
  const file = path.split(/[\\/]/).pop() ?? path;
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
  const [lang, setLangState] = useState<Lang>(() => systemLang(navigator.language));
  const systemTag = useRef<string>(navigator.language);
  const userDb = useRef<UserDb | null>(null);
  const currentGameDb = useRef<GameDb | null>(null);
  const dataDir = useRef<string>("");
  const nextId = useRef(1);
  const langRef = useRef(lang);
  langRef.current = lang;
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const loader = useRef(
    createGameLoader(
      (name: string) => openGameDb(joinPath(dataDir.current, `${name}.game.db`), tauriFileOps, openTauriReadOnly),
      (db: GameDb) => buildSearchIndex(db),
    ),
  );

  const notify = useCallback((text: string) => {
    setNotifications((n) => [...n, { id: nextId.current++, text }]);
  }, []);

  const loadGame = useCallback(async (name: string): Promise<GameDb | null> => {
    const loaded = await loader.current.load(name);
    if (!loaded) return null; // dépassé par un changement de jeu plus récent
    const old = currentGameDb.current;
    currentGameDb.current = loaded.db;
    setGameDb(loaded.db);
    setIndex(loaded.index);
    setGame(name);
    await old?.close().catch(() => {});
    try {
      await userDb.current?.setSetting(SETTING_KEYS.lastGame, name);
    } catch (e) {
      await error(`Dernier jeu non mémorisé : ${String(e)}`).catch(() => {});
    }
    return loaded.db;
  }, []);

  useEffect(() => {
    // Pas de garde « déjà démarré » : en StrictMode le nettoyage ferme les bases et le second passage repart de zéro.
    let cancelled = false;
    (async () => {
      try {
        const paths = await getAppPaths();
        dataDir.current = paths.dataDir;
        const opened = await openUserDb(joinPath(paths.userDir, "user.db"), tauriFileOps, openTauri);
        if (cancelled) {
          await opened.db.close().catch(() => {});
          return;
        }
        userDb.current = opened.db;
        if (opened.recoveredFrom !== null) {
          await warn(`Base de progression récupérée : ${opened.recoveryCause ?? "cause inconnue"}`).catch(() => {});
        }
        const files = await tauriFileOps.listGameDbs(paths.dataDir);
        const names = files.map(gameOf).sort();
        if (names.length === 0) throw new MissingGameDb(joinPath(paths.dataDir, "mh4u.game.db"));
        const last = await opened.db.getSetting(SETTING_KEYS.lastGame);
        const chosen = last !== null && names.includes(last) ? last : names[0];
        setGames(names);
        const hidden = (await opened.db.getSetting(SETTING_KEYS.showHidden)) === "1";
        const onTop = (await opened.db.getSetting(SETTING_KEYS.alwaysOnTop)) === "1";
        if (paths.lang) systemTag.current = paths.lang;
        const storedLang = await opened.db.getSetting(SETTING_KEYS.language);
        if (cancelled) return;
        const startLang = detectLang(storedLang, systemTag.current);
        setLangState(startLang);
        langRef.current = startLang;
        if (opened.recoveredFrom !== null) notify(MESSAGES[startLang].common.notify.progressRecovered(opened.recoveredFrom));
        setSettings({ showHidden: hidden, alwaysOnTop: onTop });
        try {
          await getCurrentWindow().setAlwaysOnTop(onTop);
        } catch (e) {
          await error(`Toujours au premier plan non appliqué : ${String(e)}`).catch(() => {});
        }
        const loadedDb = await loadGame(chosen);
        if (cancelled) {
          // Ne refermer que la base dont on est encore propriétaire : sinon le nettoyage ou un
          // passage plus récent s'en est chargé (le plugin SQL clé les connexions par chemin).
          if (shouldCloseLoaded(loadedDb, currentGameDb.current)) {
            currentGameDb.current = null;
            await loadedDb?.close().catch(() => {});
          }
          return;
        }
        setStatus("ready");
      } catch (e) {
        if (cancelled) return;
        const ex = e instanceof Error ? e : new Error(String(e));
        if (ex.name !== "MissingGameDb" && ex.name !== "IncompatibleGameDb") {
          await error(`Erreur au démarrage : ${ex.message}`).catch(() => {});
        }
        setErr(ex);
        setStatus("error");
      }
    })();
    return () => {
      cancelled = true;
      void userDb.current?.close().catch(() => {});
      void currentGameDb.current?.close().catch(() => {});
      userDb.current = null;
      currentGameDb.current = null;
    };
  }, [loadGame, notify]);

  const setSetting = useCallback(
    async (key: keyof AppSettings, value: boolean) => {
      const db = userDb.current;
      if (!db) {
        notify(MESSAGES[langRef.current].common.notify.settingsUnavailable);
        return;
      }
      const previous = settingsRef.current[key];
      const dbKey = key === "showHidden" ? SETTING_KEYS.showHidden : SETTING_KEYS.alwaysOnTop;
      setSettings((s) => ({ ...s, [key]: value }));
      try {
        await db.setSetting(dbKey, value ? "1" : "0");
      } catch (e) {
        setSettings((s) => ({ ...s, [key]: previous }));
        await error(`Réglage non enregistré : ${String(e)}`).catch(() => {});
        notify(MESSAGES[langRef.current].common.notify.settingNotSaved);
        return;
      }
      if (key === "alwaysOnTop") {
        try {
          await getCurrentWindow().setAlwaysOnTop(value);
        } catch (e) {
          // Retour arrière complet : état et valeur stockée restent cohérents avec la fenêtre réelle.
          setSettings((s) => ({ ...s, [key]: previous }));
          await db.setSetting(dbKey, previous ? "1" : "0").catch(async (e2) => {
            await error(`Retour arrière du réglage impossible : ${String(e2)}`).catch(() => {});
          });
          await error(`Toujours au premier plan non appliqué : ${String(e)}`).catch(() => {});
          notify(MESSAGES[langRef.current].common.notify.alwaysOnTopFailed);
        }
      }
    },
    [notify],
  );

  const setLang = useCallback(async (next: Lang) => {
    const previous = langRef.current;
    if (next === previous) return;
    setLangState(next);
    const db = userDb.current;
    if (!db) return;
    try {
      await db.setSetting(SETTING_KEYS.language, next);
    } catch (e) {
      setLangState(previous);
      await error(`Langue non enregistrée : ${String(e)}`).catch(() => {});
      notify(MESSAGES[next].app.langSaveError);
    }
  }, [notify]);

  const dismiss = useCallback((id: number) => setNotifications((n) => n.filter((x) => x.id !== id)), []);

  const selectGame = useCallback(
    async (name: string) => {
      try {
        await loadGame(name);
      } catch (e) {
        await error(`Changement de jeu impossible : ${String(e)}`).catch(() => {});
        notify(MESSAGES[langRef.current].common.notify.gameOpenFailed(name));
      }
    },
    [loadGame, notify],
  );

  // Le magasin change avec le jeu ; il n'existe qu'une fois la base de progression ouverte.
  const gameSettings = useMemo(
    () => (status === "ready" && userDb.current && game ? gameSettingsStore(userDb.current, game) : null),
    [status, game],
  );

  const progressStore = useMemo<ProgressStore | null>(
    () => (status === "ready" ? userDb.current : null),
    [status],
  );

  const userDbHandle = useMemo<UserDb | null>(() => (status === "ready" ? userDb.current : null), [status]);

  return {
    status, error: err, gameDb, games, game, index, settings, setSetting,
    notifications, dismiss, selectGame, gameSettings, progressStore, userDb: userDbHandle, notify, lang, setLang,
  };
}
