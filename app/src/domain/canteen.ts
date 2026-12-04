// app/src/domain/canteen.ts
import {
  entityNumber, type CanteenData, type FelyneSkill, type FoodCombo, type FoodIngredient, type FoodRule, type LabelKind,
} from "../data/queries/canteen";
import type { ProgressMap } from "./forgeTypes";
import type { Messages } from "../i18n";
import { pickName, type Lang } from "../i18n/lang";
import { formatPct } from "./format";

/** Nom anglais GHS du talent « Talent du jour » (un talent tiré au hasard) et du bonus « Pompette ». */
export const DAILY_SKILL_EN = "Daily Skill";
export const TIPSY_EN = "Tipsy";
export type LevelBasis = "none" | "sum" | "min" | "max";
export type Levels = readonly [number, number];

export interface RuleMeta { source: string; verified: boolean }
export interface ChanceRule extends RuleMeta { basis: LevelBasis; thresholds: { min: number; bySlot: (number | null)[] }[] }
export interface BonusSizeRule extends RuleMeta { basis: LevelBasis; thresholds: { min: number; sizeFr: string }[] }
export interface SkillUpgrade { from: string; to: string; min: number }
export interface UpgradeRule extends RuleMeta { basis: LevelBasis; upgrades: SkillUpgrade[] }
/** Les champs `textFr` / `titleFr` contiennent le texte dans la langue active (repli sur le français). */
export interface DailyRule extends RuleMeta { textFr: string; pool: "all" | string[] }
export interface TextRule extends RuleMeta { key: string; titleFr: string; textFr: string }
export interface CanteenRules {
  chance: ChanceRule | null; bonusSize: BonusSizeRule | null; upgrades: UpgradeRule | null;
  daily: DailyRule | null; tipsy: TextRule | null; notes: TextRule[];
}
export interface Canteen {
  /** Langue des noms affichés (talents, ingrédients, libellés). */
  lang: Lang;
  data: CanteenData;
  rules: CanteenRules;
  skills: ReadonlyMap<string, FelyneSkill>;
  dailySkillId: string | null;
  unlocked: ReadonlySet<string>;
  labels: ReadonlyMap<string, string>;
}
export type ComboVia = "direct" | "upgrade" | "daily";
export interface SkillCombo { combo: FoodCombo; slot: number; via: ComboVia; chance: number | null; fromSkillId: string | null; minLevel: number | null }
export interface MealSkill { slot: number; skill: FelyneSkill; upgradedFrom: FelyneSkill | null; daily: boolean; chance: number | null }
export interface Meal { combo: FoodCombo | null; bonusSize: string | null; skills: MealSkill[] }

type Obj = Record<string, unknown>;
const BASES: readonly LevelBasis[] = ["none", "sum", "min", "max"];
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const asBasis = (v: unknown): LevelBasis | null => (BASES.includes(v as LevelBasis) ? (v as LevelBasis) : null);
const asText = (v: unknown): string => (typeof v === "string" ? v : "");
const asChance = (v: unknown): number | null => (typeof v === "number" && v >= 0 && v <= 1 ? v : null);
const objects = (v: unknown): Obj[] => (Array.isArray(v) ? v.filter(isObj) : []);
const byMin = <T extends { min: number }>(a: T, b: T) => a.min - b.min;

