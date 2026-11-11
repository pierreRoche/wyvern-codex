// app/src/domain/farmPlan.ts
import type { MaterialQuest } from "../data/queries/materialSources";
import type { Assumptions } from "./assumptions";
import { expectedByScenario } from "./dropChance";
import type { FarmTarget } from "./inventory";
import { applyFilters, type MaterialFilters } from "./materialFilters";

export interface QuestMeta { id: string; name: string; hub: string; rank: string; stars: number; location: string | null }
export interface FarmQuestOption { quest: QuestMeta; expected: Record<string, { kill: number; capture: number | null }> }
export interface FarmGain { itemId: string; itemName: string; expected: number }
export interface FarmStep { quest: QuestMeta; runs: number; scenario: "kill" | "capture"; gains: FarmGain[]; completed: string[] }
export interface FarmPlan { steps: FarmStep[]; totalRuns: number; unreachable: string[]; truncated: boolean }

export const MAX_STEPS = 30;
const EPS = 1e-9;

/** Une option par quête : espérances (tuer / capturer) de chaque matériau qu'elle rapporte, filtres appliqués. */
export function buildFarmOptions(sources: ReadonlyMap<string, MaterialQuest[]>, filters: MaterialFilters, a: Assumptions): FarmQuestOption[] {
  const byQuest = new Map<string, FarmQuestOption>();
  for (const [itemId, quests] of sources) {
    for (const q of applyFilters(quests, filters)) {
      const e = expectedByScenario({ monsters: q.monsters, sources: q.sources, hasSubGoal: q.hasSubGoal }, a);
      if (e.kill <= 0 && (e.capture ?? 0) <= 0) continue;
      const option = byQuest.get(q.id) ?? {
        quest: { id: q.id, name: q.name, hub: q.hub, rank: q.rank, stars: q.stars, location: q.location },
        expected: {},
      };
      option.expected[itemId] = e;
      byQuest.set(q.id, option);
    }
  }
  return [...byQuest.values()];
}

function gainsFor(option: FarmQuestOption, scenario: "kill" | "capture"): Record<string, number> {
  return Object.fromEntries(Object.entries(option.expected).map(([id, e]) => [id, scenario === "capture" && e.capture !== null ? e.capture : e.kill]));
}

/** Plan glouton : à chaque étape, la quête qui couvre la plus grande part de ce qui reste, autant de passages qu'il faut pour compléter un matériau. */
export function planFarm(targets: FarmTarget[], options: FarmQuestOption[]): FarmPlan {
  const names = new Map(targets.map((t) => [t.itemId, t.itemName]));
  const remaining = new Map(targets.filter((t) => t.target > EPS).map((t) => [t.itemId, t.target]));
  const steps: FarmStep[] = [];
  let unreachable: string[] = [];
  let truncated = false;

  while (remaining.size > 0) {
    if (steps.length >= MAX_STEPS) {
      truncated = true;
      break;
    }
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
        const better = !best
          || score > best.score + EPS
          || (Math.abs(score - best.score) <= EPS && (option.quest.stars < best.option.quest.stars
            || (option.quest.stars === best.option.quest.stars && option.quest.name.localeCompare(best.option.quest.name, "fr") < 0)));
        if (better) best = { option, scenario, score, gains };
      }
    }
    if (!best) {
      unreachable = [...remaining.keys()];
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
    steps.push({ quest: best.option.quest, runs, scenario: best.scenario, gains, completed });
  }
  return { steps, totalRuns: steps.reduce((a, s) => a + s.runs, 0), unreachable, truncated };
}
