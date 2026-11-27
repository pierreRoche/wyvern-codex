import { useMemo } from "react";
import type { GameDb } from "../../data/gameDb";
import type { ProgressMap } from "../../domain/forgeTypes";
import { createProgression, type Progression } from "../../domain/progression";
import { useProgressionData } from "./useProgressionData";

/** Progression du joueur (quêtes faites, rang) ; null tant qu'elle n'est pas chargée ou si la base est trop ancienne. */
export function useProgression(db: GameDb, progress: ProgressMap, hunterRank: number | null): Progression | null {
  const load = useProgressionData(db);
  return useMemo(
    () => (load.status === "ready" ? createProgression(load.data, progress, hunterRank) : null),
    [load, progress, hunterRank],
  );
}
