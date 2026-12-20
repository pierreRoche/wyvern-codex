import { ELEMENTS, type ResElement } from "./build";
import type { WeaponElement } from "./damageTypes";
import type { ProgressMap } from "./forgeTypes";
import { normalize } from "../data/search";
import type { Messages } from "../i18n";
import type { Lang } from "../i18n/lang";

/** Lignes et état (filtres + tri) des tableaux Armes et Armures de la barre latérale. */

export interface WeaponRow {
  id: string;
  /** Nom dans la langue active. */
  nameFr: string; type: string; rarity: number; attack: number;
  /** Attaque réelle (attaque affichée ÷ multiplicateur du type), pour comparer des types différents. */
  trueAttack: number;
  affinity: number; elements: WeaponElement[]; slots: number; isFinal: boolean;
}

export interface ArmorSkill { treeId: string; name: string; points: number }
export interface ArmorRow {
  id: string;
  /** Nom dans la langue active. */
  nameFr: string; part: string; rarity: number; defense: number; maxDefense: number;
  res: Record<ResElement, number>; hunterType: string; slots: number; skills: ArmorSkill[];
}

export const WEAPON_ELEMENTS = ["fire", "water", "thunder", "ice", "dragon", "poison", "paralysis", "sleep", "blastblight"] as const;
export type WeaponElementType = (typeof WEAPON_ELEMENTS)[number];
/** Nom d'un élément ou statut d'arme dans la langue de `t` (type inconnu : renvoyé tel quel). */
export function weaponElementLabel(type: string, t: Messages): string {
  const names: Record<WeaponElementType, string> = {
    fire: t.terms.elements.fire, water: t.terms.elements.water, thunder: t.terms.elements.thunder, ice: t.terms.elements.ice,
    dragon: t.terms.elements.dragon, poison: t.terms.statuses.poison, paralysis: t.terms.statuses.paralysis,
    sleep: t.terms.statuses.sleep, blastblight: t.gear.blastblight,
  };
  return (names as Record<string, string>)[type] ?? type;
}
export const ARMOR_PARTS = ["Head", "Body", "Arms", "Waist", "Legs"] as const;

export type WeaponSort = "name" | "rarity" | "raw" | "element" | "affinity" | "slots";
export type ArmorSort = "name" | "rarity" | "defense" | "res" | "slots" | "skill";
export type ElementFilter = "all" | "none" | WeaponElementType;

export interface WeaponTableState {
  text: string; types: string[]; rarityMin: number; rarityMax: number; element: ElementFilter;
  mine: "all" | "forged" | "goal" | "final"; sort: WeaponSort; desc: boolean;
}
export interface ArmorTableState {
  text: string; parts: string[]; rarityMin: number; rarityMax: number; hunter: "all" | "Blade" | "Gunner";
  resElement: ResElement | null; resMin: number; skillTree: string | null; mine: "all" | "forged" | "goal";
  sort: ArmorSort; desc: boolean; resSort: ResElement[];
}

export const DEFAULT_WEAPON_TABLE: WeaponTableState = {
  text: "", types: [], rarityMin: 1, rarityMax: 10, element: "all", mine: "all", sort: "name", desc: false,
};
export const DEFAULT_ARMOR_TABLE: ArmorTableState = {
  text: "", parts: [], rarityMin: 1, rarityMax: 10, hunter: "all", resElement: null, resMin: 1, skillTree: null,
  mine: "all", sort: "name", desc: false, resSort: [...ELEMENTS],
};

/** Sens par défaut d'un tri : croissant pour le nom, décroissant pour les nombres. */
export const defaultDesc = (sort: string) => sort !== "name";

/** Clic sur un en-tête (ou choix dans « Trier par ») : même colonne → sens inversé, sinon sens par défaut. */
export function chooseSort<S extends { sort: string; desc: boolean }>(state: S, sort: S["sort"], toggle: boolean): S {
  if (toggle && state.sort === sort) return { ...state, desc: !state.desc };
  return { ...state, sort, desc: defaultDesc(sort) };
}

/** Choix du talent filtré : tri par points (décroissant) ; sans talent, le tri par points revient au nom. */
export function withSkillTree(state: ArmorTableState, skillTree: string | null): ArmorTableState {
  if (skillTree) return { ...state, skillTree, sort: "skill", desc: true };
  return state.sort === "skill" ? { ...state, skillTree: null, sort: "name", desc: false } : { ...state, skillTree: null };
}

