import type { MaterialQuest } from "../data/queries/materialSources";
import type { Assumptions } from "./assumptions";
import { computeQuestChance, type QuestChance } from "./dropChance";
import { applyFilters, type MaterialFilters } from "./materialFilters";

export interface RankedQuest { quest: MaterialQuest; result: QuestChance }

export function rankQuests(quests: MaterialQuest[], f: MaterialFilters, a: Assumptions): RankedQuest[] {
  return applyFilters(quests, f)
    .map((quest) => ({
      quest,
      result: computeQuestChance({ monsters: quest.monsters, sources: quest.sources, hasSubGoal: quest.hasSubGoal }, a),
    }))
    // Une quête dont il ne reste rien (ex. : boîte secondaire sans objectif secondaire) disparaît.
    .filter((r) => r.result.sources.length + r.result.unknownSources.length + r.result.intruderSources.length > 0)
    .sort((x, y) =>
      y.result.chance - x.result.chance || x.quest.stars - y.quest.stars || x.quest.name.localeCompare(y.quest.name, "fr"));
}
