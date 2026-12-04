import { loc, locText, type QueryDb } from "../gameDb";
import type { Hub, Rank } from "../../domain/gameTerms";

type Db = QueryDb;
type Raw = Record<string, unknown>;

export type UnlockKind = "quest" | "star" | "hunter_rank" | "monster" | "other";
export type QuestCategory = "key" | "urgent" | "normal";
/** `nameFr` contient le nom dans la langue active. */
export interface ProgressionQuest { id: string; nameFr: string; hub: Hub; category: QuestCategory; rank: Rank; stars: number; notInFr: boolean }
export interface UnlockCondition { questId: string; kind: UnlockKind; value: string; labelFr: string; source: string; verified: boolean }
export interface StarRule { hub: Hub; stars: number; questId: string; source: string; verified: boolean }
export interface QuestTarget { questId: string; monsterId: string; unstable: boolean }
export interface ProgressionData { quests: ProgressionQuest[]; conditions: UnlockCondition[]; starRules: StarRule[]; targets: QuestTarget[] }

/** « mh4u:quest:42 » → 42. */
export function questNumber(id: string): number {
  return Number(id.slice(id.lastIndexOf(":") + 1));
}

/** Vrai si la base de jeu contient les tables de déblocage (schéma 6). */
export async function hasUnlockTables(db: Db): Promise<boolean> {
  const rows = await db.select<{ n: number }>(
    "SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'table' AND name IN (?1, ?2)",
    ["quest_unlocks", "star_unlocks"],
  );
  return Number(rows[0]?.n ?? 0) === 2;
}

/** Quêtes, conditions de déblocage, règles d'ouverture et cibles ; null si la base est trop ancienne. */
export async function loadProgressionData(db: Db): Promise<ProgressionData | null> {
  if (!(await hasUnlockTables(db))) return null;
  const quests = (await db.select<Raw>(`SELECT id, ${loc(db, "name")} AS name_fr, hub, category, rank, stars, not_in_fr FROM quests`))
    .map((r): ProgressionQuest => ({
      id: String(r.id), nameFr: String(r.name_fr), hub: String(r.hub) as Hub, category: String(r.category) as QuestCategory,
      rank: String(r.rank) as Rank, stars: Number(r.stars), notInFr: Number(r.not_in_fr) === 1,
    }))
    .sort((a, b) => a.hub.localeCompare(b.hub) || a.stars - b.stars || questNumber(a.id) - questNumber(b.id));
  const conditions = (await db.select<Raw>(
    `SELECT quest_id, kind, value, ${locText(db, "label_fr", "label_en")} AS label_loc, ${locText(db, "source", "source_en")} AS source_loc, verified FROM quest_unlocks ORDER BY quest_id, kind, value, label_loc`,
  )).map((r): UnlockCondition => ({
    questId: String(r.quest_id), kind: String(r.kind) as UnlockKind, value: String(r.value), labelFr: String(r.label_loc),
    source: String(r.source_loc), verified: Number(r.verified) === 1,
  }));
  const starRules = (await db.select<Raw>(
    `SELECT hub, stars, quest_id, ${locText(db, "source", "source_en")} AS source_loc, verified FROM star_unlocks ORDER BY hub, stars, quest_id`,
  )).map((r): StarRule => ({
    hub: String(r.hub) as Hub, stars: Number(r.stars), questId: String(r.quest_id), source: String(r.source_loc),
    verified: Number(r.verified) === 1,
  }));
  const targets = (await db.select<Raw>("SELECT quest_id, monster_id, unstable FROM quest_monsters"))
    .map((r): QuestTarget => ({ questId: String(r.quest_id), monsterId: String(r.monster_id), unstable: Number(r.unstable) === 1 }));
  return { quests, conditions, starRules, targets };
}
