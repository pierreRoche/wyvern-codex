import { loc, type QueryDb } from "../gameDb";

/** Échange du Camelot wyvérien, à 1 contre 1 : `offerId` donné, `itemId` reçu, une fois `questId` terminée. */
export interface Trade { itemId: string; itemName: string; offerId: string; offerName: string; questId: string; questName: string }

type Raw = Record<string, unknown>;
const idNumber = (id: string): number => Number(id.slice(id.lastIndexOf(":") + 1));

/** Tous les échanges, par numéro d'objet donné ; aucun avant le schéma 12 (table absente). */
export async function loadTrades(db: QueryDb): Promise<Trade[]> {
  if ((db.schemaVersion ?? 0) < 12) return [];
  const rows = await db.select<Raw>(
    `SELECT t.item_id, ${loc(db, "i.name")} AS item_name, t.offer_item_id, ${loc(db, "o.name")} AS offer_name,
       t.unlock_quest_id, ${loc(db, "q.name")} AS quest_name
     FROM trades t JOIN items i ON i.id = t.item_id JOIN items o ON o.id = t.offer_item_id JOIN quests q ON q.id = t.unlock_quest_id`);
  return rows
    .map((r) => ({
      itemId: String(r.item_id), itemName: String(r.item_name), offerId: String(r.offer_item_id),
      offerName: String(r.offer_name), questId: String(r.unlock_quest_id), questName: String(r.quest_name),
    }))
    .sort((a, b) => idNumber(a.offerId) - idNumber(b.offerId) || idNumber(a.itemId) - idNumber(b.itemId));
}
