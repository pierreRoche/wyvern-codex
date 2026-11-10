import type { ReactNode } from "react";
import { kindOfId } from "../data/entities";
import type { GameDb } from "../data/gameDb";
import { EntityPage } from "./EntityPage";
import { MonsterPage } from "./monster/MonsterPage";

export interface EntityPageContext {
  db: GameDb;
  id: string;
  onOpen: (id: string) => void;
}

/** Page riche selon le type d'entité ; page générique pour les autres types. */
export function renderEntityPage(ctx: EntityPageContext): ReactNode {
  switch (kindOfId(ctx.id)) {
    case "monster":
      return <MonsterPage key={ctx.id} db={ctx.db} id={ctx.id} onOpen={ctx.onOpen} />;
    default:
      return <EntityPage key={ctx.id} db={ctx.db} id={ctx.id} onOpen={ctx.onOpen} />;
  }
}
