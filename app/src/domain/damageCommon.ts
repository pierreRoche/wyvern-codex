// app/src/domain/damageCommon.ts — règles communes au corps à corps et au tir.
import {
  DAMAGE_ELEMENTS, type DamageConstants, type DamageRules, type DamageTotals, type Effects, type ModifierDef, type PartDamage,
  type RejectedModifier, type WeaponOption, type WeaponStats,
} from "./damageTypes";
import { modifierFits, stackModifiers } from "./modifierStack";
import type { Messages } from "../i18n";

export const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
export const product = (xs: number[]) => xs.reduce((a, b) => a * b, 1);
export const appliesTo = (e: Effects, element: string) => !e.element_types || e.element_types.includes(element);

/** Modificateurs cochés : inconnus et hors portée signalés puis ignorés, puis règles de cumul. */
export function selectModifiers(ids: readonly string[], rules: DamageRules, ranged: boolean, t: Messages):
  { applied: ModifierDef[]; rejected: RejectedModifier[]; warnings: string[] } {
  const byId = new Map(rules.modifiers.map((m) => [m.id, m]));
  const selected: ModifierDef[] = [];
  const warnings: string[] = [];
  for (const id of [...new Set(ids)]) {
    const def = byId.get(id);
    if (!def) warnings.push(t.comparator.warnings.unknownModifier(id));
    else if (!modifierFits(def, ranged)) warnings.push(t.comparator.warnings.modifierScope(def.nameFr, ranged));
    else selected.push(def);
  }
  return { ...stackModifiers(selected, t), warnings };
}

/** Attaque réelle (ordre MH4U-Tool) : (attaque affichée ÷ multiplicateur d'affichage + additions) × multiplicateurs. */
export function trueAttack(displayAttack: number, display: number, effects: readonly Effects[]): number {
  return (displayAttack / display + sum(effects.map((e) => e.attack_add ?? 0))) * product(effects.map((e) => e.attack_mult ?? 1));
}

/** Facteur moyen des coups critiques (affinité positive) ou faibles (affinité négative). */
export function critFactor(affinity: number, c: DamageConstants): number {
  return affinity >= 0
    ? 1 + (Math.min(affinity, 100) / 100) * (c.critMultiplier - 1)
    : 1 - (Math.min(-affinity, 100) / 100) * (1 - c.negativeCritMultiplier);
}

/** Produit des element_mult des modificateurs pour un élément, plafonné par element_mult_cap. */
export function modifierElementMult(applied: readonly ModifierDef[], element: string, c: DamageConstants): number {
  const mult = product(applied.map((m) => m.effects).filter((e) => appliesTo(e, element)).map((e) => e.element_mult ?? 1));
  return c.elementMultCap === undefined ? mult : Math.min(mult, c.elementMultCap);
}

/** Éléments de dégâts actifs de l'arme (valeur réelle) ; statuts ignorés ; élément à éveiller seulement avec Réveil. */
export function weaponElements(weapon: WeaponStats, applied: readonly ModifierDef[], option: WeaponOption | null,
  c: DamageConstants, warnings: string[], t: Messages): { type: string; value: number }[] {
  const effects = [...applied.map((m) => m.effects), ...(option ? [option.effects] : [])];
  const awaken = effects.some((e) => e.awaken);
  const out: { type: string; value: number }[] = [];
  for (const el of weapon.elements) {
    if (!(DAMAGE_ELEMENTS as readonly string[]).includes(el.type)) continue;
    if (el.awaken && !awaken) {
      warnings.push(t.comparator.warnings.awakenIgnored);
      continue;
    }
    // Plafond sur le produit des modificateurs ; l'option s'applique par-dessus, sans plafond.
    const optMult = option && appliesTo(option.effects, el.type) ? (option.effects.element_mult ?? 1) : 1;
    const adds = sum(effects.filter((e) => appliesTo(e, el.type)).map((e) => e.element_add ?? 0));
    out.push({ type: el.type, value: (el.value / c.elementDivisor) * modifierElementMult(applied, el.type, c) * optMult + adds });
  }
  return out;
}

/** Point faible : hitzone (et affinité, selon le jeu) d'un coup sur une partie. */
export function weakSpot(zone: number, affinity: number, weaknessExploit: boolean, c: DamageConstants): { zone: number; affinity: number } {
  const weak = weaknessExploit && zone >= c.weaknessExploit.threshold;
  return {
    zone: zone + (weak ? (c.weaknessExploit.hitzone_add ?? 0) : 0),
    affinity: affinity + (weak ? (c.weaknessExploit.affinity ?? 0) : 0),
  };
}

/** Défense de la quête : facteur final sur le brut, l'élément et les dégâts fixes de chaque partie (1 = aucune quête). */
export function applyDefense(parts: readonly PartDamage[], defense: number): PartDamage[] {
  return parts.map((p) => ({ ...p, raw: p.raw * defense, element: p.element * defense, fixed: p.fixed * defense, total: p.total * defense }));
}

/** Moyenne des parties (aucune partie : zéros). */
export function averageParts(parts: readonly PartDamage[]): DamageTotals {
  const n = parts.length || 1;
  return {
    raw: sum(parts.map((x) => x.raw)) / n,
    element: sum(parts.map((x) => x.element)) / n,
    fixed: sum(parts.map((x) => x.fixed)) / n,
    total: sum(parts.map((x) => x.total)) / n,
  };
}
