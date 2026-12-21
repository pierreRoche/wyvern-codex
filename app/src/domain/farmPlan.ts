// app/src/domain/farmPlan.ts
import type { MaterialQuest } from "../data/queries/materialSources";
import type { Lang } from "../i18n/lang";
import type { Assumptions } from "./assumptions";
import { expectedByScenario } from "./dropChance";
import { isRandomQuest } from "./randomQuests";
import type { FarmTarget } from "./inventory";
import { applyFilters, DEFAULT_FILTERS, largeTargets, type MaterialFilters, type QuestContext } from "./materialFilters";

/** `monsters` : gros monstres à chasser (départage des égalités : une quête plus courte et moins risquée d'abord). */
export interface QuestMeta { id: string; name: string; hub: string; rank: string; stars: number; location: string | null; random: boolean; monsters: number }
export interface FarmQuestOption { quest: QuestMeta; expected: Record<string, { kill: number; capture: number | null }> }
export interface FarmGain { itemId: string; itemName: string; expected: number }
export interface FarmStep { quest: QuestMeta; runs: number; scenario: "kill" | "capture"; gains: FarmGain[]; completed: string[] }
export interface FarmPlan { steps: FarmStep[]; totalRuns: number; unreachable: string[]; truncated: boolean }

export const MAX_STEPS = 30;
const EPS = 1e-9;

/** Une option par quête : espérances (tuer / capturer) de chaque matériau qu'elle rapporte, filtres appliqués. */
export function buildFarmOptions(sources: ReadonlyMap<string, MaterialQuest[]>, filters: MaterialFilters, a: Assumptions, ctx: QuestContext = {}): FarmQuestOption[] {
  const byQuest = new Map<string, FarmQuestOption>();
  for (const [itemId, quests] of sources) {
    for (const q of applyFilters(quests, filters, ctx)) {
      const e = expectedByScenario({ monsters: q.monsters, sources: q.sources, hasSubGoal: q.hasSubGoal, captureOnly: q.captureOnly }, a);
      if (e.kill <= 0 && (e.capture ?? 0) <= 0) continue;
      const option = byQuest.get(q.id) ?? {
        quest: { id: q.id, name: q.name, hub: q.hub, rank: q.rank, stars: q.stars, location: q.location, random: isRandomQuest(q.id, q.randomDefault, ctx.randomOverrides),
          monsters: largeTargets(q) },
        expected: {},
      };
      option.expected[itemId] = e;
      byQuest.set(q.id, option);
    }
  }
  return [...byQuest.values()];
}

function tieBreak(a: QuestMeta, b: QuestMeta, lang: Lang): number {
  return a.monsters - b.monsters || a.stars - b.stars || a.name.localeCompare(b.name, lang);
}

function gainsFor(option: FarmQuestOption, scenario: "kill" | "capture"): Record<string, number> {
  return Object.fromEntries(Object.entries(option.expected).map(([id, e]) => [id, scenario === "capture" && e.capture !== null ? e.capture : e.kill]));
}

/** Plan glouton : à chaque étape, la quête qui couvre la plus grande part de ce qui reste, autant de passages qu'il faut pour compléter un matériau.
 * Les matériaux qu'aucune option ne rapporte sont introuvables dès le départ. Une quête déjà au plan avec le même scénario
 * n'est jamais répétée plus loin : ses nouveaux passages s'ajoutent à son étape (l'ordre des passages ne change pas les gains). */
