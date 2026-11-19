// app/src/domain/rangedDamage.ts — dégâts d'un tir complet (arcs et fusarbalètes).
import {
  applyDefense, averageParts, critFactor, modifierElementMult, product, selectModifiers, sum, trueAttack, weakSpot, weaponElements,
} from "./damageCommon";
import type {
  DamageRules, Effects, PartDamage, PartHitzones, PartKey, RangedCoating, RangedInput, RangedLoadout, RangedResult, RangedRules,
  ShotHit, WeaponClass, WeaponShot, WeaponStats,
} from "./damageTypes";

export function weaponClassOf(type: string): WeaponClass | null {
  if (type === "bow") return "bow";
  if (type === "light_bowgun" || type === "heavy_bowgun") return "bowgun";
  return null;
}

/** Tir retenu : celui demandé s'il existe sur l'arme, sinon le premier, avec un message. */
export function pickShot(cls: WeaponClass, loadout: RangedLoadout, choice: { shotId: string | null; charge: number | null },
  shotName: (id: string) => string): { shot: WeaponShot | null; warning: string | null } {
  const first = loadout.shots[0] ?? null;
  if (!first) return { shot: null, warning: null };
  if (cls === "bow") {
    if (choice.charge === null) return { shot: first, warning: null };
    const found = loadout.shots.find((s) => s.position === choice.charge);
    return found ? { shot: found, warning: null } : { shot: first, warning: `Niveau de charge ${choice.charge} absent de cet arc : niveau ${first.position} utilisé.` };
  }
  if (choice.shotId === null) return { shot: first, warning: null };
  const found = loadout.shots.find((s) => s.shotId === choice.shotId);
  return found
    ? { shot: found, warning: null }
    : { shot: first, warning: `Munition « ${shotName(choice.shotId)} » absente de cette arme : « ${shotName(first.shotId)} » utilisée.` };
}

