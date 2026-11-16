// app/src/domain/buildSearch.ts
// Recherche de builds (sous-projet 6b) : module pur, sans accès à la base ni au DOM ; exécuté dans un Web Worker par l'appli.
import {
  armorCandidates, ELEMENTS, emptyJewels,
  type ArmorSlotId, type BuildArmor, type BuildData, type BuildDecoration, type BuildResult, type Gender, type GearSlot,
  type HunterProfile, type RankFilter, type ResElement, type Talisman,
} from "./build";
import type { ProgressMap } from "./forgeTypes";

export const MAX_WANTED = 6;
export const RESULT_LIMIT = 50;
export const TIME_LIMIT_MS = 60_000;
/** Ordre du parcours : torse d'abord (les pièces Torse + en dépendent), puis tête, bras, taille, jambes. */
export const SEARCH_ORDER: readonly ArmorSlotId[] = ["Body", "Head", "Arms", "Waist", "Legs"];
export type SearchSort = "defense" | "jewels" | "resistance" | "forged";
export const SORT_LABELS: Record<SearchSort, string> = {
  defense: "Défense maximale", jewels: "Nombre de joyaux", resistance: "Résistance", forged: "Pièces déjà forgées",
};

export interface SearchRequest {
  hunter: HunterProfile;
  gender: Gender;
  rank: RankFilter;
  forgedOnly: boolean;
  weaponId: string | null;
  talismanId: string | null;
  /** Talents voulus : identifiants de paliers positifs (`skills.id`), un par arbre, 6 au plus. */
  wanted: string[];
  /** Résistance minimale par élément (absent : pas de contrainte). */
  minRes: Partial<Record<ResElement, number>>;
  noNegative: boolean;
  /** Talents négatifs interdits (paliers négatifs), pris en compte quand `noNegative` est faux. */
  forbidden: string[];
  sort: SearchSort;
  sortElement: ResElement;
}

export interface SearchInput {
  data: BuildData;
  talismans: readonly Talisman[];
  progress: ProgressMap;
  showHidden: boolean;
  request: SearchRequest;
}

export interface SearchResult {
  /** Identifiants des 5 pièces dans l'ordre Tête, Torse, Bras, Taille, Jambes, séparés par « | » (départage final). */
  key: string;
  armor: Record<ArmorSlotId, string>;
  jewels: Record<GearSlot, string[]>;
  jewelCount: number;
  forgedCount: number;
  result: BuildResult;
}

export interface SearchProgress { ratio: number; found: number; elapsedMs: number }
export type SearchStatus = "complete" | "timeout" | "cancelled";
export interface DiagnosisLine { kind: "skill" | "resistance" | "combination"; id: string; wanted: number | null; best: number | null; text: string }
export interface SearchOutcome {
  status: SearchStatus;
  results: SearchResult[];
  /** Résultats écartés par le contrôle `computeBuild` (devrait toujours valoir 0). */
  rejected: number;
  /** Seulement pour une recherche complète sans résultat. */
  diagnosis: DiagnosisLine[] | null;
  elapsedMs: number;
  /** Nœuds du parcours (pièces essayées) et armures complètes examinées : mesure de l'élagage. */
  stats: { nodes: number; leaves: number };
}
export interface SearchOptions {
  now?: () => number;
  timeLimitMs?: number;
  limit?: number;
  shouldStop?: () => boolean;
  onProgress?: (p: SearchProgress, results: readonly SearchResult[]) => void;
  progressEveryMs?: number;
  /** Fréquence du contrôle du temps, de l'annulation et de la progression, en nœuds (défaut 16). */
  checkEvery?: number;
}

// ---------------------------------------------------------------------------------------------------------------------
// Préparation : arbres surveillés, besoins, joyaux utiles, remplissage maximal d'un élément par arbre.

/** Contraintes résolues sur un vecteur d'arbres R (voulus d'abord, puis négatifs surveillés). */
export interface Prepared {
  trees: string[];
  index: Map<string, number>;
  /** Total minimal par arbre de R (palier voulu, ou seuil négatif interdit + 1). */
  need: number[];
  wanted: { skillId: string; treeId: string; nameFr: string; treeName: string; points: number }[];
  /** Joyaux autorisés (pas `jp_only`) ayant au moins un point positif dans un arbre de R. */
  decos: { deco: BuildDecoration; size: number; vec: number[] }[];
  /** fill[t][c] : points maximaux de l'arbre t dans un élément de c emplacements (effets secondaires ignorés). */
  fill: number[][];
  /** Pire effet négatif par emplacement de joyau sur l'arbre t (0 ou positif). */
  negPerSlot: number[];
  /** Meilleur gain de l'arbre t par emplacement de joyau (max fill[t][c] / c). */
  ratio: number[];
  /** Vrai si aucun joyau n'a de points positifs dans deux arbres de R : un emplacement ne sert alors qu'un arbre (borne par somme). */
  exclusive: boolean;
  resMin: { e: ResElement; min: number }[];
}