const inRarity = (r: number, s: { rarityMin: number; rarityMax: number }) => r >= s.rarityMin && r <= s.rarityMax;
export const nameMatch = (name: string, text: string) => !text.trim() || normalize(name).includes(normalize(text));

export function filterWeapons(rows: readonly WeaponRow[], s: WeaponTableState, progress: ProgressMap): WeaponRow[] {
  return rows.filter((w) => {
    if (!nameMatch(w.nameFr, s.text) || !inRarity(w.rarity, s)) return false;
    if (s.types.length && !s.types.includes(w.type)) return false;
    if (s.element === "none" && w.elements.length) return false;
    if (s.element !== "all" && s.element !== "none" && !w.elements.some((e) => e.type === s.element)) return false;
    if (s.mine === "forged" && progress.get(w.id) !== "forged") return false;
    if (s.mine === "goal" && progress.get(w.id) !== "goal") return false;
    if (s.mine === "final" && !w.isFinal) return false;
    return true;
  });
}

/** Élément pris en compte pour le tri : celui du filtre, sinon le plus fort (actif avant éveil à valeur égale). */
export function sortElement(w: WeaponRow, filter: ElementFilter): WeaponElement | null {
  const pool = filter === "all" || filter === "none" ? w.elements : w.elements.filter((e) => e.type === filter);
  let best: WeaponElement | null = null;
  for (const e of pool) {
    if (!best || e.value > best.value || (e.value === best.value && best.awaken && !e.awaken)) best = e;
  }
  return best;
}

type Key = number[] | null;

/** Tri par clé numérique (null toujours en bas), puis rareté décroissante, puis nom. */
function sortBy<T extends { nameFr: string; rarity: number }>(rows: readonly T[], key: ((r: T) => Key) | null, desc: boolean, byName: boolean, lang: Lang): T[] {
  const names = (a: T, b: T) => a.nameFr.localeCompare(b.nameFr, lang);
  return [...rows].sort((a, b) => {
    if (byName) return desc ? names(b, a) : names(a, b);
    const ka = key!(a);
    const kb = key!(b);
    if (ka === null || kb === null) {
      if (ka !== kb) return ka === null ? 1 : -1;
    } else {
      for (let i = 0; i < ka.length; i++) {
        if (ka[i] !== kb[i]) return desc ? kb[i] - ka[i] : ka[i] - kb[i];
      }
    }
    return b.rarity - a.rarity || names(a, b);
  });
}

export function sortWeapons(rows: readonly WeaponRow[], s: WeaponTableState, lang: Lang): WeaponRow[] {
  const keys: Record<WeaponSort, ((w: WeaponRow) => Key) | null> = {
    name: null,
    rarity: (w) => [w.rarity],
    raw: (w) => [w.trueAttack],
    element: (w) => {
      const e = sortElement(w, s.element);
      return e ? [e.value, e.awaken ? 0 : 1] : null;
    },
    affinity: (w) => [w.affinity],
    slots: (w) => [w.slots],
  };
  return sortBy(rows, keys[s.sort], s.desc, s.sort === "name", lang);
}

export function armorPoints(a: ArmorRow, treeId: string | null): number {
  return treeId ? a.skills.find((k) => k.treeId === treeId)?.points ?? 0 : 0;
}

export function resTotal(a: ArmorRow, elements: readonly ResElement[]): number {
  return elements.reduce((t, e) => t + a.res[e], 0);
}

export function filterArmor(rows: readonly ArmorRow[], s: ArmorTableState, progress: ProgressMap): ArmorRow[] {
  return rows.filter((a) => {
    if (!nameMatch(a.nameFr, s.text) || !inRarity(a.rarity, s)) return false;
    if (s.parts.length && !s.parts.includes(a.part)) return false;
    if (s.hunter !== "all" && a.hunterType !== s.hunter && a.hunterType !== "Both") return false;
    if (s.resElement && a.res[s.resElement] < s.resMin) return false;
    if (s.skillTree && armorPoints(a, s.skillTree) <= 0) return false;
    if (s.mine === "forged" && progress.get(a.id) !== "forged") return false;
    if (s.mine === "goal" && progress.get(a.id) !== "goal") return false;
    return true;
  });
}

