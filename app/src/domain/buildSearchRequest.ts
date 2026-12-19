// Demande de recherche enregistrée (`build.search`) : lecture, nettoyage, options du formulaire, ouverture d'un résultat dans l'assembleur.
import {
  ARMOR_SLOTS, ELEMENTS, filterWeapons, GEAR_SLOTS, newBuild,
  type Build, type BuildData, type RankFilter, type ResElement, type Talisman,
} from "./build";
import type { Lang, Messages } from "../i18n";
import type { ProgressMap } from "./forgeTypes";
import { MAX_WANTED, type SearchRequest, type SearchResult, type SearchSort } from "./buildSearch";

export const DEFAULT_SEARCH: SearchRequest = {
  hunter: "Blade", gender: "Male", rank: "all", forgedOnly: false, craftableOnly: true, noEvent: true, weaponId: null, talismanId: null,
  wanted: [], minRes: {}, noNegative: false, forbidden: [], sort: "defense", sortElement: "fire",
};
/** Bornes d'une résistance minimale saisie. */
export const MAX_RES = 99;
const SORTS: readonly SearchSort[] = ["defense", "jewels", "resistance", "forged"];
const RANKS: readonly RankFilter[] = ["all", "LR", "HR", "G"];

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isStrOrNull = (v: unknown): v is string | null => v === null || typeof v === "string";
const isStrList = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === "string");
const isRes = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && Math.abs(v) <= MAX_RES;

/** Copie de la demande par défaut (listes et résistances propres à l'appelant). */
const defaultSearch = (): SearchRequest => ({ ...DEFAULT_SEARCH, wanted: [], forbidden: [], minRes: {} });

/** Demande illisible (JSON invalide, champ manquant ou d'un mauvais type) : formulaire vide et erreur (notification par `useGameJson`). */
export function parseSearchRequest(raw: string | null): { value: SearchRequest; error: boolean } {
  if (raw === null) return { value: defaultSearch(), error: false };
  let o: unknown;
  try {
    o = JSON.parse(raw);
  } catch {
    return { value: defaultSearch(), error: true };
  }
  const bad = { value: defaultSearch(), error: true };
  if (!isObject(o)) return bad;
  const { hunter, gender, rank, forgedOnly, weaponId, talismanId, wanted, minRes, noNegative, forbidden, sort, sortElement } = o;
  const craftableOnly = o.craftableOnly ?? true;
  const noEvent = o.noEvent ?? true;
  if (typeof craftableOnly !== "boolean" || typeof noEvent !== "boolean") return bad;
  if (hunter !== "Blade" && hunter !== "Gunner") return bad;
  if (gender !== "Male" && gender !== "Female") return bad;
  if (!RANKS.includes(rank as RankFilter) || typeof forgedOnly !== "boolean" || typeof noNegative !== "boolean") return bad;
  if (!isStrOrNull(weaponId) || !isStrOrNull(talismanId) || !isStrList(wanted) || !isStrList(forbidden)) return bad;
  if (wanted.length > MAX_WANTED || !SORTS.includes(sort as SearchSort) || !ELEMENTS.includes(sortElement as ResElement)) return bad;
  if (!isObject(minRes)) return bad;
  const res: Partial<Record<ResElement, number>> = {};
  for (const [k, v] of Object.entries(minRes)) {
    if (!ELEMENTS.includes(k as ResElement) || !isRes(v)) return bad;
    res[k as ResElement] = v;
  }
  return {
    value: {
      hunter, gender, rank: rank as RankFilter, forgedOnly, craftableOnly, noEvent, weaponId, talismanId, wanted: [...wanted], minRes: res, noNegative,
      forbidden: [...forbidden], sort: sort as SearchSort, sortElement: sortElement as ResElement,
    },
    error: false,
  };
}

export interface SkillOption { skillId: string; treeId: string; points: number; label: string }

