import type { PartHitzones, WeaponElement, WeaponStats } from "../../domain/damageTypes";
import { loc, type QueryDb } from "../gameDb";
import type { HitzoneRow } from "./monster";

type Db = QueryDb;
type Raw = Record<string, unknown>;

export const MELEE_TYPES = [
  "great_sword", "long_sword", "sword_and_shield", "dual_blades", "hammer", "hunting_horn",
  "lance", "gunlance", "switch_axe", "charge_blade", "insect_glaive",
];
export const RANGED_TYPES = ["bow", "light_bowgun", "heavy_bowgun"];
export const WEAPON_TYPE_LABELS: Record<string, string> = {
  great_sword: "Grande épée", long_sword: "Épée longue", sword_and_shield: "Épée et bouclier", dual_blades: "Lames doubles",
  hammer: "Marteau", hunting_horn: "Corne de chasse", lance: "Lance", gunlance: "Lancecanon", switch_axe: "Morpho-hache",
  charge_blade: "Volto-hache", insect_glaive: "Insectoglaive",
  bow: "Arc", light_bowgun: "Fusarbalète léger", heavy_bowgun: "Fusarbalète lourd",
};
export interface WeaponListEntry { id: string; nameFr: string; type: string; label: string }

const parse = <T>(v: unknown, fallback: T): T => {
  try {
    return v === null || v === undefined ? fallback : (JSON.parse(String(v)) as T);
  } catch {
    return fallback;
  }
};

export async function loadWeapon(db: Db, id: string): Promise<WeaponStats | null> {
  const rows = await db.select<Raw>(
    `SELECT id, ${loc(db, "name")} AS name_fr, weapon_type, attack, affinity, elements, sharpness, extra FROM weapons WHERE id = ?1`, [id]);
  const r = rows[0];
  if (!r) return null;
  const extra = parse<Record<string, unknown>>(r.extra, {});
  const sharp = parse<{ base?: number[]; plus1?: number[] } | null>(r.sharpness, null);
  return {
    id: String(r.id), nameFr: String(r.name_fr), type: String(r.weapon_type), displayAttack: Number(r.attack),
    affinity: Number(r.affinity ?? 0), elements: parse<WeaponElement[]>(r.elements, []),
    sharpness: sharp && Array.isArray(sharp.base) && Array.isArray(sharp.plus1) ? { base: sharp.base, plus1: sharp.plus1 } : null,
    phial: typeof extra.phial === "string" ? extra.phial : null,
    shellingType: typeof extra.shelling_type === "string" ? extra.shelling_type : null,
  };
}

async function listWeapons(db: Db, types: string[], showHidden: boolean): Promise<WeaponListEntry[]> {
  const marks = types.map((_, i) => `?${i + 1}`).join(", ");
  const rows = await db.select<Raw>(
    `SELECT id, ${loc(db, "name")} AS name_fr, weapon_type FROM weapons WHERE weapon_type IN (${marks})${showHidden ? "" : " AND jp_only = 0"}`,
    types,
  );
  return rows
    .map((r) => {
      const type = String(r.weapon_type);
      return { id: String(r.id), nameFr: String(r.name_fr), type, label: `${String(r.name_fr)} · ${WEAPON_TYPE_LABELS[type]}` };
    })
    .sort((a, b) => a.label.localeCompare(b.label, db.lang ?? "fr"));
}

export function listMeleeWeapons(db: Db, showHidden: boolean): Promise<WeaponListEntry[]> {
  return listWeapons(db, MELEE_TYPES, showHidden);
}

/** Armes proposées par le comparateur : corps à corps, arcs et fusarbalètes. */
export function listComparatorWeapons(db: Db, showHidden: boolean): Promise<WeaponListEntry[]> {
  return listWeapons(db, [...MELEE_TYPES, ...RANGED_TYPES], showHidden);
}

/** Hitzones d'un état, au format du moteur (`ko` ne sert pas au calcul). */
export function partHitzones(rows: HitzoneRow[], state: string): PartHitzones[] {
  return rows.filter((r) => r.state === state).map((r) => ({
    part: r.part,
    values: {
      cut: r.values.cut, impact: r.values.impact, shot: r.values.shot, fire: r.values.fire, water: r.values.water,
      thunder: r.values.thunder, ice: r.values.ice, dragon: r.values.dragon,
    },
  }));
}