function treeName(data: BuildData, id: string) {
  return data.trees.get(id)?.nameFr ?? id;
}

export function prepare(data: BuildData, req: SearchRequest): Prepared {
  const trees: string[] = [];
  const index = new Map<string, number>();
  const need: number[] = [];
  const setNeed = (treeId: string, n: number) => {
    let i = index.get(treeId);
    if (i === undefined) {
      i = trees.length;
      trees.push(treeId);
      index.set(treeId, i);
      need.push(n);
    } else need[i] = Math.max(need[i], n);
  };
  const wanted: Prepared["wanted"] = [];
  const thresholdById = new Map<string, { treeId: string; points: number; nameFr: string }>();
  for (const t of data.trees.values()) for (const s of t.thresholds) thresholdById.set(s.skillId, { treeId: t.id, points: s.points, nameFr: s.nameFr });
  for (const id of req.wanted) {
    const s = thresholdById.get(id);
    if (!s || s.points <= 0 || s.treeId === data.torsoUpTreeId) continue;
    wanted.push({ skillId: id, treeId: s.treeId, nameFr: s.nameFr, treeName: treeName(data, s.treeId), points: s.points });
    setNeed(s.treeId, s.points);
  }
  if (req.noNegative) {
    for (const t of data.trees.values()) {
      const neg = t.thresholds.filter((s) => s.points < 0).map((s) => s.points);
      if (neg.length && t.id !== data.torsoUpTreeId) setNeed(t.id, Math.max(...neg) + 1);
    }
  } else {
    for (const id of req.forbidden) {
      const s = thresholdById.get(id);
      if (s && s.points < 0) setNeed(s.treeId, s.points + 1);
    }
  }
  const decos: Prepared["decos"] = [];
  for (const d of data.decorations.values()) {
    if (d.jpOnly || d.slots < 1 || d.slots > 3) continue;
    const vec = trees.map(() => 0);
    for (const s of d.skills) {
      const i = index.get(s.treeId);
      if (i !== undefined) vec[i] += s.points;
    }
    if (vec.some((v) => v > 0)) decos.push({ deco: d, size: d.slots, vec });
  }
  const fill = trees.map((_, t) => {
    const f = [0, 0, 0, 0];
    for (let c = 1; c <= 3; c++) {
      f[c] = f[c - 1];
      for (const d of decos) if (d.size <= c && d.vec[t] > 0) f[c] = Math.max(f[c], d.vec[t] + f[c - d.size]);
    }
    return f;
  });
  const negPerSlot = trees.map((_, t) => decos.reduce((m, d) => Math.max(m, d.vec[t] < 0 ? Math.ceil(-d.vec[t] / d.size) : 0), 0));
  const ratio = fill.map((f) => Math.max(f[1], f[2] / 2, f[3] / 3));
  const exclusive = decos.every((d) => d.vec.filter((v) => v > 0).length <= 1);
  const resMin = ELEMENTS.flatMap((e) => (req.minRes[e] === undefined ? [] : [{ e, min: req.minRes[e]! }]));
  return { trees, index, need, wanted, decos, fill, negPerSlot, ratio, exclusive, resMin };
}

/**
 * Emplacements de joyaux nécessaires au minimum pour combler les manques (`missing(t)` > 0) : somme des manques divisés par le
 * meilleur gain par emplacement quand les joyaux sont exclusifs (0 sinon) ; Infinity si un manque ne peut être comblé par aucun joyau.
 */
export function slotsNeeded(prep: Prepared, missing: (t: number) => number): number {
  let total = 0;
  for (let t = 0; t < prep.trees.length; t++) {
    const m = missing(t);
    if (m <= 0) continue;
    if (prep.ratio[t] === 0) return Infinity;
    if (prep.exclusive) total += m / prep.ratio[t];
  }
  return total;
}

// ---------------------------------------------------------------------------------------------------------------------
// Candidats par emplacement.

export interface Candidate {
  armor: BuildArmor;
  /** Points de la pièce sur R (vecteur nul pour une pièce Torse +, qui recopie le torse). */
  vec: number[];
  torsoUp: boolean;
  slots: number;
  /** Défense maximale (−∞ si inconnue). */
  def: number;
  /** Résistances dans l'ordre de ELEMENTS (−∞ si inconnue). */
  res: number[];
  forged: number;
}

