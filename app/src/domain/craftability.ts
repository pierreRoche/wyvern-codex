// Pièces et joyaux fabricables selon la Progression (règles : docs/superpowers/specs/2026-12-19-builds-fabricables-design.md).
// « ok » fabricable ; « locked » pas encore accessible ; « event » seulement par événement ; « unknown » pièce ou joyau sans recette connue.
import type { ProgressMap } from "./forgeTypes";
export type CraftState = "ok" | "locked" | "event" | "unknown";

/** Recettes : élément → variantes → matériaux. Sources : matériau → quêtes qui le donnent. */
export interface CraftData {
  recipes: Map<string, string[][]>;
  sources: Map<string, string[]>;
  eventQuests: ReadonlySet<string>;
  /** Faux pour une base de schéma ≤ 10 : les joyaux n'ont pas de recette. */
  jewelRecipes: boolean;
  /** Matériau → rangs distincts (LR, HR, G) où il tombe d'un monstre, hors monstres affrontés seulement par événement à ce rang. */
  dropRanks: Map<string, string[]>;
  /** Matériaux qui tombent d'un monstre affronté seulement par événement (`monsters.extra.event_only_ranks`). */
  eventDrops: ReadonlySet<string>;
  /** Matériau reçu au Camelot wyvérien → échanges possibles (matériau à donner, quête qui débloque). */
  trades: Map<string, { offerId: string; questId: string }[]>;
  /** Rang → quêtes hors événement de ce rang. */
  rankQuests: Map<string, string[]>;
  /** Objets créés par une combinaison (`items.combinable`). */
  combinable: ReadonlySet<string>;
  /** Pièces d'armure et joyaux sans recette (joyaux : seulement à partir du schéma 11). */
  noRecipe: readonly string[];
}

export interface CraftFilter { craftableOnly: boolean; noEvent: boolean }

const RANK: Record<CraftState, number> = { ok: 0, locked: 1, event: 2, unknown: 3 };

/** Sources directes, dans l'ordre : quête normale, drop de monstre (rang), combinaison, événement seul ; null sans source. */
function directState(data: CraftData, itemId: string, available: (questId: string) => boolean): CraftState | null {
  const quests = data.sources.get(itemId) ?? [];
  const normal = quests.filter((q) => !data.eventQuests.has(q));
  if (normal.length > 0) return normal.some(available) ? "ok" : "locked";
  const ranks = data.dropRanks.get(itemId) ?? [];
  if (ranks.length > 0) return ranks.some((r) => (data.rankQuests.get(r) ?? []).some(available)) ? "ok" : "locked";
  if (data.combinable.has(itemId)) return "ok";
  return quests.length > 0 || data.eventDrops.has(itemId) ? "event" : null;
}

/** Meilleure voie entre les sources directes et les échanges ; sans source ni échange (objet acheté…) : obtenable. */
function materialState(
  data: CraftData, itemId: string, available: (questId: string) => boolean, tradeOpen: (questId: string) => boolean,
): CraftState {
  let best = directState(data, itemId, available);
  for (const trade of data.trades.get(itemId) ?? []) {
    const offer = directState(data, trade.offerId, available) ?? "ok";
    const state = offer === "ok" && !tradeOpen(trade.questId) ? "locked" : offer;
    if (best === null || RANK[state] < RANK[best]) best = state;
  }
  return best ?? "ok";
}

/**
 * État de chaque élément qui a une recette : pire matériau d'une variante, meilleure variante de l'élément.
 * Une pièce marquée « forgée » (`forged`) est toujours « ok » : le joueur l'a déjà, elle n'est jamais écartée ni signalée.
 */
export function craftStates(
  data: CraftData, available: (questId: string) => boolean, forged?: (id: string) => boolean,
  tradeOpen: (questId: string) => boolean = () => true,
): Map<string, CraftState> {
  const memo = new Map<string, CraftState>();
  const material = (id: string) => {
    let s = memo.get(id);
    if (s === undefined) memo.set(id, (s = materialState(data, id, available, tradeOpen)));
    return s;
  };
  const out = new Map<string, CraftState>();
  for (const [id, variants] of data.recipes) {
    let best: CraftState | null = null;
    for (const items of variants) {
      const worst = items.reduce<CraftState>((w, i) => (RANK[material(i)] > RANK[w] ? material(i) : w), "ok");
      if (best === null || RANK[worst] < RANK[best]) best = worst;
    }
    if (best !== null) out.set(id, forged?.(id) ? "ok" : best);
  }
  for (const id of data.noRecipe) out.set(id, forged?.(id) ? "ok" : "unknown");
  return out;
}

export function isExcluded(state: CraftState | undefined, f: CraftFilter): boolean {
  if (state === undefined || state === "ok") return false;
  if (state === "event") return f.craftableOnly || f.noEvent;
  return f.craftableOnly; // locked et unknown : seulement « fabricables »
}

export function excludedIds(states: ReadonlyMap<string, CraftState>, ids: Iterable<string>, f: CraftFilter): Set<string> {
  const out = new Set<string>();
  for (const id of ids) if (isExcluded(states.get(id), f)) out.add(id);
  return out;
}

/** Nombre de quêtes cochées « faites » (rappel : le filtre suit la Progression). */
export function countDoneQuests(progress: ProgressMap): number {
  let n = 0;
  for (const [id, state] of progress) if (id.includes(":quest:") && state === "done") n++;
  return n;
}
