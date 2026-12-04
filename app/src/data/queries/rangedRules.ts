import type {
  CoatingEffects, DamageElement, Distance, RangedCoating, RangedLoadout, RangedRules, RangedShot, ShotElementMode, ShotHit,
  WeaponClass, WeaponShot,
} from "../../domain/damageTypes";
import { locText, type QueryDb } from "../gameDb";

type Db = QueryDb;
type Raw = Record<string, unknown>;

/** Tables de tir (schéma 8). */
export const RANGED_TABLES: readonly string[] = ["ranged_shots", "ranged_coatings", "weapon_shots", "weapon_coatings"];
/** Constantes de tir de rules_constants : leur marque « estimé » ne vaut que pour les arcs et fusarbalètes. */
export const RANGED_CONSTANT_KEYS: readonly string[] = ["critical_distance", "bow_charge", "ranged_star_note", "ranged_raw_correction"];

const json = <T>(v: unknown, fallback: T): T => {
  try {
    return v === null || v === undefined ? fallback : (JSON.parse(String(v)) as T);
  } catch {
    return fallback;
  }
};
const num = (v: unknown, fallback: number): number => (typeof v === "number" && Number.isFinite(v) ? v : fallback);
const isDistance = (v: unknown): v is Distance =>
  typeof v === "object" && v !== null && typeof (v as Distance).inside === "number" && typeof (v as Distance).outside === "number";

/** Vrai si la base contient les tables de tir (schéma 8). */
export async function hasRangedTables(db: Db): Promise<boolean> {
  const rows = await db.select<{ n: number }>(
    "SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'table' AND name IN (?1, ?2, ?3, ?4)", [...RANGED_TABLES]);
  return Number(rows[0]?.n ?? 0) === RANGED_TABLES.length;
}

/** Vrai si la table modifiers a la colonne scope (schéma 8). */
export async function hasModifierScope(db: Db): Promise<boolean> {
  const rows = await db.select<{ n: number }>("SELECT COUNT(*) AS n FROM pragma_table_info('modifiers') WHERE name = ?1", ["scope"]);
  return Number(rows[0]?.n ?? 0) === 1;
}

function toHit(h: Raw): ShotHit {
  const el = h.element && typeof h.element === "object" ? (h.element as Raw) : null;
  return {
    count: num(h.count, 1), mv: num(h.mv, 0), fixed: num(h.fixed, 0),
    element: el ? { type: typeof el.type === "string" ? (el.type as DamageElement) : null, mode: String(el.mode) as ShotElementMode, value: num(el.value, 0) } : null,
  };
}

/** Constantes, tirs et enrobages ; null si la base est trop ancienne ou incomplète. */
export async function loadRangedRules(db: Db): Promise<RangedRules | null> {
  if (!(await hasRangedTables(db))) return null;
  const constRows = await db.select<Raw>("SELECT key, value, estimate FROM rules_constants WHERE key IN (?1, ?2, ?3, ?4)", [...RANGED_CONSTANT_KEYS]);
  const k = new Map(constRows.map((r) => [String(r.key), json<unknown>(r.value, null)]));
  const distance = k.get("critical_distance");
  const charge = k.get("bow_charge") as { raw?: unknown; element?: unknown } | null | undefined;
  const note = k.get("ranged_star_note") as Raw | null | undefined;
  const correction = k.get("ranged_raw_correction");
  if (typeof correction !== "object" || correction === null || Array.isArray(correction)) return null;
  if (!isDistance(distance) || !charge || !Array.isArray(charge.raw) || !Array.isArray(charge.element) || !note) return null;
  const shots: RangedShot[] = (await db.select<Raw>(
    `SELECT id, weapon_class, ghs, ${locText(db, "name_fr", "name_en")} AS name_loc, shot_group, hits, critical_distance, estimate FROM ranged_shots ORDER BY rowid`,
  )).map((r) => {
    const cd = json<unknown>(r.critical_distance, true);
    return {
      id: String(r.id), weaponClass: String(r.weapon_class) as WeaponClass, ghs: String(r.ghs), nameFr: String(r.name_loc),
      group: String(r.shot_group), hits: json<Raw[]>(r.hits, []).map(toHit),
      criticalDistance: cd === false ? false : isDistance(cd) ? cd : true, estimate: Number(r.estimate) === 1,
    };
  });
  if (shots.length === 0) return null;
  const coatings: RangedCoating[] = (await db.select<Raw>(
    `SELECT id, ghs, ${locText(db, "name_fr", "name_en")} AS name_loc, effects, estimate FROM ranged_coatings ORDER BY rowid`,
  )).map((r) => ({
    id: String(r.id), ghs: String(r.ghs), nameFr: String(r.name_loc), effects: json<CoatingEffects>(r.effects, {}), estimate: Number(r.estimate) === 1,
  }));
  return {
    constants: {
      criticalDistance: distance,
      bowCharge: { raw: charge.raw.map(Number), element: charge.element.map(Number) },
      rawCorrection: Object.fromEntries(Object.entries(correction as Raw).map(([t, v]) => [t, Number(v)])),
      starNote: {
        bow: String((db.lang === "en" && note.bow_en) || note.bow || ""),
        bowgun: String((db.lang === "en" && note.bowgun_en) || note.bowgun || ""),
      },
    },
    constantsEstimate: constRows.some((r) => (r.key === "critical_distance" || r.key === "bow_charge") && Number(r.estimate) === 1),
    rawCorrectionEstimate: constRows.some((r) => r.key === "ranged_raw_correction" && Number(r.estimate) === 1),
    shots,
    coatings,
  };
}

/** Munitions (fusarbalète) ou niveaux de charge (arc) et enrobages d'une arme, dans l'ordre du jeu. */
export async function loadRangedLoadout(db: Db, weaponId: string): Promise<RangedLoadout> {
  const shots = (await db.select<Raw>(
    "SELECT position, shot_id, capacity, starred FROM weapon_shots WHERE weapon_id = ?1 ORDER BY position", [weaponId],
  )).map((r): WeaponShot => ({
    position: Number(r.position), shotId: String(r.shot_id),
    capacity: r.capacity === null || r.capacity === undefined ? null : Number(r.capacity), starred: Number(r.starred) === 1,
  }));
  const coatingIds = (await db.select<Raw>(
    "SELECT coating_id FROM weapon_coatings WHERE weapon_id = ?1 ORDER BY position", [weaponId],
  )).map((r) => String(r.coating_id));
  return { shots, coatingIds };
}
