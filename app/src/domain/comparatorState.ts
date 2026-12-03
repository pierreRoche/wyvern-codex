import type { Lang, Messages } from "../i18n";
import type { ModifierDef, WeaponClass } from "./damageTypes";
import { modifierOffered } from "./modifierStack";
import { isValidDefense } from "./questDefense";

export const MAX_CONFIGS = 4;

/** Choix de tir d'une configuration (arcs et fusarbalètes). */
export interface RangedChoice {
  shotId: string | null; // fusarbalète : munition (null = première de l'arme)
  charge: number | null; // arc : niveau de charge (null = premier)
  coatingId: string | null; // arc : enrobage (null = aucun)
  hits: number | null; // fusarbalète : nombre d'impacts (null = valeur des règles)
  outOfRange: boolean; // hors distance critique
}
export const DEFAULT_RANGED: RangedChoice = { shotId: null, charge: null, coatingId: null, hits: null, outOfRange: false };

export interface DamageConfig {
  id: string;
  name: string;
  weaponId: string | null;
  sharpness: number | null;
  optionId: string | null;
  modifierIds: string[];
  /** Absent dans les configurations enregistrées avant le sous-projet 8 (= DEFAULT_RANGED). */
  ranged?: RangedChoice;
  /** Coup choisi (corps à corps) ; absent (avant le sous-projet 9) ou null = combinaison de référence. */
  moveId?: string | null;
}
export interface ComparatorState {
  monsterId: string | null;
  state: string;
  configs: DamageConfig[];
  /** Quête choisie pour la défense ; absent (avant le sous-projet 9) ou null = aucune. */
  questId?: string | null;
  /** Défense saisie à la main (0,1 à 2) ; absent ou null = celle de la quête. */
  manualDefense?: number | null;
}
export interface NamedConfig { name: string; config: DamageConfig }

const makeId = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `c${Date.now()}${Math.random()}`);

export function newConfig(name: string, id: string = makeId()): DamageConfig {
  return { id, name, weaponId: null, sharpness: null, optionId: null, modifierIds: [] };
}

/** Comparateur de départ : une seule configuration vide, nommée dans la langue active. */
export function defaultComparator(t: Messages): ComparatorState {
  return { monsterId: null, state: "normal", configs: [newConfig(t.comparator.configName(1), "c1")] };
}

export function addConfig(s: ComparatorState, t: Messages, id: string = makeId()): ComparatorState {
  if (s.configs.length >= MAX_CONFIGS) return s;
  return { ...s, configs: [...s.configs, newConfig(t.comparator.configName(s.configs.length + 1), id)] };
}

export function duplicateConfig(s: ComparatorState, configId: string, t: Messages, id: string = makeId()): ComparatorState {
  const i = s.configs.findIndex((c) => c.id === configId);
  if (i < 0 || s.configs.length >= MAX_CONFIGS) return s;
  const copy = { ...s.configs[i], id, name: t.comparator.copyName(s.configs[i].name), modifierIds: [...s.configs[i].modifierIds] };
  return { ...s, configs: [...s.configs.slice(0, i + 1), copy, ...s.configs.slice(i + 1)] };
}

export function removeConfig(s: ComparatorState, configId: string): ComparatorState {
  if (s.configs.length <= 1) return s;
  return { ...s, configs: s.configs.filter((c) => c.id !== configId) };
}

export function updateConfig(s: ComparatorState, configId: string, patch: Partial<Omit<DamageConfig, "id">>): ComparatorState {
  return { ...s, configs: s.configs.map((c) => (c.id === configId ? { ...c, ...patch } : c)) };
}

export function rangedOf(config: DamageConfig): RangedChoice {
  return config.ranged ?? DEFAULT_RANGED;
}

export function updateRanged(config: DamageConfig, patch: Partial<RangedChoice>): DamageConfig {
  return { ...config, ranged: { ...rangedOf(config), ...patch } };
}

/** Changer de munition remet le nombre d'impacts à la valeur par défaut de la nouvelle munition. */
export function changeShot(config: DamageConfig, shotId: string): DamageConfig {
  return updateRanged(config, { shotId, hits: null });
}

/**
 * Changer d'arme : tranchant, mécanique et choix de tir (munition, charge, enrobage, impacts) repartent de zéro
 * (« hors distance critique » est gardé) et les talents qui ne s'appliquent pas à la nouvelle arme sont retirés.
 * `cls` = classe de la nouvelle arme (null = corps à corps) ; sans arme (`weaponId` null), aucun talent n'est retiré.
 */
export function changeWeapon(
  config: DamageConfig, weaponId: string | null, cls: WeaponClass | null, modifiers: ModifierDef[],
  shots: readonly { weaponClass: WeaponClass; group: string }[],
): DamageConfig {
  const byId = new Map(modifiers.map((m) => [m.id, m]));
  const modifierIds = weaponId === null ? config.modifierIds
    : config.modifierIds.filter((id) => { const m = byId.get(id); return !m || modifierOffered(m, cls, shots); });
  return { ...config, weaponId, sharpness: null, optionId: null, modifierIds, ranged: { ...DEFAULT_RANGED, outOfRange: rangedOf(config).outOfRange } };
}

/** Changer de monstre : état normal, quête et défense saisie oubliées. */
export function changeMonster(s: ComparatorState, monsterId: string): ComparatorState {
  if (s.monsterId === monsterId) return s; // même monstre : la quête et la valeur saisie sont conservées
  return { ...s, monsterId, state: "normal", questId: null, manualDefense: null };
}

/** Changer de quête : la défense saisie est oubliée (la valeur de la nouvelle quête s'applique). */
export function changeQuest(s: ComparatorState, questId: string | null): ComparatorState {
  return { ...s, questId, manualDefense: null };
}

