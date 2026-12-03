// app/src/data/queries/builds.ts
import {
  isArmorSlot, rankOfRarity,
  type BuildArmor, type BuildData, type BuildDecoration, type BuildRank, type BuildWeapon, type SkillPoints, type SkillTree,
} from "../../domain/build";
import type { RecipeLine, Recipes } from "../../domain/forgeTypes";
import { loc, type QueryDb } from "../gameDb";

type Db = QueryDb;
type Raw = Record<string, unknown>;
const num = (v: unknown): number | null => (v === null || v === undefined || v === "" ? null : Number(v));
const RANKS: readonly string[] = ["LR", "HR", "G"];

function pointsBy(rows: Raw[], key: string): Map<string, SkillPoints[]> {
  const m = new Map<string, SkillPoints[]>();
  for (const r of rows) {
    const id = String(r[key]);
    const list = m.get(id) ?? [];
    list.push({ treeId: String(r.skill_tree_id), points: Number(r.points) });
    m.set(id, list);
  }
  return m;
}

/** Tout ce que l'assembleur de build lit dans la base de jeu, chargé en une fois. */
export async function loadBuildData(db: Db): Promise<BuildData> {
  const armorSkills = pointsBy(
    await db.select<Raw>("SELECT armor_id, skill_tree_id, points FROM armor_skills ORDER BY armor_id, skill_tree_id"), "armor_id");
  const armor = new Map<string, BuildArmor>();
  const armorRows = await db.select<Raw>(
    `SELECT a.id, ${loc(db, "a.name")} AS name_fr, a.slot, a.rarity, a.defense, a.max_defense, a.fire_res, a.water_res, a.thunder_res, a.ice_res, ` +
      "a.dragon_res, a.gender, a.hunter_type, a.slots, a.jp_only, s.rank AS set_rank " +
      "FROM armor a LEFT JOIN armor_sets s ON s.id = a.set_id ORDER BY a.rowid",
  );
  for (const r of armorRows) {
    const slot = String(r.slot);
    if (!isArmorSlot(slot)) continue;
    const id = String(r.id);
    const setRank = r.set_rank === null || r.set_rank === undefined ? null : String(r.set_rank);
    armor.set(id, {
      id, nameFr: String(r.name_fr), slot,
      rank: setRank !== null && RANKS.includes(setRank) ? (setRank as BuildRank) : rankOfRarity(num(r.rarity)),
      defense: num(r.defense), maxDefense: num(r.max_defense),
      res: { fire: num(r.fire_res), water: num(r.water_res), thunder: num(r.thunder_res), ice: num(r.ice_res), dragon: num(r.dragon_res) },
      gender: String(r.gender ?? ""), hunterType: String(r.hunter_type ?? ""), slots: Number(r.slots ?? 0),
      jpOnly: Number(r.jp_only) === 1, skills: armorSkills.get(id) ?? [],
    });
  }

  const weapons = new Map<string, BuildWeapon>();
  for (const r of await db.select<Raw>(`SELECT id, ${loc(db, "name")} AS name_fr, weapon_type, rarity, slots, jp_only FROM weapons ORDER BY rowid`)) {
    const id = String(r.id);
    weapons.set(id, {
      id, nameFr: String(r.name_fr), type: String(r.weapon_type), rank: rankOfRarity(num(r.rarity)),
      slots: Number(r.slots ?? 0), jpOnly: Number(r.jp_only) === 1,
    });
  }

  const decoSkills = pointsBy(
    await db.select<Raw>("SELECT decoration_id, skill_tree_id, points FROM decoration_skills ORDER BY decoration_id, skill_tree_id"),
    "decoration_id");
  const decorations = new Map<string, BuildDecoration>();
  for (const r of await db.select<Raw>(`SELECT id, ${loc(db, "name")} AS name_fr, slots, jp_only FROM decorations ORDER BY rowid`)) {
    const id = String(r.id);
    decorations.set(id, {
      id, nameFr: String(r.name_fr), slots: Number(r.slots), jpOnly: Number(r.jp_only) === 1, skills: decoSkills.get(id) ?? [],
    });
  }

  const trees = new Map<string, SkillTree>();
  let torsoUpTreeId: string | null = null;
  for (const r of await db.select<Raw>(`SELECT id, ${loc(db, "name")} AS name_fr, name_en FROM skill_trees ORDER BY rowid`)) {
    const id = String(r.id);
    trees.set(id, { id, nameFr: String(r.name_fr), thresholds: [] });
    if (String(r.name_en) === "Torso Up") torsoUpTreeId = id;
  }
  for (const r of await db.select<Raw>(`SELECT id, skill_tree_id, points, ${loc(db, "name")} AS name_fr FROM skills ORDER BY rowid`)) {
    trees.get(String(r.skill_tree_id))?.thresholds.push({ skillId: String(r.id), points: Number(r.points), nameFr: String(r.name_fr) });
  }
  for (const t of trees.values()) t.thresholds.sort((a, b) => a.points - b.points);

  return { armor, weapons, decorations, trees, torsoUpTreeId };
}

/** Recette d'une pièce d'armure ou d'une arme (fabrication, amélioration), matériaux triés par nom. */
export async function loadRecipe(db: Db, entityId: string): Promise<Recipes> {
  const rows = await db.select<Raw>(
    `SELECT r.kind, r.item_id, ${loc(db, "i.name")} AS item_name, r.quantity FROM recipes r JOIN items i ON i.id = r.item_id WHERE r.entity_id = ?1`,
    [entityId],
  );
  const out: Recipes = { create: [], upgrade: [] };
  for (const r of rows) {
    const line: RecipeLine = { itemId: String(r.item_id), itemName: String(r.item_name), quantity: Number(r.quantity) };
    (r.kind === "upgrade" ? out.upgrade : out.create).push(line);
  }
  const byName = (a: RecipeLine, b: RecipeLine) => a.itemName.localeCompare(b.itemName, db.lang ?? "fr");
  out.create.sort(byName);
  out.upgrade.sort(byName);
  return out;
}
