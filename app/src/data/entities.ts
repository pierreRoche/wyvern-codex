import { loc, type QueryDb } from "./gameDb";
import type { EntityKind } from "./search";

export interface LinkRow { id: string | null; label: string; detail: string | null }
export interface LinkSection { title: string; rows: LinkRow[] }
export interface EntityView { id: string; kind: EntityKind; nameFr: string; nameEn: string; fields: [string, string][]; sections: LinkSection[] }

export const ENTITY_TABLES: Record<EntityKind, string> = {
  monster: "monsters",
  item: "items",
  quest: "quests",
  weapon: "weapons",
  armor: "armor",
  skill: "skills",
};

/** "mh4u:monster:72" → "monster" ; type non navigable (armor, location…) → null. */
export function kindOfId(id: string): EntityKind | null {
  const type = id.split(":")[1];
  return type !== undefined && Object.prototype.hasOwnProperty.call(ENTITY_TABLES, type) ? (type as EntityKind) : null;
}

export function formatValue(value: unknown): string {
  return value === null || value === undefined || value === "" ? "—" : String(value);
}

const SECTIONS: Record<EntityKind, { title: string; sql: (db: QueryDb) => string }[]> = {
  monster: [
    { title: "Drops", sql: (db) => `SELECT d.item_id AS id, ${loc(db, "i.name")} AS label,
        d.rank || ' · ' || d.condition_fr || ' · ' || d.percentage || ' % ×' || d.quantity AS detail
        FROM monster_drops d JOIN items i ON i.id = d.item_id WHERE d.monster_id = ?1
        ORDER BY d.rank, d.condition, d.percentage DESC` },
    { title: "Quêtes", sql: (db) => `SELECT q.id AS id, ${loc(db, "q.name")} AS label, 'rang de drop ' || COALESCE(qm.drop_rank, '—') AS detail
        FROM quest_monsters qm JOIN quests q ON q.id = qm.quest_id WHERE qm.monster_id = ?1 ORDER BY q.hub, q.stars` },
    { title: "Hitzones", sql: (db) => `SELECT NULL AS id, ${loc(db, "part")} || ' (' || COALESCE(state_fr, state) || ')' AS label,
        'tranchant ' || COALESCE(cut, '—') || ' · contondant ' || COALESCE(impact, '—') || ' · tir ' || COALESCE(shot, '—')
        || ' · feu ' || COALESCE(fire, '—') || ' · eau ' || COALESCE(water, '—') || ' · foudre ' || COALESCE(thunder, '—')
        || ' · glace ' || COALESCE(ice, '—') || ' · dragon ' || COALESCE(dragon, '—') AS detail
        FROM monster_hitzones WHERE monster_id = ?1 ORDER BY id` },
  ],
  item: [
    { title: "Monstres", sql: (db) => `SELECT d.monster_id AS id, ${loc(db, "m.name")} AS label,
        d.rank || ' · ' || d.condition_fr || ' · ' || d.percentage || ' %' AS detail
        FROM monster_drops d JOIN monsters m ON m.id = d.monster_id WHERE d.item_id = ?1 ORDER BY d.percentage DESC` },
    { title: "Récompenses de quête", sql: (db) => `SELECT r.quest_id AS id, ${loc(db, "q.name")} AS label,
        'boîte ' || r.slot || ' · ' || r.percentage || ' % ×' || r.quantity AS detail
        FROM quest_rewards r JOIN quests q ON q.id = r.quest_id
        WHERE r.item_id = ?1 AND (r.slot <> 'sub' OR q.sub_goal_en IS NOT NULL) ORDER BY r.percentage DESC` },
    { title: "Utilisé dans", sql: (db) => `SELECT w.id AS id, ${loc(db, "w.name")} AS label, r.kind || ' ×' || r.quantity AS detail
        FROM weapon_recipes r JOIN weapons w ON w.id = r.weapon_id WHERE r.item_id = ?1 ORDER BY ${loc(db, "w.name")}` },
    { title: "Utilisé dans (armures)", sql: (db) => `SELECT a.id AS id, ${loc(db, "a.name")} AS label, '×' || r.quantity AS detail
        FROM recipes r JOIN armor a ON a.id = r.entity_id WHERE r.item_id = ?1 ORDER BY ${loc(db, "a.name")}` },
  ],
  quest: [
    { title: "Monstres", sql: (db) => `SELECT m.id AS id, ${loc(db, "m.name")} AS label, 'rang de drop ' || COALESCE(qm.drop_rank, '—')
        || CASE WHEN qm.unstable = 1 THEN ' · intrus' ELSE '' END AS detail
        FROM quest_monsters qm JOIN monsters m ON m.id = qm.monster_id WHERE qm.quest_id = ?1` },
    { title: "Récompenses", sql: (db) => `SELECT r.item_id AS id, ${loc(db, "i.name")} AS label,
        'boîte ' || r.slot || ' · ' || r.percentage || ' % ×' || r.quantity AS detail
        FROM quest_rewards r JOIN items i ON i.id = r.item_id JOIN quests q ON q.id = r.quest_id
        WHERE r.quest_id = ?1 AND (r.slot <> 'sub' OR q.sub_goal_en IS NOT NULL) ORDER BY r.slot, r.percentage DESC` },
  ],
  weapon: [
    { title: "Arme parente", sql: (db) => `SELECT p.id AS id, ${loc(db, "p.name")} AS label, NULL AS detail
        FROM weapons w JOIN weapons p ON p.id = w.parent_id WHERE w.id = ?1` },
    { title: "Améliorations", sql: (db) => `SELECT id, ${loc(db, "name")} AS label, NULL AS detail FROM weapons WHERE parent_id = ?1 ORDER BY ${loc(db, "name")}` },
    { title: "Matériaux", sql: (db) => `SELECT r.item_id AS id, ${loc(db, "i.name")} AS label, r.kind || ' ×' || r.quantity AS detail
        FROM weapon_recipes r JOIN items i ON i.id = r.item_id WHERE r.weapon_id = ?1 ORDER BY r.kind, ${loc(db, "i.name")}` },
  ],
  armor: [
    { title: "Set", sql: (db) => `SELECT NULL AS id, ${loc(db, "s.name")} AS label, s.rank AS detail FROM armor a JOIN armor_sets s ON s.id = a.set_id WHERE a.id = ?1` },
    { title: "Talents", sql: (db) => `SELECT NULL AS id, ${loc(db, "t.name")} AS label, CASE WHEN k.points > 0 THEN '+' ELSE '' END || k.points AS detail
        FROM armor_skills k JOIN skill_trees t ON t.id = k.skill_tree_id WHERE k.armor_id = ?1 ORDER BY k.points DESC, ${loc(db, "t.name")}` },
    { title: "Matériaux", sql: (db) => `SELECT r.item_id AS id, ${loc(db, "i.name")} AS label, '×' || r.quantity AS detail
        FROM recipes r JOIN items i ON i.id = r.item_id WHERE r.entity_id = ?1 ORDER BY ${loc(db, "i.name")}` },
  ],
  skill: [
    { title: "Arbre de talent", sql: (db) => `SELECT NULL AS id, ${loc(db, "t.name")} AS label, s.points || ' points' AS detail
        FROM skills s JOIN skill_trees t ON t.id = s.skill_tree_id WHERE s.id = ?1` },
  ],
};

