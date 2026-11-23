import type { GameDb } from "./gameDb";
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

const SECTIONS: Record<EntityKind, { title: string; sql: string }[]> = {
  monster: [
    { title: "Drops", sql: `SELECT d.item_id AS id, i.name_fr AS label,
        d.rank || ' · ' || d.condition_fr || ' · ' || d.percentage || ' % ×' || d.quantity AS detail
        FROM monster_drops d JOIN items i ON i.id = d.item_id WHERE d.monster_id = ?1
        ORDER BY d.rank, d.condition, d.percentage DESC` },
    { title: "Quêtes", sql: `SELECT q.id AS id, q.name_fr AS label, 'rang de drop ' || COALESCE(qm.drop_rank, '—') AS detail
        FROM quest_monsters qm JOIN quests q ON q.id = qm.quest_id WHERE qm.monster_id = ?1 ORDER BY q.hub, q.stars` },
    { title: "Hitzones", sql: `SELECT NULL AS id, COALESCE(part_fr, part_en) || ' (' || COALESCE(state_fr, state) || ')' AS label,
        'tranchant ' || COALESCE(cut, '—') || ' · contondant ' || COALESCE(impact, '—') || ' · tir ' || COALESCE(shot, '—')
        || ' · feu ' || COALESCE(fire, '—') || ' · eau ' || COALESCE(water, '—') || ' · foudre ' || COALESCE(thunder, '—')
        || ' · glace ' || COALESCE(ice, '—') || ' · dragon ' || COALESCE(dragon, '—') AS detail
        FROM monster_hitzones WHERE monster_id = ?1 ORDER BY id` },
  ],
  item: [
    { title: "Monstres", sql: `SELECT d.monster_id AS id, m.name_fr AS label,
        d.rank || ' · ' || d.condition_fr || ' · ' || d.percentage || ' %' AS detail
        FROM monster_drops d JOIN monsters m ON m.id = d.monster_id WHERE d.item_id = ?1 ORDER BY d.percentage DESC` },
    { title: "Récompenses de quête", sql: `SELECT r.quest_id AS id, q.name_fr AS label,
        'boîte ' || r.slot || ' · ' || r.percentage || ' % ×' || r.quantity AS detail
        FROM quest_rewards r JOIN quests q ON q.id = r.quest_id
        WHERE r.item_id = ?1 AND (r.slot <> 'sub' OR q.sub_goal_en IS NOT NULL) ORDER BY r.percentage DESC` },
    { title: "Utilisé dans", sql: `SELECT w.id AS id, w.name_fr AS label, r.kind || ' ×' || r.quantity AS detail
        FROM weapon_recipes r JOIN weapons w ON w.id = r.weapon_id WHERE r.item_id = ?1 ORDER BY w.name_fr` },
    { title: "Utilisé dans (armures)", sql: `SELECT a.id AS id, a.name_fr AS label, '×' || r.quantity AS detail
        FROM recipes r JOIN armor a ON a.id = r.entity_id WHERE r.item_id = ?1 ORDER BY a.name_fr` },
  ],
  quest: [
    { title: "Monstres", sql: `SELECT m.id AS id, m.name_fr AS label, 'rang de drop ' || COALESCE(qm.drop_rank, '—')
        || CASE WHEN qm.unstable = 1 THEN ' · intrus' ELSE '' END AS detail
        FROM quest_monsters qm JOIN monsters m ON m.id = qm.monster_id WHERE qm.quest_id = ?1` },
    { title: "Récompenses", sql: `SELECT r.item_id AS id, i.name_fr AS label,
        'boîte ' || r.slot || ' · ' || r.percentage || ' % ×' || r.quantity AS detail
        FROM quest_rewards r JOIN items i ON i.id = r.item_id JOIN quests q ON q.id = r.quest_id
        WHERE r.quest_id = ?1 AND (r.slot <> 'sub' OR q.sub_goal_en IS NOT NULL) ORDER BY r.slot, r.percentage DESC` },
  ],
  weapon: [
    { title: "Arme parente", sql: `SELECT p.id AS id, p.name_fr AS label, NULL AS detail
        FROM weapons w JOIN weapons p ON p.id = w.parent_id WHERE w.id = ?1` },
    { title: "Améliorations", sql: `SELECT id, name_fr AS label, NULL AS detail FROM weapons WHERE parent_id = ?1 ORDER BY name_fr` },
    { title: "Matériaux", sql: `SELECT r.item_id AS id, i.name_fr AS label, r.kind || ' ×' || r.quantity AS detail
        FROM weapon_recipes r JOIN items i ON i.id = r.item_id WHERE r.weapon_id = ?1 ORDER BY r.kind, i.name_fr` },
  ],
  armor: [
    { title: "Set", sql: `SELECT NULL AS id, s.name_fr AS label, s.rank AS detail FROM armor a JOIN armor_sets s ON s.id = a.set_id WHERE a.id = ?1` },
    { title: "Talents", sql: `SELECT NULL AS id, t.name_fr AS label, CASE WHEN k.points > 0 THEN '+' ELSE '' END || k.points AS detail
        FROM armor_skills k JOIN skill_trees t ON t.id = k.skill_tree_id WHERE k.armor_id = ?1 ORDER BY k.points DESC, t.name_fr` },
    { title: "Matériaux", sql: `SELECT r.item_id AS id, i.name_fr AS label, '×' || r.quantity AS detail
        FROM recipes r JOIN items i ON i.id = r.item_id WHERE r.entity_id = ?1 ORDER BY i.name_fr` },
  ],
  skill: [
    { title: "Arbre de talent", sql: `SELECT NULL AS id, t.name_fr AS label, s.points || ' points' AS detail
        FROM skills s JOIN skill_trees t ON t.id = s.skill_tree_id WHERE s.id = ?1` },
  ],
};

export async function loadEntity(db: Pick<GameDb, "select">, id: string): Promise<EntityView | null> {
  const kind = kindOfId(id);
  if (!kind) return null;
  const rows = await db.select(`SELECT * FROM ${ENTITY_TABLES[kind]} WHERE id = ?1`, [id]);
  const row = rows[0];
  if (!row) return null;
  const sections: LinkSection[] = [];
  for (const { title, sql } of SECTIONS[kind]) {
    const found = await db.select<{ id: string | null; label: string; detail: string | null }>(sql, [id]);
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
  db: Pick<GameDb, "select">,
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
  const rows = await db.select<{ id: string; name_fr: string }>(
    `SELECT id, name_fr FROM ${ENTITY_TABLES[kind]}${clause} ORDER BY name_fr`,
  );
  return rows
    .map((r) => ({ id: r.id, nameFr: r.name_fr }))
    .sort((a, b) => a.nameFr.localeCompare(b.nameFr, "fr"));
}
