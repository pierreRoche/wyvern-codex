import type { ArmorPiece, ArmorSet } from "../../domain/forgeTypes";
import { loc, type QueryDb } from "../gameDb";

type Raw = Record<string, unknown>;
export const SLOT_ORDER = ["Head", "Body", "Arms", "Waist", "Legs"];
const num = (v: unknown): number | null => (v === null || v === undefined || v === "" ? null : Number(v));

export async function loadArmorSets(db: QueryDb): Promise<{ sets: ArmorSet[]; orphans: ArmorPiece[] }> {
  const setRows = await db.select<Raw>(`SELECT id, ${loc(db, "name")} AS name_fr, rank, hunter_type, rarity FROM armor_sets ORDER BY rarity, rowid`);
  const sets = new Map<string, ArmorSet>(setRows.map((r) => [String(r.id), {
    id: String(r.id), nameFr: String(r.name_fr), rank: String(r.rank) as ArmorSet["rank"], hunterType: String(r.hunter_type),
    rarity: num(r.rarity), pieces: [],
  }]));
  const pieceRows = await db.select<Raw>(
    `SELECT id, ${loc(db, "name")} AS name_fr, slot, hunter_type, gender, rarity, jp_only, set_id, creation_cost FROM armor ORDER BY rowid`);
  const orphans: ArmorPiece[] = [];
  for (const r of pieceRows) {
    const piece: ArmorPiece = {
      id: String(r.id), nameFr: String(r.name_fr), slot: String(r.slot), hunterType: String(r.hunter_type ?? ""),
      gender: String(r.gender ?? ""), rarity: num(r.rarity), jpOnly: Number(r.jp_only) === 1,
      setId: r.set_id ? String(r.set_id) : null, creationCost: num(r.creation_cost),
    };
    const set = piece.setId ? sets.get(piece.setId) : undefined;
    if (set) set.pieces.push(piece);
    else orphans.push(piece);
  }
  for (const s of sets.values()) s.pieces.sort((a, b) => SLOT_ORDER.indexOf(a.slot) - SLOT_ORDER.indexOf(b.slot));
  return { sets: [...sets.values()], orphans };
}
