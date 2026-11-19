// app/src/domain/damage.ts
import { applyDefense, averageParts, critFactor, selectModifiers, sum, trueAttack, weakSpot, weaponElements } from "./damageCommon";
import type { Combo, DamageInput, DamageResult, DamageRules, Effects, Move, PartDamage, PartHitzones, WeaponOption, WeaponStats } from "./damageTypes";
import { optionApplies } from "./modifierStack";
import { pickMove } from "./moves";

/** Indices de couleur (0 = rouge … 6 = violet) présents dans la barre de tranchant. */
export function availableSharpness(weapon: WeaponStats, plus: boolean): number[] {
  if (!weapon.sharpness) return [];
  const bar = plus ? weapon.sharpness.plus1 : weapon.sharpness.base;
  return bar.map((v, i) => (v > 0 ? i : -1)).filter((i) => i >= 0);
}

/**
 * Dégâts par partie : par coup moyen de la combinaison (référence ou option), ou du coup choisi en entier (`input.moveId`,
 * cherché dans `moves`) ; `defense` = multiplicateur de défense de la quête, appliqué en dernier (1 = aucune quête).
 */
export function computeDamage(weapon: WeaponStats, input: DamageInput, parts: PartHitzones[], rules: DamageRules,
  moves: readonly Move[] = [], defense = 1): DamageResult {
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
  // Coup choisi : remplace la combinaison (celle de l'option comprise) ; introuvable → combinaison, avec un message.
  const picked = pickMove(input.moveId ?? null, moves, weapon.type);
  if (picked.warning) warnings.push(picked.warning);
  const move = picked.move;
  // Une combinaison n'est exigée que si aucun coup n'est utilisé ; sinon le coup tient lieu de combinaison dans le résultat.
  if (!combo && !move) return { ok: false, error: "Aucun combo de référence pour ce type d'arme." };
  const used: Combo = move ?? combo!;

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

  // Combinaison : un coup moyen ; coup choisi : tous ses impacts additionnés (élément et dégâts fixes à chaque impact).
  const count = move ? used.hits.length : 1;
  const out: PartDamage[] = parts.map((p) => {
    const raws = used.hits.map((hit) => {
      const spot = weakSpot(p.values[hit.type] ?? 0, affinity, weaknessExploit, c);
      return attack * (hit.mv / 100) * sharpRaw * critFactor(spot.affinity, c) * (spot.zone / 100);
    });
    const partAffinity = weakSpot(p.values[used.hits[0].type] ?? 0, affinity, weaknessExploit, c).affinity;
    // Moyenne sur tous les emplacements d'élément (statut compris : les lames doubles alternent les éléments à chaque coup).
    const element = elements.length
      ? (sum(elements.map((el) => el.value * sharpElem * ((p.values[el.type as keyof typeof p.values] ?? 0) / 100))) / weapon.elements.length) * used.elementMult * count
      : 0;
    const raw = move ? sum(raws) : sum(raws) / raws.length;
    const partFixed = fixed * count;
    return { part: p.part, raw, element, fixed: partFixed, total: raw + element + partFixed, affinity: partAffinity };
  });
  const final = applyDefense(out, defense);
  const estimate = rules.constantsEstimate || used.estimate || (option?.estimate ?? false) || applied.some((m) => m.estimate);
  return {
    ok: true, kind: "melee", combo: combo ?? used, move, defense, option, attack, affinity, elements, sharpness, maxSharpness, parts: final,
    average: averageParts(final), applied, rejected, warnings: [...new Set(warnings)], estimate,
  };
}