export function sortArmor(rows: readonly ArmorRow[], s: ArmorTableState, lang: Lang): ArmorRow[] {
  const keys: Record<ArmorSort, ((a: ArmorRow) => Key) | null> = {
    name: null,
    rarity: (a) => [a.rarity],
    defense: (a) => [a.maxDefense, a.defense],
    res: (a) => [resTotal(a, s.resSort)],
    slots: (a) => [a.slots],
    skill: (a) => [armorPoints(a, s.skillTree)],
  };
  const sort = s.sort === "skill" && !s.skillTree ? "name" : s.sort;
  return sortBy(rows, keys[sort], s.desc, sort === "name", lang);
}

// --- Lecture tolérante des réglages ---------------------------------------------------------------

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
export const oneOf = <T extends string>(v: unknown, allowed: readonly T[], fallback: T): T =>
  typeof v === "string" && (allowed as readonly string[]).includes(v) ? (v as T) : fallback;
export const rarity = (v: unknown, fallback: number) => (typeof v === "number" && Number.isInteger(v) && v >= 1 && v <= 10 ? v : fallback);
export const strings = (v: unknown, allowed?: readonly string[]) =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && (!allowed || allowed.includes(x))) : [];

export function parseJson(raw: string | null): { obj: Record<string, unknown> | null; error: boolean } {
  if (raw === null) return { obj: null, error: false };
  try {
    const v: unknown = JSON.parse(raw);
    return isObj(v) ? { obj: v, error: false } : { obj: null, error: true };
  } catch {
    return { obj: null, error: true };
  }
}

export function parseWeaponTable(raw: string | null): { value: WeaponTableState; error: boolean } {
  const { obj, error } = parseJson(raw);
  if (!obj) return { value: DEFAULT_WEAPON_TABLE, error };
  const d = DEFAULT_WEAPON_TABLE;
  return {
    value: {
      text: typeof obj.text === "string" ? obj.text : d.text,
      types: strings(obj.types),
      rarityMin: rarity(obj.rarityMin, d.rarityMin),
      rarityMax: rarity(obj.rarityMax, d.rarityMax),
      element: oneOf<ElementFilter>(obj.element, ["all", "none", ...WEAPON_ELEMENTS], d.element),
      mine: oneOf(obj.mine, ["all", "forged", "goal", "final"] as const, d.mine),
      sort: oneOf<WeaponSort>(obj.sort, ["name", "rarity", "raw", "element", "affinity", "slots"], d.sort),
      desc: typeof obj.desc === "boolean" ? obj.desc : d.desc,
    },
    error: false,
  };
}

export function parseArmorTable(raw: string | null): { value: ArmorTableState; error: boolean } {
  const { obj, error } = parseJson(raw);
  if (!obj) return { value: DEFAULT_ARMOR_TABLE, error };
  const d = DEFAULT_ARMOR_TABLE;
  const resSort = strings(obj.resSort, ELEMENTS) as ResElement[];
  return {
    value: {
      text: typeof obj.text === "string" ? obj.text : d.text,
      parts: strings(obj.parts, ARMOR_PARTS),
      rarityMin: rarity(obj.rarityMin, d.rarityMin),
      rarityMax: rarity(obj.rarityMax, d.rarityMax),
      hunter: oneOf(obj.hunter, ["all", "Blade", "Gunner"] as const, d.hunter),
      resElement: typeof obj.resElement === "string" && (ELEMENTS as readonly string[]).includes(obj.resElement) ? (obj.resElement as ResElement) : null,
      resMin: typeof obj.resMin === "number" && Number.isFinite(obj.resMin) ? Math.round(obj.resMin) : d.resMin,
      skillTree: typeof obj.skillTree === "string" && obj.skillTree ? obj.skillTree : null,
      mine: oneOf(obj.mine, ["all", "forged", "goal"] as const, d.mine),
      sort: oneOf<ArmorSort>(obj.sort, ["name", "rarity", "defense", "res", "slots", "skill"], d.sort),
      desc: typeof obj.desc === "boolean" ? obj.desc : d.desc,
      resSort: Array.isArray(obj.resSort) ? resSort : d.resSort,
    },
    error: false,
  };
}
