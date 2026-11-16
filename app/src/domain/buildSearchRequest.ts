// Demande de recherche enregistrée (`build.search`) : lecture, nettoyage, options du formulaire, ouverture d'un résultat dans l'assembleur.
import {
  ARMOR_SLOTS, ELEMENTS, GEAR_SLOTS, newBuild,
  weaponCandidates,
  type Build, type BuildData, type RankFilter, type ResElement, type Talisman,
} from "./build";
import type { ProgressMap } from "./forgeTypes";
import { MAX_WANTED, type SearchRequest, type SearchResult, type SearchSort } from "./buildSearch";

export const DEFAULT_SEARCH: SearchRequest = {
  hunter: "Blade", gender: "Male", rank: "all", forgedOnly: false, weaponId: null, talismanId: null,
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
      hunter, gender, rank: rank as RankFilter, forgedOnly, weaponId, talismanId, wanted: [...wanted], minRes: res, noNegative,
      forbidden: [...forbidden], sort: sort as SearchSort, sortElement: sortElement as ResElement,
    },
    error: false,
  };
}

export interface SkillOption { skillId: string; treeId: string; points: number; label: string }

function skillOptions(data: BuildData, positive: boolean): SkillOption[] {
  const out: SkillOption[] = [];
  for (const t of data.trees.values()) {
    if (t.id === data.torsoUpTreeId) continue;
    for (const s of t.thresholds) {
      if (positive ? s.points > 0 : s.points < 0) out.push({ skillId: s.skillId, treeId: t.id, points: s.points, label: `${s.nameFr} (${t.nameFr} ${s.points})` });
    }
  }
  return out.sort((a, b) => a.label.localeCompare(b.label, "fr"));
}
/** Paliers positifs proposés comme talents voulus (« Attaque +3 (Attaque 20) »), hors Torse +. */
export const wantedOptions = (data: BuildData) => skillOptions(data, true);
/** Paliers négatifs proposés comme talents interdits (« Restauration - (Restaurer -10) »). */
export const forbiddenOptions = (data: BuildData) => skillOptions(data, false);

/** Ajoute un talent voulu ; un palier du même arbre remplace l'ancien ; ignoré au-delà de 6 talents. */
export function addWanted(req: SearchRequest, opt: SkillOption, data: BuildData): SearchRequest {
  const treeOf = (id: string) => wantedOptions(data).find((o) => o.skillId === id)?.treeId;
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
export function sanitizeSearchRequest(req: SearchRequest, data: BuildData, talismans: readonly Talisman[]): { request: SearchRequest; warnings: string[] } {
  const warnings: string[] = [];
  const wantedOk = new Set(wantedOptions(data).map((o) => o.skillId));
  const forbiddenOk = new Set(forbiddenOptions(data).map((o) => o.skillId));
  const options = new Map(wantedOptions(data).map((o) => [o.skillId, o]));
  const unique = [...new Set(req.wanted)].filter((id) => wantedOk.has(id));
  for (const id of req.wanted) if (!wantedOk.has(id)) warnings.push(`Talent voulu disparu de la base (${id}) : retiré de la demande.`);
  // Un palier par arbre : le plus haut, à sa place dans la liste.
  const best = new Map<string, string>();
  for (const id of unique) {
    const o = options.get(id)!;
    const cur = best.get(o.treeId);
    if (cur === undefined || o.points > options.get(cur)!.points) best.set(o.treeId, id);
  }
  for (const [treeId, id] of best) {
    if (unique.some((x) => x !== id && options.get(x)!.treeId === treeId)) {
      warnings.push(`Plusieurs paliers voulus pour ${data.trees.get(treeId)?.nameFr ?? treeId} : seul ${data.trees.get(treeId)?.thresholds.find((t) => t.skillId === id)?.nameFr ?? id} est gardé.`);
    }
  }
  const wanted = unique.filter((id) => best.get(options.get(id)!.treeId) === id);
  const forbidden = [...new Set(req.forbidden)].filter((id) => forbiddenOk.has(id));
  for (const id of req.forbidden) if (!forbiddenOk.has(id)) warnings.push(`Talent négatif disparu de la base (${id}) : retiré de la demande.`);
  let { weaponId, talismanId } = req;
  if (weaponId !== null && !data.weapons.has(weaponId)) {
    warnings.push(`Arme disparue de la base (${weaponId}) : retirée de la demande.`);
    weaponId = null;
  }
  if (talismanId !== null && !talismans.some((t) => t.id === talismanId)) {
    warnings.push("Talisman supprimé : retiré de la demande.");
    talismanId = null;
  }
  const same = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((x, i) => x === b[i]);
  const changed = warnings.length > 0 || !same(wanted, req.wanted) || !same(forbidden, req.forbidden);
  return { request: changed ? { ...req, wanted, forbidden, weaponId, talismanId } : req, warnings };
}

export function nextSearchName(builds: readonly Build[]): string {
  for (let n = 1; ; n++) {
    const name = `Recherche ${n}`;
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
  return weaponCandidates(data, f, progress).some((w) => w.id === next.weaponId) ? next : { ...next, weaponId: null };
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
