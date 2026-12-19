import type { CraftData } from "../../domain/craftability";
import type { QueryDb } from "../gameDb";
import { loadTrades } from "./trades";

type Raw = Record<string, unknown>;

/** Rangs où le monstre ne s'affronte que par événement (absent d'une base plus ancienne : aucun). */
function eventOnlyRanks(extra: unknown): string[] {
  try {
    const ranks = (JSON.parse(String(extra)) as Raw | null)?.event_only_ranks;
    return Array.isArray(ranks) ? ranks.map(String) : [];
  } catch {
    return []; // extra illisible : monstre ordinaire
  }
}

/** Matériaux des recettes, et matériaux à donner pour ceux qui s'échangent (schéma 12). */
const materials = (withTrades: boolean) => {
  const own = `SELECT DISTINCT item_id FROM recipes
  WHERE kind = 'create' AND (entity_id LIKE '%:armor:%' OR entity_id LIKE '%:decoration:%')`;
  return withTrades ? `${own} UNION SELECT offer_item_id FROM trades` : own;
};

/** Recettes des pièces d'armure et des joyaux, quêtes qui donnent chacun de leurs matériaux, quêtes d'événement. */
export async function loadCraftData(db: QueryDb): Promise<CraftData> {
  const MATERIALS = materials((db.schemaVersion ?? 0) >= 12);
  const jewelRecipes = (db.schemaVersion ?? 0) >= 11;
  const recipes = new Map<string, string[][]>();
  const rows = await db.select<Raw>(
    `SELECT entity_id, ${jewelRecipes ? "variant" : "1"} AS variant, item_id FROM recipes
     WHERE kind = 'create' AND (entity_id LIKE '%:armor:%' OR entity_id LIKE '%:decoration:%')
     ORDER BY entity_id, variant`);
  for (const r of rows) {
    const id = String(r.entity_id);
    let variants = recipes.get(id);
    if (!variants) recipes.set(id, (variants = []));
    (variants[Number(r.variant) - 1] ??= []).push(String(r.item_id));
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
    const list = sources.get(item);
    if (list) list.push(String(r.quest_id));
    else sources.set(item, [String(r.quest_id)]);
  }
  const eventQuests = new Set((await db.select<Raw>("SELECT id FROM quests WHERE hub = 'event'")).map((r) => String(r.id)));

  // Monstres : rangs où le matériau tombe, et quêtes normales de chaque rang (expéditions et quêtes aléatoires inconnues de l'appli).
  const dropRanks = new Map<string, string[]>();
  const eventDrops = new Set<string>();
  const dropRows = await db.select<Raw>(
    `SELECT DISTINCT d.item_id, d.rank, m.extra FROM monster_drops d JOIN monsters m ON m.id = d.monster_id
     WHERE d.item_id IN (${MATERIALS})`);
  for (const r of dropRows) {
    const item = String(r.item_id);
    const rank = String(r.rank);
    if (eventOnlyRanks(r.extra).includes(rank)) {
      eventDrops.add(item);
      continue;
    }
    const ranks = dropRanks.get(item);
    if (!ranks) dropRanks.set(item, [rank]);
    else if (!ranks.includes(rank)) ranks.push(rank);
  }
  const rankQuests = new Map<string, string[]>();
  for (const r of await db.select<Raw>("SELECT rank, id FROM quests WHERE hub <> 'event'")) {
    const rank = String(r.rank);
    const quests = rankQuests.get(rank);
    if (quests) quests.push(String(r.id));
    else rankQuests.set(rank, [String(r.id)]);
  }

  const withoutRecipe = async (table: "armor" | "decorations") => (await db.select<Raw>(
    `SELECT x.id FROM ${table} x WHERE NOT EXISTS (SELECT 1 FROM recipes r WHERE r.entity_id = x.id AND r.kind = 'create')`,
  )).map((r) => String(r.id));
  const noRecipe = await withoutRecipe("armor");
  // Schéma ≤ 10 : ni `items.combinable` ni recettes de joyaux.
  const combinable = new Set<string>();
  if (jewelRecipes) {
    for (const r of await db.select<Raw>("SELECT id FROM items WHERE combinable = 1")) combinable.add(String(r.id));
    noRecipe.push(...await withoutRecipe("decorations"));
  }
  const trades: CraftData["trades"] = new Map();
  for (const t of await loadTrades(db)) {
    const entry = { offerId: t.offerId, questId: t.questId };
    const list = trades.get(t.itemId);
    if (list) list.push(entry);
    else trades.set(t.itemId, [entry]);
  }
  return { recipes, sources, eventQuests, jewelRecipes, dropRanks, eventDrops, trades, rankQuests, combinable, noRecipe };
}
