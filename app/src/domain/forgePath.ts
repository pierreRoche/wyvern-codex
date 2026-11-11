import type { ArmorPiece, ForgePath, ForgeWeapon, PathStep, ProgressMap, Recipes } from "./forgeTypes";

/** Lignée de l'objectif vers la racine : [objectif, parent, grand-parent, …]. */
function lineage(goalId: string, weapons: ReadonlyMap<string, ForgeWeapon>): ForgeWeapon[] {
  const out: ForgeWeapon[] = [];
  let current = weapons.get(goalId);
  const seen = new Set<string>();
  while (current && !seen.has(current.id)) {
    seen.add(current.id);
    out.push(current);
    current = current.parentId ? weapons.get(current.parentId) : undefined;
  }
  return out;
}

export function weaponPath(goalId: string, weapons: ReadonlyMap<string, ForgeWeapon>, recipes: ReadonlyMap<string, Recipes>, progress: ProgressMap): ForgePath {
  const line = lineage(goalId, weapons);
  if (progress.get(goalId) === "forged") return { goalId, startFrom: goalId, steps: [], complete: line.length > 0 };
  const upgrade = (w: ForgeWeapon): PathStep => ({ entityId: w.id, kind: "upgrade", items: recipes.get(w.id)?.upgrade ?? [], zenny: w.upgradeCost });
  const create = (w: ForgeWeapon): PathStep => ({ entityId: w.id, kind: "create", items: recipes.get(w.id)?.create ?? [], zenny: w.creationCost });

  let steps: PathStep[];
  let startFrom: string | null = null;
  const forgedIndex = line.findIndex((w, i) => i > 0 && progress.get(w.id) === "forged");
  if (forgedIndex > 0) {
    startFrom = line[forgedIndex].id;
    steps = line.slice(0, forgedIndex).reverse().map(upgrade);
  } else {
    const creatable = line.findIndex((w) => (recipes.get(w.id)?.create.length ?? 0) > 0);
    const start = creatable >= 0 ? creatable : line.length - 1;
    steps = start >= 0 ? [create(line[start]), ...line.slice(0, start).reverse().map(upgrade)] : [];
  }
  return { goalId, startFrom, steps, complete: steps.every((s) => s.items.length > 0 && s.zenny !== null) && line.length > 0 };
}

export function armorPath(piece: ArmorPiece, recipes: ReadonlyMap<string, Recipes>): ForgePath {
  const items = recipes.get(piece.id)?.create ?? [];
  return { goalId: piece.id, startFrom: null, steps: [{ entityId: piece.id, kind: "create", items, zenny: piece.creationCost }], complete: items.length > 0 };
}
