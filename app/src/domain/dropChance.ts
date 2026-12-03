// app/src/domain/dropChance.ts
import type { Assumptions } from "./assumptions";
import type { Messages } from "../i18n";

export type SourceKind =
  | "body_carve" | "tail_carve" | "other_carve" | "break" | "capture" | "shiny" | "other" | "reward" | "gathering";
export type Box = "A" | "B" | "sub";

/** Libellé d'une source dans la langue de `t` : boîte de récompense, ou libellé avec son « (point n) » éventuel. */
export function chanceSourceLabel(s: ChanceSource, t: Messages): string {
  const q = t.encyclopedia.quest;
  return s.kind === "reward" && s.box ? q.box(s.box) : s.spot ? `${s.label} ${q.spot(s.spot)}` : s.label;
}

export interface ChanceSource {
  kind: SourceKind;
  /** Libellé affiché : « Dépecer », « Blesser tête », « Boîte A », « Zone 3 · Minage »… */
  label: string;
  /** Rang du point de récolte quand plusieurs points de la zone ont le même libellé ; le « (point n) » se formate à l'affichage. */
  spot?: number;
  /** Monstre d'origine ; null pour une récompense de quête ou une récolte. */
  monsterId: string | null;
  /** % par tirage (0–100), doublons déjà additionnés ; null = inconnu. */
  pct: number | null;
  /** Exemplaires obtenus quand le tirage réussit (moyenne si plusieurs quantités). */
  quantity: number;
  /** Récompense garantie (100 %). */
  guaranteed: boolean;
  box: Box | null;
}

export interface ChanceMonster {
  id: string;
  name: string;
  capturable: boolean;
  /** Découpes du corps propres au monstre ; null = hypothèse par défaut. */
  bodyCarves: number | null;
  /** Intrus non garanti. */
  unstable: boolean;
  /** Exemplaires à chasser (« Chasser 2 Zamtrios » → 2) ; 1 par défaut. */
  count?: number;
}

export interface QuestChanceInput {
  monsters: ChanceMonster[];
  sources: ChanceSource[];
  hasSubGoal: boolean;
  /** Quête de capture (« Capturer … ») : tuer la cible fait échouer la quête, seul le scénario « capturer » existe. */
  captureOnly?: boolean;
}

export type Scenario = "kill" | "capture";
export interface SourceResult { source: ChanceSource; draws: number; chance: number; expected: number }
export type TipKind = "capture" | "kill" | "break" | "sub" | "meal";
export interface Tip { kind: TipKind; text: string; gainPts: number }

export interface QuestChance {
  scenario: Scenario;
  chance: number;
  otherChance: number | null;
  expected: number;
  meanQuests: number | null;
  questsFor90: number | null;
  sources: SourceResult[];
  intruderSources: SourceResult[];
  unknownSources: ChanceSource[];
  tips: Tip[];
}

const MEAL_KINDS: SourceKind[] = ["body_carve", "tail_carve"];

export function atLeastOne(p: number, n: number): number {
  return n <= 0 ? 0 : 1 - Math.pow(1 - p, n);
}

export function combine(chances: number[]): number {
  return 1 - chances.reduce((acc, c) => acc * (1 - c), 1);
}

export function drawsFor(source: ChanceSource, monster: ChanceMonster | undefined, a: Assumptions): number {
  switch (source.kind) {
    case "body_carve":
      return monster?.bodyCarves ?? a.bodyCarves;
    case "tail_carve":
      return a.tailCarves;
    case "other_carve":
      return a.otherCarves;
    case "break":
      return a.breaks;
    case "capture":
      return a.captures;
    case "shiny":
      return a.shiny;
    case "other":
      return a.other;
    case "reward":
      return a.boxLines;
    case "gathering":
      return a.gathering;
  }
}

/** Nombre de quêtes pour atteindre `target` de chances d'avoir au moins un exemplaire. */
export function questsFor(chance: number, target: number): number | null {
  if (chance <= 0) return null;
  if (chance >= 1) return 1;
  return Math.max(1, Math.ceil(Math.log(1 - target) / Math.log(1 - chance) - 1e-9));
}

const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));

function mealRate(a: Assumptions): number {
  if (a.meal === "carver") return clamp01(a.carverRate / 100);
  if (a.meal === "carver_plus") return clamp01(a.carverPlusRate / 100);
  return 0;
}

function evalSource(source: ChanceSource, monster: ChanceMonster | undefined, a: Assumptions): SourceResult {
  if (source.guaranteed) return { source, draws: 1, chance: 1, expected: source.quantity };
  const draws = drawsFor(source, monster, a);
  const p = clamp01((source.pct ?? 0) / 100);
  const q = MEAL_KINDS.includes(source.kind) ? mealRate(a) : 0;
  const one = (1 - q) * atLeastOne(p, draws) + q * atLeastOne(p, draws + 1);
  // Chaque exemplaire du monstre donne ses propres tirages.
  const count = Math.max(1, monster?.count ?? 1);
  return { source, draws: draws * count, chance: 1 - Math.pow(1 - one, count), expected: count * (draws + q) * p * source.quantity };
}

