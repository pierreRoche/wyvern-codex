// app/src/data/queries/materialSources.ts
import type { Box, ChanceMonster, ChanceSource } from "../../domain/dropChance";
import { extraRandom } from "../../domain/randomQuests";
import { guildLevel, sourceKindOf, type Hub, type Rank } from "../../domain/gameTerms";
import { loc, locText, type QueryDb } from "../gameDb";

export interface MaterialMonster extends ChanceMonster { large: boolean; dropRank: Rank | null }
export interface MaterialQuest {
  id: string; name: string; hub: Hub; rank: Rank; stars: number; location: string | null;
  notInFr: boolean; hasSubGoal: boolean; monsters: MaterialMonster[]; sources: ChanceSource[];
  /** Quête de capture : l'objectif principal commence par « Capture » (tuer la cible fait échouer la quête). */
  captureOnly: boolean;
  /** Nombre de cibles annoncé par l'objectif (« Hunt 2 Zamtrios » → 2) ; 1 sinon. La base ne liste le monstre qu'une fois. */
  goalCount: number;
  /** Niveau de progression sur l'échelle de la Guilde (la Caravane est convertie), utilisé par le filtre d'étoiles. */
  level: number;
  /** Apparition aléatoire selon la règle par défaut de la base (le joueur peut corriger). */
  randomDefault: boolean;
}
export interface ItemHeader {
  id: string; nameFr: string; nameEn: string; rarity: number | null; buy: number | null; sell: number | null;
  description: string | null; jpOnly: boolean;
}
export interface MaterialSources { item: ItemHeader; quests: MaterialQuest[] }

type Db = QueryDb;
type Raw = Record<string, unknown>;

const num = (v: unknown): number | null => (v === null || v === undefined || v === "" ? null : Number(v));
const str = (v: unknown, fallback = ""): string => (v === null || v === undefined || v === "" ? fallback : String(v));

// Quêtes qui peuvent donner l'objet ?1 : drop d'un monstre de la quête à son drop_rank,
// récompense, ou point de récolte du lieu de la quête à son rang.
const QS = `WITH qs AS (
  SELECT q.id FROM quests q WHERE
    EXISTS (SELECT 1 FROM quest_monsters qm JOIN monster_drops d
              ON d.monster_id = qm.monster_id AND d.rank = qm.drop_rank
            WHERE qm.quest_id = q.id AND d.item_id = ?1)
    OR EXISTS (SELECT 1 FROM quest_rewards r WHERE r.quest_id = q.id AND r.item_id = ?1)
    OR EXISTS (SELECT 1 FROM gathering_points g
               WHERE g.location_id = q.location_id AND g.rank = q.rank AND g.item_id = ?1
                 AND (g.percentage IS NULL OR g.percentage > 0)))`;

// % additionné (NULL si une ligne a un % inconnu) et quantité moyenne pondérée par le %.
const PCT = (t: string) => `CASE WHEN COUNT(${t}.percentage) < COUNT(*) THEN NULL ELSE SUM(${t}.percentage) END AS pct,
  CAST(SUM(COALESCE(${t}.percentage, 0) * ${t}.quantity) AS REAL) / NULLIF(SUM(COALESCE(${t}.percentage, 0)), 0) AS qty,
  MAX(${t}.quantity) AS max_qty, SUM(${t}.quantity) AS total_qty`;

function quantityOf(r: Raw): number {
  return num(r.qty) ?? num(r.max_qty) ?? 1;
}

