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

/** Arme forgeable directement (recette de forge ou coût de forge connus). */
function creatable(w: ForgeWeapon, recipes: ReadonlyMap<string, Recipes>): boolean {
  return (recipes.get(w.id)?.create.length ?? 0) > 0 || w.creationCost !== null;
}

/**
 * Armes précédentes dont l'obtention est certaine quand `id` est forgée : on remonte la lignée tant que
 * l'arme courante ne se forge pas directement (elle n'a pu venir que de l'amélioration de la précédente).
 */
export function certainAncestors(id: string, weapons: ReadonlyMap<string, ForgeWeapon>, recipes: ReadonlyMap<string, Recipes>): string[] {
  const out: string[] = [];
  const seen = new Set<string>([id]);
  let current = weapons.get(id);
  while (current && current.parentId && !creatable(current, recipes)) {
    const parent = weapons.get(current.parentId);
    if (!parent || seen.has(parent.id)) break;
    seen.add(parent.id);
    out.push(parent.id);
    current = parent;
  }
  return out;
}

/** Un chemin possible vers un objectif : `upgrade:<arme forgée>` ou `create:<arme forgée directement>`. */
export interface PathOption { key: string; path: ForgePath }

/** Chemins possibles vers un objectif d'arme ; le premier est le chemin par défaut. */
export function weaponPathOptions(goalId: string, weapons: ReadonlyMap<string, ForgeWeapon>, recipes: ReadonlyMap<string, Recipes>, progress: ProgressMap): PathOption[] {
  const line = lineage(goalId, weapons);
  if (progress.get(goalId) === "forged") return [{ key: `forged:${goalId}`, path: { goalId, startFrom: goalId, steps: [], complete: line.length > 0 } }];
  const upgrade = (w: ForgeWeapon): PathStep => ({ entityId: w.id, kind: "upgrade", items: recipes.get(w.id)?.upgrade ?? [], zenny: w.upgradeCost });
  const create = (w: ForgeWeapon): PathStep => ({ entityId: w.id, kind: "create", items: recipes.get(w.id)?.create ?? [], zenny: w.creationCost });
  const make = (key: string, startFrom: string | null, steps: PathStep[]): PathOption => ({
    key, path: { goalId, startFrom, steps, complete: steps.every((s) => s.items.length > 0 && s.zenny !== null) && line.length > 0 },
  });

  const options: PathOption[] = [];
  const forgedIndex = line.findIndex((w, i) => i > 0 && progress.get(w.id) === "forged");
  if (forgedIndex > 0) options.push(make(`upgrade:${line[forgedIndex].id}`, line[forgedIndex].id, line.slice(0, forgedIndex).reverse().map(upgrade)));
  const limit = forgedIndex > 0 ? forgedIndex : line.length;
  for (let i = 0; i < limit; i++) {
    if ((recipes.get(line[i].id)?.create.length ?? 0) > 0) options.push(make(`create:${line[i].id}`, null, [create(line[i]), ...line.slice(0, i).reverse().map(upgrade)]));
  }
  if (options.length === 0) {
    // Aucune forge connue : on part de la racine (chemin incomplet).
    const root = line[line.length - 1];
    options.push(root ? make(`create:${root.id}`, null, [create(root), ...line.slice(0, -1).reverse().map(upgrade)]) : make("none", null, []));
  }
  return options;
}

/** Chemin retenu : celui de clé `choice` s'il est possible, sinon le chemin par défaut. */
export function weaponPath(
  goalId: string, weapons: ReadonlyMap<string, ForgeWeapon>, recipes: ReadonlyMap<string, Recipes>, progress: ProgressMap, choice?: string,
): ForgePath {
  const options = weaponPathOptions(goalId, weapons, recipes, progress);
  return (options.find((o) => o.key === choice) ?? options[0]).path;
}

/** Choix de chemin enregistrés, par objectif. */
export type PathChoices = Readonly<Record<string, string>>;

export function parsePathChoices(raw: string | null): { value: PathChoices; error: boolean } {
  if (raw === null) return { value: {}, error: false };
  let o: unknown;
  try {
    o = JSON.parse(raw);
  } catch {
    return { value: {}, error: true };
  }
  if (typeof o !== "object" || o === null || Array.isArray(o)) return { value: {}, error: true };
  const value: Record<string, string> = {};
  let error = false;
  for (const [k, v] of Object.entries(o)) {
    if (typeof v === "string" && /^(upgrade|create):./.test(v)) value[k] = v;
    else error = true;
  }
  return { value, error };
}

export function armorPath(piece: ArmorPiece, recipes: ReadonlyMap<string, Recipes>): ForgePath {
  const items = recipes.get(piece.id)?.create ?? [];
  return { goalId: piece.id, startFrom: null, steps: [{ entityId: piece.id, kind: "create", items, zenny: piece.creationCost }], complete: items.length > 0 };
}