function skillOptionList(data: BuildData, positive: boolean): SkillOption[] {
  const out: SkillOption[] = [];
  for (const t of data.trees.values()) {
    if (t.id === data.torsoUpTreeId) continue;
    for (const s of t.thresholds) {
      if (positive ? s.points > 0 : s.points < 0) out.push({ skillId: s.skillId, treeId: t.id, points: s.points, label: `${s.nameFr} (${t.nameFr} ${s.points})` });
    }
  }
  return out;
}
const skillOptions = (data: BuildData, positive: boolean, lang: Lang) => skillOptionList(data, positive).sort((a, b) => a.label.localeCompare(b.label, lang));
/** Paliers positifs proposés comme talents voulus (« Attaque +3 (Attaque 20) »), hors Torse +. */
export const wantedOptions = (data: BuildData, lang: Lang) => skillOptions(data, true, lang);
/** Paliers négatifs proposés comme talents interdits (« Restauration - (Restaurer -10) »). */
export const forbiddenOptions = (data: BuildData, lang: Lang) => skillOptions(data, false, lang);

/** Ajoute un talent voulu ; un palier du même arbre remplace l'ancien ; ignoré au-delà de 6 talents. */
export function addWanted(req: SearchRequest, opt: SkillOption, data: BuildData): SearchRequest {
  const treeOf = (id: string) => skillOptionList(data, true).find((o) => o.skillId === id)?.treeId;
  const kept = req.wanted.filter((id) => treeOf(id) !== opt.treeId);
  if (kept.length >= MAX_WANTED) return req;
  return { ...req, wanted: [...kept, opt.skillId] };
}

export function setMinRes(req: SearchRequest, e: ResElement, raw: string): SearchRequest {
  const s = raw.trim();
  const minRes = { ...req.minRes };
  // « -0 » vaut 0.
  if (/^[+-]?\d+$/.test(s) && Math.abs(Number(s)) <= MAX_RES) minRes[e] = Number(s) + 0;
  else delete minRes[e];
  return { ...req, minRes };
}

/**
 * Retire de la demande les talents, l'arme ou le talisman disparus (un avertissement par retrait), les doublons, et garde un seul
 * palier voulu par arbre, le plus haut (avertissement).
 */
export function sanitizeSearchRequest(req: SearchRequest, data: BuildData, talismans: readonly Talisman[], t: Messages): { request: SearchRequest; warnings: string[] } {
  const warnings: string[] = [];
  const wantedOk = new Set(skillOptionList(data, true).map((o) => o.skillId));
  const forbiddenOk = new Set(skillOptionList(data, false).map((o) => o.skillId));
  const options = new Map(skillOptionList(data, true).map((o) => [o.skillId, o]));
  const unique = [...new Set(req.wanted)].filter((id) => wantedOk.has(id));
  for (const id of req.wanted) if (!wantedOk.has(id)) warnings.push(t.builds.warn.wantedGone(id));
  // Un palier par arbre : le plus haut, à sa place dans la liste.
  const best = new Map<string, string>();
  for (const id of unique) {
    const o = options.get(id)!;
    const cur = best.get(o.treeId);
    if (cur === undefined || o.points > options.get(cur)!.points) best.set(o.treeId, id);
  }
  for (const [treeId, id] of best) {
    if (unique.some((x) => x !== id && options.get(x)!.treeId === treeId)) {
      warnings.push(t.builds.warn.severalTiers(
        data.trees.get(treeId)?.nameFr ?? treeId, data.trees.get(treeId)?.thresholds.find((th) => th.skillId === id)?.nameFr ?? id));
    }
  }
  const wanted = unique.filter((id) => best.get(options.get(id)!.treeId) === id);
  const forbidden = [...new Set(req.forbidden)].filter((id) => forbiddenOk.has(id));
  for (const id of req.forbidden) if (!forbiddenOk.has(id)) warnings.push(t.builds.warn.forbiddenGone(id));
  let { weaponId, talismanId } = req;
  if (weaponId !== null && !data.weapons.has(weaponId)) {
    warnings.push(t.builds.warn.requestWeaponGone(weaponId));
    weaponId = null;
  }
  if (talismanId !== null && !talismans.some((x) => x.id === talismanId)) {
    warnings.push(t.builds.warn.requestTalismanGone);
    talismanId = null;
  }
  const same = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((x, i) => x === b[i]);
  const changed = warnings.length > 0 || !same(wanted, req.wanted) || !same(forbidden, req.forbidden);
  return { request: changed ? { ...req, wanted, forbidden, weaponId, talismanId } : req, warnings };
}