/** Règles de `food_rules` (JSON contrôlé par le pipeline) ; une forme inattendue est ignorée (règle inconnue). */
export function parseRules(rules: readonly FoodRule[], lang: Lang = "fr"): CanteenRules {
  /** Texte `<clé>_en` en anglais (s'il n'est pas vide), sinon `<clé>_fr`. */
  const pickText = (v: Obj, key: "text" | "title"): string => (lang === "en" && asText(v[`${key}_en`]) !== "" ? asText(v[`${key}_en`]) : asText(v[`${key}_fr`]));
  const out: CanteenRules = { chance: null, bonusSize: null, upgrades: null, daily: null, tipsy: null, notes: [] };
  for (const r of rules) {
    if (!isObj(r.value)) continue;
    const v = r.value;
    const meta: RuleMeta = { source: r.source, verified: r.verified };
    const basis = asBasis(v.basis);
    const thresholds = objects(v.thresholds);
    if (r.key === "skill_chance") {
      if (basis && thresholds.length > 0) {
        out.chance = {
          ...meta, basis,
          thresholds: thresholds.map((t) => ({ min: Number(t.min), bySlot: Array.isArray(t.by_slot) ? t.by_slot.map(asChance) : [] })).sort(byMin),
        };
      }
    } else if (r.key === "bonus_size") {
      if (basis && thresholds.length > 0) {
        out.bonusSize = { ...meta, basis, thresholds: thresholds.map((t) => ({ min: Number(t.min), sizeFr: asText(t.size_fr) })).sort(byMin) };
      }
    } else if (r.key === "skill_upgrades") {
      const upgrades = objects(v.upgrades).map((u) => ({ from: asText(u.from), to: asText(u.to), min: Number(u.min) }));
      if (basis && upgrades.length > 0) out.upgrades = { ...meta, basis, upgrades };
    } else if (r.key === "daily_skill") {
      out.daily = { ...meta, textFr: pickText(v, "text"), pool: v.pool === "all" ? "all" : Array.isArray(v.pool) ? v.pool.map(asText) : [] };
    } else if (r.key === "tipsy") {
      out.tipsy = { ...meta, key: r.key, titleFr: "", textFr: pickText(v, "text") };
    } else if (r.key.startsWith("note:")) {
      out.notes.push({ ...meta, key: r.key, titleFr: pickText(v, "title"), textFr: pickText(v, "text") });
    }
  }
  return out;
}

/** Spec §2 : débloqué sans quête de déblocage, ou quand sa quête est cochée « faite ». */
export function isIngredientUnlocked(i: FoodIngredient, progress: ProgressMap): boolean {
  return i.unlockQuestId === null || progress.get(i.unlockQuestId) === "done";
}

export function createCanteen(data: CanteenData, progress: ProgressMap, lang: Lang): Canteen {
  return {
    lang,
    data,
    rules: parseRules(data.rules, lang),
    skills: new Map(data.skills.map((s) => [s.id, s])),
    dailySkillId: data.skills.find((s) => s.nameEn === DAILY_SKILL_EN)?.id ?? null,
    unlocked: new Set(data.ingredients.filter((i) => isIngredientUnlocked(i, progress)).map((i) => i.id)),
    labels: new Map(data.labels.map((l) => [`${l.kind}|${l.nameEn}`, l.nameFr])),
  };
}

export function label(c: Canteen, kind: LabelKind, nameEn: string): string {
  if (c.lang === "en") return nameEn;
  return c.labels.get(`${kind}|${nameEn}`) ?? nameEn;
}

/** Libellé dans la langue active, avec le drapeau « nom FR à confirmer » (repli anglais, français seulement) pour que l'écran puisse l'annoter. */
export function labelInfo(c: Canteen, kind: LabelKind, nameEn: string): { name: string; unverified: boolean } {
  if (c.lang === "en") return { name: nameEn, unverified: false };
  const l = c.data.labels.find((x) => x.kind === kind && x.nameEn === nameEn);
  return l ? { name: l.nameFr, unverified: l.nameFrUnverified } : { name: nameEn, unverified: true };
}

/** Nom d'un talent dans la langue active ; en français, avec « (non vérifié) » quand le nom l'est. */
export function skillName(s: FelyneSkill, lang: Lang, t: Messages): string {
  if (lang === "en") return pickName(lang, s.nameFr, s.nameEn).main;
  return s.nameFrUnverified ? `${s.nameFr}${t.canteen.unverifiedSuffix}` : s.nameFr;
}

export function dailySkillName(c: Canteen, t: Messages): string {
  const s = c.dailySkillId !== null ? c.skills.get(c.dailySkillId) : undefined;
  return s ? skillName(s, c.lang, t) : t.canteen.dailySkill;
}

export function levelValue(basis: LevelBasis, levels: Levels): number {
  switch (basis) {
    case "none": return 0;
    case "sum": return levels[0] + levels[1];
    case "min": return Math.min(levels[0], levels[1]);
    case "max": return Math.max(levels[0], levels[1]);
  }
}

/** Dernier seuil (triés par `min` croissant) dont `min` ≤ valeur. */
export function pickThreshold<T extends { min: number }>(thresholds: readonly T[], value: number): T | null {
  let found: T | null = null;
  for (const t of thresholds) if (t.min <= value) found = t;
  return found;
}

export function levelCondition(basis: LevelBasis, min: number, t: Messages): string {
  return basis === "none" ? t.canteen.always : `${t.canteen.basis[basis]} ≥ ${min}`;
}

