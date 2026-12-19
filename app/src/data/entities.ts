import type { fr } from "../i18n/fr";
import type { Messages } from "../i18n";
import { loc, locText, type QueryDb } from "./gameDb";
import type { EntityKind } from "./search";

export interface LinkRow { id: string | null; label: string; detail: string | null }
/** `key` : clé du titre traduit (`t.common.entity.sections`) ; `title` : identifiant français stable (repère des tests), non affiché. */
export interface LinkSection { key: SectionKey; title: string; rows: LinkRow[] }
export type SectionKey = keyof typeof fr.common.entity.sections;
/** `nameFr` / `nameEn` : noms français et anglais ; la page affiche le nom de la langue active en premier. */
export interface EntityView { id: string; kind: EntityKind; nameFr: string; nameEn: string; fields: [string, string][]; sections: LinkSection[] }

export const ENTITY_TABLES: Record<EntityKind, string> = {
  monster: "monsters",
  item: "items",
  quest: "quests",
  weapon: "weapons",
  armor: "armor",
  skill: "skills",
  skilltree: "skill_trees",
};

/** "mh4u:monster:72" → "monster" ; type non navigable (armor, location…) → null. */
export function kindOfId(id: string): EntityKind | null {
  const type = id.split(":")[1];
  return type !== undefined && Object.prototype.hasOwnProperty.call(ENTITY_TABLES, type) ? (type as EntityKind) : null;
}

export function formatValue(value: unknown): string {
  return value === null || value === undefined || value === "" ? "—" : String(value);
}

/** Pourcentage collé au chiffre en anglais (« 12% »), avec une espace sinon (« 12 % »). */
const pct = (db: QueryDb) => (db.lang === "en" ? "%" : " %");

/** Littéral SQL entre apostrophes. */
const lit = (text: string) => `'${text.replace(/'/g, "''")}'`;

const HITZONE_COLUMNS = ["cut", "impact", "shot", "fire", "water", "thunder", "ice", "dragon"] as const;

