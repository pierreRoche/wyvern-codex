import { ELEMENTS } from "../../domain/build";
import type { WeaponElement } from "../../domain/damageTypes";
import type { ArmorRow, ArmorSkill, WeaponRow } from "../../domain/gearTable";
import type { Lang } from "../../i18n/lang";
import { loc, type QueryDb } from "../gameDb";

type Db = QueryDb;
type Raw = Record<string, unknown>;

const json = <T>(v: unknown, fallback: T): T => {
  try {
    return v === null || v === undefined ? fallback : (JSON.parse(String(v)) as T);
  } catch {
    return fallback;
  }
};

async function displayMultipliers(db: Db): Promise<Record<string, number>> {
  try {
    const rows = await db.select<Raw>("SELECT value FROM rules_constants WHERE key = 'display_multiplier'");
    return json<Record<string, number>>(rows[0]?.value, {});
  } catch {
    return {};
  }
}

/** Lignes du tableau des armes ; l'attaque réelle vaut l'attaque affichée faute de multiplicateur connu. */
export async function loadWeaponRows(db: Db, showHidden: boolean): Promise<WeaponRow[]> {
  const mult = await displayMultipliers(db);
  const rows = await db.select<Raw>(
    `SELECT id, ${loc(db, "name")} AS name_fr, weapon_type, rarity, attack, affinity, elements, slots, is_final FROM weapons` +
    (showHidden ? "" : " WHERE jp_only = 0") + ` ORDER BY ${loc(db, "name")}`);
  return rows.map((r) => {
    const type = String(r.weapon_type);
    const attack = Number(r.attack ?? 0);
    const m = mult[type];
    return {
      id: String(r.id), nameFr: String(r.name_fr), type, rarity: Number(r.rarity ?? 0), attack,
      trueAttack: m ? attack / m : attack, affinity: Number(r.affinity ?? 0),
      elements: json<WeaponElement[]>(r.elements, []), slots: Number(r.slots ?? 0), isFinal: Number(r.is_final) === 1,
    };
  });
}

/** Lignes du tableau des armures, talents compris (points décroissants). */
export async function loadArmorRows(db: Db, showHidden: boolean): Promise<ArmorRow[]> {
  const skills = new Map<string, ArmorSkill[]>();
  for (const r of await db.select<Raw>(
    `SELECT k.armor_id, k.skill_tree_id, ${loc(db, "t.name")} AS name_fr, k.points FROM armor_skills k JOIN skill_trees t ON t.id = k.skill_tree_id` +
    ` ORDER BY k.points DESC, ${loc(db, "t.name")}`)) {
    const id = String(r.armor_id);
    const list = skills.get(id) ?? [];
    list.push({ treeId: String(r.skill_tree_id), name: String(r.name_fr), points: Number(r.points) });
    skills.set(id, list);
  }
  const rows = await db.select<Raw>(
    `SELECT id, ${loc(db, "name")} AS name_fr, slot, rarity, defense, max_defense, fire_res, water_res, thunder_res, ice_res, dragon_res, hunter_type, slots ` +
    "FROM armor" + (showHidden ? "" : " WHERE jp_only = 0") + ` ORDER BY ${loc(db, "name")}`);
  return rows.map((r) => {
    const id = String(r.id);
    return {
      id, nameFr: String(r.name_fr), part: String(r.slot ?? ""), rarity: Number(r.rarity ?? 0),
      defense: Number(r.defense ?? 0), maxDefense: Number(r.max_defense ?? r.defense ?? 0),
      res: Object.fromEntries(ELEMENTS.map((e) => [e, Number(r[`${e}_res`] ?? 0)])) as ArmorRow["res"],
      hunterType: String(r.hunter_type ?? ""), slots: Number(r.slots ?? 0), skills: skills.get(id) ?? [],
    };
  });
}

/** Arbres de talent présents sur au moins une armure, pour le filtre « Talent ». */
export function armorSkillTrees(rows: readonly ArmorRow[], lang: Lang): { id: string; name: string }[] {
  const seen = new Map<string, string>();
  for (const a of rows) for (const k of a.skills) if (k.points > 0 && !seen.has(k.treeId)) seen.set(k.treeId, k.name);
  return [...seen].map(([id, name]) => ({ id, name })).sort((x, y) => x.name.localeCompare(y.name, lang));
}
