import type { Combo, ComboHit, DamageConstants, DamageRules, Effects, ModifierDef, ModifierKind, ModifierScope, WeaponOption } from "../../domain/damageTypes";
import { loc, locText, type QueryDb } from "../gameDb";
import { hasMoveColumns } from "./moves";
import { hasModifierScope, loadRangedRules, RANGED_CONSTANT_KEYS } from "./rangedRules";

type Db = QueryDb;
type Raw = Record<string, unknown>;

const json = <T>(v: unknown, fallback: T): T => {
  try {
    return v === null || v === undefined ? fallback : (JSON.parse(String(v)) as T);
  } catch {
    return fallback;
  }
};

/** Préfixe du jeu (« mh4u ») d'un identifiant « mh4u:option:x ». */
const gameOf = (id: string) => id.split(":")[0];

export async function loadDamageRules(db: Db): Promise<DamageRules | null> {
  const constRows = await db.select<Raw>("SELECT key, value, estimate FROM rules_constants");
  if (constRows.length === 0) return null;
  const k = new Map(constRows.map((r) => [String(r.key), json<unknown>(r.value, null)]));
  const constants: DamageConstants = {
    displayMultiplier: (k.get("display_multiplier") as Record<string, number>) ?? {},
    sharpnessRaw: (k.get("sharpness_raw") as number[]) ?? [],
    sharpnessElement: (k.get("sharpness_element") as number[]) ?? [],
    critMultiplier: Number(k.get("crit_multiplier") ?? 1.25),
    negativeCritMultiplier: Number(k.get("negative_crit_multiplier") ?? 0.75),
    elementDivisor: Number(k.get("element_divisor") ?? 10),
    weaknessExploit: (k.get("weakness_exploit") as DamageConstants["weaknessExploit"]) ?? { threshold: 45 },
    elementMultCap: k.get("element_mult_cap") === undefined || k.get("element_mult_cap") === null ? undefined : Number(k.get("element_mult_cap")),
  };
  // Schéma 9 : motion_values contient aussi les coups exacts (kind « move »), lus à part (loadMoves).
  const onlyCombos = (await hasMoveColumns(db)) ? "WHERE kind = 'combo' " : "";
  const combos: Combo[] = (await db.select<Raw>(
    `SELECT id, weapon_type, ${loc(db, "attack")} AS attack_fr, "values" AS hits, element_mult, is_reference, estimate FROM motion_values ${onlyCombos}ORDER BY rowid`,
  )).map((r) => ({
    id: String(r.id), weaponType: String(r.weapon_type), nameFr: String(r.attack_fr), hits: json<ComboHit[]>(r.hits, []),
    elementMult: r.element_mult === null || r.element_mult === undefined ? 1 : Number(r.element_mult),
    isReference: Number(r.is_reference) === 1, estimate: Number(r.estimate) === 1,
  }));
  // Base de schéma 7 ou plus ancienne : pas de colonne scope, tous les modificateurs valent pour les deux.
  const scope = (await hasModifierScope(db)) ? "scope" : "'both' AS scope";
  const modifiers: ModifierDef[] = (await db.select<Raw>(
    `SELECT id, source_kind, source_id, ${locText(db, "name_fr", "name_en")} AS name_loc, effects, stack_group, stack_rank, estimate, ${scope} FROM modifiers ORDER BY rowid`,
  )).map((r) => ({
    id: String(r.id), kind: String(r.source_kind) as ModifierKind, skillId: r.source_id ? String(r.source_id) : null,
    nameFr: String(r.name_loc), group: String(r.stack_group), rank: Number(r.stack_rank), effects: json<Effects>(r.effects, {}),
    estimate: Number(r.estimate) === 1, scope: String(r.scope) as ModifierScope,
  }));
  const options: WeaponOption[] = (await db.select<Raw>(
    `SELECT id, ${locText(db, "name_fr", "name_en")} AS name_loc, weapon_types, condition, effects, estimate FROM weapon_options ORDER BY rowid`,
  )).map((r) => {
    const effects = json<Effects>(r.effects, {});
    if (effects.combo) effects.combo = `${gameOf(String(r.id))}:combo:${effects.combo}`;
    return {
      id: String(r.id), nameFr: String(r.name_loc), weaponTypes: json<string[]>(r.weapon_types, []),
      condition: json<WeaponOption["condition"]>(r.condition, {}), effects, estimate: Number(r.estimate) === 1,
    };
  });
  return {
    constants,
    constantsEstimate: constRows.some((r) => !RANGED_CONSTANT_KEYS.includes(String(r.key)) && Number(r.estimate) === 1),
    combos, modifiers, options,
    ranged: await loadRangedRules(db),
  };
}
