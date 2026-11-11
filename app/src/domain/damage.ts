// app/src/domain/damage.ts
import {
  DAMAGE_ELEMENTS, type DamageInput, type DamageResult, type DamageRules, type Effects, type ModifierDef,
  type PartDamage, type PartHitzones, type WeaponOption, type WeaponStats,
} from "./damageTypes";
import { optionApplies, stackModifiers } from "./modifierStack";

/** Indices de couleur (0 = rouge … 6 = violet) présents dans la barre de tranchant. */
export function availableSharpness(weapon: WeaponStats, plus: boolean): number[] {
  if (!weapon.sharpness) return [];
  const bar = plus ? weapon.sharpness.plus1 : weapon.sharpness.base;
  return bar.map((v, i) => (v > 0 ? i : -1)).filter((i) => i >= 0);
}

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const product = (xs: number[]) => xs.reduce((a, b) => a * b, 1);
const appliesTo = (e: Effects, element: string) => !e.element_types || e.element_types.includes(element);

export function computeDamage(weapon: WeaponStats, input: DamageInput, parts: PartHitzones[], rules: DamageRules): DamageResult {
  const c = rules.constants;
  const display = c.displayMultiplier[weapon.type];
  if (display === undefined) return { ok: false, error: "Type d'arme non pris en charge par le comparateur." };
  const warnings: string[] = [];

  // Modificateurs cochés (inconnus signalés) puis règles de cumul.
  const byId = new Map(rules.modifiers.map((m) => [m.id, m]));
  const selected: ModifierDef[] = [];
  for (const id of [...new Set(input.modifierIds)]) {
    const def = byId.get(id);
    if (def) selected.push(def);
    else warnings.push(`Modificateur inconnu ignoré : ${id}.`);
  }
  const { applied, rejected } = stackModifiers(selected);

  // Option de mécanique.
  let option: WeaponOption | null = null;
  if (input.optionId) {
    const def = rules.options.find((o) => o.id === input.optionId);
    if (!def) warnings.push(`Option inconnue ignorée : ${input.optionId}.`);
    else if (!optionApplies(def, weapon)) warnings.push(`Option « ${def.nameFr} » non disponible pour cette arme : ignorée.`);
    else option = def;
  }
  const effects: Effects[] = [...applied.map((m) => m.effects), ...(option ? [option.effects] : [])];

  // Combo : celui de l'option, sinon le combo de référence du type.
  const comboId = option?.effects.combo;
  const combo = comboId
    ? rules.combos.find((k) => k.id === comboId)
    : rules.combos.find((k) => k.weaponType === weapon.type && k.isReference);
  if (!combo) return { ok: false, error: "Aucun combo de référence pour ce type d'arme." };

  // Attaque (ordre MH4U-Tool) : (base + additions) × multiplicateurs.
  const attack = (weapon.displayAttack / display + sum(effects.map((e) => e.attack_add ?? 0))) * product(effects.map((e) => e.attack_mult ?? 1));
  const affinity = weapon.affinity + sum(effects.map((e) => e.affinity_add ?? 0));
  const awaken = effects.some((e) => e.awaken);
  const weaknessExploit = effects.some((e) => e.weakness_exploit);

  // Éléments de dégâts actifs.
  const elements: { type: string; value: number }[] = [];
  for (const el of weapon.elements) {
    if (!(DAMAGE_ELEMENTS as readonly string[]).includes(el.type)) continue;
    if (el.awaken && !awaken) {
      warnings.push("Élément à éveiller ignoré (talent Réveil absent).");
      continue;
    }
    const mods = effects.filter((e) => appliesTo(e, el.type));
    // Plafond sur le produit des modificateurs ; l'option s'applique par-dessus, sans plafond.
    const modMult = product(applied.map((m) => m.effects).filter((e) => appliesTo(e, el.type)).map((e) => e.element_mult ?? 1));
    const optMult = option && appliesTo(option.effects, el.type) ? (option.effects.element_mult ?? 1) : 1;
    const mult = (c.elementMultCap === undefined ? modMult : Math.min(modMult, c.elementMultCap)) * optMult;
    elements.push({
      type: el.type,
      value: (el.value / c.elementDivisor) * mult + sum(mods.map((e) => e.element_add ?? 0)),
    });
  }

  // Tranchant.
  const plus = sum(effects.map((e) => e.sharpness_plus ?? 0)) >= 1;
  const colors = availableSharpness(weapon, plus);
  let sharpness: number | null = null;
  let maxSharpness: number | null = null;
  let sharpRaw = 1;
  let sharpElem = 1;
  if (!weapon.sharpness) {
    warnings.push("Tranchant inconnu : calcul sans multiplicateur de tranchant.");
  } else {
    maxSharpness = colors.length ? colors[colors.length - 1] : null;
    sharpness = input.sharpness ?? maxSharpness;
    if (sharpness === null || !colors.includes(sharpness)) return { ok: false, error: "Couleur de tranchant indisponible pour cette arme." };
    sharpRaw = c.sharpnessRaw[sharpness];
    sharpElem = c.sharpnessElement[sharpness];
  }

  const crit = (aff: number) =>
    aff >= 0 ? 1 + (Math.min(aff, 100) / 100) * (c.critMultiplier - 1) : 1 - (Math.min(-aff, 100) / 100) * (1 - c.negativeCritMultiplier);
  const fixedTable = option?.effects.fixed_damage_table;
  let fixed = 0;
  if (fixedTable) {
    const value = weapon.shellingType ? fixedTable[weapon.shellingType] : undefined;
    if (value === undefined) warnings.push("Dégâts fixes inconnus pour cet obus.");
    else fixed = value * (option?.effects.fixed_share ?? 1);
  }

  const out: PartDamage[] = parts.map((p) => {
    const raws = combo.hits.map((hit) => {
      const base = p.values[hit.type] ?? 0;
      const weak = weaknessExploit && base >= c.weaknessExploit.threshold;
      const zone = base + (weak ? (c.weaknessExploit.hitzone_add ?? 0) : 0);
      const aff = affinity + (weak ? (c.weaknessExploit.affinity ?? 0) : 0);
      return attack * (hit.mv / 100) * sharpRaw * crit(aff) * (zone / 100);
    });
    const firstZone = p.values[combo.hits[0].type] ?? 0;
    const partAffinity = affinity + (weaknessExploit && firstZone >= c.weaknessExploit.threshold ? (c.weaknessExploit.affinity ?? 0) : 0);
    // Moyenne sur tous les emplacements d'élément (statut compris : les lames doubles alternent les éléments à chaque coup).
    const element = elements.length
      ? (sum(elements.map((el) => el.value * sharpElem * ((p.values[el.type as keyof typeof p.values] ?? 0) / 100))) / weapon.elements.length) * combo.elementMult
      : 0;
    const raw = sum(raws) / raws.length;
    return { part: p.part, raw, element, fixed, total: raw + element + fixed, affinity: partAffinity };
  });
  const n = out.length || 1;
  const average = {
    raw: sum(out.map((x) => x.raw)) / n,
    element: sum(out.map((x) => x.element)) / n,
    fixed: sum(out.map((x) => x.fixed)) / n,
    total: sum(out.map((x) => x.total)) / n,
  };
  const estimate = rules.constantsEstimate || combo.estimate || (option?.estimate ?? false) || applied.some((m) => m.estimate);
  return {
    ok: true, combo, option, attack, affinity, elements, sharpness, maxSharpness, parts: out, average,
    applied, rejected, warnings: [...new Set(warnings)], estimate,
  };
}