export async function loadMaterialSources(db: Db, itemId: string): Promise<MaterialSources | null> {
  const items = await db.select<Raw>(
    `SELECT id, name_fr, name_en, rarity, buy, sell, ${loc(db, "description")} AS description, jp_only
     FROM items WHERE id = ?1`,
    [itemId],
  );
  const it = items[0];
  if (!it) return null;
  const item: ItemHeader = {
    id: str(it.id), nameFr: str(it.name_fr, str(it.name_en)), nameEn: str(it.name_en), rarity: num(it.rarity),
    buy: num(it.buy), sell: num(it.sell), description: it.description ? String(it.description) : null,
    jpOnly: Number(it.jp_only) === 1,
  };

  const questRows = await db.select<Raw>(
    `${QS} SELECT q.id, ${loc(db, "q.name")} AS name_fr, q.name_en, q.hub, q.rank, q.stars, q.not_in_fr, q.sub_goal_en, q.goal_en, q.extra, ${loc(db, "l.name")} AS location
     FROM quests q JOIN qs ON qs.id = q.id LEFT JOIN locations l ON l.id = q.location_id`,
    [itemId],
  );
  // Niveau G★ qui débloque une quête (« Guilde G★2 ouverte » → 9) ; table absente des anciennes bases.
  const gUnlock = new Map<string, number>();
  try {
    for (const r of await db.select<Raw>(
      "SELECT quest_id, MAX(CAST(substr(value, 7) AS INTEGER)) AS level FROM quest_unlocks WHERE kind = 'star' AND value LIKE 'guild:%' GROUP BY quest_id",
    )) gUnlock.set(str(r.quest_id), Number(r.level));
  } catch {
    // base sans quest_unlocks : niveau G★1 par défaut
  }
  const quests = new Map<string, MaterialQuest>();
  for (const r of questRows) {
    quests.set(str(r.id), {
      id: str(r.id), name: str(r.name_fr, str(r.name_en)), hub: str(r.hub) as Hub, rank: str(r.rank) as Rank,
      stars: Number(r.stars), location: r.location ? String(r.location) : null, notInFr: Number(r.not_in_fr) === 1,
      hasSubGoal: r.sub_goal_en !== null && r.sub_goal_en !== undefined, monsters: [], sources: [],
      captureOnly: /^capture\s/i.test(str(r.goal_en)),
      goalCount: Number(/^(?:hunt|capture)\s+(\d+)\s/i.exec(str(r.goal_en))?.[1] ?? 1),
      level: guildLevel(str(r.hub), Number(r.stars), str(r.rank) as Rank, gUnlock.get(str(r.id)) ?? null),
      randomDefault: extraRandom(r.extra),
    });
  }

  const monsterRows = await db.select<Raw>(
    `${QS} SELECT qm.quest_id, m.id, ${loc(db, "m.name")} AS name_fr, m.size, m.body_carves, qm.unstable, qm.drop_rank, qm.quantity,
       EXISTS (SELECT 1 FROM monster_drops c WHERE c.monster_id = m.id AND c.rank = qm.drop_rank
               AND c.condition_kind = 'capture') AS capturable
     FROM quest_monsters qm JOIN qs ON qs.id = qm.quest_id JOIN monsters m ON m.id = qm.monster_id
     ORDER BY qm.quest_id, qm.unstable, ${loc(db, "m.name")}`,
    [itemId],
  );
  for (const r of monsterRows) {
    const large = r.size === "large";
    quests.get(str(r.quest_id))?.monsters.push({
      id: str(r.id), name: str(r.name_fr), capturable: Number(r.capturable) === 1,
      bodyCarves: num(r.body_carves) ?? (large ? null : 1), unstable: Number(r.unstable) === 1,
      large, dropRank: r.drop_rank ? (String(r.drop_rank) as Rank) : null, count: Math.max(1, num(r.quantity) ?? 1),
    });
  }
  // La base ne liste qu'une fois le monstre de « Chasser 2 Zamtrios » : l'objectif donne le nombre d'exemplaires.
  for (const q of quests.values()) {
    const targets = q.monsters.filter((m) => m.large && !m.unstable);
    if (targets.length === 1) targets[0].count = Math.max(targets[0].count ?? 1, q.goalCount);
  }

  const dropRows = await db.select<Raw>(
    `${QS} SELECT qm.quest_id, d.monster_id, d.condition, ${locText(db, "d.condition_fr", "d.condition_en")} AS condition_loc, d.condition_kind, ${PCT("d")}
     FROM quest_monsters qm JOIN qs ON qs.id = qm.quest_id
     JOIN monster_drops d ON d.monster_id = qm.monster_id AND d.rank = qm.drop_rank
     WHERE d.item_id = ?1
     GROUP BY qm.quest_id, d.monster_id, d.condition`,
    [itemId],
  );
  for (const r of dropRows) {
    quests.get(str(r.quest_id))?.sources.push({
      kind: sourceKindOf(str(r.condition), str(r.condition_kind)), label: str(r.condition_loc, str(r.condition)),
      monsterId: str(r.monster_id), pct: num(r.pct), quantity: quantityOf(r), guaranteed: false, box: null,
    });
  }

  const rewardRows = await db.select<Raw>(
    `${QS} SELECT r.quest_id, r.slot, (r.percentage = 100) AS guaranteed, ${PCT("r")}
     FROM quest_rewards r JOIN qs ON qs.id = r.quest_id
     WHERE r.item_id = ?1
     GROUP BY r.quest_id, r.slot, (r.percentage = 100)`,
    [itemId],
  );
  for (const r of rewardRows) {
    const box = str(r.slot) as Box;
    const guaranteed = Number(r.guaranteed) === 1;
    quests.get(str(r.quest_id))?.sources.push({
      kind: "reward", label: box === "sub" ? "Boîte secondaire" : `Boîte ${box}`, monsterId: null,
      pct: guaranteed ? 100 : num(r.pct), quantity: guaranteed ? Number(r.total_qty) : quantityOf(r), guaranteed, box,
    });
  }

  const gatherRows = await db.select<Raw>(
    `${QS} SELECT q.id AS quest_id, g.id, ${loc(db, "g.area")} AS area_fr, g.area_en, g.kind, ${locText(db, "g.kind_fr", "g.kind_en")} AS kind_loc, g.percentage AS pct, g.quantity AS max_qty
     FROM quests q JOIN qs ON qs.id = q.id
     JOIN gathering_points g ON g.location_id = q.location_id AND g.rank = q.rank
     WHERE g.item_id = ?1 AND (g.percentage IS NULL OR g.percentage > 0)
     ORDER BY q.id, g.area_en, g.kind, g.id`,
    [itemId],
  );
  // Une ligne = un point de récolte avec son propre tirage : jamais de % additionnés entre lignes.
  const labelCount = new Map<string, number>();
  const labelOf = (r: Raw): string => `${str(r.area_fr, str(r.area_en))} · ${str(r.kind_loc, str(r.kind))}`;
  for (const r of gatherRows) {
    const key = `${str(r.quest_id)}|${labelOf(r)}`;
    labelCount.set(key, (labelCount.get(key) ?? 0) + 1);
  }
  const labelSeen = new Map<string, number>();
  for (const r of gatherRows) {
    const key = `${str(r.quest_id)}|${labelOf(r)}`;
    const n = (labelSeen.get(key) ?? 0) + 1;
    labelSeen.set(key, n);
    quests.get(str(r.quest_id))?.sources.push({
      kind: "gathering", label: labelOf(r), ...((labelCount.get(key) ?? 1) > 1 ? { spot: n } : {}),
      monsterId: null, pct: num(r.pct), quantity: quantityOf(r), guaranteed: false, box: null,
    });
  }

  return { item, quests: [...quests.values()] };
}
