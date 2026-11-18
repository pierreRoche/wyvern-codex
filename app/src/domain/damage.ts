// app/src/domain/damage.ts
import { critFactor, selectModifiers, sum, trueAttack, weakSpot, weaponElements } from "./damageCommon";
import type { DamageInput, DamageResult, DamageRules, Effects, PartDamage, PartHitzones, WeaponOption, WeaponStats } from "./damageTypes";
import { optionApplies } from "./modifierStack";

/** Indices de couleur (0 = rouge … 6 = violet) présents dans la barre de tranchant. */
export function availableSharpness(weapon: WeaponStats, plus: boolean): number[] {
  if (!weapon.sharpness) return [];
  const bar = plus ? weapon.sharpness.plus1 : weapon.sharpness.base;
  return bar.map((v, i) => (v > 0 ? i : -1)).filter((i) => i >= 0);
}

export function computeDamage(weapon: WeaponStats, input: DamageInput, parts: PartHitzones[], rules: DamageRules): DamageResult {
  const c = rules.constants;
  const display = c.displayMultiplier[weapon.type];
  if (display === undefined) return { ok: false, error: "Type d'arme non pris en charge par le comparateur." };

  // Modificateurs cochés (inconnus et réservés au tir signalés) puis règles de cumul.
  const { applied, rejected, warnings } = selectModifiers(input.modifierIds, rules, false);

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

  const attack = trueAttack(weapon.displayAttack, display, effects);
  const affinity = weapon.affinity + sum(effects.map((e) => e.affinity_add ?? 0));
  const weaknessExploit = effects.some((e) => e.weakness_exploit);
  const elements = weaponElements(weapon, applied, option, c, warnings);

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

  const fixedTable = option?.effects.fixed_damage_table;
  let fixed = 0;
  if (fixedTable) {
    const value = weapon.shellingType ? fixedTable[weapon.shellingType] : undefined;
    if (value === undefined) warnings.push("Dégâts fixes inconnus pour cet obus.");
    else fixed = value * (option?.effects.fixed_share ?? 1);
  }

  const out: PartDamage[] = parts.map((p) => {
    const raws = combo.hits.map((hit) => {
      const spot = weakSpot(p.values[hit.type] ?? 0, affinity, weaknessExploit, c);
      return attack * (hit.mv / 100) * sharpRaw * critFactor(spot.affinity, c) * (spot.zone / 100);
    });
    const partAffinity = weakSpot(p.values[combo.hits[0].type] ?? 0, affinity, weaknessExploit, c).affinity;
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
    ok: true, kind: "melee", combo, option, attack, affinity, elements, sharpness, maxSharpness, parts: out, average,
    applied, rejected, warnings: [...new Set(warnings)], estimate,
  };
}
