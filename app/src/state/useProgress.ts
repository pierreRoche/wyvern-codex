import { useCallback, useEffect, useRef, useState } from "react";
import { error } from "@tauri-apps/plugin-log";
import type { ProgressStore } from "../data/userDb";
import type { ProgressMap, ProgressState } from "../domain/forgeTypes";
import { createProgressController, type ProgressController } from "./progressController";

const EMPTY: ProgressMap = new Map();

/** Progression (forgé / objectif) : chargée une fois par base, modifiée de façon optimiste, rétablie si l'écriture échoue. */
export function useProgress(
  store: ProgressStore | null,
  notify: (t: string) => void,
): [ProgressMap, (entityId: string, state: ProgressState | null) => void, boolean] {
  // La carte porte la base dont elle vient : après un changement de base, jamais « chargée » pour l'ancienne, même un rendu.
  const [state, setState] = useState<{ store: ProgressStore; map: ProgressMap } | null>(null);
  const controllerRef = useRef<ProgressController | null>(null);
  const notifyRef = useRef(notify);
  notifyRef.current = notify;

  useEffect(() => {
    setState(null);
    if (!store) {
      controllerRef.current = null;
      return;
    }
    const controller = createProgressController(
      store,
      (map) => setState({ store, map }),
      (t) => notifyRef.current(t),
      (msg) => { void error(msg).catch(() => {}); },
    );
    controllerRef.current = controller;
    void controller.load();
    return () => {
      controller.dispose();
      if (controllerRef.current === controller) controllerRef.current = null;
    };
  }, [store]);

  const set = useCallback((entityId: string, state: ProgressState | null) => {
    controllerRef.current?.set(entityId, state);
  }, []);

  const current = state !== null && state.store === store ? state.map : EMPTY;
  // Sans base (null) il n'y a rien à charger ; une lecture échouée donne aussi une carte vide (le contrôleur prévient).
  const loaded = store === null || (state !== null && state.store === store);
  return [current, set, loaded];
}
