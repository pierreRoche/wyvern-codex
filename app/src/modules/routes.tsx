import type { ReactNode } from "react";
import { kindOfId } from "../data/entities";
import type { GameDb } from "../data/gameDb";
import type { Assumptions } from "../domain/assumptions";
import type { MaterialFilters } from "../domain/materialFilters";
import { EntityPage } from "./EntityPage";
import { ItemPage } from "./item/ItemPage";
import { MonsterPage } from "./monster/MonsterPage";

export interface EntityPageContext {
  db: GameDb;
  id: string;
  onOpen: (id: string) => void;
  assumptions: Assumptions;
  filters: MaterialFilters;
  onFilters: (f: MaterialFilters) => void;
  onOpenAssumptions: () => void;
  onCompareMonster: (monsterId: string) => void;
}

/** Page riche selon le type d'entité ; page générique pour les autres types. */
export function renderEntityPage(ctx: EntityPageContext): ReactNode {
  switch (kindOfId(ctx.id)) {
    case "monster":
      return <MonsterPage key={ctx.id} db={ctx.db} id={ctx.id} onOpen={ctx.onOpen} onCompare={ctx.onCompareMonster} />;
    case "item":
      return <ItemPage key={ctx.id} {...ctx} />;
    default:
      return <EntityPage key={ctx.id} db={ctx.db} id={ctx.id} onOpen={ctx.onOpen} />;
  }
}