/** Cocher décoche les autres modificateurs du même groupe de cumul ; décocher retire le modificateur. */
export function toggleModifier(config: DamageConfig, modifierId: string, all: ModifierDef[]): DamageConfig {
  if (config.modifierIds.includes(modifierId)) return { ...config, modifierIds: config.modifierIds.filter((m) => m !== modifierId) };
  const group = all.find((m) => m.id === modifierId)?.group;
  const sameGroup = new Set(all.filter((m) => group !== undefined && m.group === group).map((m) => m.id));
  return { ...config, modifierIds: [...config.modifierIds.filter((m) => !sameGroup.has(m)), modifierId] };
}

const norm = (s: string, lang: Lang) => s.trim().toLocaleLowerCase(lang);

/** Les noms enregistrés sont ceux du joueur : jamais traduits, seulement comparés et triés selon la langue. */
export function saveNamed(list: NamedConfig[], name: string, config: DamageConfig, lang: Lang): NamedConfig[] {
  const clean = name.trim();
  const next = list.filter((n) => norm(n.name, lang) !== norm(clean, lang));
  next.push({ name: clean, config: { ...config, name: clean } });
  return next.sort((a, b) => a.name.localeCompare(b.name, lang));
}

export function fromNamed(named: NamedConfig, id: string = makeId()): DamageConfig {
  return { ...named.config, id, name: named.name, modifierIds: [...named.config.modifierIds] };
}

const nullable = (v: unknown, ok: (x: unknown) => boolean) => v === null || ok(v);

function isRangedChoice(v: unknown): v is RangedChoice {
  if (typeof v !== "object" || v === null) return false;
  const r = v as Record<string, unknown>;
  return nullable(r.shotId, (x) => typeof x === "string")
    && nullable(r.charge, (x) => Number.isInteger(x) && (x as number) >= 1)
    && nullable(r.coatingId, (x) => typeof x === "string")
    && nullable(r.hits, (x) => Number.isInteger(x) && (x as number) >= 1 && (x as number) <= 99)
    && typeof r.outOfRange === "boolean";
}

function isConfig(v: unknown): v is DamageConfig {
  if (typeof v !== "object" || v === null) return false;
  const c = v as Record<string, unknown>;
  return typeof c.id === "string" && typeof c.name === "string"
    && (c.weaponId === null || typeof c.weaponId === "string")
    && (c.sharpness === null || (Number.isInteger(c.sharpness) && (c.sharpness as number) >= 0 && (c.sharpness as number) <= 6))
    && (c.optionId === null || typeof c.optionId === "string")
    && Array.isArray(c.modifierIds) && c.modifierIds.every((m) => typeof m === "string");
}

/** Un choix de tir mal formé retombe sur le défaut, un coup mal formé sur la référence ; `fixed` dit si la configuration a été corrigée. */
function repaired(c: DamageConfig): { config: DamageConfig; fixed: boolean } {
  let config = c;
  let fixed = false;
  if (c.ranged !== undefined && !isRangedChoice(c.ranged)) {
    config = { ...config, ranged: DEFAULT_RANGED };
    fixed = true;
  }
  const move: unknown = c.moveId;
  if (move !== undefined && move !== null && typeof move !== "string") {
    config = { ...config, moveId: null };
    fixed = true;
  }
  return { config, fixed };
}

export function parseComparator(raw: string | null, t: Messages): { value: ComparatorState; error: boolean } {
  if (raw === null) return { value: defaultComparator(t), error: false };
  try {
    const o = JSON.parse(raw) as Record<string, unknown>;
    if (typeof o !== "object" || o === null || !Array.isArray(o.configs)) return { value: defaultComparator(t), error: true };
    const fixes = o.configs.filter(isConfig).map(repaired);
    const configs = fixes.map((f) => f.config).slice(0, MAX_CONFIGS);
    if (configs.length === 0) return { value: defaultComparator(t), error: true };
    const monsterId = typeof o.monsterId === "string" ? o.monsterId : null;
    const state = typeof o.state === "string" ? o.state : "normal";
    // Quête et défense saisie (sous-projet 9) : absentes = aucune ; mal formées = oubliées.
    const screen: Pick<ComparatorState, "questId" | "manualDefense"> = {};
    let screenError = false;
    if (o.questId !== undefined) {
      if (o.questId === null || typeof o.questId === "string") screen.questId = o.questId;
      else screenError = true;
    }
    if (o.manualDefense !== undefined) {
      if (o.manualDefense === null || isValidDefense(o.manualDefense)) screen.manualDefense = o.manualDefense as number | null;
      else screenError = true;
    }
    const error = configs.length !== o.configs.length || fixes.some((f) => f.fixed) || (o.monsterId !== null && typeof o.monsterId !== "string") || typeof o.state !== "string" || screenError;
    return { value: { monsterId, state, configs, ...screen }, error };
  } catch {
    return { value: defaultComparator(t), error: true };
  }
}

export function parseNamedConfigs(raw: string | null): { value: NamedConfig[]; error: boolean } {
  if (raw === null) return { value: [], error: false };
  try {
    const list = JSON.parse(raw) as unknown;
    if (!Array.isArray(list)) return { value: [], error: true };
    const valid = list.filter((n): n is NamedConfig =>
      typeof n === "object" && n !== null && typeof (n as NamedConfig).name === "string" && isConfig((n as NamedConfig).config));
    const fixes = valid.map((n) => ({ n, ...repaired(n.config) }));
    const value = fixes.map((f) => (f.fixed ? { ...f.n, config: f.config } : f.n));
    return { value, error: value.length !== list.length || fixes.some((f) => f.fixed) };
  } catch {
    return { value: [], error: true };
  }
}
