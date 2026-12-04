import { loc, locText, type QueryDb } from "../gameDb";

type Db = QueryDb;
type Raw = Record<string, unknown>;

export type LabelKind = "category" | "cooking" | "bonus";
export type SkillSlots = [string | null, string | null, string | null];
/** `nameFr` / `descriptionFr` : colonnes françaises brutes ; la langue d'affichage est choisie par le domaine (`skillName`). */
export interface FelyneSkill { id: string; nameFr: string; nameFrUnverified: boolean; nameEn: string; descriptionFr: string | null; descriptionEn: string | null }
/** `unlockQuestNameFr` contient le nom de la quête dans la langue active (`loc`). */
export interface FoodIngredient {
  id: string; category: string; nameFr: string; nameFrUnverified: boolean; nameEn: string; level: number; unlockQuestId: string | null; unlockQuestNameFr: string | null;
}
export interface FoodCombo { id: string; number: number; category1: string; category2: string; cooking: string; bonus: string; skills: SkillSlots }
export interface FoodRule { key: string; value: unknown; source: string; verified: boolean }
export interface FoodLabel { kind: LabelKind; nameEn: string; nameFr: string; nameFrUnverified: boolean }
export interface CanteenData { skills: FelyneSkill[]; ingredients: FoodIngredient[]; combos: FoodCombo[]; rules: FoodRule[]; labels: FoodLabel[] }

export const CANTEEN_TABLES: readonly string[] = ["felyne_skills", "food_ingredients", "food_combos", "food_rules", "food_labels"];

/** « mh4u:food_combo:42 » → 42 (ordre GHS). */
export function entityNumber(id: string): number {
  return Number(id.slice(id.lastIndexOf(":") + 1));
}

const text = (v: unknown): string | null => (v === null || v === undefined ? null : String(v));
/** Sous-requête : le nom français est un repli anglais ou non vérifié (ligne « fallback_en » ou « unverified » dans sources). */
const fallbackFlag = (table: string, rowId: string) =>
  `EXISTS (SELECT 1 FROM sources s WHERE s.table_name = '${table}' AND s.row_id = ${rowId} AND s.source IN ('fallback_en', 'unverified') AND s.ref = 'name_fr') AS fr_fallback`;

const byNumber = (a: { id: string }, b: { id: string }) => entityNumber(a.id) - entityNumber(b.id);

function parseJson(raw: unknown): unknown {
  try {
    return JSON.parse(String(raw));
  } catch {
    return null;
  }
}

/** Vrai si la base de jeu contient les tables de la cantine (schéma 7). */
export async function hasCanteenTables(db: Db): Promise<boolean> {
  const rows = await db.select<{ n: number }>(
    "SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'table' AND name IN (?1, ?2, ?3, ?4, ?5)",
    [...CANTEEN_TABLES],
  );
  return Number(rows[0]?.n ?? 0) === CANTEEN_TABLES.length;
}

/** Talents, ingrédients, combinaisons, règles et libellés de la cantine ; null si la base est trop ancienne. */
export async function loadCanteenData(db: Db): Promise<CanteenData | null> {
  if (!(await hasCanteenTables(db))) return null;
  const skills = (await db.select<Raw>("SELECT id, name_fr, name_en, description_fr, description_en, " + fallbackFlag("felyne_skills", "felyne_skills.id") + " FROM felyne_skills"))
    .map((r): FelyneSkill => ({
      id: String(r.id), nameFr: String(r.name_fr), nameFrUnverified: Number(r.fr_fallback) === 1, nameEn: String(r.name_en),
      descriptionFr: text(r.description_fr), descriptionEn: text(r.description_en),
    }))
    .sort(byNumber);
  const ingredients = (await db.select<Raw>(
    `SELECT i.id, i.category, i.name_fr, i.name_en, i.level, i.unlock_quest_id, ${loc(db, "q.name")} AS quest_name_fr, `
    + fallbackFlag("food_ingredients", "i.id") + " "
    + "FROM food_ingredients i LEFT JOIN quests q ON q.id = i.unlock_quest_id",
  ))
    .map((r): FoodIngredient => ({
      id: String(r.id), category: String(r.category), nameFr: String(r.name_fr), nameFrUnverified: Number(r.fr_fallback) === 1, nameEn: String(r.name_en),
      level: Number(r.level), unlockQuestId: text(r.unlock_quest_id), unlockQuestNameFr: text(r.quest_name_fr),
    }))
    .sort(byNumber);
  const combos = (await db.select<Raw>(
    "SELECT id, category1, category2, cooking, bonus, skill1_id, skill2_id, skill3_id FROM food_combos",
  ))
    .map((r): FoodCombo => ({
      id: String(r.id), number: entityNumber(String(r.id)), category1: String(r.category1), category2: String(r.category2),
      cooking: String(r.cooking), bonus: String(r.bonus), skills: [text(r.skill1_id), text(r.skill2_id), text(r.skill3_id)],
    }))
    .sort((a, b) => a.number - b.number);
  const rules = (await db.select<Raw>(`SELECT key, value, ${locText(db, "source", "source_en")} AS source, verified FROM food_rules ORDER BY key`))
    .map((r): FoodRule => ({ key: String(r.key), value: parseJson(r.value), source: String(r.source), verified: Number(r.verified) === 1 }));
  const labels = (await db.select<Raw>("SELECT kind, name_en, name_fr, " + fallbackFlag("food_labels", "(food_labels.kind || ':' || food_labels.name_en)") + " FROM food_labels ORDER BY kind, name_en"))
    .map((r): FoodLabel => ({ kind: String(r.kind) as LabelKind, nameEn: String(r.name_en), nameFr: String(r.name_fr), nameFrUnverified: Number(r.fr_fallback) === 1 }));
  return { skills, ingredients, combos, rules, labels };
}
