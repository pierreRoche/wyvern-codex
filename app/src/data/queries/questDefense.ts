// app/src/data/queries/questDefense.ts — quêtes d'un monstre et leur défense (schéma 9 : quest_monster_mods).
import type { QuestDefense } from "../../domain/damageTypes";
import { loc, locText, type QueryDb } from "../gameDb";

type Db = QueryDb;
type Raw = Record<string, unknown>;

/** Vrai si la base a la table de défense de quête (schéma 9). */
export async function hasQuestMods(db: Db): Promise<boolean> {
  const rows = await db.select<{ n: number }>("SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'table' AND name = ?1", ["quest_monster_mods"]);
  return Number(rows[0]?.n ?? 0) === 1;
}

const nullableNumber = (v: unknown): number | null => (v === null || v === undefined ? null : Number(v));

/**
 * Quêtes où apparaît le monstre (Guilde, Caravane, Événement ; puis étoiles), avec leurs multiplicateurs ;
 * quêtes absentes de la version française masquées sauf `showHidden`. Base de schéma 8 ou plus ancienne : défense inconnue partout.
 */
export async function loadQuestDefenses(db: Db, monsterId: string, showHidden: boolean): Promise<QuestDefense[]> {
  const mods = await hasQuestMods(db);
  const columns = mods ? `m.defense, m.hp, m.attack, m.estimate, ${locText(db, "m.source", "m.source_en")} AS source` : "NULL AS defense, NULL AS hp, NULL AS attack, 0 AS estimate, NULL AS source";
  const join = mods ? "LEFT JOIN quest_monster_mods m ON m.quest_id = qm.quest_id AND m.monster_id = qm.monster_id " : "";
  const rows = await db.select<Raw>(
    `SELECT q.id, ${loc(db, "q.name")} AS name_fr, q.hub, q.stars, q.rank, qm.unstable, ${columns} `
    + `FROM quest_monsters qm JOIN quests q ON q.id = qm.quest_id ${join}`
    + "WHERE qm.monster_id = ?1 AND (?2 = 1 OR q.not_in_fr = 0) "
    + "ORDER BY CASE q.hub WHEN 'guild' THEN 0 WHEN 'caravan' THEN 1 ELSE 2 END, q.stars, q.rowid",
    [monsterId, showHidden ? 1 : 0]);
  return rows.map((r) => ({
    questId: String(r.id), nameFr: String(r.name_fr), hub: String(r.hub), stars: Number(r.stars), rank: String(r.rank),
    unstable: Number(r.unstable) === 1, defense: nullableNumber(r.defense), hp: nullableNumber(r.hp), attack: nullableNumber(r.attack),
    estimate: Number(r.estimate) === 1, source: r.source === null || r.source === undefined ? null : String(r.source),
  }));
}