export function nextSearchName(builds: readonly Build[], t: Messages): string {
  for (let n = 1; ; n++) {
    const name = t.builds.searchName(n);
    if (!builds.some((b) => b.name === name)) return name;
  }
}

/** Nouveau build de l'assembleur à partir d'un résultat : arme, talisman, pièces et joyaux de la demande et du résultat. */
export function resultToBuild(r: SearchResult, req: SearchRequest, name: string, id?: string): Build {
  const b = newBuild(name, req.hunter, req.gender, id);
  const jewels = { ...b.jewels };
  for (const g of GEAR_SLOTS) jewels[g] = [...r.jewels[g]];
  const armor = { ...b.armor };
  for (const s of ARMOR_SLOTS) armor[s] = r.armor[s];
  return { ...b, weaponId: req.weaponId, talismanId: req.talismanId, armor, jewels };
}

/**
 * Saisie d'une résistance minimale : nouvelle demande si le texte est vide (contrainte retirée) ou un entier valide ;
 * null pour une saisie partielle (« - », « + ») ou invalide, que le champ garde sans toucher à la demande.
 */
export function minResInput(req: SearchRequest, e: ResElement, raw: string): SearchRequest | null {
  const s = raw.trim();
  if (s !== "" && !(/^[+-]?\d+$/.test(s) && Math.abs(Number(s)) <= MAX_RES)) return null;
  return setMinRes(req, e, s);
}

/** Change le profil, le sexe, le rang ou « pièces forgées » ; l'arme choisie est retirée si elle ne passe plus les filtres. */
export function withFilters(
  req: SearchRequest, change: Partial<Pick<SearchRequest, "hunter" | "gender" | "rank" | "forgedOnly">>, data: BuildData,
  progress: ProgressMap, showHidden: boolean,
): SearchRequest {
  const next = { ...req, ...change };
  if (next.weaponId === null) return next;
  const f = { hunter: next.hunter, gender: next.gender, rank: next.rank, forgedOnly: next.forgedOnly, showHidden };
  return filterWeapons(data, f, progress).some((w) => w.id === next.weaponId) ? next : { ...next, weaponId: null };
}

/** Le tri affiché diffère-t-il de celui de la recherche (élément compris pour le tri par résistance) ? */
export function sortChanged(searched: SearchRequest, current: SearchRequest): boolean {
  return searched.sort !== current.sort || (current.sort === "resistance" && searched.sortElement !== current.sortElement);
}

/** Ajoute des avertissements à la liste affichée, sans doublon. */
export function mergeNotices(list: readonly string[], warnings: readonly string[]): string[] {
  return [...new Set([...list, ...warnings])];
}

/** Talents proposés à l'ajout : tous ; avec 6 talents voulus, seulement les autres paliers des arbres déjà voulus (remplacement). */
export function wantedChoices(options: readonly SkillOption[], req: SearchRequest): SkillOption[] {
  if (req.wanted.length < MAX_WANTED) return [...options];
  const trees = new Set(options.filter((o) => req.wanted.includes(o.skillId)).map((o) => o.treeId));
  return options.filter((o) => trees.has(o.treeId) && !req.wanted.includes(o.skillId));
}
