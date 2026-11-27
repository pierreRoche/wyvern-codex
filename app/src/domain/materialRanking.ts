import type { MaterialQuest } from "../data/queries/materialSources";
import type { Assumptions } from "./assumptions";
import { computeQuestChance, type QuestChance } from "./dropChance";
import { applyFilters, DEFAULT_FILTERS, type MaterialFilters, type QuestAvailable } from "./materialFilters";

export interface RankedQuest { quest: MaterialQuest; result: QuestChance }

export function rankQuests(quests: MaterialQuest[], f: MaterialFilters, a: Assumptions, available?: QuestAvailable): RankedQuest[] {
  return applyFilters(quests, f, available)
    .map((quest) => ({
      quest,
      result: computeQuestChance({ monsters: quest.monsters, sources: quest.sources, hasSubGoal: quest.hasSubGoal, captureOnly: quest.captureOnly }, a),
    }))
    // Une quête dont il ne reste rien (ex. : boîte secondaire sans objectif secondaire) disparaît. Une quête qui ne donne
    // l'objet que par un intrus disparaît aussi : personne ne la fait pour ça. Les intrus restent un bonus affiché quand
    // un monstre principal, la récolte ou une récompense donnent déjà l'objet.
    .filter((r) => r.result.sources.length + r.result.unknownSources.length > 0)
    .sort((x, y) =>
      y.result.chance - x.result.chance || x.quest.level - y.quest.level || x.quest.name.localeCompare(y.quest.name, "fr"));
}

/** Nombre de quêtes qui donnent l'objet, tous filtres ouverts (contenu absent de la version FR compris). */
export function countAllQuests(quests: MaterialQuest[], a: Assumptions): number {
  return rankQuests(quests, { ...DEFAULT_FILTERS, showNotInFr: true }, a).length;
}
