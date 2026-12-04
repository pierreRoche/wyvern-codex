// app/src/data/queries/monster.ts
import type { SourceKind } from "../../domain/dropChance";
import { conditionOrder, partName, RANK_ORDER, sourceKindOf, type Rank } from "../../domain/gameTerms";
import { loc, locText, type QueryDb } from "../gameDb";

export type WeaknessKey =
  | "fire" | "water" | "thunder" | "ice" | "dragon" | "poison" | "paralysis" | "sleep"
  | "pitfall_trap" | "shock_trap" | "flash_bomb" | "sonic_bomb" | "dung_bomb" | "meat";
export type HitzoneKey = "cut" | "impact" | "shot" | "fire" | "water" | "thunder" | "ice" | "dragon" | "ko";
export type DamageType = "cut" | "impact" | "shot";

export interface WeaknessRow { state: string; stateFr: string; values: Record<WeaknessKey, number | null> }
export interface HitzoneRow { part: string; state: string; stateFr: string; values: Record<HitzoneKey, number | null> }
/**
 * Une ligne de butin : un objet dans un rang et une condition, avec la somme des % des lignes source.
 * quantity = quantité maximale, minQuantity = quantité minimale (égales quand la quantité ne varie pas).
 */
export interface DropLine { itemId: string; itemName: string; pct: number | null; quantity: number; minQuantity: number }
export interface DropGroup { condition: string; conditionFr: string; kind: SourceKind; lines: DropLine[] }
export interface RankDrops { rank: Rank; groups: DropGroup[] }
export interface StatusRow {
  status: string; statusFr: string;
  initial: number | null; increase: number | null; max: number | null; duration: number | null; damage: number | null;
}
export interface MonsterPageData {
  id: string; nameFr: string; nameEn: string; bodyCarves: number | null; large: boolean;
  weaknesses: WeaknessRow[]; hitzones: HitzoneRow[]; drops: RankDrops[]; statuses: StatusRow[];
  breakableParts: string[]; tailCuttable: boolean; capturable: boolean;
}

export const WEAKNESS_KEYS: WeaknessKey[] = [
  "fire", "water", "thunder", "ice", "dragon", "poison", "paralysis", "sleep",
  "pitfall_trap", "shock_trap", "flash_bomb", "sonic_bomb", "dung_bomb", "meat",
];
export const HITZONE_KEYS: HitzoneKey[] = ["cut", "impact", "shot", "fire", "water", "thunder", "ice", "dragon", "ko"];
const DAMAGE_TYPES: DamageType[] = ["cut", "impact", "shot"];

type Db = QueryDb;
type Raw = Record<string, unknown>;

const num = (v: unknown): number | null => (v === null || v === undefined ? null : Number(v));
const str = (v: unknown, fallback = ""): string => (v === null || v === undefined || v === "" ? fallback : String(v));

function pick<K extends string>(row: Raw, keys: K[]): Record<K, number | null> {
  return Object.fromEntries(keys.map((k) => [k, num(row[k])])) as Record<K, number | null>;
}