/** Chance de l'emplacement `slot` (0 à 2) ; sans niveaux : meilleure chance connue sur tous les seuils. */
export function slotChance(rules: CanteenRules, slot: number, levels: Levels | null): number | null {
  const rule = rules.chance;
  if (rule === null) return null;
  if (levels !== null) return pickThreshold(rule.thresholds, levelValue(rule.basis, levels))?.bySlot[slot] ?? null;
  const known = rule.thresholds.map((t) => t.bySlot[slot] ?? null).filter((p): p is number => p !== null);
  return known.length > 0 ? Math.max(...known) : null;
}

export function chanceLabel(c: Canteen, chance: number | null, t: Messages): string {
  if (chance === null) return t.canteen.chanceUnverified;
  const text = chance === 1 ? t.canteen.guaranteed : t.canteen.chance(formatPct(Math.round(chance * 100), c.lang));
  return c.rules.chance?.verified === false ? `${text}${t.canteen.unverifiedSuffix}` : text;
}

/** Catégories dans l'ordre GHS des ingrédients (puis celles des seules combinaisons). */
export function categories(c: Canteen): string[] {
  return [...new Set([...c.data.ingredients.map((i) => i.category), ...c.data.combos.flatMap((k) => [k.category1, k.category2])])];
}

export function cookings(c: Canteen): string[] {
  return [...new Set(c.data.combos.map((k) => k.cooking))];
}

export function ingredientsOf(c: Canteen, category: string): FoodIngredient[] {
  return c.data.ingredients
    .filter((i) => i.category === category)
    .sort((a, b) => a.level - b.level || entityNumber(a.id) - entityNumber(b.id));
}

/** L'ingrédient choisi s'il est de la catégorie ; sinon le débloqué de plus haut niveau ; sinon le premier. */
export function chooseIngredient(c: Canteen, category: string, id: string | null): FoodIngredient | null {
  const list = ingredientsOf(c, category);
  const chosen = list.find((i) => i.id === id);
  if (chosen) return chosen;
  const unlocked = list.filter((i) => c.unlocked.has(i.id));
  return unlocked.length > 0 ? unlocked[unlocked.length - 1] : (list[0] ?? null);
}

export function unlockedCount(c: Canteen): { unlocked: number; total: number } {
  return { unlocked: c.data.ingredients.filter((i) => c.unlocked.has(i.id)).length, total: c.data.ingredients.length };
}

export function ingredientsUnlockedBy(c: Canteen, questId: string): FoodIngredient[] {
  return c.data.ingredients.filter((i) => i.unlockQuestId === questId);
}

export function findCombo(c: Canteen, category1: string, category2: string, cooking: string): FoodCombo | null {
  return c.data.combos.find((k) => k.cooking === cooking
    && ((k.category1 === category1 && k.category2 === category2) || (k.category1 === category2 && k.category2 === category1))) ?? null;
}

const fold = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Talents dont le nom français ou anglais contient le texte (sans accents ni casse), par nom dans la langue active. */
export function searchSkills(c: Canteen, query: string): FelyneSkill[] {
  const q = fold(query.trim());
  if (q === "") return [];
  // Le méta-talent « Talent du jour » n'est pas un talent à chercher : il est expliqué par les règles.
  return c.data.skills
    .filter((s) => s.id !== c.dailySkillId)
    .filter((s) => fold(s.nameFr).includes(q) || fold(s.nameEn).includes(q))
    .sort((a, b) => pickName(c.lang, a.nameFr, a.nameEn).main.localeCompare(pickName(c.lang, b.nameFr, b.nameEn).main, c.lang));
}

const VIA_ORDER: Record<ComboVia, number> = { direct: 0, upgrade: 1, daily: 2 };
const group = (e: SkillCombo) => (e.via === "daily" ? 3 : e.chance === 1 ? 0 : e.chance !== null ? 1 : 2);

