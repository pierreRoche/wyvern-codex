import { useCallback, useEffect, useRef, useState } from "react";
import { error } from "@tauri-apps/plugin-log";
import type { ProgressStore } from "../data/userDb";
import type { ProgressMap, ProgressState } from "../domain/forgeTypes";

/** Progression (forgé / objectif) : chargée une fois, modifiée de façon optimiste, rétablie si l'écriture échoue. */
export function useProgress(store: ProgressStore | null, notify: (t: string) => void): [ProgressMap, (entityId: string, state: ProgressState | null) => void] {
  const [map, setMap] = useState<ProgressMap>(new Map());
  const mapRef = useRef(map);
  mapRef.current = map;

  useEffect(() => {
    if (!store) return;
    let cancelled = false;
    store.getAllProgress()
      .then((m) => {
        if (!cancelled) setMap(m);
      })
      .catch(async (e) => {
        await error(`Lecture de la progression impossible : ${String(e)}`).catch(() => {});
        notify("Impossible de lire la progression.");
      });
    return () => {
      cancelled = true;
    };
  }, [store, notify]);

  const set = useCallback((entityId: string, state: ProgressState | null) => {
    if (!store) return;
    const previous = mapRef.current.get(entityId) ?? null;
    const apply = (value: ProgressState | null) =>
      setMap((m) => {
        const next = new Map(m);
        if (value === null) next.delete(entityId);
        else next.set(entityId, value);
        return next;
      });
    apply(state);
    store.setProgress(entityId, state).catch(async (e) => {
      apply(previous);
      await error(`Progression non enregistrée (${entityId}) : ${String(e)}`).catch(() => {});
      notify("Impossible d'enregistrer la progression.");
    });
  }, [store, notify]);

  return [map, set];
}
