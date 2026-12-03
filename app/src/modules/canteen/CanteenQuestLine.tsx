import { useMemo } from "react";
import type { GameDb } from "../../data/gameDb";
import type { ProgressMap } from "../../domain/forgeTypes";
import { createCanteen, ingredientsUnlockedBy } from "../../domain/canteen";
import { useI18n } from "../../i18n";
import { useCanteenData } from "./useCanteenData";
import { ingredientName, labelText } from "./names";

const NO_PROGRESS: ProgressMap = new Map();

/** « Débloque l'ingrédient : … » sur la fiche d'une quête de déblocage ; rien sinon (ni sur une ancienne base). */
export function CanteenQuestLine({ db, id }: { db: GameDb; id: string }) {
  const { lang, t } = useI18n();
  const load = useCanteenData(db);
  const canteen = useMemo(() => (load.status === "ready" ? createCanteen(load.data, NO_PROGRESS, lang) : null), [load, lang]);
  if (canteen === null) return null;
  const list = ingredientsUnlockedBy(canteen, id);
  if (list.length === 0) return null;
  return (
    <p className="meta" data-testid="quest-canteen-unlock">
      {list.length > 1 ? t.canteen.ingredients.unlocksMany : t.canteen.ingredients.unlocksOne} :{" "}
      {list.map((i) => t.canteen.ingredients.detail(ingredientName(i, lang, t), labelText(canteen, "category", i.category, t), i.level)).join(", ")}
    </p>
  );
}
