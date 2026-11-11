import { useCallback, useEffect, useRef, useState } from "react";
import { error } from "@tauri-apps/plugin-log";
import type { ProgressStore } from "../data/userDb";
import type { ProgressMap, ProgressState } from "../domain/forgeTypes";
import { createProgressController, type ProgressController } from "./progressController";

const EMPTY: ProgressMap = new Map();

/** Progression (forgé / objectif) : chargée une fois par base, modifiée de façon optimiste, rétablie si l'écriture échoue. */
export function useProgress(store: ProgressStore | null, notify: (t: string) => void): [ProgressMap, (entityId: string, state: ProgressState | null) => void] {
  const [map, setMap] = useState<ProgressMap>(EMPTY);
  const controllerRef = useRef<ProgressController | null>(null);
  const notifyRef = useRef(notify);
  notifyRef.current = notify;

  useEffect(() => {
    setMap(EMPTY);
    if (!store) {
      controllerRef.current = null;
      return;
    }
    const controller = createProgressController(
      store,
      setMap,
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

  return [map, set];
}