/** Spec §2 « Combinaisons pour un talent » : chemins direct, amélioration et talent du jour, classés. */
export function combosForSkill(c: Canteen, skillId: string): SkillCombo[] {
  const upgrades = (c.rules.upgrades?.upgrades ?? []).filter((u) => u.to === skillId);
  const daily = c.rules.daily;
  const inDailyPool = daily !== null && skillId !== c.dailySkillId && (daily.pool === "all" || daily.pool.includes(skillId));
  const out: SkillCombo[] = [];
  const seen = new Set<string>();
  const add = (e: SkillCombo) => {
    const key = `${e.combo.id}|${e.via}|${e.fromSkillId ?? ""}`;
    if (seen.has(key)) return;
    seen.add(key);
    out.push(e);
  };
  for (const combo of c.data.combos) {
    combo.skills.forEach((sid, slot) => {
      if (sid === null) return;
      if (sid === skillId) add({ combo, slot, via: "direct", chance: slotChance(c.rules, slot, null), fromSkillId: null, minLevel: null });
      for (const u of upgrades) {
        if (sid === u.from) add({ combo, slot, via: "upgrade", chance: slotChance(c.rules, slot, null), fromSkillId: u.from, minLevel: u.min });
      }
      if (inDailyPool && sid === c.dailySkillId) add({ combo, slot, via: "daily", chance: null, fromSkillId: null, minLevel: null });
    });
  }
  return out.sort((a, b) => group(a) - group(b) || (b.chance ?? 0) - (a.chance ?? 0) || VIA_ORDER[a.via] - VIA_ORDER[b.via]
    || a.combo.number - b.combo.number || a.slot - b.slot);
}

/** Sépare les chemins sûrs (talent listé ou amélioré) de ceux qui passent par le talent du jour (groupe à part). */
export function splitCombos(list: readonly SkillCombo[]): { direct: SkillCombo[]; daily: SkillCombo[] } {
  return { direct: list.filter((e) => e.via !== "daily"), daily: list.filter((e) => e.via === "daily") };
}

export function viaText(c: Canteen, e: SkillCombo, t: Messages): string {
  if (e.via === "daily") return t.canteen.viaDaily(dailySkillName(c, t));
  if (e.via === "upgrade") {
    const fromSkill = e.fromSkillId !== null ? c.skills.get(e.fromSkillId) : undefined;
    const from = (fromSkill ? pickName(c.lang, fromSkill.nameFr, fromSkill.nameEn).main : undefined) ?? e.fromSkillId ?? "";
    return t.canteen.viaUpgrade(from, levelCondition(c.rules.upgrades?.basis ?? "sum", e.minLevel ?? 0, t));
  }
  return t.canteen.viaMeal;
}

function upgradeFor(c: Canteen, skillId: string, levels: Levels | null): SkillUpgrade | null {
  const rule = c.rules.upgrades;
  if (rule === null || levels === null) return null;
  const value = levelValue(rule.basis, levels);
  return rule.upgrades.find((u) => u.from === skillId && value >= u.min) ?? null;
}

/** Spec §2 « Repas composé ». `levels` : niveaux des deux ingrédients choisis (null : inconnus). */
export function composeMeal(c: Canteen, category1: string, category2: string, cooking: string, levels: Levels | null): Meal {
  const combo = findCombo(c, category1, category2, cooking);
  if (combo === null) return { combo: null, bonusSize: null, skills: [] };
  const sizeRule = c.rules.bonusSize;
  const bonusSize = sizeRule !== null && levels !== null
    ? (pickThreshold(sizeRule.thresholds, levelValue(sizeRule.basis, levels))?.sizeFr ?? null)
    : null;
  const skills: MealSkill[] = [];
  combo.skills.forEach((sid, slot) => {
    if (sid === null) return;
    const base = c.skills.get(sid);
    if (!base) return;
    const up = upgradeFor(c, sid, levels);
    const upgraded = up !== null ? c.skills.get(up.to) ?? null : null;
    skills.push({
      slot, skill: upgraded ?? base, upgradedFrom: upgraded !== null ? base : null, daily: sid === c.dailySkillId,
      chance: slotChance(c.rules, slot, levels),
    });
  });
  return { combo, bonusSize, skills };
}

export function bonusText(c: Canteen, meal: Meal, t: Messages): string {
  if (meal.combo === null) return "";
  const info = labelInfo(c, "bonus", meal.combo.bonus);
  const name = info.unverified ? `${info.name}${t.canteen.unverifiedSuffix}` : info.name;
  const rule = c.rules.bonusSize;
  if (rule === null || meal.bonusSize === null) return `${name}${t.canteen.sizeUnverifiedSuffix}`;
  return `${name} ${meal.bonusSize}${rule.verified ? "" : t.canteen.unverifiedSuffix}`;
}