function inScenario(source: ChanceSource, monster: ChanceMonster | undefined, scenario: Scenario): boolean {
  if (!monster) return true; // récompense ou récolte : présente dans les deux scénarios
  if (scenario === "kill" || !monster.capturable) return source.kind !== "capture";
  return source.kind !== "body_carve" && source.kind !== "other_carve";
}

interface Evaluated { chance: number; expected: number; results: SourceResult[] }

function evaluate(sources: ChanceSource[], monsters: Map<string, ChanceMonster>, a: Assumptions, scenario: Scenario): Evaluated {
  const results = sources
    .filter((s) => inScenario(s, s.monsterId ? monsters.get(s.monsterId) : undefined, scenario))
    .map((s) => evalSource(s, s.monsterId ? monsters.get(s.monsterId) : undefined, a));
  return {
    chance: combine(results.map((r) => r.chance)),
    expected: results.reduce((acc, r) => acc + r.expected, 0),
    results,
  };
}

function splitSources(input: QuestChanceInput) {
  const monsters = new Map(input.monsters.map((m) => [m.id, m]));
  const main: ChanceSource[] = [];
  const intruders: ChanceSource[] = [];
  const unknownSources: ChanceSource[] = [];
  for (const s of input.sources) {
    if (s.box === "sub" && !input.hasSubGoal) continue;
    if (!s.guaranteed && s.pct === null) {
      unknownSources.push(s);
      continue;
    }
    const m = s.monsterId ? monsters.get(s.monsterId) : undefined;
    (m?.unstable ? intruders : main).push(s);
  }
  return { monsters, main, intruders, unknownSources };
}

/** Espérance d'exemplaires par passage en scénario « tuer » et « capturer » (null si aucun monstre capturable). */
export function expectedByScenario(input: QuestChanceInput, a: Assumptions): { kill: number; capture: number | null } {
  const { monsters, main } = splitSources(input);
  const canCapture = input.monsters.some((m) => !m.unstable && m.capturable);
  const captureOnly = input.captureOnly === true && canCapture;
  const kill = captureOnly ? 0 : evaluate(main, monsters, a, "kill").expected;
  return { kill, capture: canCapture ? evaluate(main, monsters, a, "capture").expected : null };
}

const pts = (x: number): number => Math.round(x * 100);

/** `t` : langue des conseils (« Capture plutôt que de tuer »…). */
export function computeQuestChance(input: QuestChanceInput, a: Assumptions, t: Messages): QuestChance {
  const { monsters, main, intruders, unknownSources } = splitSources(input);

  const kill = evaluate(main, monsters, a, "kill");
  const canCapture = input.monsters.some((m) => !m.unstable && m.capturable);
  const capture = canCapture ? evaluate(main, monsters, a, "capture") : null;
  // Quête de capture : tuer la cible fait échouer la quête, le scénario « tuer » n'existe pas.
  const captureOnly = input.captureOnly === true && capture !== null;
  const scenario: Scenario = captureOnly || (capture && capture.chance > kill.chance) ? "capture" : "kill";
  const best = scenario === "capture" && capture ? capture : kill;
  const other = captureOnly ? null : capture ? (scenario === "capture" ? kill : capture) : null;

  const tips: Tip[] = [];
  if (other) {
    const gain = pts(best.chance - other.chance);
    if (gain >= 1) {
      tips.push(
        scenario === "capture"
          ? { kind: "capture", text: t.encyclopedia.tips.capture(gain), gainPts: gain }
          : { kind: "kill", text: t.encyclopedia.tips.kill(gain), gainPts: gain },
      );
    }
  }
  for (const r of best.results) {
    if (r.source.kind !== "break") continue;
    const without = combine(best.results.filter((x) => x !== r).map((x) => x.chance));
    const gain = pts(best.chance - without);
    if (gain >= 1) tips.push({ kind: "break", text: t.encyclopedia.tips.breakGain(r.source.label, gain), gainPts: gain });
  }
  if (best.results.some((r) => r.source.box === "sub" && r.source.guaranteed)) {
    tips.push({ kind: "sub", text: t.encyclopedia.tips.sub, gainPts: 0 });
  }
  if (a.meal === "none" && best.results.some((r) => MEAL_KINDS.includes(r.source.kind))) {
    const withMeal = evaluate(main, monsters, { ...a, meal: "carver_plus" }, scenario);
    const gain = pts(withMeal.chance - best.chance);
    if (gain >= 1) tips.push({ kind: "meal", text: t.encyclopedia.tips.meal(gain), gainPts: gain });
  }

  return {
    scenario,
    chance: best.chance,
    otherChance: other ? other.chance : null,
    expected: best.expected,
    meanQuests: best.chance > 0 ? 1 / best.chance : null,
    questsFor90: questsFor(best.chance, 0.9),
    sources: best.results,
    intruderSources: evaluate(intruders, monsters, a, "kill").results,
    unknownSources,
    tips,
  };
}