/** Dégâts d'un tir complet par partie ; `defense` = multiplicateur de défense de la quête, appliqué en dernier (1 = aucune quête). */
export function computeRangedDamage(weapon: WeaponStats, loadout: RangedLoadout, input: RangedInput, parts: PartHitzones[],
  rules: DamageRules, ranged: RangedRules, defense = 1): RangedResult {
  const cls = weaponClassOf(weapon.type);
  if (!cls) return { ok: false, error: "Arme de corps à corps : pas de calcul de tir." };
  const c = rules.constants;
  const display = c.displayMultiplier[weapon.type];
  if (display === undefined) return { ok: false, error: "Type d'arme non pris en charge par le comparateur." };
  const byId = new Map(ranged.shots.map((s) => [s.id, s]));
  const name = (id: string) => byId.get(id)?.nameFr ?? id;
  const picked = pickShot(cls, loadout, input, name);
  if (!picked.shot) return { ok: false, error: cls === "bow" ? "Aucun niveau de charge connu pour cet arc." : "Aucune munition connue pour cette arme." };
  const weaponShot = picked.shot;
  const shot = byId.get(weaponShot.shotId);
  if (!shot) return { ok: false, error: "Tir absent des règles : reconstruire la base avec le pipeline." };

  const { applied, rejected, warnings } = selectModifiers(input.modifierIds, rules, true);
  if (picked.warning) warnings.unshift(picked.warning);

  // Enrobage : arcs seulement, et seulement s'il est disponible sur l'arc.
  let coating: RangedCoating | null = null;
  if (cls === "bow" && input.coatingId !== null) {
    const def = ranged.coatings.find((x) => x.id === input.coatingId);
    if (def && loadout.coatingIds.includes(def.id)) coating = def;
    else warnings.push(`Enrobage « ${def?.nameFr ?? input.coatingId} » indisponible pour cet arc : ignoré.`);
  }

  const effects = applied.map((m) => m.effects);
  const attack = trueAttack(weapon.displayAttack, display, effects);
  const affinity = weapon.affinity + sum(effects.map((e) => e.affinity_add ?? 0));
  const weaknessExploit = effects.some((e) => e.weakness_exploit);
  // Correction du brut propre au type d'arme (fusarbalètes) ; ne touche ni l'élément ni les dégâts fixes.
  const rawCorrection = ranged.constants.rawCorrection[weapon.type] ?? 1;
  const forShot = (e: Effects) => !e.shot_groups || e.shot_groups.includes(shot.group);
  const shotMult = product(effects.filter(forShot).map((e) => e.shot_mult_by_class?.[cls] ?? e.shot_mult ?? 1));
  const fixedMult = product(effects.filter(forShot).map((e) => e.fixed_mult ?? 1));
  const distances = shot.criticalDistance === true ? ranged.constants.criticalDistance : shot.criticalDistance;
  const distance = distances === false ? 1 : input.outOfRange ? distances.outside : distances.inside;
  const level = weaponShot.position - 1;
  const chargeRaw = cls === "bow" ? (ranged.constants.bowCharge.raw[level] ?? 1) : 1;
  const chargeElement = cls === "bow" ? (ranged.constants.bowCharge.element[level] ?? 1) : 1;
  const coatRaw = coating?.effects.raw_mult ?? 1;
  const coatElement = coating?.effects.element_mult ?? 1;
  const bowElements = cls === "bow" ? weaponElements(weapon, applied, null, c, warnings) : [];

  // Nombre d'impacts choisi (fusarbalètes) : il remplace celui de la première composante du tir.
  const hits: ShotHit[] = shot.hits.map((h, i) => (i === 0 && cls === "bowgun" && input.hits !== null ? { ...h, count: input.hits } : h));
  const impacts = sum(hits.map((h) => h.count));
  if (hits.length === 0) warnings.push(`« ${shot.nameFr} » ne fait pas de dégâts.`);
  const ammoElement = (h: ShotHit): number => {
    if (!h.element || h.element.mode === "weapon" || h.element.type === null) return 0;
    const base = h.element.mode === "attack" ? attack * h.element.value : h.element.value;
    return base * modifierElementMult(applied, h.element.type, c);
  };

  const out: PartDamage[] = parts.map((p) => {
    const spot = weakSpot(p.values.shot ?? 0, affinity, weaknessExploit, c);
    const crit = critFactor(spot.affinity, c);
    const bowElement = bowElements.length
      ? sum(bowElements.map((el) => el.value * ((p.values[el.type as PartKey] ?? 0) / 100))) / weapon.elements.length
      : 0;
    let raw = 0;
    let element = 0;
    let fixed = 0;
    for (const h of hits) {
      raw += h.count * attack * (h.mv / 100) * rawCorrection * crit * (spot.zone / 100) * distance * coatRaw * shotMult * chargeRaw;
      if (h.element?.mode === "weapon") element += h.count * h.element.value * bowElement * coatElement * chargeElement;
      else if (h.element && h.element.type !== null) element += h.count * ammoElement(h) * ((p.values[h.element.type] ?? 0) / 100) * coatElement * chargeElement;
      fixed += h.count * h.fixed * fixedMult;
    }
    return { part: p.part, raw, element, fixed, total: raw + element + fixed, affinity: spot.affinity };
  });
  const final = applyDefense(out, defense);
  const elements = cls === "bow"
    ? bowElements
    : hits.filter((h) => h.element && h.element.type !== null).map((h) => ({ type: h.element!.type as string, value: ammoElement(h) }));
  // La correction du brut ne vaut que pour les fusarbalètes : un arc n'est jamais « estimé » à cause d'elle.
  const estimate = rules.constantsEstimate || ranged.constantsEstimate || (cls === "bowgun" && ranged.rawCorrectionEstimate)
    || shot.estimate || (coating?.estimate ?? false) || applied.some((m) => m.estimate);
  return {
    ok: true, kind: "ranged", shot, weaponShot, coating, impacts, defense, attack, affinity, elements, parts: final, average: averageParts(final),
    applied, rejected, warnings: [...new Set(warnings)], estimate,
  };
}
