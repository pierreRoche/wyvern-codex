import { useCallback, useEffect, useState } from "react";
import { error } from "@tauri-apps/plugin-log";
import type { GameSettingsStore } from "../data/userDb";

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
): [T, (value: T) => void] {
  const [value, setValue] = useState<T>(fallback);

  useEffect(() => {
    if (!store) return;
    let cancelled = false;
    store
      .get(key)
      .then((raw) => {
        if (cancelled) return;
        const parsed = parse(raw);
        setValue(parsed.value);
        if (parsed.error) notify("Réglages illisibles : valeurs par défaut rétablies pour les valeurs en cause.");
      })
      .catch(async (e) => {
        await error(`Lecture du réglage ${key} impossible : ${String(e)}`).catch(() => {});
      });
    return () => {
      cancelled = true;
    };
    // `parse` et `notify` sont stables (fonction de module et useCallback).
  }, [store, key]); // eslint-disable-line react-hooks/exhaustive-deps

  const update = useCallback(
    (next: T) => {
      setValue(next);
      if (!store) return;
      store.set(key, JSON.stringify(next)).catch(async (e) => {
        await error(`Réglage ${key} non enregistré : ${String(e)}`).catch(() => {});
        notify("Impossible d'enregistrer le réglage.");
      });
    },
    [store, key, notify],
  );

  return [value, update];
}