export async function loadEntity(db: QueryDb, id: string): Promise<EntityView | null> {
  const kind = kindOfId(id);
  if (!kind) return null;
  const rows = await db.select(`SELECT * FROM ${ENTITY_TABLES[kind]} WHERE id = ?1`, [id]);
  const row = rows[0];
  if (!row) return null;
  const sections: LinkSection[] = [];
  for (const { title, sql } of SECTIONS[kind]) {
    const found = await db.select<{ id: string | null; label: string; detail: string | null }>(sql(db), [id]);
    sections.push({ title, rows: found.map((r) => ({ id: r.id, label: r.label, detail: r.detail })) });
  }
  return {
    id,
    kind,
    nameFr: row.name_fr === null || row.name_fr === undefined ? "" : String(row.name_fr),
    nameEn: row.name_en === null || row.name_en === undefined ? "" : String(row.name_en),
    fields: Object.entries(row).map(([k, v]): [string, string] => [
      k,
      formatValue(kind === "quest" && k === "goal_fr" && (v === null || v === "") ? row.goal_en : v),
    ]),
    sections,
  };
}

export async function listEntities(
  db: QueryDb,
  kind: EntityKind,
  showHidden: boolean,
): Promise<{ id: string; nameFr: string }[]> {
  const where: string[] = [];
  if (kind === "item") where.push("type NOT IN ('Weapon', 'Armor', 'Decoration')");
  if (!showHidden) {
    if (kind === "item" || kind === "weapon" || kind === "armor") where.push("jp_only = 0");
    if (kind === "quest") where.push("not_in_fr = 0");
  }
  const clause = where.length ? ` WHERE ${where.join(" AND ")}` : "";
  const name = loc(db, "name");
  const rows = await db.select<{ id: string; name_fr: string }>(
    `SELECT id, ${name} AS name_fr FROM ${ENTITY_TABLES[kind]}${clause} ORDER BY ${name}`,
  );
  const lang = db.lang ?? "fr";
  return rows
    .map((r) => ({ id: r.id, nameFr: r.name_fr }))
    .sort((a, b) => a.nameFr.localeCompare(b.nameFr, lang));
}