const SECTIONS: Record<EntityKind, { key: SectionKey; title: string; sql: (db: QueryDb, t: Messages) => string }[]> = {
  monster: [
    { key: "drops", title: "Drops", sql: (db) => `SELECT d.item_id AS id, ${loc(db, "i.name")} AS label,
        d.rank || ' · ' || ${locText(db, "d.condition_fr", "d.condition_en", "d.condition")} || ' · ' || d.percentage || '${pct(db)} ×' || d.quantity AS detail
        FROM monster_drops d JOIN items i ON i.id = d.item_id WHERE d.monster_id = ?1
        ORDER BY d.rank, d.condition, d.percentage DESC` },
    { key: "quests", title: "Quêtes", sql: (db, t) => `SELECT q.id AS id, ${loc(db, "q.name")} AS label, ${lit(`${t.common.entity.detail.dropRank} `)} || COALESCE(qm.drop_rank, '—') AS detail
        FROM quest_monsters qm JOIN quests q ON q.id = qm.quest_id WHERE qm.monster_id = ?1 ORDER BY q.hub, q.stars` },
    { key: "hitzones", title: "Hitzones", sql: (db, t) => `SELECT NULL AS id, ${loc(db, "part")} || ' (' || ${locText(db, "state_fr", "state_en", "state")} || ')' AS label,
        ${HITZONE_COLUMNS.map((c, i) => `${lit(`${i ? " · " : ""}${t.common.entity.detail[c]} `)} || COALESCE(${c}, '—')`).join(" || ")} AS detail
        FROM monster_hitzones WHERE monster_id = ?1 ORDER BY id` },
  ],
  item: [
    { key: "monsters", title: "Monstres", sql: (db) => `SELECT d.monster_id AS id, ${loc(db, "m.name")} AS label,
        d.rank || ' · ' || ${locText(db, "d.condition_fr", "d.condition_en", "d.condition")} || ' · ' || d.percentage || '${pct(db)}' AS detail
        FROM monster_drops d JOIN monsters m ON m.id = d.monster_id WHERE d.item_id = ?1 ORDER BY d.percentage DESC` },
    { key: "questRewards", title: "Récompenses de quête", sql: (db, t) => `SELECT r.quest_id AS id, ${loc(db, "q.name")} AS label,
        ${lit(`${t.common.entity.detail.box} `)} || r.slot || ' · ' || r.percentage || '${pct(db)} ×' || r.quantity AS detail
        FROM quest_rewards r JOIN quests q ON q.id = r.quest_id
        WHERE r.item_id = ?1 AND (r.slot <> 'sub' OR q.sub_goal_en IS NOT NULL) ORDER BY r.percentage DESC` },
    { key: "usedIn", title: "Utilisé dans", sql: (db) => `SELECT w.id AS id, ${loc(db, "w.name")} AS label, r.kind || ' ×' || r.quantity AS detail
        FROM weapon_recipes r JOIN weapons w ON w.id = r.weapon_id WHERE r.item_id = ?1 ORDER BY ${loc(db, "w.name")}` },
    { key: "usedInArmor", title: "Utilisé dans (armures)", sql: (db) => `SELECT a.id AS id, ${loc(db, "a.name")} AS label, '×' || r.quantity AS detail
        FROM recipes r JOIN armor a ON a.id = r.entity_id WHERE r.item_id = ?1 ORDER BY ${loc(db, "a.name")}` },
  ],
  quest: [
    { key: "monsters", title: "Monstres", sql: (db, t) => `SELECT m.id AS id, ${loc(db, "m.name")} AS label, ${lit(`${t.common.entity.detail.dropRank} `)} || COALESCE(qm.drop_rank, '—')
        || CASE WHEN qm.unstable = 1 THEN ${lit(` · ${t.common.entity.detail.intruder}`)} ELSE '' END AS detail
        FROM quest_monsters qm JOIN monsters m ON m.id = qm.monster_id WHERE qm.quest_id = ?1` },
    { key: "rewards", title: "Récompenses", sql: (db, t) => `SELECT r.item_id AS id, ${loc(db, "i.name")} AS label,
        ${lit(`${t.common.entity.detail.box} `)} || r.slot || ' · ' || r.percentage || '${pct(db)} ×' || r.quantity AS detail
        FROM quest_rewards r JOIN items i ON i.id = r.item_id JOIN quests q ON q.id = r.quest_id
        WHERE r.quest_id = ?1 AND (r.slot <> 'sub' OR q.sub_goal_en IS NOT NULL) ORDER BY r.slot, r.percentage DESC` },
  ],
  weapon: [
    { key: "parentWeapon", title: "Arme parente", sql: (db) => `SELECT p.id AS id, ${loc(db, "p.name")} AS label, NULL AS detail
        FROM weapons w JOIN weapons p ON p.id = w.parent_id WHERE w.id = ?1` },
    { key: "upgrades", title: "Améliorations", sql: (db) => `SELECT id, ${loc(db, "name")} AS label, NULL AS detail FROM weapons WHERE parent_id = ?1 ORDER BY ${loc(db, "name")}` },
    { key: "materials", title: "Matériaux", sql: (db) => `SELECT r.item_id AS id, ${loc(db, "i.name")} AS label, r.kind || ' ×' || r.quantity AS detail
        FROM weapon_recipes r JOIN items i ON i.id = r.item_id WHERE r.weapon_id = ?1 ORDER BY r.kind, ${loc(db, "i.name")}` },
  ],
  armor: [
    { key: "set", title: "Set", sql: (db) => `SELECT NULL AS id, ${loc(db, "s.name")} AS label, s.rank AS detail FROM armor a JOIN armor_sets s ON s.id = a.set_id WHERE a.id = ?1` },
    { key: "skills", title: "Talents", sql: (db) => `SELECT t.id AS id, ${loc(db, "t.name")} AS label, CASE WHEN k.points > 0 THEN '+' ELSE '' END || k.points AS detail
        FROM armor_skills k JOIN skill_trees t ON t.id = k.skill_tree_id WHERE k.armor_id = ?1 ORDER BY k.points DESC, ${loc(db, "t.name")}` },
    { key: "materials", title: "Matériaux", sql: (db) => `SELECT r.item_id AS id, ${loc(db, "i.name")} AS label, '×' || r.quantity AS detail
        FROM recipes r JOIN items i ON i.id = r.item_id WHERE r.entity_id = ?1 ORDER BY ${loc(db, "i.name")}` },
  ],
  skill: [
    { key: "skillTree", title: "Arbre de talent", sql: (db, t) => `SELECT t.id AS id, ${loc(db, "t.name")} AS label, s.points || ${lit(` ${t.common.entity.detail.points}`)} AS detail
        FROM skills s JOIN skill_trees t ON t.id = s.skill_tree_id WHERE s.id = ?1` },
  ],
  skilltree: [
    { key: "treeSkills", title: "Talents activés", sql: (db, t) => `SELECT id, ${loc(db, "name")} AS label,
        CASE WHEN points > 0 THEN '+' ELSE '' END || points || ${lit(` ${t.common.entity.detail.points}`)} AS detail
        FROM skills WHERE skill_tree_id = ?1 ORDER BY points DESC` },
    { key: "armorPieces", title: "Pièces d'armure", sql: (db, t) => `SELECT a.id AS id, ${loc(db, "a.name")} AS label,
        CASE WHEN k.points > 0 THEN '+' ELSE '' END || k.points
        || CASE WHEN a.jp_only = 1 THEN ${lit(` · ${t.common.entity.detail.jpOnly}`)} ELSE '' END AS detail
        FROM armor_skills k JOIN armor a ON a.id = k.armor_id WHERE k.skill_tree_id = ?1
        ORDER BY k.points DESC, a.jp_only, ${loc(db, "a.name")}` },
    { key: "decorations", title: "Joyaux", sql: (db, t) => `SELECT 'mh4u:item:' || substr(d.id, length('mh4u:decoration:') + 1) AS id,
        ${loc(db, "d.name")} AS label,
        CASE WHEN k.points > 0 THEN '+' ELSE '' END || k.points
        || CASE WHEN d.jp_only = 1 THEN ${lit(` · ${t.common.entity.detail.jpOnly}`)} ELSE '' END AS detail
        FROM decoration_skills k JOIN decorations d ON d.id = k.decoration_id WHERE k.skill_tree_id = ?1
        ORDER BY k.points DESC, d.jp_only, ${loc(db, "d.name")}` },
  ],
};

