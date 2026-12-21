import type { MaterialQuest } from "../data/queries/materialSources";
import type { Assumptions } from "./assumptions";
import { computeQuestChance, type QuestChance } from "./dropChance";
import type { Messages } from "../i18n";
import type { Lang } from "../i18n/lang";
import { applyFilters, DEFAULT_FILTERS, largeTargets, type MaterialFilters, type QuestContext } from "./materialFilters";

export interface RankedQuest { quest: MaterialQuest; result: QuestChance }

/** `t` : langue des conseils ; `lang` : langue du tri par nom de quête. */
export function rankQuests(quests: MaterialQuest[], f: MaterialFilters, a: Assumptions, ctx: QuestContext, t: Messages, lang: Lang): RankedQuest[] {
  return applyFilters(quests, f, ctx)
    .map((quest) => ({
      quest,
      result: computeQuestChance({ monsters: quest.monsters, sources: quest.sources, hasSubGoal: quest.hasSubGoal, captureOnly: quest.captureOnly }, a, t),
    }))
    // Une quête dont il ne reste rien (ex. : boîte secondaire sans objectif secondaire) disparaît. Une quête qui ne donne
    // l'objet que par un intrus disparaît aussi : personne ne la fait pour ça. Les intrus restent un bonus affiché quand
    // un monstre principal, la récolte ou une récompense donnent déjà l'objet.
    .filter((r) => r.result.sources.length + r.result.unknownSources.length > 0)
    // À chance égale : moins de gros monstres (quête plus courte, moins risquée), puis moins d'étoiles, puis nom.
    .sort((x, y) =>
      y.result.chance - x.result.chance || largeTargets(x.quest) - largeTargets(y.quest) || x.quest.level - y.quest.level || x.quest.name.localeCompare(y.quest.name, lang));
}

/** Nombre de quêtes qui donnent l'objet, tous filtres ouverts (contenu absent de la version FR compris). */
export function countAllQuests(quests: MaterialQuest[], a: Assumptions, t: Messages, lang: Lang): number {
  return rankQuests(quests, { ...DEFAULT_FILTERS, showNotInFr: true }, a, {}, t, lang).length;
}
