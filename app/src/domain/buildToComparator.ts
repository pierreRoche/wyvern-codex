// app/src/domain/buildToComparator.ts
import { MELEE_TYPES } from "../data/queries/weapon";
import type { ActiveSkill, BuildWeapon } from "./build";
import { MAX_CONFIGS, newConfig, type ComparatorState, type DamageConfig } from "./comparatorState";
import type { ModifierDef } from "./damageTypes";

export interface ComparatorExport {
  config: DamageConfig;
  converted: { skill: string; modifier: string }[];
  ignored: string[];
  weaponIgnored: boolean;
}

/** Configuration du comparateur pour un build : son arme (corps à corps) et les modificateurs de ses talents actifs. */
export function buildToComparator(
  name: string,
  weapon: BuildWeapon | null,
  active: readonly ActiveSkill[],
  modifiers: readonly ModifierDef[],
  id?: string,
): ComparatorExport {
  // Un seul modificateur par groupe de cumul : le rang le plus haut gagne, les talents battus sont ignorés.
  const byGroup = new Map<string, { m: ModifierDef; skill: string }>();
  const ignored: string[] = [];
  for (const s of active) {
    const m = modifiers.filter((x) => x.kind === "skill" && x.skillId === s.skillId).sort((a, b) => a.rank - b.rank)[0];
    if (!m) {
      ignored.push(s.nameFr);
      continue;
    }
    const prev = byGroup.get(m.group);
    if (!prev) byGroup.set(m.group, { m, skill: s.nameFr });
    else if (m.rank > prev.m.rank) {
      ignored.push(prev.skill);
      byGroup.set(m.group, { m, skill: s.nameFr });
    } else ignored.push(s.nameFr);
  }
  const converted = [...byGroup.values()].map((x) => ({ skill: x.skill, modifier: x.m.nameFr }));
  const melee = weapon !== null && MELEE_TYPES.includes(weapon.type);
  const config: DamageConfig = {
    ...newConfig(name, id),
    weaponId: melee && weapon ? weapon.id : null,
    modifierIds: [...byGroup.values()].map((x) => x.m.id),
  };
  return { config, converted, ignored, weaponIgnored: weapon !== null && !melee };
}

/** Nouvelle configuration en fin de comparateur ; null si le comparateur est plein. */
export function appendToComparator(state: ComparatorState, config: DamageConfig): ComparatorState | null {
  return state.configs.length >= MAX_CONFIGS ? null : { ...state, configs: [...state.configs, config] };
}
