import type { ForgeWeapon, RecipeLine, Recipes } from "../../domain/forgeTypes";
import { loc, type QueryDb } from "../gameDb";

type Db = QueryDb;
type Raw = Record<string, unknown>;
const num = (v: unknown): number | null => (v === null || v === undefined || v === "" ? null : Number(v));

export interface ForgeData { weapons: ForgeWeapon[]; weaponRecipes: Map<string, Recipes>; armorRecipes: Map<string, Recipes> }

export async function loadForgeData(db: Db): Promise<ForgeData> {
  const weapons: ForgeWeapon[] = (await db.select<Raw>(
    `SELECT id, ${loc(db, "name")} AS name_fr, weapon_type, parent_id, rarity, attack, jp_only, creation_cost, upgrade_cost FROM weapons ORDER BY rowid`,
  )).map((r) => ({
    id: String(r.id), nameFr: String(r.name_fr), type: String(r.weapon_type), parentId: r.parent_id ? String(r.parent_id) : null,
    rarity: num(r.rarity), attack: Number(r.attack), jpOnly: Number(r.jp_only) === 1,
    creationCost: num(r.creation_cost), upgradeCost: num(r.upgrade_cost),
  }));
  const rows = await db.select<Raw>(
    `SELECT r.entity_id, r.kind, r.item_id, ${loc(db, "i.name")} AS item_name, r.quantity FROM recipes r JOIN items i ON i.id = r.item_id ORDER BY r.entity_id, r.kind, ${loc(db, "i.name")}`,
  );
  const weaponRecipes = new Map<string, Recipes>();
  const armorRecipes = new Map<string, Recipes>();
  for (const r of rows) {
    const id = String(r.entity_id);
    // Les recettes de joyaux (`:decoration:`) n'ont rien à faire dans les recettes d'armes.
    if (!id.includes(":armor:") && !id.includes(":weapon:")) continue;
    const target = id.includes(":armor:") ? armorRecipes : weaponRecipes;
    const rec = target.get(id) ?? { create: [], upgrade: [] };
    const line: RecipeLine = { itemId: String(r.item_id), itemName: String(r.item_name), quantity: Number(r.quantity) };
    (r.kind === "upgrade" ? rec.upgrade : rec.create).push(line);
    target.set(id, rec);
  }
  // Tri selon la langue de la base (db.lang), fait en JS : SQLite trie « Éclat » après « Fouet ».
  const byName = (a: RecipeLine, b: RecipeLine) => a.itemName.localeCompare(b.itemName, db.lang ?? "fr");
  for (const map of [weaponRecipes, armorRecipes]) for (const rec of map.values()) {
    rec.create.sort(byName);
    rec.upgrade.sort(byName);
  }
  return { weapons, weaponRecipes, armorRecipes };
}
