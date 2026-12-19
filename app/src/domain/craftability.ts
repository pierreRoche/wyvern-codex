// Pièces et joyaux fabricables selon la Progression : un matériau est obtenable s'il vient d'au moins une quête disponible hors
// événement, ou s'il ne vient d'aucune quête (acheté, combiné… : l'appli ne juge pas).
export type CraftState = "ok" | "locked" | "event";

/** Recettes : élément → variantes → matériaux. Sources : matériau → quêtes qui le donnent. */
export interface CraftData {
  recipes: Map<string, string[][]>;
  sources: Map<string, string[]>;
  eventQuests: ReadonlySet<string>;
  /** Faux pour une base de schéma ≤ 10 : les joyaux n'ont pas de recette. */
  jewelRecipes: boolean;
}

export interface CraftFilter { craftableOnly: boolean; noEvent: boolean }

const RANK: Record<CraftState, number> = { ok: 0, locked: 1, event: 2 };

function materialState(data: CraftData, itemId: string, available: (questId: string) => boolean): CraftState {
  const quests = data.sources.get(itemId) ?? [];
  if (quests.length === 0) return "ok";
  const normal = quests.filter((q) => !data.eventQuests.has(q));
  if (normal.length === 0) return "event";
  return normal.some(available) ? "ok" : "locked";
}

/** État de chaque élément qui a une recette : pire matériau d'une variante, meilleure variante de l'élément. */
export function craftStates(data: CraftData, available: (questId: string) => boolean): Map<string, CraftState> {
  const memo = new Map<string, CraftState>();
  const material = (id: string) => {
    let s = memo.get(id);
    if (s === undefined) memo.set(id, (s = materialState(data, id, available)));
    return s;
  };
  const out = new Map<string, CraftState>();
  for (const [id, variants] of data.recipes) {
    let best: CraftState | null = null;
    for (const items of variants) {
      const worst = items.reduce<CraftState>((w, i) => (RANK[material(i)] > RANK[w] ? material(i) : w), "ok");
      if (best === null || RANK[worst] < RANK[best]) best = worst;
    }
    if (best !== null) out.set(id, best);
  }
  return out;
}

export function isExcluded(state: CraftState | undefined, f: CraftFilter): boolean {
  if (state === undefined || state === "ok") return false;
  return state === "event" ? f.craftableOnly || f.noEvent : f.craftableOnly;
}

export function excludedIds(states: ReadonlyMap<string, CraftState>, ids: Iterable<string>, f: CraftFilter): Set<string> {
  const out = new Set<string>();
  for (const id of ids) if (isExcluded(states.get(id), f)) out.add(id);
  return out;
}