const val = (v: number | null) => (v === null ? -Infinity : v);

function toCandidate(p: BuildArmor, prep: Prepared, data: BuildData, progress: ProgressMap): Candidate {
  const torsoUp = p.slot !== "Body" && data.torsoUpTreeId !== null && p.skills.some((s) => s.treeId === data.torsoUpTreeId && s.points > 0);
  const vec = prep.trees.map(() => 0);
  if (!torsoUp) {
    for (const s of p.skills) {
      const i = prep.index.get(s.treeId);
      if (i !== undefined) vec[i] += s.points;
    }
  }
  return {
    armor: p, vec, torsoUp, slots: Math.min(3, Math.max(0, p.slots)), def: val(p.maxDefense),
    res: ELEMENTS.map((e) => val(p.res[e])), forged: progress.get(p.id) === "forged" ? 1 : 0,
  };
}

/** Pièces qui passent les filtres de l'assembleur ; les résistances contraintes doivent être connues. */
export function filteredPool(input: SearchInput, prep: Prepared, slot: ArmorSlotId): Candidate[] {
  const r = input.request;
  const f = { hunter: r.hunter, gender: r.gender, rank: r.rank, forgedOnly: r.forgedOnly, showHidden: input.showHidden };
  const allowed = new Set(armorCandidates(input.data, slot, f, input.progress));
  // Ordre de la base (et non l'ordre alphabétique des sélecteurs) : départage stable des pièces équivalentes.
  return [...input.data.armor.values()]
    .filter((p) => allowed.has(p) && prep.resMin.every(({ e }) => p.res[e] !== null))
    .map((p) => toCandidate(p, prep, input.data, input.progress));
}

/** Éléments de résistance comparés par la dominance : ceux contraints, et celui du tri par résistance. */
function constrainedElements(req: SearchRequest, prep: Prepared): number[] {
  const set = new Set(prep.resMin.map(({ e }) => ELEMENTS.indexOf(e)));
  if (req.sort === "resistance") set.add(ELEMENTS.indexOf(req.sortElement));
  return [...set];
}

/**
 * a domine b : même nature (Torse + ou non), points voulus ≥, emplacements ≥, défense max ≥, résistances contraintes ≥,
 * forgée ≥ (tri « forgées »), et pas de point négatif supplémentaire dans un talent négatif surveillé (arbres de R après les voulus).
 */
export function dominates(a: Candidate, b: Candidate, nWanted: number, elements: readonly number[], forged: boolean): boolean {
  if (a.torsoUp !== b.torsoUp || a.slots < b.slots || a.def < b.def) return false;
  if (forged && a.forged < b.forged) return false;
  for (const e of elements) if (a.res[e] < b.res[e]) return false;
  for (let t = 0; t < a.vec.length; t++) {
    if (t < nWanted ? a.vec[t] < b.vec[t] : Math.min(a.vec[t], 0) < Math.min(b.vec[t], 0)) return false;
  }
  return true;
}

function bestBy(list: readonly Candidate[], score: (c: Candidate) => number): Candidate | null {
  let best: Candidate | null = null;
  for (const c of list) if (best === null || score(c) > score(best)) best = c;
  return best;
}

/**
 * Candidats d'un emplacement : pièces avec des points dans un talent voulu, pièces Torse +, et parmi les autres, pour chaque
 * nombre d'emplacements (0 à 3), la meilleure défense maximale (complétée par la meilleure pour le tri, pour chaque résistance
 * minimale et sans point négatif surveillé) ; puis on écarte les pièces dominées (à égalité, on garde la première dans l'ordre de la base).
 */
export function slotCandidates(input: SearchInput, prep: Prepared, slot: ArmorSlotId): Candidate[] {
  const req = input.request;
  const pool = filteredPool(input, prep, slot);
  const nWanted = prep.wanted.length;
  const kept = new Set<Candidate>();
  const others: Candidate[] = [];
  for (const c of pool) {
    const wantedPoints = c.vec.slice(0, nWanted).some((v) => v > 0);
    if (c.torsoUp || wantedPoints) kept.add(c);
    else others.push(c);
  }
  const watched = (c: Candidate) => c.vec.some((v, t) => t >= nWanted && v < 0);
  for (let s = 0; s <= 3; s++) {
    const group = others.filter((c) => c.slots === s);
    const picks = [bestBy(group, (c) => c.def)];
    if (req.sort === "resistance") picks.push(bestBy(group, (c) => c.res[ELEMENTS.indexOf(req.sortElement)]));
    if (req.sort === "forged") picks.push(bestBy(group, (c) => c.forged * 1e6 + c.def));
    for (const { e } of prep.resMin) picks.push(bestBy(group, (c) => c.res[ELEMENTS.indexOf(e)]));
    if (prep.trees.length > nWanted) picks.push(bestBy(group.filter((c) => !watched(c)), (c) => c.def));
    for (const p of picks) if (p) kept.add(p);
  }
  const list = pool.filter((c) => kept.has(c));
  const elements = constrainedElements(req, prep);
  const forged = req.sort === "forged";
  const dom = (a: Candidate, b: Candidate) => dominates(a, b, nWanted, elements, forged);
  return list.filter((b, j) => !list.some((a, i) => i !== j && dom(a, b) && (i < j || !dom(b, a))));
}

