import { useEffect, useMemo, useState } from "react";
import { error } from "@tauri-apps/plugin-log";
import type { GameDb } from "../../data/gameDb";
import { loadCraftData } from "../../data/queries/craftability";
import { countDoneQuests, craftStates, type CraftData, type CraftState } from "../../domain/craftability";
import type { ProgressMap } from "../../domain/forgeTypes";
import { createProgression, isQuestAvailable } from "../../domain/progression";
import { isTradeOpen } from "../../domain/trades";
import { useI18n } from "../../i18n";
import { useProgressionData } from "../progression/useProgressionData";

export interface CraftStates {
  states: Map<string, CraftState>;
  jewelRecipes: boolean;
  doneQuests: number;
  /** Vrai si les recettes n'ont pas pu être lues : les filtres de fabrication sont alors sans effet. */
  unreadable: boolean;
  /** Faux si la Progression est indisponible (base trop ancienne ou illisible) : rien à cocher. */
  progressionAvailable: boolean;
}

/** Recettes illisibles : aucun état connu, donc les filtres n'écartent rien. */
const NO_DATA: CraftData = {
  recipes: new Map(), sources: new Map(), eventQuests: new Set(), jewelRecipes: true,
  dropRanks: new Map(), eventDrops: new Set(), trades: new Map(), rankQuests: new Map(), combinable: new Set(), noRecipe: [],
};

/**
 * États de fabrication des pièces et joyaux d'après la Progression.
 * `ready` : quêtes cochées et rang de chasseur lus (sinon la Progression serait vide, donc fausse).
 * Null tant que `ready` est faux ou que les recettes ou la Progression se chargent : sans elle, `isQuestAvailable` rendrait tout disponible.
 * Une base trop ancienne pour la Progression (« outdated ») ou illisible (« error ») ne bloque pas : tout y compte comme disponible.
 */
export function useCraftStates(db: GameDb, progress: ProgressMap, hunterRank: number | null, ready: boolean): CraftStates | null {
  const { t } = useI18n();
  const [data, setData] = useState<CraftData | null>(null);
  const [unreadable, setUnreadable] = useState(false);
  useEffect(() => {
    let live = true;
    setData(null);
    setUnreadable(false);
    loadCraftData(db).then((d) => { if (live) setData(d); })
      .catch((e) => {
        void error(`Builds : fabrication illisible : ${String(e)}`).catch(() => {});
        if (live) { setData(NO_DATA); setUnreadable(true); }
      });
    return () => { live = false; };
  }, [db]);
  const load = useProgressionData(db);
  return useMemo(() => {
    if (!ready || !data || load.status === "loading") return null;
    const progression = load.status === "ready" ? createProgression(load.data, progress, hunterRank) : null;
    // Une pièce forgée n'est jamais écartée : `progress` pilote donc aussi les états.
    const states = craftStates(data, (q) => isQuestAvailable(progression, q, t), (id) => progress.get(id) === "forged",
      (q) => isTradeOpen(progression, q));
    return { states, jewelRecipes: data.jewelRecipes, doneQuests: countDoneQuests(progress), unreadable, progressionAvailable: load.status === "ready" };
  }, [ready, data, load, progress, hunterRank, t, unreadable]);
}
