import type { ModifierDef } from "./damageTypes";

export const MAX_CONFIGS = 4;

export interface DamageConfig {
  id: string;
  name: string;
  weaponId: string | null;
  sharpness: number | null;
  optionId: string | null;
  modifierIds: string[];
}
export interface ComparatorState { monsterId: string | null; state: string; configs: DamageConfig[] }
export interface NamedConfig { name: string; config: DamageConfig }

const makeId = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `c${Date.now()}${Math.random()}`);

export function newConfig(name: string, id: string = makeId()): DamageConfig {
  return { id, name, weaponId: null, sharpness: null, optionId: null, modifierIds: [] };
}

export const DEFAULT_COMPARATOR: ComparatorState = { monsterId: null, state: "normal", configs: [newConfig("Configuration 1", "c1")] };

export function addConfig(s: ComparatorState, id: string = makeId()): ComparatorState {
  if (s.configs.length >= MAX_CONFIGS) return s;
  return { ...s, configs: [...s.configs, newConfig(`Configuration ${s.configs.length + 1}`, id)] };
}

export function duplicateConfig(s: ComparatorState, configId: string, id: string = makeId()): ComparatorState {
  const i = s.configs.findIndex((c) => c.id === configId);
  if (i < 0 || s.configs.length >= MAX_CONFIGS) return s;
  const copy = { ...s.configs[i], id, name: `${s.configs[i].name} (copie)`, modifierIds: [...s.configs[i].modifierIds] };
  return { ...s, configs: [...s.configs.slice(0, i + 1), copy, ...s.configs.slice(i + 1)] };
}

export function removeConfig(s: ComparatorState, configId: string): ComparatorState {
  if (s.configs.length <= 1) return s;
  return { ...s, configs: s.configs.filter((c) => c.id !== configId) };
}

export function updateConfig(s: ComparatorState, configId: string, patch: Partial<Omit<DamageConfig, "id">>): ComparatorState {
  return { ...s, configs: s.configs.map((c) => (c.id === configId ? { ...c, ...patch } : c)) };
}

/** Cocher décoche les autres modificateurs du même groupe de cumul ; décocher retire le modificateur. */
export function toggleModifier(config: DamageConfig, modifierId: string, all: ModifierDef[]): DamageConfig {
  if (config.modifierIds.includes(modifierId)) return { ...config, modifierIds: config.modifierIds.filter((m) => m !== modifierId) };
  const group = all.find((m) => m.id === modifierId)?.group;
  const sameGroup = new Set(all.filter((m) => group !== undefined && m.group === group).map((m) => m.id));
  return { ...config, modifierIds: [...config.modifierIds.filter((m) => !sameGroup.has(m)), modifierId] };
}

const norm = (s: string) => s.trim().toLocaleLowerCase("fr");

export function saveNamed(list: NamedConfig[], name: string, config: DamageConfig): NamedConfig[] {
  const clean = name.trim();
  const next = list.filter((n) => norm(n.name) !== norm(clean));
  next.push({ name: clean, config: { ...config, name: clean } });
  return next.sort((a, b) => a.name.localeCompare(b.name, "fr"));
}

export function fromNamed(named: NamedConfig, id: string = makeId()): DamageConfig {
  return { ...named.config, id, name: named.name, modifierIds: [...named.config.modifierIds] };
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

export function parseComparator(raw: string | null): { value: ComparatorState; error: boolean } {
  if (raw === null) return { value: DEFAULT_COMPARATOR, error: false };
  try {
    const o = JSON.parse(raw) as Record<string, unknown>;
    if (typeof o !== "object" || o === null || !Array.isArray(o.configs)) return { value: DEFAULT_COMPARATOR, error: true };
    const configs = o.configs.filter(isConfig).slice(0, MAX_CONFIGS);
    if (configs.length === 0) return { value: DEFAULT_COMPARATOR, error: true };
    const monsterId = typeof o.monsterId === "string" ? o.monsterId : null;
    const state = typeof o.state === "string" ? o.state : "normal";
    const error = configs.length !== o.configs.length || (o.monsterId !== null && typeof o.monsterId !== "string") || typeof o.state !== "string";
    return { value: { monsterId, state, configs }, error };
  } catch {
    return { value: DEFAULT_COMPARATOR, error: true };
  }
}

export function parseNamedConfigs(raw: string | null): { value: NamedConfig[]; error: boolean } {
  if (raw === null) return { value: [], error: false };
  try {
    const list = JSON.parse(raw) as unknown;
    if (!Array.isArray(list)) return { value: [], error: true };
    const value = list.filter((n): n is NamedConfig =>
      typeof n === "object" && n !== null && typeof (n as NamedConfig).name === "string" && isConfig((n as NamedConfig).config));
    return { value, error: value.length !== list.length };
  } catch {
    return { value: [], error: true };
  }
}
