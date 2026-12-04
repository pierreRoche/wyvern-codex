import type { ReactNode } from "react";
import type { RandomOverrides } from "../domain/randomQuests";
import { kindOfId } from "../data/entities";
import type { GameDb } from "../data/gameDb";
import type { Assumptions } from "../domain/assumptions";
import type { MaterialFilters } from "../domain/materialFilters";
import type { ProgressMap, ProgressState } from "../domain/forgeTypes";
import { ArmorProgressBar, WeaponProgressBar } from "./collection/WeaponProgressBar";
import { CanteenQuestLine } from "./canteen/CanteenQuestLine";
import { EntityPage } from "./EntityPage";
import { ItemPage } from "./item/ItemPage";
import { MonsterPage } from "./monster/MonsterPage";
import { QuestDoneBar, QuestRandomToggle, QuestUnlockSections } from "./progression/QuestProgression";

export interface EntityPageContext {
  db: GameDb;
  id: string;
  onOpen: (id: string) => void;
  assumptions: Assumptions;
  filters: MaterialFilters;
  onFilters: (f: MaterialFilters) => void;
  onOpenAssumptions: () => void;
  onCompareMonster: (monsterId: string) => void;
  progress: ProgressMap;
  onProgress: (id: string, s: ProgressState | null) => void;
  onShowInTree: (weaponId: string) => void;
  onShowArmor: () => void;
  hunterRank: number | null;
  randomOverrides: RandomOverrides;
  onRandomOverrides: (o: RandomOverrides) => void;
  tab?: string;
  onTab?: (tab: string) => void;
}

/** Page riche selon le type d'entité ; page générique pour les autres types. */
export function renderEntityPage(ctx: EntityPageContext): ReactNode {
  switch (kindOfId(ctx.id)) {
    case "monster":
      return <MonsterPage key={ctx.id} db={ctx.db} id={ctx.id} onOpen={ctx.onOpen} onCompare={ctx.onCompareMonster} tab={ctx.tab} onTab={ctx.onTab} />;
    case "item":
      return <ItemPage key={ctx.id} {...ctx} />;
    case "quest":
      return (
        <>
          <QuestDoneBar id={ctx.id} progress={ctx.progress} onProgress={ctx.onProgress} />
          <QuestRandomToggle db={ctx.db} id={ctx.id} overrides={ctx.randomOverrides} onOverrides={ctx.onRandomOverrides} />
          <EntityPage key={ctx.id} db={ctx.db} id={ctx.id} onOpen={ctx.onOpen} />
          <CanteenQuestLine db={ctx.db} id={ctx.id} />
          <QuestUnlockSections db={ctx.db} id={ctx.id} progress={ctx.progress}
            hunterRank={ctx.hunterRank} onOpen={ctx.onOpen} />
        </>
      );
    case "weapon":
      return (
        <>
          <WeaponProgressBar id={ctx.id} progress={ctx.progress} onProgress={ctx.onProgress} onShowInTree={ctx.onShowInTree} />
          <EntityPage key={ctx.id} db={ctx.db} id={ctx.id} onOpen={ctx.onOpen} />
        </>
      );
    case "armor":
      return (
        <>
          <ArmorProgressBar id={ctx.id} progress={ctx.progress} onProgress={ctx.onProgress} onShowInCollection={ctx.onShowArmor} />
          <EntityPage key={ctx.id} db={ctx.db} id={ctx.id} onOpen={ctx.onOpen} />
        </>
      );
    default:
      return <EntityPage key={ctx.id} db={ctx.db} id={ctx.id} onOpen={ctx.onOpen} />;
  }
}