export async function loadMonsterPage(db: Db, id: string): Promise<MonsterPageData | null> {
  const rows = await db.select<Raw>("SELECT id, name_fr, name_en, size, body_carves FROM monsters WHERE id = ?1", [id]);
  const m = rows[0];
  if (!m) return null;

  const weaknesses = (await db.select<Raw>(
    `SELECT *, ${locText(db, "state_fr", "state_en", "state")} AS state_loc FROM monster_weakness WHERE monster_id = ?1 ORDER BY CASE state WHEN 'normal' THEN 0 ELSE 1 END, rowid`,
    [id],
  )).map((r) => ({ state: str(r.state), stateFr: str(r.state_loc, str(r.state)), values: pick(r, WEAKNESS_KEYS) }));

  const hitzones = (await db.select<Raw>(
    `SELECT *, ${loc(db, "part")} AS part_loc, ${locText(db, "state_fr", "state_en", "state")} AS state_loc FROM monster_hitzones WHERE monster_id = ?1 ORDER BY CASE state WHEN 'normal' THEN 0 ELSE 1 END, rowid`,
    [id],
  )).map((r) => ({
    part: str(r.part_loc), state: str(r.state), stateFr: str(r.state_loc, str(r.state)),
    values: pick(r, HITZONE_KEYS),
  }));

  const dropRows = await db.select<Raw>(
    `SELECT d.rank, d.condition, ${locText(db, "d.condition_fr", "d.condition_en")} AS condition_loc, d.condition_kind, d.item_id, ${loc(db, "i.name")} AS item_name,
            CASE WHEN COUNT(d.percentage) < COUNT(*) THEN NULL ELSE SUM(d.percentage) END AS pct,
            MAX(d.quantity) AS quantity, MIN(d.quantity) AS min_quantity
     FROM monster_drops d JOIN items i ON i.id = d.item_id
     WHERE d.monster_id = ?1
     GROUP BY d.rank, d.condition, d.item_id`,
    [id],
  );
  const drops: RankDrops[] = [];
  for (const rank of RANK_ORDER) {
    const inRank = dropRows.filter((r) => r.rank === rank);
    if (inRank.length === 0) continue;
    const groups = new Map<string, DropGroup>();
    for (const r of inRank) {
      const condition = str(r.condition);
      let g = groups.get(condition);
      if (!g) {
        g = { condition, conditionFr: str(r.condition_loc, condition), kind: sourceKindOf(condition, str(r.condition_kind)), lines: [] };
        groups.set(condition, g);
      }
      g.lines.push({
        itemId: str(r.item_id), itemName: str(r.item_name), pct: num(r.pct),
        quantity: Number(r.quantity), minQuantity: Number(r.min_quantity),
      });
    }
    const sorted = [...groups.values()].sort(
      (a, b) => conditionOrder(a.kind) - conditionOrder(b.kind) || a.conditionFr.localeCompare(b.conditionFr, db.lang ?? "fr"),
    );
    for (const g of sorted) g.lines.sort((a, b) => (b.pct ?? -1) - (a.pct ?? -1) || a.itemName.localeCompare(b.itemName, db.lang ?? "fr"));
    drops.push({ rank, groups: sorted });
  }

  const statuses = (await db.select<Raw>(
    `SELECT status, ${locText(db, "status_fr", "status_en", "status")} AS status_loc, initial, increase, max, duration, damage FROM monster_status WHERE monster_id = ?1 ORDER BY rowid`,
    [id],
  )).map((r) => ({
    status: str(r.status), statusFr: str(r.status_loc, str(r.status)),
    initial: num(r.initial), increase: num(r.increase), max: num(r.max), duration: num(r.duration), damage: num(r.damage),
  }));

  const breakableParts = [...new Set(dropRows
    .filter((r) => r.condition_kind === "break")
    .map((r) => partName(str(r.condition_loc, str(r.condition)), db.lang ?? "fr")))]
    .sort((a, b) => a.localeCompare(b, db.lang ?? "fr"));

  return {
    id: str(m.id), nameFr: str(m.name_fr), nameEn: str(m.name_en), bodyCarves: num(m.body_carves), large: m.size === "large",
    weaknesses, hitzones, drops, statuses, breakableParts,
    tailCuttable: dropRows.some((r) => r.condition === "tail_carve"),
    capturable: dropRows.some((r) => r.condition_kind === "capture"),
  };
}

export function bestDamageTypes(row: HitzoneRow): DamageType[] {
  const known = DAMAGE_TYPES.filter((t) => row.values[t] !== null);
  if (known.length === 0) return [];
  const best = Math.max(...known.map((t) => row.values[t] as number));
  return known.filter((t) => row.values[t] === best);
}

/**
 * Valeur la plus haute de chaque colonne (partie à viser), surlignée dans le tableau. Null si la colonne est vide, ou si
 * toutes les parties ont la même valeur (aucune partie à préférer : rien à surligner).
 */
export function columnMaxima(rows: HitzoneRow[]): Record<HitzoneKey, number | null> {
  const out = {} as Record<HitzoneKey, number | null>;
  for (const k of HITZONE_KEYS) {
    const all = rows.map((r) => r.values[k]);
    const values = all.filter((v): v is number => v !== null);
    const uniform = rows.length > 1 && values.length === all.length && values.every((v) => v === values[0]);
    out[k] = values.length && !uniform ? Math.max(...values) : null;
  }
  return out;
}