/** Égalité de score : moins de gros monstres, puis moins d'étoiles, puis nom (`lang` : langue de ce tri). */
export function planFarm(targets: FarmTarget[], options: FarmQuestOption[], lang: Lang): FarmPlan {
  const names = new Map(targets.map((t) => [t.itemId, t.itemName]));
  const reachable = new Set(options.flatMap((o) => Object.entries(o.expected).filter(([, e]) => e.kill > 0 || (e.capture ?? 0) > 0).map(([id]) => id)));
  const wanted = targets.filter((t) => t.target > EPS);
  const unreachable = wanted.filter((t) => !reachable.has(t.itemId)).map((t) => t.itemId);
  const remaining = new Map(wanted.filter((t) => reachable.has(t.itemId)).map((t) => [t.itemId, t.target]));
  const steps: FarmStep[] = [];
  let truncated = false;

  while (remaining.size > 0) {
    let best: { option: FarmQuestOption; scenario: "kill" | "capture"; score: number; gains: Record<string, number> } | null = null;
    for (const option of options) {
      const scenarios: ("kill" | "capture")[] = Object.values(option.expected).some((e) => e.capture !== null) ? ["kill", "capture"] : ["kill"];
      for (const scenario of scenarios) {
        const gains = gainsFor(option, scenario);
        let score = 0;
        for (const [id, rest] of remaining) {
          const g = gains[id] ?? 0;
          if (g > 0) score += Math.min(g, rest) / rest;
        }
        if (score <= EPS) continue;
        const better = !best || score > best.score + EPS || (Math.abs(score - best.score) <= EPS && tieBreak(option.quest, best.option.quest, lang) < 0);
        if (better) best = { option, scenario, score, gains };
      }
    }
    if (!best) {
      // Garde-fou : ne devrait pas arriver, les introuvables sont retirés d'avance.
      unreachable.push(...remaining.keys());
      break;
    }
    const same = steps.find((s) => s.quest.id === best!.option.quest.id && s.scenario === best!.scenario);
    if (!same && steps.length >= MAX_STEPS) {
      truncated = true;
      break;
    }
    const useful = [...remaining].filter(([id]) => (best!.gains[id] ?? 0) > 0);
    const runs = Math.max(1, Math.ceil(Math.min(...useful.map(([id, rest]) => rest / best!.gains[id])) - EPS));
    const gains: FarmGain[] = [];
    const completed: string[] = [];
    for (const [id, rest] of useful) {
      const expected = runs * best.gains[id];
      gains.push({ itemId: id, itemName: names.get(id) ?? id, expected });
      if (rest - expected <= EPS) {
        remaining.delete(id);
        completed.push(id);
      } else remaining.set(id, rest - expected);
    }
    if (same) {
      same.runs += runs;
      for (const g of gains) {
        const prev = same.gains.find((x) => x.itemId === g.itemId);
        if (prev) prev.expected += g.expected;
        else same.gains.push(g);
      }
      same.completed.push(...completed);
    } else steps.push({ quest: best.option.quest, runs, scenario: best.scenario, gains, completed });
  }
  return { steps, totalRuns: steps.reduce((a, s) => a + s.runs, 0), unreachable, truncated };
}

export interface UnreachableGroups {
  /** Aucune quête ne rapporte le matériau avec les filtres par défaut (achat, combinaison, contenu hors version FR…). */
  notInQuest: string[];
  /** Sous-ensemble de notInQuest : obtenable seulement dans du contenu absent de la version FR. */
  notInFrOnly: string[];
  /** Les filtres par défaut le rendraient trouvable : exclu par les filtres choisis. */
  filtered: string[];
}

/** Sépare les introuvables : ce que « Réinitialiser les filtres » rendrait trouvable, et le reste. */
export function classifyUnreachable(unreachable: string[], sources: ReadonlyMap<string, MaterialQuest[]>, a: Assumptions): UnreachableGroups {
  const out: UnreachableGroups = { notInQuest: [], notInFrOnly: [], filtered: [] };
  const found = (id: string, f: MaterialFilters) => buildFarmOptions(new Map([[id, sources.get(id) ?? []]]), f, a).length > 0;
  for (const id of unreachable) {
    if (found(id, DEFAULT_FILTERS)) out.filtered.push(id);
    else {
      out.notInQuest.push(id);
      if (found(id, { ...DEFAULT_FILTERS, showNotInFr: true })) out.notInFrOnly.push(id);
    }
  }
  return out;
}
