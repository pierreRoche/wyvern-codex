// Demande de recherche enregistrée (`build.search`) : lecture, nettoyage, options du formulaire, ouverture d'un résultat dans l'assembleur.
import {
  ARMOR_SLOTS, ELEMENTS, GEAR_SLOTS, newBuild,
  type Build, type BuildData, type RankFilter, type ResElement, type Talisman,
} from "./build";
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

/** Demande illisible (JSON invalide, champ manquant ou d'un mauvais type) : formulaire vide et erreur (notification par `useGameJson`). */
export function parseSearchRequest(raw: string | null): { value: SearchRequest; error: boolean } {
  if (raw === null) return { value: DEFAULT_SEARCH, error: false };
  let o: unknown;
  try {
    o = JSON.parse(raw);
  } catch {
    return { value: DEFAULT_SEARCH, error: true };
  }
  const bad = { value: DEFAULT_SEARCH, error: true };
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
  if (/^[+-]?\d+$/.test(s) && Math.abs(Number(s)) <= MAX_RES) minRes[e] = Number(s);
  else delete minRes[e];
  return { ...req, minRes };
}

/** Retire de la demande les talents, l'arme ou le talisman disparus ; un avertissement par retrait. */
export function sanitizeSearchRequest(req: SearchRequest, data: BuildData, talismans: readonly Talisman[]): { request: SearchRequest; warnings: string[] } {
  const warnings: string[] = [];
  const wantedOk = new Set(wantedOptions(data).map((o) => o.skillId));
  const forbiddenOk = new Set(forbiddenOptions(data).map((o) => o.skillId));
  const wanted = req.wanted.filter((id) => wantedOk.has(id));
  for (const id of req.wanted) if (!wantedOk.has(id)) warnings.push(`Talent voulu disparu de la base (${id}) : retiré de la demande.`);
  const forbidden = req.forbidden.filter((id) => forbiddenOk.has(id));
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
  return { request: warnings.length ? { ...req, wanted, forbidden, weaponId, talismanId } : req, warnings };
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