/** `t` : langue des mentions ajoutées aux lignes (« rang de drop », « boîte »…). */
export async function loadEntity(db: QueryDb, id: string, t: Messages): Promise<EntityView | null> {
  const kind = kindOfId(id);
  if (!kind) return null;
  const rows = await db.select(`SELECT * FROM ${ENTITY_TABLES[kind]} WHERE id = ?1`, [id]);
  const row = rows[0];
  if (!row) return null;
  const sections: LinkSection[] = [];
  for (const { key, title, sql } of SECTIONS[kind]) {
    const found = await db.select<{ id: string | null; label: string; detail: string | null }>(sql(db, t), [id]);
    sections.push({ key, title, rows: found.map((r) => ({ id: r.id, label: r.label, detail: r.detail })) });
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
  // Talents : « Maîtrise (Châtiment) », pour retrouver un talent par le nom de son arbre (celui des armures).
  const rows = await db.select<{ id: string; name_fr: string }>(kind === "skill"
    ? `SELECT s.id AS id, ${loc(db, "s.name")} || ' (' || ${loc(db, "t.name")} || ')' AS name_fr
        FROM skills s JOIN skill_trees t ON t.id = s.skill_tree_id`
    : `SELECT id, ${name} AS name_fr FROM ${ENTITY_TABLES[kind]}${clause} ORDER BY ${name}`,
  );
  const lang = db.lang ?? "fr";
  return rows
    .map((r) => ({ id: r.id, nameFr: r.name_fr }))
    .sort((a, b) => a.nameFr.localeCompare(b.nameFr, lang));
}
