import type { CraftData } from "../../domain/craftability";
import type { QueryDb } from "../gameDb";

type Raw = Record<string, unknown>;

const MATERIALS = `SELECT DISTINCT item_id FROM recipes
  WHERE kind = 'create' AND (entity_id LIKE 'mh4u:armor:%' OR entity_id LIKE 'mh4u:decoration:%')`;

/** Recettes des pièces d'armure et des joyaux, quêtes qui donnent chacun de leurs matériaux, quêtes d'événement. */
export async function loadCraftData(db: QueryDb): Promise<CraftData> {
  const jewelRecipes = (db.schemaVersion ?? 0) >= 11;
  const recipes = new Map<string, string[][]>();
  const rows = await db.select<Raw>(
    `SELECT entity_id, ${jewelRecipes ? "variant" : "1"} AS variant, item_id FROM recipes
     WHERE kind = 'create' AND (entity_id LIKE 'mh4u:armor:%' OR entity_id LIKE 'mh4u:decoration:%')
     ORDER BY entity_id, variant`);
  for (const r of rows) {
    const id = String(r.entity_id);
    const variants = recipes.get(id) ?? [];
    const v = Number(r.variant) - 1;
    (variants[v] ??= []).push(String(r.item_id));
    recipes.set(id, variants);
  }
  for (const [id, v] of recipes) recipes.set(id, v.filter((x) => x !== undefined));

  // Mêmes trois cas que `QS` dans materialSources.ts (drop au rang de drop, récompense, récolte du lieu au rang de la quête).
  const sources = new Map<string, string[]>();
  const srcRows = await db.select<Raw>(
    `WITH m AS (${MATERIALS})
     SELECT d.item_id AS item_id, qm.quest_id AS quest_id FROM quest_monsters qm
       JOIN monster_drops d ON d.monster_id = qm.monster_id AND d.rank = qm.drop_rank
       WHERE d.item_id IN (SELECT item_id FROM m)
     UNION
     SELECT r.item_id, r.quest_id FROM quest_rewards r WHERE r.item_id IN (SELECT item_id FROM m)
     UNION
     SELECT g.item_id, q.id FROM gathering_points g JOIN quests q ON q.location_id = g.location_id AND q.rank = g.rank
       WHERE g.item_id IN (SELECT item_id FROM m) AND (g.percentage IS NULL OR g.percentage > 0)`);
  for (const r of srcRows) {
    const item = String(r.item_id);
    const list = sources.get(item) ?? [];
    list.push(String(r.quest_id));
    sources.set(item, list);
  }
  const eventQuests = new Set((await db.select<Raw>("SELECT id FROM quests WHERE hub = 'event'")).map((r) => String(r.id)));
  return { recipes, sources, eventQuests, jewelRecipes };
}
