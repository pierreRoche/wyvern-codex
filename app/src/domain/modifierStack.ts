// app/src/domain/modifierStack.ts
import type { Messages } from "../i18n";
import type { ModifierDef, WeaponClass, RejectedModifier, WeaponOption, WeaponStats } from "./damageTypes";

/** Dans chaque groupe de cumul, seul le modificateur de rang le plus élevé s'applique (à égalité : le premier). */
export function stackModifiers(selected: ModifierDef[], t: Messages): { applied: ModifierDef[]; rejected: RejectedModifier[] } {
  const winners = new Map<string, ModifierDef>();
  for (const m of selected) {
    const current = winners.get(m.group);
    if (!current || m.rank > current.rank) winners.set(m.group, m);
  }
  const applied: ModifierDef[] = [];
  const rejected: RejectedModifier[] = [];
  for (const m of selected) {
    const winner = winners.get(m.group)!;
    if (winner === m) applied.push(m);
    else rejected.push({ modifier: m, reason: t.comparator.warnings.weaker(winner.nameFr) });
  }
  return { applied, rejected };
}

export function optionApplies(option: WeaponOption, weapon: WeaponStats): boolean {
  if (!option.weaponTypes.includes(weapon.type)) return false;
  if (option.condition.phial !== undefined && option.condition.phial !== weapon.phial) return false;
  if (option.condition.shelling_type !== undefined && !(weapon.shellingType ?? "").startsWith(option.condition.shelling_type)) return false;
  return true;
}

/** Un modificateur s'applique au corps à corps (ranged = false) ou au tir selon sa portée (absente = les deux). */
export function modifierFits(m: ModifierDef, ranged: boolean): boolean {
  const scope = m.scope ?? "both";
  return scope === "both" || scope === (ranged ? "ranged" : "melee");
}

/**
 * Un modificateur est proposé pour une arme de classe `cls` (null = corps à corps) s'il en respecte la portée et,
 * pour un arc ou une fusarbalète, si son filtre de groupes de tirs (`shot_groups`) vise au moins une munition de cette classe
 * (ex. Artilleur ne vise que les munitions antiblindage : jamais proposé pour un arc).
 */
export function modifierOffered(m: ModifierDef, cls: WeaponClass | null, shots: readonly { weaponClass: WeaponClass; group: string }[]): boolean {
  if (!modifierFits(m, cls !== null)) return false;
  const groups = m.effects.shot_groups;
  if (cls === null || !groups) return true;
  return shots.some((s) => s.weaponClass === cls && groups.includes(s.group));
}
