import type { ForgeData } from "../data/queries/forge";
import { armorPath, weaponPath, type PathChoices } from "./forgePath";
import type { ArmorPiece, ArmorSet, ProgressMap } from "./forgeTypes";
import { shoppingList, type ShoppingList } from "./shoppingList";

export interface GoalShopping { list: ShoppingList; names: Map<string, string>; goalCount: number }

/** Liste de courses de tous les objectifs (armes et armures), selon les chemins choisis ; les identifiants inconnus sont ignorés. */
export function goalShopping(
  data: ForgeData, armor: { sets: ArmorSet[]; orphans: ArmorPiece[] }, progress: ProgressMap, choices: PathChoices = {},
): GoalShopping {
  const byId = new Map(data.weapons.map((w) => [w.id, w]));
  const pieces = new Map([...armor.sets.flatMap((s) => s.pieces), ...armor.orphans].map((x) => [x.id, x]));
  const goals = [...progress].filter(([, s]) => s === "goal").map(([id]) => id);
  const paths = goals.flatMap((id) =>
    byId.has(id) ? [weaponPath(id, byId, data.weaponRecipes, progress, choices[id])]
      : pieces.has(id) ? [armorPath(pieces.get(id)!, data.armorRecipes)] : []);
  const names = new Map<string, string>([
    ...data.weapons.map((w) => [w.id, w.nameFr] as [string, string]),
    ...[...pieces.values()].map((x) => [x.id, x.nameFr] as [string, string]),
  ]);
  return { list: shoppingList(paths), names, goalCount: paths.length };
}
