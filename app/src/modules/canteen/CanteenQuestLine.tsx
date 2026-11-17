import { useMemo } from "react";
import type { GameDb } from "../../data/gameDb";
import type { ProgressMap } from "../../domain/forgeTypes";
import { createCanteen, ingredientsUnlockedBy } from "../../domain/canteen";
import { useCanteenData } from "./useCanteenData";
import { ingredientName, labelText } from "./names";

const NO_PROGRESS: ProgressMap = new Map();

/** « Débloque l'ingrédient : … » sur la fiche d'une quête de déblocage ; rien sinon (ni sur une ancienne base). */
export function CanteenQuestLine({ db, id }: { db: GameDb; id: string }) {
  const load = useCanteenData(db);
  const canteen = useMemo(() => (load.status === "ready" ? createCanteen(load.data, NO_PROGRESS) : null), [load]);
  if (canteen === null) return null;
  const list = ingredientsUnlockedBy(canteen, id);
  if (list.length === 0) return null;
  return (
    <p className="meta" data-testid="quest-canteen-unlock">
      {list.length > 1 ? "Débloque les ingrédients" : "Débloque l'ingrédient"} :{" "}
      {list.map((i) => `${ingredientName(i)} (${labelText(canteen, "category", i.category)}, niveau ${i.level})`).join(", ")}
    </p>
  );
}
