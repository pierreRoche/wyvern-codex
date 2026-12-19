// app/src/domain/buildSearch.ts
// Recherche de builds (sous-projet 6b) : module pur, sans accès à la base ni au DOM ; exécuté dans un Web Worker par l'appli.
import {
  ARMOR_SLOTS, armorCandidates, computeBuild, ELEMENTS, emptyJewels, newBuild, signed,
  type ArmorSlotId, type Build, type BuildArmor, type BuildData, type BuildDecoration, type BuildResult, type Gender, type GearSlot,
  type HunterProfile, type RankFilter, type ResElement, type Talisman,
} from "./build";
import type { Lang, Messages } from "../i18n";
import type { ProgressMap } from "./forgeTypes";

export const MAX_WANTED = 6;
export const RESULT_LIMIT = 50;
export const TIME_LIMIT_MS = 60_000;
/** Ordre du parcours : torse d'abord (les pièces Torse + en dépendent), puis tête, bras, taille, jambes. */
export const SEARCH_ORDER: readonly ArmorSlotId[] = ["Body", "Head", "Arms", "Waist", "Legs"];
export type SearchSort = "defense" | "jewels" | "resistance" | "forged";

export interface SearchRequest {
  hunter: HunterProfile;
  gender: Gender;
  rank: RankFilter;
  forgedOnly: boolean;
  /** Seulement les pièces et joyaux fabricables d'après la Progression (spec 2026-12-19). */
  craftableOnly: boolean;
  /** Écarter les pièces et joyaux dont un matériau ne vient que des quêtes d'événement. */
  noEvent: boolean;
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
  /** Langue des noms triés et des textes produits par la recherche (le worker lit son dictionnaire lui-même). */
  lang: Lang;
  /** Pièces et joyaux écartés par les filtres de fabrication, calculés sur le fil principal (absent : aucun). */
  excluded?: { armor: ReadonlySet<string>; decorations: ReadonlySet<string> };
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

/**
 * `watch` (facultatif) : seuls ces arbres négatifs sont surveillés (les arbres des talents voulus le sont toujours) ;
 * sans `watch`, tous ceux de la demande (voir `prepareSearch`, qui ne garde que ceux qui peuvent passer sous leur seuil).
 */
export function prepare(data: BuildData, req: SearchRequest, watch?: ReadonlySet<string>, excludedDecorations?: ReadonlySet<string>): Prepared {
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
    // Un seul talent voulu par arbre (le palier le plus haut) : les arbres voulus occupent exactement les indices 0…wanted.length-1.
    const w = { skillId: id, treeId: s.treeId, nameFr: s.nameFr, treeName: treeName(data, s.treeId), points: s.points };
    const same = wanted.findIndex((x) => x.treeId === s.treeId);
    if (same < 0) wanted.push(w);
    else if (s.points > wanted[same].points) wanted[same] = w;
    setNeed(s.treeId, s.points);
  }
  const watchNeg = (treeId: string, n: number) => {
    if (!watch || watch.has(treeId) || index.has(treeId)) setNeed(treeId, n);
  };
  if (req.noNegative) {
    for (const t of data.trees.values()) {
      const neg = t.thresholds.filter((s) => s.points < 0).map((s) => s.points);
      if (neg.length && t.id !== data.torsoUpTreeId) watchNeg(t.id, Math.max(...neg) + 1);
    }
  } else {
    for (const id of req.forbidden) {
      const s = thresholdById.get(id);
      if (s && s.points < 0) watchNeg(s.treeId, s.points + 1);
    }
  }
  const decos: Prepared["decos"] = [];
  for (const d of data.decorations.values()) {
    if (d.jpOnly || d.slots < 1 || d.slots > 3 || excludedDecorations?.has(d.id)) continue;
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
  const allowed = new Set(armorCandidates(input.data, slot, f, input.progress, input.lang));
  // Ordre de la base (et non l'ordre alphabétique des sélecteurs) : départage stable des pièces équivalentes.
  return [...input.data.armor.values()]
    .filter((p) => allowed.has(p) && !input.excluded?.armor.has(p.id) && prep.resMin.every(({ e }) => p.res[e] !== null))
    .map((p) => toCandidate(p, prep, input.data, input.progress));
}

/**
 * Plus petit total possible de l'arbre sur une armure complète faite de pièces filtrées : pour chaque emplacement, la pièce la
 * plus négative avec le pire remplissage de ses emplacements par les joyaux donnés (une pièce Torse + vaut le pire torse, joyaux
 * compris), plus le talisman et les pires remplissages de l'arme et du talisman. Chaque emplacement prend son minimum
 * indépendamment des autres : c'est une borne basse (Infinity s'il n'y a aucune armure complète).
 */
function lowestTotal(pools: readonly Candidate[][], fixed: Fixed, treeId: string, decos: readonly BuildDecoration[]): number {
  const points = (skills: readonly { treeId: string; points: number }[]) => skills.reduce((n, s) => n + (s.treeId === treeId ? s.points : 0), 0);
  // lo[c] : total le plus bas des joyaux dans un élément de c emplacements (sac à dos sur les joyaux, élément non forcément plein).
  const lo = [0, 0, 0, 0];
  for (let c = 1; c <= 3; c++) {
    lo[c] = lo[c - 1];
    for (const d of decos) if (d.slots >= 1 && d.slots <= c) lo[c] = Math.min(lo[c], points(d.skills) + lo[c - d.slots]);
  }
  const min = (list: readonly Candidate[], f: (c: Candidate) => number) => list.reduce((m, c) => Math.min(m, f(c)), Infinity);
  const body = min(pools[0], (c) => points(c.armor.skills) + lo[c.slots]);
  let total = body + lo[fixed.weaponSlots] + lo[Math.min(3, fixed.talisman?.slots ?? 0)];
  for (const s of fixed.talisman ? [fixed.talisman.skill1, ...(fixed.talisman.skill2 ? [fixed.talisman.skill2] : [])] : []) {
    if (s.treeId === treeId) total += s.points;
  }
  for (const list of pools.slice(1)) total += min(list, (c) => (c.torsoUp ? body : points(c.armor.skills)) + lo[c.slots]);
  return total;
}

/**
 * Préparation de la recherche : comme `prepare`, mais un arbre négatif n'est surveillé que s'il peut passer sous son seuil
 * (`lowestTotal` < besoin) avec les joyaux utiles. Point fixe croissant : on part des seuls talents voulus ; surveiller un arbre
 * rend utiles les joyaux qui y ont des points positifs, qui peuvent faire descendre d'autres arbres, et ainsi de suite.
 * Sans perte : le moteur n'emploie que les joyaux ayant des points positifs dans un arbre surveillé ; avec ces joyaux, un arbre
 * non surveillé ne peut jamais activer son talent négatif, quelles que soient les pièces ; et retirer d'un build valide les
 * joyaux sans point positif surveillé ne fait baisser aucun arbre surveillé ni ne crée de talent négatif (point ci-dessus).
 */
export function prepareSearch(input: SearchInput): Prepared {
  const { data, request: req } = input;
  const full = prepare(data, req, undefined, input.excluded?.decorations);
  const pools = SEARCH_ORDER.map((s) => filteredPool(input, full, s));
  const fixed = fixedPart(input, full);
  const watch = new Set<string>();
  for (;;) {
    const cur = prepare(data, req, watch, input.excluded?.decorations);
    const decos = cur.decos.map((d) => d.deco);
    let grew = false;
    for (let t = full.wanted.length; t < full.trees.length; t++) {
      const id = full.trees[t];
      if (watch.has(id) || cur.index.has(id)) continue;
      if (lowestTotal(pools, fixed, id, decos) < full.need[t]) {
        watch.add(id);
        grew = true;
      }
    }
    if (!grew) return cur;
  }
}

/** Éléments de résistance comparés par la dominance : ceux contraints, et celui du tri par résistance. */
function constrainedElements(req: SearchRequest, prep: Prepared): number[] {
  const set = new Set(prep.resMin.map(({ e }) => ELEMENTS.indexOf(e)));
  if (req.sort === "resistance") set.add(ELEMENTS.indexOf(req.sortElement));
  return [...set];
}

/**
 * a domine b : même nature (Torse + ou non), emplacements ≥, défense max ≥, résistances comparées ≥ (`elements`), forgée ≥
 * (tri « forgées »), et points ≥ dans chaque arbre de R (talents voulus et talents négatifs surveillés : un point positif y
 * compense un point négatif d'une autre pièce ou d'un joyau, un point négatif en plus peut faire apparaître le talent interdit).
 * Remplacer b par a dans un build valide donne donc un build valide (mêmes joyaux), classé au moins aussi haut pour tous les tris.
 */
export function dominates(a: Candidate, b: Candidate, elements: readonly number[], forged: boolean): boolean {
  if (a.torsoUp !== b.torsoUp || a.slots < b.slots || a.def < b.def) return false;
  if (forged && a.forged < b.forged) return false;
  for (const e of elements) if (a.res[e] < b.res[e]) return false;
  for (let t = 0; t < a.vec.length; t++) if (a.vec[t] < b.vec[t]) return false;
  return true;
}

/**
 * Candidats de chaque emplacement (ordre `SEARCH_ORDER`) par K-dominance : une pièce b n'est retirée que si au moins K pièces
 * filtrées du même emplacement la dominent et font passer leur build strictement avant le sien dans le classement, quelles que
 * soient les autres pièces (`before`).
 * Exactitude des K premiers (K ≥ limite de résultats) : soit X un build valide qui emploie b ; pour chacun de ces K dominateurs a,
 * remplacer b par a donne un build Y_a valide (mêmes joyaux : emplacements ≥ ; points ≥ sur chaque arbre surveillé ; résistances
 * contraintes ≥) classé strictement avant X (clé du tri ≥, défense ≥, le moins de joyaux de Y_a ≤ celui de X, puis `before`).
 * Les Y_a sont distincts : X a au moins K builds avant lui et n'est pas parmi les K premiers. Les K premiers sur toutes les pièces
 * filtrées n'emploient donc que des pièces gardées, et la recherche exacte sur les candidats les trouve tous, dans l'ordre.
 * Les dominateurs sont comptés dans le pool complet (la dominance étant transitive, chaque pièce retirée garde d'ailleurs au moins
 * K dominateurs gardés).
 */
export function searchCandidates(input: SearchInput, prep: Prepared, k: number = RESULT_LIMIT): Candidate[][] {
  const req = input.request;
  const pools = SEARCH_ORDER.map((s) => filteredPool(input, prep, s));
  const elements = constrainedElements(req, prep);
  const forged = req.sort === "forged";
  const sortE = ELEMENTS.indexOf(req.sortElement);
  return pools.map((pool, d) => {
    const others = pools.filter((_, i) => i !== d);
    // Défense (ou résistance du tri) connue sur toutes les pièces des autres emplacements : une valeur strictement plus haute de a
    // donne alors un total strictement plus haut (sinon les deux totaux peuvent être inconnus, donc égaux).
    const defKnown = others.every((list) => list.every((c) => c.def > -Infinity));
    const resKnown = req.sort === "resistance" && others.every((list) => list.every((c) => c.res[sortE] > -Infinity));
    // Départage final : identifiants des pièces (clé « Tête|Torse|Bras|Taille|Jambes ») ; les jambes sont en dernier.
    const sep = SEARCH_ORDER[d] === "Legs" ? "" : "|";
    const before = (a: Candidate, b: Candidate) =>
      (defKnown && a.def > b.def)
      || (resKnown && a.res[sortE] > b.res[sortE])
      || (forged && a.forged > b.forged)
      || a.armor.id + sep < b.armor.id + sep;
    return pool.filter((b) => {
      let n = 0;
      for (const a of pool) if (a !== b && dominates(a, b, elements, forged) && before(a, b) && ++n >= k) return false;
      return true;
    });
  });
}

/** Candidats d'un emplacement (voir `searchCandidates`). */
export function slotCandidates(input: SearchInput, prep: Prepared, slot: ArmorSlotId, k: number = RESULT_LIMIT): Candidate[] {
  return searchCandidates(input, prep, k)[SEARCH_ORDER.indexOf(slot)];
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

/** Emplacements effectifs d'une armure complète : éléments ordinaires, plus ceux du torse comptés (1 + nombre de Torse +) fois. */
export function effectiveCap(bins: Bins): number {
  return bins.normal.reduce((s, x) => s + x.cap, 0) + (bins.body ? bins.body.cap * bins.body.mult : 0);
}

/**
 * Plus petit ensemble de joyaux qui amène chaque arbre de R à son besoin (`deficit[t] ≤ 0` partout), ou null.
 * Approfondissement itératif sur le nombre de joyaux k ; à k fixé, parcours des multi-ensembles de joyaux dans un ordre fixe,
 * élagué par la place (formule `fitsSizes`, place du torse) et, pour chaque arbre en manque, par le gain maximal encore possible
 * (joyaux restants × meilleur gain par joyau des joyaux suivants, et place restante × meilleur gain par emplacement).
 * `abort` (échéance ou annulation) est consulté à chaque valeur de k : s'il répond vrai, le résultat null ne vaut pas « impossible ».
 */
export function solveJewels(prep: Prepared, deficit: readonly number[], bins: Bins, abort?: () => boolean): JewelPlan | null {
  const T = prep.trees.length;
  const b = [0, 0, 0, 0];
  for (const x of bins.normal) b[x.cap]++;
  const normalCap = b[1] + 2 * b[2] + 3 * b[3];
  const bodyCap = bins.body?.cap ?? 0;
  const mult = bins.body?.mult ?? 1;
  // Capacité physique : borne du nombre de joyaux.
  const totalCap = normalCap + bodyCap;
  // Arbres « à risque » : en manque, ou dont la marge peut être mangée par les effets négatifs des joyaux
  // (capacité effective : les joyaux du torse comptent `mult` fois).
  const effCap = effectiveCap(bins);
  const atRisk = deficit.map((d, t) => d > 0 || -d < effCap * prep.negPerSlot[t]);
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
      perSlot[j][t] = Math.max(perSlot[j + 1][t], g / (items[j].size * (items[j].body ? mult : 1)));
    }
  }
  const cur = [...deficit];
  const cnt = [0, 0, 0, 0];
  let bodyUsed = 0;
  const chosen: number[] = [];
  // Joyaux encore nécessaires au minimum : par arbre en manque, manque / meilleur gain par joyau ; la somme quand les joyaux sont
  // exclusifs (un joyau ne fait avancer qu'un arbre de R), le maximum sinon.
  const lowerBound = (j: number) => {
    let lb = 0;
    for (let t = 0; t < T; t++) {
      if (cur[t] <= 0) continue;
      if (perJewel[j][t] === 0) return Infinity;
      const n = Math.ceil(cur[t] / perJewel[j][t]);
      lb = prep.exclusive ? lb + n : Math.max(lb, n);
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
    if (abort?.()) return null;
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

// ---------------------------------------------------------------------------------------------------------------------
// Diagnostic sans résultat.

/** Maximum atteignable seul par talent voulu et par résistance minimale, avec les filtres (pièces filtrées, arme, talisman, joyaux). */
export function diagnose(input: SearchInput, prep: Prepared, msg: Messages): DiagnosisLine[] {
  const d = msg.builds.diagnosis;
  const req = input.request;
  const pools = Object.fromEntries(ARMOR_SLOTS.map((s) => [s, filteredPool(input, prep, s)])) as Record<ArmorSlotId, Candidate[]>;
  const complete = ARMOR_SLOTS.every((s) => pools[s].length > 0);
  const fixed = fixedPart(input, prep);
  const lines: DiagnosisLine[] = [];
  for (const w of prep.wanted) {
    const t = prep.index.get(w.treeId)!;
    const f = prep.fill[t];
    let best: number | null = null;
    for (const body of complete ? pools.Body : []) {
      const bodyBest = body.vec[t] + f[body.slots];
      let sum = bodyBest + fixed.best[t];
      for (const s of SEARCH_ORDER.slice(1)) sum += Math.max(...pools[s].map((c) => (c.torsoUp ? bodyBest : c.vec[t]) + f[c.slots]));
      best = best === null ? sum : Math.max(best, sum);
    }
    if (best === null || best < w.points) {
      lines.push({
        kind: "skill", id: w.skillId, wanted: w.points, best,
        text: d.skillImpossible(w.nameFr, w.treeName, w.points, best === null ? d.noFullArmor : d.atBest(d.points(best))),
      });
    }
  }
  for (const { e, min } of prep.resMin) {
    const i = ELEMENTS.indexOf(e);
    const per = ARMOR_SLOTS.map((s) => (pools[s].length ? Math.max(...pools[s].map((c) => c.res[i])) : -Infinity));
    const sum = per.reduce((a, v) => a + v, 0);
    const best = Number.isFinite(sum) ? sum : null;
    if (best === null || best < min) {
      lines.push({
        kind: "resistance", id: e, wanted: min, best,
        text: d.resImpossible(msg.terms.elements[e], signed(min), best === null ? d.noFullArmor : d.atBest(signed(best))),
      });
    }
  }
  if (lines.length === 0) {
    lines.push({
      kind: "combination", id: "combination", wanted: null, best: null,
      text: req.noNegative || req.forbidden.length ? d.combinationNeg : d.combination,
    });
  }
  return lines;
}

// ---------------------------------------------------------------------------------------------------------------------
// Parcours.

interface Fixed { base: number[]; best: number[]; weaponSlots: number; talisman: Talisman | null; slots: number }

/** Points fixes (talisman) et borne des emplacements de l'arme et du talisman. */
function fixedPart(input: SearchInput, prep: Prepared): Fixed {
  const { data, request: req } = input;
  const weapon = req.weaponId ? data.weapons.get(req.weaponId) : undefined;
  const talisman = req.talismanId ? (input.talismans.find((t) => t.id === req.talismanId) ?? null) : null;
  const weaponSlots = Math.min(3, weapon?.slots ?? 0);
  const base = prep.trees.map(() => 0);
  for (const s of talisman ? [talisman.skill1, ...(talisman.skill2 ? [talisman.skill2] : [])] : []) {
    const i = prep.index.get(s.treeId);
    if (i !== undefined) base[i] += s.points;
  }
  const tSlots = Math.min(3, talisman?.slots ?? 0);
  const best = base.map((v, t) => v + prep.fill[t][weaponSlots] + prep.fill[t][tSlots]);
  return { base, best, weaponSlots, talisman, slots: weaponSlots + tSlots };
}

export function searchBuilds(input: SearchInput, msg: Messages, opts: SearchOptions = {}): SearchOutcome {
  const now = opts.now ?? (() => Date.now());
  const started = now();
  const timeLimit = opts.timeLimitMs ?? TIME_LIMIT_MS;
  const limit = opts.limit ?? RESULT_LIMIT;
  const everyMs = opts.progressEveryMs ?? 250;
  const checkEvery = opts.checkEvery ?? 16;
  const { data, request: req } = input;
  const prep = prepareSearch(input);
  const T = prep.trees.length;
  const results: SearchResult[] = [];
  let rejected = 0;
  if (prep.wanted.length === 0) return { status: "complete", results, rejected, diagnosis: null, elapsedMs: now() - started, stats: { nodes: 0, leaves: 0 } };

  const fixed = fixedPart(input, prep);
  // Contrôle indépendant de la réduction des arbres surveillés : toutes les contraintes de la demande.
  const control = prepare(data, req, undefined, input.excluded?.decorations);
  const cands = searchCandidates(input, prep, limit);
  // Les pièces prometteuses d'abord (défense, puis points voulus), pour remplir vite le classement et élaguer davantage.
  for (const list of cands) list.sort((a, b) => desc(a.def, b.def) || b.vec.slice(0, prep.wanted.length).reduce((x, y) => x + y, 0) - a.vec.slice(0, prep.wanted.length).reduce((x, y) => x + y, 0));
  const sortE = ELEMENTS.indexOf(req.sortElement);
  const resIdx = prep.resMin.map(({ e }) => ELEMENTS.indexOf(e));
  const primary = (c: Candidate) => (req.sort === "defense" ? c.def : req.sort === "resistance" ? c.res[sortE] : req.sort === "forged" ? c.forged : 0);
  const primaryOf = (r: SearchResult) =>
    req.sort === "defense" ? num(r.result.defense.max) : req.sort === "resistance" ? num(r.result.res[req.sortElement]) : req.sort === "forged" ? r.forgedCount : 0;
  // Suffixes (profondeur d → fin) indépendants du torse : clé de tri et résistances.
  const sufPrimary = new Array<number>(6).fill(0);
  const sufRes = Array.from({ length: 6 }, () => new Array<number>(resIdx.length).fill(0));
  for (let d = 4; d >= 0; d--) {
    sufPrimary[d] = sufPrimary[d + 1] + Math.max(-Infinity, ...cands[d].map(primary));
    resIdx.forEach((e, k) => {
      sufRes[d][k] = sufRes[d + 1][k] + Math.max(-Infinity, ...cands[d].map((c) => c.res[e]));
    });
  }

  let status: SearchStatus = "complete";
  let nodes = 0;
  let leaves = 0;
  let lastProgress = started;
  let ratio = 0;
  // Rang du torse en cours dans la liste des torses (progression).
  let bodyIndex = 0;
  const memo = new Map<string, JewelPlan | null>();
  const chosen: Candidate[] = [];
  const acc = new Array<number>(T).fill(0);
  const resAcc = new Array<number>(resIdx.length).fill(0);
  let primaryAcc = 0;
  let sufPts: number[][] = [];
  const pureAcc = new Array<number>(T).fill(0);
  let slotAcc = 0;
  let sufPure: number[][] = [];
  let sufSlots: number[] = [];

  const stop = (): boolean => {
    if (status !== "complete") return true;
    if (++nodes % checkEvery !== 0) return false;
    const t = now();
    if (opts.shouldStop?.()) status = "cancelled";
    else if (t - started >= timeLimit) status = "timeout";
    else if (opts.onProgress && t - lastProgress >= everyMs) {
      lastProgress = t;
      opts.onProgress({ ratio, found: results.length, elapsedMs: t - started }, results);
    }
    return status !== "complete";
  };
  /** Contrôle du temps et de l'annulation pendant le placement des joyaux (à chaque nombre de joyaux essayé). */
  const deadline = (): boolean => {
    if (status !== "complete") return true;
    if (opts.shouldStop?.()) status = "cancelled";
    else if (now() - started >= timeLimit) status = "timeout";
    return status !== "complete";
  };

  // Seuil du passage en cours sur la clé de tri (voir les passages plus bas) ; puis, une fois `limit` résultats gardés, celle du dernier.
  let floor = -Infinity;
  const pruneBySort = (ub: number) =>
    ub < floor || (results.length >= limit && req.sort !== "jewels" && ub < primaryOf(results[results.length - 1]));
  // Résultats gardés et builds écartés par le contrôle (un passage suivant les retrouve : ni doublon, ni double compte).
  const kept = new Set<string>();
  const rejectedKeys = new Set<string>();

  const leaf = () => {
    leaves++;
    const key = ARMOR_SLOTS.map((s) => chosen[SEARCH_ORDER.indexOf(s)].armor.id).join("|");
    if (kept.has(key) || rejectedKeys.has(key)) return;
    const body = chosen[0];
    const tuCount = chosen.filter((c) => c.torsoUp).length;
    const deficit = prep.need.map((n, t) => n - fixed.base[t] - body.vec[t] * (1 + tuCount)
      - chosen.slice(1).reduce((s, c) => s + c.vec[t], 0));
    for (let k = 0; k < resIdx.length; k++) {
      if (chosen.reduce((s, c) => s + c.res[resIdx[k]], 0) < prep.resMin[k].min) return;
    }
    const normal: Bins["normal"] = [];
    if (fixed.weaponSlots) normal.push({ slot: "weapon", cap: fixed.weaponSlots });
    chosen.forEach((c, d) => {
      if (c.slots && (d > 0 || tuCount === 0)) normal.push({ slot: SEARCH_ORDER[d], cap: c.slots });
    });
    const tSlots = Math.min(3, fixed.talisman?.slots ?? 0);
    if (tSlots) normal.push({ slot: "talisman", cap: tSlots });
    const bins: Bins = { normal, body: tuCount > 0 && body.slots > 0 ? { cap: body.slots, mult: 1 + tuCount } : null };
    const caps = [0, 0, 0, 0];
    for (const x of normal) caps[x.cap]++;
    // Capacité effective (torse compté 1 + Torse + fois) : borne combinée et marge au-delà de laquelle un arbre n'est plus à risque.
    const effCap = effectiveCap(bins);
    if (slotsNeeded(prep, (t) => deficit[t]) > effCap + 1e-9) return;
    const memoKey = `${caps.join(",")}|${bins.body ? `${bins.body.cap}x${bins.body.mult}` : "-"}|${deficit
      .map((v, t) => Math.max(v, -effCap * prep.negPerSlot[t])).join(",")}`;
    let plan = memo.get(memoKey);
    if (plan === undefined) {
      plan = solveJewels(prep, deficit, bins, deadline);
      // Placement interrompu (échéance, annulation) : null ne veut pas dire « impossible », rien n'est mémorisé.
      if (status !== "complete") return;
      if (memo.size > 200_000) memo.clear();
      memo.set(memoKey, plan);
    }
    if (plan === null) return;
    const armor = Object.fromEntries(SEARCH_ORDER.map((s, d) => [s, chosen[d].armor.id])) as Record<ArmorSlotId, string>;
    const jewels = packJewels(plan, bins, "Body", data);
    const build: Build = {
      ...newBuild("Recherche", req.hunter, req.gender, "search"), weaponId: req.weaponId, talismanId: fixed.talisman?.id ?? null,
      armor, jewels,
    };
    const result = computeBuild(build, data, input.talismans, msg, input.lang);
    const r: SearchResult = {
      key, armor, jewels, jewelCount: plan.count,
      forgedCount: chosen.reduce((s, c) => s + c.forged, 0), result,
    };
    if (results.length >= limit && compareResults(r, results[results.length - 1], req.sort, req.sortElement) >= 0) return;
    if (!satisfies(result, control, req)) {
      rejectedKeys.add(key);
      return;
    }
    let lo = 0;
    let hi = results.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (compareResults(results[mid], r, req.sort, req.sortElement) <= 0) lo = mid + 1;
      else hi = mid;
    }
    results.splice(lo, 0, r);
    kept.add(key);
    if (results.length > limit) kept.delete(results.pop()!.key);
  };

  // Arbres à contrôler à chaque nœud : seulement ceux dont la borne peut échouer sur au moins un chemin (borne 1 : pire gain de
  // chaque emplacement ; borne combinée : manque possible au pire). Les autres ne peuvent jamais couper une branche.
  const gainOf = (c: Candidate, body: Candidate) => c.vec.map((v, t) => (c.torsoUp ? body.vec[t] + prep.fill[t][body.slots] : v) + prep.fill[t][c.slots]);
  const staticGain = cands.map((list) => list.map((c) => (c.torsoUp ? [] : gainOf(c, c))));
  const minOver = (list: readonly Candidate[], f: (c: Candidate) => number) => list.reduce((m, c) => Math.min(m, f(c)), Infinity);
  const boundTrees: number[] = [];
  const missTrees: number[] = [];
  for (let t = 0; t < T; t++) {
    const bodyGain = minOver(cands[0], (c) => c.vec[t] + prep.fill[t][c.slots]);
    const bodyPure = minOver(cands[0], (c) => c.vec[t]);
    let low = fixed.best[t] + bodyGain;
    let lowPure = fixed.base[t] + bodyPure;
    for (const list of cands.slice(1)) {
      low += minOver(list, (c) => (c.torsoUp ? bodyGain : c.vec[t]) + prep.fill[t][c.slots]);
      lowPure += minOver(list, (c) => (c.torsoUp ? bodyPure : c.vec[t]));
    }
    if (low < prep.need[t]) boundTrees.push(t);
    if (lowPure < prep.need[t]) missTrees.push(t);
  }
  // Borne par valeur (joyaux exclusifs) : chaque pièce vaut au plus « ses points voulus / meilleur gain par emplacement + ses
  // emplacements » en emplacements équivalents ; la somme des manques en emplacements équivalents doit tenir dans ce total.
  const nW = prep.wanted.length;
  const valueTrees = prep.exclusive ? [...Array(nW).keys()].filter((t) => prep.ratio[t] > 0) : [];
  const ptsValue = (vec: readonly number[]) => valueTrees.reduce((s, t) => s + Math.max(0, vec[t]) / prep.ratio[t], 0);
  const staticValue = cands.map((list) => list.map((c) => ptsValue(c.vec) + c.slots));
  let sufValue: number[] = [];
  let tuGain: number[][] = [];

  const visit = (d: number) => {
    if (d === 5) {
      leaf();
      return;
    }
    const list = cands[d];
    for (let i = 0; i < list.length; i++) {
      if (stop()) return;
      if (d === 0) {
        bodyIndex = i;
        ratio = (pass + i / list.length) / floors.length;
      }
      else if (d === 1) ratio = (pass + (bodyIndex + i / list.length) / cands[0].length) / floors.length;
      const c = list[i];
      if (d === 0) {
        // Torse choisi : bornes des pièces restantes (une pièce Torse + vaut le torse, joyaux du torse compris, plus ses propres joyaux).
        const bodyBest = c.vec.map((v, t) => v + prep.fill[t][c.slots]);
        tuGain = [0, 1, 2, 3].map((s) => bodyBest.map((v, t) => v + prep.fill[t][s]));
        const bodyValue = ptsValue(c.vec) + c.slots;
        sufPts = Array.from({ length: 6 }, () => new Array<number>(T).fill(0));
        sufPure = Array.from({ length: 6 }, () => new Array<number>(T).fill(0));
        sufSlots = new Array<number>(6).fill(0);
        sufValue = new Array<number>(6).fill(0);
        for (let k = 4; k >= 1; k--) {
          for (let t = 0; t < T; t++) {
            let m = -Infinity;
            let p = -Infinity;
            for (const x of cands[k]) {
              m = Math.max(m, (x.torsoUp ? bodyBest[t] : x.vec[t]) + prep.fill[t][x.slots]);
              p = Math.max(p, x.torsoUp ? c.vec[t] : x.vec[t]);
            }
            sufPts[k][t] = sufPts[k + 1][t] + m;
            sufPure[k][t] = sufPure[k + 1][t] + p;
          }
          sufSlots[k] = sufSlots[k + 1] + Math.max(-Infinity, ...cands[k].map((x) => x.slots + (x.torsoUp ? c.slots : 0)));
          sufValue[k] = sufValue[k + 1] + Math.max(-Infinity, ...cands[k].map((x, j) => (x.torsoUp ? bodyValue + x.slots : staticValue[k][j])));
        }
      }
      const body = d === 0 ? c : chosen[0];
      const gain = c.torsoUp ? tuGain[c.slots] : staticGain[d][i];
      const pure = c.torsoUp ? body.vec : c.vec;
      const slots = c.slots + (c.torsoUp ? body.slots : 0);
      let ok = true;
      for (const t of boundTrees) {
        if (fixed.best[t] + acc[t] + gain[t] + sufPts[d + 1][t] < prep.need[t]) {
          ok = false;
          break;
        }
      }
      for (let k = 0; k < resIdx.length && ok; k++) if (resAcc[k] + c.res[resIdx[k]] + sufRes[d + 1][k] < prep.resMin[k].min) ok = false;
      // Borne combinée : les emplacements (arme, talisman, pièces, torse recopié) ne suffisent pas à combler tous les manques.
      if (ok) {
        const room = fixed.slots + slotAcc + slots;
        let need = 0;
        for (const t of missTrees) {
          const m = prep.need[t] - fixed.base[t] - pureAcc[t] - pure[t] - sufPure[d + 1][t];
          if (m <= 0) continue;
          if (prep.ratio[t] === 0) {
            need = Infinity;
            break;
          }
          if (prep.exclusive) need += m / prep.ratio[t];
        }
        if (need > room + sufSlots[d + 1] + 1e-9) ok = false;
        // Borne par valeur : manques des talents voulus (points des pièces restantes non déduits) contre la valeur maximale restante.
        let value = 0;
        for (const t of valueTrees) value += Math.max(0, prep.need[t] - fixed.base[t] - pureAcc[t] - pure[t]) / prep.ratio[t];
        if (value > room + sufValue[d + 1] + 1e-9) ok = false;
      }
      if (!ok || pruneBySort(primaryAcc + primary(c) + sufPrimary[d + 1])) continue;
      chosen.push(c);
      for (let t = 0; t < T; t++) {
        acc[t] += gain[t];
        pureAcc[t] += pure[t];
      }
      for (let k = 0; k < resIdx.length; k++) resAcc[k] += c.res[resIdx[k]];
      const prevPrimary = primaryAcc;
      primaryAcc += primary(c);
      slotAcc += slots;
      visit(d + 1);
      slotAcc -= slots;
      primaryAcc = prevPrimary;
      for (let k = 0; k < resIdx.length; k++) resAcc[k] -= c.res[resIdx[k]];
      for (let t = 0; t < T; t++) {
        acc[t] -= gain[t];
        pureAcc[t] -= pure[t];
      }
      chosen.pop();
      if (status !== "complete") return;
    }
  };

  // Passages à seuil décroissant sur la clé de tri (défense, résistance, forgées) : un passage n'explore que les branches dont la
  // meilleure clé atteignable est ≥ seuil, et trouve donc tous les builds valides au-dessus (les `limit` meilleurs d'entre eux).
  // S'il en trouve `limit`, ce sont les `limit` premiers de toute la recherche (tout build non vu a une clé < seuil) ; sinon on
  // abaisse le seuil (écart doublé), jusqu'au dernier passage sans seuil. Les premiers passages remplissent vite le classement avec
  // de bons builds, ce qui rend la borne sur la clé de tri efficace dès le début (le parcours en profondeur seul trouvait d'abord des
  // builds médiocres). Aucun seuil pour le tri par joyaux.
  const top = sufPrimary[0];
  const bottom = cands.reduce((sum, list) => sum + list.reduce((m, c) => (Number.isFinite(primary(c)) ? Math.min(m, primary(c)) : m), Infinity), 0);
  const floors: number[] = [];
  if (req.sort !== "jewels" && Number.isFinite(top) && Number.isFinite(bottom)) {
    for (let step = 4; top - step > bottom; step *= 2) floors.push(top - step);
  }
  floors.push(-Infinity);
  let pass = 0;
  for (; pass < floors.length; pass++) {
    floor = floors[pass];
    visit(0);
    if (status !== "complete" || results.length >= limit) break;
  }
  rejected = rejectedKeys.size;
  const elapsedMs = now() - started;
  opts.onProgress?.({ ratio: status === "complete" ? 1 : ratio, found: results.length, elapsedMs }, results);
  const diagnosis = status === "complete" && results.length === 0 ? diagnose(input, prep, msg) : null;
  return { status, results, rejected, diagnosis, elapsedMs, stats: { nodes, leaves } };
}
