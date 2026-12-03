import type { ForgeData } from "../data/queries/forge";
import type { Lang } from "../i18n/lang";
import { armorPath, weaponPath, type PathChoices } from "./forgePath";
import type { ArmorPiece, ArmorSet, ProgressMap } from "./forgeTypes";
import { shoppingList, type ShoppingList } from "./shoppingList";

export interface GoalEntry { id: string; name: string; kind: "weapon" | "armor"; included: boolean }
export interface GoalShopping {
  list: ShoppingList; names: Map<string, string>;
  /** Objectifs pris en compte dans la liste. */
  goalCount: number;
  /** Tous les objectifs connus (armes puis armures, par nom), pris en compte ou non. */
  goals: GoalEntry[];
}

/**
 * Liste de courses des objectifs (armes et armures), selon les chemins choisis ; les identifiants inconnus sont ignorés.
 * Les objectifs de `excluded` restent listés dans `goals` mais ne comptent pas dans la liste.
 * `lang` : langue des tris par nom.
 */
export function goalShopping(
  data: ForgeData, armor: { sets: ArmorSet[]; orphans: ArmorPiece[] }, progress: ProgressMap, choices: PathChoices,
  excluded: ReadonlySet<string>, lang: Lang,
): GoalShopping {
  const byId = new Map(data.weapons.map((w) => [w.id, w]));
  const pieces = new Map([...armor.sets.flatMap((s) => s.pieces), ...armor.orphans].map((x) => [x.id, x]));
  const all = [...progress].filter(([, s]) => s === "goal").map(([id]) => id).filter((id) => byId.has(id) || pieces.has(id));
  const paths = all.filter((id) => !excluded.has(id)).flatMap((id) =>
    byId.has(id) ? [weaponPath(id, byId, data.weaponRecipes, progress, choices[id])]
      : pieces.has(id) ? [armorPath(pieces.get(id)!, data.armorRecipes)] : []);
  const names = new Map<string, string>([
    ...data.weapons.map((w) => [w.id, w.nameFr] as [string, string]),
    ...[...pieces.values()].map((x) => [x.id, x.nameFr] as [string, string]),
  ]);
  const goals: GoalEntry[] = all.map((id) => ({ id, name: names.get(id) ?? id, kind: byId.has(id) ? "weapon" : "armor", included: !excluded.has(id) }));
  goals.sort((a, b) => (a.kind === b.kind ? a.name.localeCompare(b.name, lang) : a.kind === "weapon" ? -1 : 1));
  return { list: shoppingList(paths, lang), names, goalCount: paths.length, goals };
}

/** Objectifs écartés du farm (réglage JSON : liste d'identifiants). */
export function parseExcludedGoals(raw: string | null): { value: string[]; error: boolean } {
  if (raw === null) return { value: [], error: false };
  try {
    const v: unknown = JSON.parse(raw);
    if (Array.isArray(v)) {
      const value = v.filter((x): x is string => typeof x === "string");
      return { value, error: value.length !== v.length };
    }
  } catch {
    // illisible : aucun objectif écarté
  }
  return { value: [], error: true };
}