// ---------------------------------------------------------------------------------------------------------------------
// Joyaux : placement exact avec le moins de joyaux possible.

/** Emplacements libres d'une armure complète : éléments ordinaires (capacités 1 à 3) et torse (multiplié par 1 + nombre de Torse +). */
export interface Bins {
  /** Capacités des éléments ordinaires, avec leur emplacement d'équipement. */
  normal: { slot: GearSlot; cap: number }[];
  /** Torse traité à part quand des pièces Torse + le recopient (mult > 1) ; null sinon (le torse est alors un élément ordinaire). */
  body: { cap: number; mult: number } | null;
}

interface Item { d: number; size: number; body: boolean; gain: number[] }
export interface JewelPlan { count: number; normal: string[]; body: string[] }

/** Le multi-ensemble de tailles (n1, n2, n3) tient-il dans des éléments de capacités (b1, b2, b3) ? Un joyau de taille N occupe N emplacements d'un même élément. */
export function fitsSizes(n: readonly number[], b: readonly number[]): boolean {
  return n[3] <= b[3] && n[2] <= b[2] + b[3] - n[3] && n[1] + 2 * n[2] + 3 * n[3] <= b[1] + 2 * b[2] + 3 * b[3];
}

/**
 * Plus petit ensemble de joyaux qui amène chaque arbre de R à son besoin (`deficit[t] ≤ 0` partout), ou null.
 * Approfondissement itératif sur le nombre de joyaux k ; à k fixé, parcours des multi-ensembles de joyaux dans un ordre fixe,
 * élagué par la place (formule `fitsSizes`, place du torse) et, pour chaque arbre en manque, par le gain maximal encore possible
 * (joyaux restants × meilleur gain par joyau des joyaux suivants, et place restante × meilleur gain par emplacement).
 */
