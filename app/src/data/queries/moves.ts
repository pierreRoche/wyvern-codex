// app/src/data/queries/moves.ts — coups exacts des armes de corps à corps (schéma 9).
import type { ComboHit, Move } from "../../domain/damageTypes";
import { loc, locText, type QueryDb } from "../gameDb";

type Db = QueryDb;
type Raw = Record<string, unknown>;

const json = <T>(v: unknown, fallback: T): T => {
  try {
    return v === null || v === undefined ? fallback : (JSON.parse(String(v)) as T);
  } catch {
    return fallback;
  }
};

/** Vrai si motion_values a les colonnes des coups exacts (schéma 9). */
export async function hasMoveColumns(db: Db): Promise<boolean> {
  const rows = await db.select<{ n: number }>("SELECT COUNT(*) AS n FROM pragma_table_info('motion_values') WHERE name = ?1", ["kind"]);
  return Number(rows[0]?.n ?? 0) === 1;
}

/** Coups d'un type d'arme, dans l'ordre d'affichage ; [] sur une base de schéma 8 ou plus ancienne. */
export async function loadMoves(db: Db, weaponType: string): Promise<Move[]> {
  if (!(await hasMoveColumns(db))) return [];
  const rows = await db.select<Raw>(
    `SELECT id, weapon_type, ${loc(db, "attack")} AS attack_fr, "values" AS hits, element_mult, estimate, ${locText(db, "mode_fr", "mode_en")} AS mode_loc, sort_order, name_to_confirm `
    + "FROM motion_values WHERE kind = ?1 AND weapon_type = ?2 ORDER BY sort_order, rowid", ["move", weaponType]);
  return rows.map((r) => ({
    id: String(r.id), weaponType: String(r.weapon_type), nameFr: String(r.attack_fr), hits: json<ComboHit[]>(r.hits, []),
    elementMult: r.element_mult === null || r.element_mult === undefined ? 1 : Number(r.element_mult),
    isReference: false, estimate: Number(r.estimate) === 1, modeFr: String(r.mode_loc ?? ""), sortOrder: Number(r.sort_order),
    nameToConfirm: Number(r.name_to_confirm) === 1,
  }));
}
