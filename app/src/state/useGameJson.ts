import { useCallback, useEffect, useRef, useState } from "react";
import { error } from "@tauri-apps/plugin-log";
import type { GameSettingsStore } from "../data/userDb";
import type { Messages } from "../i18n";

/**
 * Réglage JSON propre au jeu : chargé à chaque changement de jeu, enregistré à chaque modification.
 * Une valeur illisible est remplacée par les défauts (renvoyés par `parse`) et signalée une fois.
 */
export function useGameJson<T>(
  store: GameSettingsStore | null,
  key: string,
  parse: (raw: string | null) => { value: T; error: boolean },
  fallback: T,
  notify: (text: string) => void,
  t: Messages,
): [T, (value: T) => void, boolean] {
  const [value, setValue] = useState<T>(fallback);
  // Jeu/clé dont la valeur est chargée (état, pour que le changement redéclenche un rendu).
  const [loadedFor, setLoadedFor] = useState<{ store: GameSettingsStore; key: string } | null>(null);
  // `parse` et `fallback` toujours à jour sans relancer le chargement.
  const parseRef = useRef(parse);
  const fallbackRef = useRef(fallback);
  const notifyRef = useRef(notify);
  const tRef = useRef(t);
  parseRef.current = parse;
  fallbackRef.current = fallback;
  notifyRef.current = notify;
  tRef.current = t;
  // Jeu/clé pour lesquels la valeur courante est chargée (null : chargement en cours).
  // Tant que ce n'est pas le cas, `update` est ignoré : on ne doit pas écrire dans la base
  // du nouveau jeu une valeur dérivée de l'ancien, ni laisser le chargement écraser un choix.
  const loadedRef = useRef<{ store: GameSettingsStore; key: string } | null>(null);

  useEffect(() => {
    loadedRef.current = null;
    setLoadedFor(null);
    setValue(fallbackRef.current);
    if (!store) return;
    let cancelled = false;
    const markLoaded = () => {
      loadedRef.current = { store, key };
      setLoadedFor({ store, key });
    };
    store
      .get(key)
      .then((raw) => {
        if (cancelled) return;
        const parsed = parseRef.current(raw);
        setValue(parsed.value);
        markLoaded();
        if (parsed.error) notifyRef.current(tRef.current.common.notify.settingsUnreadable);
      })
      .catch(async (e) => {
        if (!cancelled) markLoaded();
        await error(`Lecture du réglage ${key} impossible : ${String(e)}`).catch(() => {});
      });
    return () => {
      cancelled = true;
    };
  }, [store, key]);

  const update = useCallback(
    (next: T) => {
      if (!store) {
        setValue(next);
        return;
      }
      const loaded = loadedRef.current;
      if (!loaded || loaded.store !== store || loaded.key !== key) return;
      setValue(next);
      store.set(key, JSON.stringify(next)).catch(async (e) => {
        await error(`Réglage ${key} non enregistré : ${String(e)}`).catch(() => {});
        notify(tRef.current.common.notify.settingNotSaved);
      });
    },
    [store, key, notify],
  );

  // Vrai seulement quand la valeur courante vient de la base du jeu courant (pas du repli).
  const loaded = loadedFor !== null && loadedFor.store === store && loadedFor.key === key;
  return [value, update, loaded];
}