export function solveJewels(prep: Prepared, deficit: readonly number[], bins: Bins): JewelPlan | null {
  const T = prep.trees.length;
  const b = [0, 0, 0, 0];
  for (const x of bins.normal) b[x.cap]++;
  const normalCap = b[1] + 2 * b[2] + 3 * b[3];
  const bodyCap = bins.body?.cap ?? 0;
  const mult = bins.body?.mult ?? 1;
  const totalCap = normalCap + bodyCap;
  // Arbres « à risque » : en manque, ou dont la marge peut être mangée par les effets négatifs des joyaux.
  const atRisk = deficit.map((d, t) => d > 0 || -d < totalCap * prep.negPerSlot[t]);
  if (!deficit.some((d) => d > 0)) return { count: 0, normal: [], body: [] };
  const items: Item[] = [];
  prep.decos.forEach((x, d) => {
    if (!x.vec.some((v, t) => v > 0 && atRisk[t])) return;
    if (x.size <= 3 && b[3] + (x.size <= 2 ? b[2] : 0) + (x.size === 1 ? b[1] : 0) > 0) items.push({ d, size: x.size, body: false, gain: x.vec });
    if (bins.body && x.size <= bodyCap) items.push({ d, size: x.size, body: true, gain: x.vec.map((v) => v * mult) });
  });
  // Gros joyaux d'abord : les solutions courtes sont trouvées plus tôt.
  items.sort((p, q) => q.size - p.size || p.d - q.d || Number(p.body) - Number(q.body));
  const n = items.length;
  // Suffixes : meilleur gain par joyau et par emplacement pour chaque arbre, parmi les items j…n-1.
  const perJewel: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(T).fill(0));
  const perSlot: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(T).fill(0));
  for (let j = n - 1; j >= 0; j--) {
    for (let t = 0; t < T; t++) {
      const g = Math.max(0, items[j].gain[t]);
      perJewel[j][t] = Math.max(perJewel[j + 1][t], g);
      perSlot[j][t] = Math.max(perSlot[j + 1][t], g / items[j].size);
    }
  }
  const cur = [...deficit];
  const cnt = [0, 0, 0, 0];
  let bodyUsed = 0;
  const chosen: number[] = [];
  const lowerBound = (j: number) => {
    let lb = 0;
    for (let t = 0; t < T; t++) {
      if (cur[t] <= 0) continue;
      if (perJewel[j][t] === 0) return Infinity;
      lb = Math.max(lb, Math.ceil(cur[t] / perJewel[j][t]));
    }
    return lb;
  };
  const dfs = (j: number, left: number): boolean => {
    if (!cur.some((d) => d > 0)) return true;
    if (left === 0 || lowerBound(j) > left) return false;
    const room = normalCap - (cnt[1] + 2 * cnt[2] + 3 * cnt[3]) + (bodyCap - bodyUsed) * mult;
    let slotsNeed = 0;
    for (let t = 0; t < T; t++) {
      if (cur[t] <= 0) continue;
      if (cur[t] > room * perSlot[j][t] + 1e-9) return false;
      if (prep.exclusive) slotsNeed += cur[t] / perSlot[j][t];
    }
    if (slotsNeed > room + 1e-9) return false;
    for (let i = j; i < n; i++) {
      const it = items[i];
      if (it.body) {
        if (bodyUsed + it.size > bodyCap) continue;
        bodyUsed += it.size;
      } else {
        cnt[it.size]++;
        if (!fitsSizes(cnt, b)) {
          cnt[it.size]--;
          continue;
        }
      }
      for (let t = 0; t < T; t++) cur[t] -= it.gain[t];
      chosen.push(i);
      if (dfs(i, left - 1)) return true;
      chosen.pop();
      for (let t = 0; t < T; t++) cur[t] += it.gain[t];
      if (it.body) bodyUsed -= it.size;
      else cnt[it.size]--;
    }
    return false;
  };
  const start = lowerBound(0);
  if (start === Infinity) return null;
  for (let k = Math.max(1, start); k <= totalCap; k++) {
    if (dfs(0, k)) {
      const normal: string[] = [];
      const body: string[] = [];
      for (const i of chosen) (items[i].body ? body : normal).push(prep.decos[items[i].d].deco.id);
      return { count: chosen.length, normal, body };
    }
  }
  return null;
}

/** Répartit les joyaux ordinaires dans les éléments (taille 3, puis 2, puis 1 ; chacun dans l'élément le plus juste). */
export function packJewels(plan: JewelPlan, bins: Bins, bodySlot: GearSlot, data: BuildData): Record<GearSlot, string[]> {
  const out = emptyJewels();
  const free = bins.normal.map((x) => ({ slot: x.slot, free: x.cap }));
  const sized = [...plan.normal].sort((a, b) => (data.decorations.get(b)?.slots ?? 0) - (data.decorations.get(a)?.slots ?? 0));
  for (const id of sized) {
    const size = data.decorations.get(id)?.slots ?? 1;
    const target = [...free].filter((x) => x.free >= size).sort((p, q) => p.free - q.free)[0];
    if (!target) throw new Error(`Placement des joyaux impossible (${id})`);
    target.free -= size;
    out[target.slot].push(id);
  }
  out[bodySlot].push(...plan.body);
  return out;
}

// ---------------------------------------------------------------------------------------------------------------------
// Classement.

const desc = (x: number, y: number) => (x === y ? 0 : y > x ? 1 : -1);
const num = (v: number | null) => (v === null ? -Infinity : v);

/** Tri choisi, puis défense maximale, puis moins de joyaux, puis identifiants des pièces. */
export function compareResults(a: SearchResult, b: SearchResult, sort: SearchSort, element: ResElement): number {
  let c = 0;
  if (sort === "jewels") c = a.jewelCount - b.jewelCount;
  else if (sort === "resistance") c = desc(num(a.result.res[element]), num(b.result.res[element]));
  else if (sort === "forged") c = b.forgedCount - a.forgedCount;
  return c
    || desc(num(a.result.defense.max), num(b.result.defense.max))
    || a.jewelCount - b.jewelCount
    || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0);
}

/** La demande est-elle satisfaite par ce résultat de l'assembleur ? */
export function satisfies(r: BuildResult, prep: Prepared, req: SearchRequest): boolean {
  const total = (treeId: string) => r.trees.find((t) => t.treeId === treeId)?.total ?? 0;
  if (prep.trees.some((treeId, i) => total(treeId) < prep.need[i])) return false;
  if (req.noNegative && r.active.some((s) => s.negative)) return false;
  return prep.resMin.every(({ e, min }) => r.res[e] !== null && r.res[e]! >= min);
}
