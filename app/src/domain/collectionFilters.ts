import { pieceMatches, type ArmorProfile } from "./collectionStats";
import type { ArmorPiece, ArmorSet, ProgressMap } from "./forgeTypes";
import { ARMOR_PARTS, nameMatch, oneOf, parseJson, rarity, strings, type ArmorSkill } from "./gearTable";

/** Filtres de l'onglet Armures de la Collection (le profil « Je joue » / « Personnage » est un réglage à part). */
export const ARMOR_RANKS: ArmorSet["rank"][] = ["LR", "HR", "G"];
const MINE = ["all", "forged", "goal", "todo"] as const;

export interface ArmorFilters {
  text: string; ranks: ArmorSet["rank"][]; parts: string[]; rarityMin: number; rarityMax: number;
  skillTree: string | null;
  /** « todo » : pas encore forgées, objectifs compris. */
  mine: (typeof MINE)[number];
}
export const DEFAULT_ARMOR_FILTERS: ArmorFilters = { text: "", ranks: [], parts: [], rarityMin: 1, rarityMax: 10, skillTree: null, mine: "all" };

export interface FilterContext { profile: ArmorProfile; showHidden: boolean; progress: ProgressMap; skills: ReadonlyMap<string, ArmorSkill[]> }

/** Sets réduits à leurs pièces retenues (sets vides écartés). Un nom de set trouvé garde toutes ses pièces ; une pièce sans set n'a pas de rang. */
export function filterCollection(sets: ArmorSet[], orphans: ArmorPiece[], f: ArmorFilters, c: FilterContext): { sets: ArmorSet[]; orphans: ArmorPiece[]; count: number } {
  const wholeRange = f.rarityMin === DEFAULT_ARMOR_FILTERS.rarityMin && f.rarityMax === DEFAULT_ARMOR_FILTERS.rarityMax;
  const keep = (p: ArmorPiece, setName: string | null): boolean => {
    if ((!c.showHidden && p.jpOnly) || !pieceMatches(p, c.profile)) return false;
    if (!nameMatch(p.nameFr, f.text) && !(setName !== null && nameMatch(setName, f.text))) return false;
    if (f.parts.length && !f.parts.includes(p.slot)) return false;
    if (!wholeRange && (p.rarity === null || p.rarity < f.rarityMin || p.rarity > f.rarityMax)) return false;
    if (f.skillTree && !c.skills.get(p.id)?.some((k) => k.treeId === f.skillTree && k.points > 0)) return false;
    const state = c.progress.get(p.id);
    if (f.mine === "todo") return state !== "forged";
    return f.mine === "all" || state === f.mine;
  };
  const keptSets = sets
    .filter((s) => !f.ranks.length || f.ranks.includes(s.rank))
    .map((s) => ({ ...s, pieces: s.pieces.filter((p) => keep(p, s.nameFr)) }))
    .filter((s) => s.pieces.length > 0);
  const keptOrphans = f.ranks.length ? [] : orphans.filter((p) => keep(p, null));
  return { sets: keptSets, orphans: keptOrphans, count: keptSets.reduce((n, s) => n + s.pieces.length, keptOrphans.length) };
}

export function parseArmorFilters(raw: string | null): { value: ArmorFilters; error: boolean } {
  const { obj, error } = parseJson(raw);
  const d = DEFAULT_ARMOR_FILTERS;
  if (!obj) return { value: d, error };
  return {
    value: {
      text: typeof obj.text === "string" ? obj.text : d.text,
      ranks: strings(obj.ranks, ARMOR_RANKS) as ArmorSet["rank"][],
      parts: strings(obj.parts, ARMOR_PARTS),
      rarityMin: rarity(obj.rarityMin, d.rarityMin),
      rarityMax: rarity(obj.rarityMax, d.rarityMax),
      skillTree: typeof obj.skillTree === "string" && obj.skillTree ? obj.skillTree : null,
      mine: oneOf(obj.mine, MINE, d.mine),
    },
    error: false,
  };
}
