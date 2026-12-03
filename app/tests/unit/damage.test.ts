// app/tests/unit/damage.test.ts
import { describe, expect, it } from "vitest";
import { availableSharpness, computeDamage as computeDamageWith } from "../../src/domain/damage";
import { en } from "../../src/i18n/en";
import { fr } from "../../src/i18n/fr";
import type { DamageInput, DamageRules, ModifierDef, PartHitzones, WeaponOption, WeaponStats } from "../../src/domain/damageTypes";

/** Calcul avec les textes français (les attentes de ce fichier sont en français). */
const computeDamage = (w: WeaponStats, i: DamageInput, p: PartHitzones[], r: DamageRules) => computeDamageWith(w, i, p, r, fr);

const m = (id: string, effects: ModifierDef["effects"], group = id, rank = 1, nameFr = id): ModifierDef =>
  ({ id, kind: "other", skillId: null, nameFr, group, rank, effects, estimate: false });
const phialOpt: WeaponOption = { id: "phial", nameFr: "Hache, fiole Élément", weaponTypes: ["charge_blade"], condition: { phial: "Element" }, effects: { combo: "cb_axe", element_mult: 1.3 }, estimate: false };
const shellOpt: WeaponOption = { id: "shell", nameFr: "Obus", weaponTypes: ["charge_blade"], condition: {}, effects: { fixed_damage_table: { "Normal 4": 30 }, fixed_share: 0.5 }, estimate: false };

const RULES: DamageRules = {
  constants: {
    displayMultiplier: { charge_blade: 3.6, dual_blades: 1.4 },
    sharpnessRaw: [0.5, 0.75, 1.0, 1.05, 1.2, 1.32, 1.45],
    sharpnessElement: [0.25, 0.5, 0.75, 1.0, 1.0625, 1.125, 1.2],
    critMultiplier: 1.25, negativeCritMultiplier: 0.75, elementDivisor: 10, weaknessExploit: { threshold: 45, affinity: 50 },
  },
  constantsEstimate: false,
  combos: [
    { id: "cb_sword", weaponType: "charge_blade", nameFr: "Épée", hits: [{ mv: 20, type: "cut" }, { mv: 30, type: "cut" }], elementMult: 1, isReference: true, estimate: false },
    { id: "cb_axe", weaponType: "charge_blade", nameFr: "Hache", hits: [{ mv: 40, type: "cut" }], elementMult: 1, isReference: false, estimate: false },
    { id: "db", weaponType: "dual_blades", nameFr: "Combo", hits: [{ mv: 10, type: "cut" }], elementMult: 0.7, isReference: true, estimate: true },
  ],
  modifiers: [
    m("aff40", { affinity_add: 40 }), m("affm20", { affinity_add: -20 }), m("we", { weakness_exploit: true }),
    m("sharp", { sharpness_plus: 1 }), m("atk", { attack_add: 10 }), m("mult", { attack_mult: 1.2 }),
    m("demon", { attack_add: 3 }, "demondrug", 1, "Démoniaque"), m("mega", { attack_add: 5 }, "demondrug", 2, "Méga démoniaque"),
    m("awaken", { awaken: true }), m("fireUp", { element_mult: 1.1, element_add: 4, element_types: ["fire"] }),
    { ...m("est", { attack_add: 1 }), estimate: true },
  ],
  options: [phialOpt, shellOpt],
};

const cb = (over: Partial<WeaponStats> = {}): WeaponStats => ({
  id: "w", nameFr: "Volto", type: "charge_blade", displayAttack: 720, affinity: 0,
  elements: [{ type: "ice", value: 300, awaken: false }],
  sharpness: { base: [5, 5, 5, 5, 5, 0, 0], plus1: [5, 5, 5, 5, 5, 5, 0] }, phial: "Element", shellingType: "Normal 4", ...over,
});
const hz = (part: string, cut: number | null, ice: number | null, fire: number | null = 0): PartHitzones =>
  ({ part, values: { cut, impact: cut, shot: cut, fire, water: 0, thunder: 0, ice, dragon: 0 } });
const HEAD = hz("Tête", 65, 10, 10);
const TAIL = hz("Queue", 40, 20, 20);
const input = (over: Partial<DamageInput> = {}): DamageInput => ({ sharpness: null, optionId: null, modifierIds: [], ...over });

function ok(r: ReturnType<typeof computeDamage>) {
  if (!r.ok) throw new Error(r.error);
  return r;
}

describe("moteur de dégâts", () => {
  it("cas de base : attaque réelle, meilleure couleur, brut et élément", () => {
    const r = ok(computeDamage(cb(), input(), [HEAD], RULES));
    expect(r.attack).toBeCloseTo(200);
    expect(r.sharpness).toBe(4);
    expect(r.parts[0].raw).toBeCloseTo(39);
    expect(r.parts[0].element).toBeCloseTo(3.1875);
    expect(r.parts[0].total).toBeCloseTo(42.1875);
    expect(r.combo.id).toBe("cb_sword");
  });
  it("couleur plus basse choisie ; couleur indisponible refusée", () => {
    const r = ok(computeDamage(cb(), input({ sharpness: 3 }), [HEAD], RULES));
    expect(r.parts[0].raw).toBeCloseTo(34.125);
    expect(r.parts[0].element).toBeCloseTo(3);
    expect(computeDamage(cb(), input({ sharpness: 5 }), [HEAD], RULES)).toEqual({ ok: false, error: "Couleur de tranchant indisponible pour cette arme." });
  });
  it("Tranchant +1 : barre plus1, couleur blanche", () => {
    const r = ok(computeDamage(cb(), input({ modifierIds: ["sharp"] }), [HEAD], RULES));
    expect(r.sharpness).toBe(5);
    expect(r.parts[0].raw).toBeCloseTo(42.9);
    expect(r.parts[0].element).toBeCloseTo(3.375);
    expect(availableSharpness(cb(), true)).toEqual([0, 1, 2, 3, 4, 5]);
  });
  it("affinité positive et négative", () => {
    expect(ok(computeDamage(cb(), input({ modifierIds: ["aff40"] }), [HEAD], RULES)).parts[0].raw).toBeCloseTo(42.9);
    const neg = ok(computeDamage(cb(), input({ modifierIds: ["affm20"] }), [HEAD], RULES));
    expect(neg.parts[0].raw).toBeCloseTo(37.05);
    expect(neg.parts[0].affinity).toBe(-20);
  });
  it("Point faible : seulement si la hitzone atteint le seuil", () => {
    const r = ok(computeDamage(cb(), input({ modifierIds: ["we"] }), [HEAD, TAIL], RULES));
    expect(r.parts[0].raw).toBeCloseTo(43.875);
    expect(r.parts[0].affinity).toBe(50);
    expect(r.parts[1].raw).toBeCloseTo(200 * 0.25 * 1.2 * 0.4);
    expect(r.parts[1].affinity).toBe(0);
  });
  it("Point faible façon MH4U : +5 de hitzone au-dessus du seuil", () => {
    const mh4u = { ...RULES, constants: { ...RULES.constants, weaknessExploit: { threshold: 45, hitzone_add: 5 } } };
    const r = ok(computeDamage(cb(), input({ modifierIds: ["we"] }), [HEAD, TAIL], mh4u));
    expect(r.parts[0].raw).toBeCloseTo(200 * 0.25 * 1.2 * 0.70);
    expect(r.parts[0].affinity).toBe(0);
    expect(r.parts[1].raw).toBeCloseTo(200 * 0.25 * 1.2 * 0.4);
  });
  it("additions puis multiplicateurs sur l'attaque", () => {
    const r = ok(computeDamage(cb(), input({ modifierIds: ["atk", "mult"] }), [HEAD], RULES));
    expect(r.attack).toBeCloseTo(252);
    expect(r.parts[0].raw).toBeCloseTo(49.14);
  });
  it("modificateur coché en double : appliqué une seule fois", () => {
    const r = ok(computeDamage(cb(), input({ modifierIds: ["atk", "atk"] }), [HEAD], RULES));
    expect(r.attack).toBeCloseTo(210);
  });
  it("plafond élémentaire : modificateurs plafonnés, option par-dessus", () => {
    const capped: DamageRules = {
      ...RULES,
      constants: { ...RULES.constants, elementMultCap: 1.2 },
      modifiers: [...RULES.modifiers, m("e11", { element_mult: 1.1 }), m("e12", { element_mult: 1.2 })],
    };
    const w = cb({ elements: [{ type: "ice", value: 300, awaken: false }] });
    const base = ok(computeDamage(w, input(), [HEAD], capped)).elements[0].value;
    const two = ok(computeDamage(w, input({ modifierIds: ["e11", "e12"] }), [HEAD], capped)).elements[0].value;
    expect(two).toBeCloseTo(base * 1.2);
    const withOpt = ok(computeDamage(w, input({ modifierIds: ["e11", "e12"], optionId: "phial" }), [HEAD], capped)).elements[0].value;
    expect(withOpt).toBeCloseTo(base * 1.2 * 1.3);
  });
  it("cumul : seul le Méga démoniaque compte", () => {
    const r = ok(computeDamage(cb(), input({ modifierIds: ["demon", "mega"] }), [HEAD], RULES));
    expect(r.attack).toBeCloseTo(205);
    expect(r.rejected[0].reason).toBe("Méga démoniaque plus fort (même groupe)");
  });
  it("élément à éveiller : ignoré sans Réveil, compté avec", () => {
    const w = cb({ elements: [{ type: "ice", value: 300, awaken: true }] });
    const off = ok(computeDamage(w, input(), [HEAD], RULES));
    expect(off.parts[0].element).toBe(0);
    expect(off.warnings).toContain("Élément à éveiller ignoré (talent Réveil absent).");
    expect(ok(computeDamage(w, input({ modifierIds: ["awaken"] }), [HEAD], RULES)).parts[0].element).toBeCloseTo(3.1875);
  });
  it("double élément : moyenne des deux, × élément du combo", () => {
    const db: WeaponStats = { id: "d", nameFr: "Lames", type: "dual_blades", displayAttack: 280, affinity: 0, elements: [{ type: "fire", value: 200, awaken: false }, { type: "ice", value: 200, awaken: false }], sharpness: { base: [5, 5, 5, 5, 5, 0, 0], plus1: [5, 5, 5, 5, 5, 5, 0] }, phial: null, shellingType: null };
    const r = ok(computeDamage(db, input(), [hz("P", 50, 20, 10)], RULES));
    expect(r.parts[0].element).toBeCloseTo(((20 * 1.0625 * 0.1) + (20 * 1.0625 * 0.2)) / 2 * 0.7);
    expect(r.estimate).toBe(true);
  });
  it("élément + statut (lames doubles) : le dégât d'élément est partagé entre les deux emplacements", () => {
    const db: WeaponStats = { id: "d", nameFr: "Casseurs", type: "dual_blades", displayAttack: 280, affinity: 0, elements: [{ type: "fire", value: 410, awaken: false }, { type: "poison", value: 210, awaken: false }], sharpness: { base: [5, 5, 5, 5, 5, 0, 0], plus1: [5, 5, 5, 5, 5, 5, 0] }, phial: null, shellingType: null };
    const r = ok(computeDamage(db, input(), [hz("P", 50, 20, 30)], RULES));
    expect(r.parts[0].element).toBeCloseTo((41 * 1.0625 * 0.3) / 2 * 0.7);
  });
  it("élément de statut ignoré", () => {
    const r = ok(computeDamage(cb({ elements: [{ type: "paralysis", value: 300, awaken: false }] }), input(), [HEAD], RULES));
    expect(r.parts[0].element).toBe(0);
    expect(r.elements).toEqual([]);
  });
  it("bonus élémentaire limité à son élément", () => {
    expect(ok(computeDamage(cb(), input({ modifierIds: ["fireUp"] }), [HEAD], RULES)).parts[0].element).toBeCloseTo(3.1875);
    const fire = cb({ elements: [{ type: "fire", value: 300, awaken: false }] });
    expect(ok(computeDamage(fire, input({ modifierIds: ["fireUp"] }), [HEAD], RULES)).elements[0].value).toBeCloseTo(30 * 1.1 + 4);
  });
  it("option : combo de remplacement et multiplicateur d'élément ; condition non remplie ignorée", () => {
    const r = ok(computeDamage(cb(), input({ optionId: "phial" }), [HEAD], RULES));
    expect(r.combo.id).toBe("cb_axe");
    expect(r.parts[0].raw).toBeCloseTo(62.4);
    expect(r.parts[0].element).toBeCloseTo(4.14375);
    const impact = ok(computeDamage(cb({ phial: "Impact" }), input({ optionId: "phial" }), [HEAD], RULES));
    expect(impact.option).toBeNull();
    expect(impact.warnings).toContain("Option « Hache, fiole Élément » non disponible pour cette arme : ignorée.");
  });
  it("dégâts fixes (obus)", () => {
    const r = ok(computeDamage(cb(), input({ optionId: "shell" }), [HEAD], RULES));
    expect(r.parts[0].fixed).toBeCloseTo(15);
    expect(r.parts[0].total).toBeCloseTo(42.1875 + 15);
  });
  it("arme sans tranchant : multiplicateurs neutres et avertissement", () => {
    const r = ok(computeDamage(cb({ sharpness: null }), input(), [HEAD], RULES));
    expect(r.sharpness).toBeNull();
    expect(r.parts[0].raw).toBeCloseTo(200 * 0.25 * 0.65);
    expect(r.warnings).toContain("Tranchant inconnu : calcul sans multiplicateur de tranchant.");
  });
  it("modificateur inconnu signalé ; hitzone NULL = 0 ; moyenne des parties ; estimation propagée", () => {
    const wing: PartHitzones = { part: "Aile", values: { cut: null, impact: null, shot: null, fire: null, water: null, thunder: null, ice: null, dragon: null } };
    const r = ok(computeDamage(cb(), input({ modifierIds: ["absent", "est"] }), [HEAD, wing], RULES));
    expect(r.warnings).toContain("Modificateur inconnu ignoré : absent.");
    expect(r.parts[1].total).toBe(0);
    expect(r.average.total).toBeCloseTo(r.parts[0].total / 2);
    expect(r.estimate).toBe(true);
  });
  it("modificateur réservé au tir : ignoré au corps à corps, avec un message", () => {
    const rules: DamageRules = { ...RULES, modifiers: [...RULES.modifiers, { ...m("tir", { attack_add: 50 }, "tir", 1, "Normale/Rapide +"), scope: "ranged" }] };
    const r = ok(computeDamage(cb(), input({ modifierIds: ["tir", "atk"] }), [HEAD], rules));
    expect(r.kind).toBe("melee");
    expect(r.attack).toBeCloseTo(210);
    expect(r.applied.map((x) => x.id)).toEqual(["atk"]);
    expect(r.warnings).toContain("« Normale/Rapide + » ne s'applique pas au corps à corps : ignoré.");
  });
  it("type d'arme non pris en charge ; pas de combo", () => {
    expect(computeDamage(cb({ type: "bow" }), input(), [HEAD], RULES)).toEqual({ ok: false, error: "Type d'arme non pris en charge par le comparateur." });
    expect(computeDamage(cb(), input(), [HEAD], { ...RULES, combos: [] })).toEqual({ ok: false, error: "Aucun combo de référence pour ce type d'arme." });
  });
  it("en anglais : avertissements et erreurs", () => {
    const rules: DamageRules = { ...RULES, modifiers: [...RULES.modifiers, { ...m("tir", { attack_add: 50 }, "tir", 1, "Normale/Rapide +"), scope: "ranged" }] };
    const r = ok(computeDamageWith(cb(), input({ modifierIds: ["tir", "ghost"], optionId: "nope" }), [HEAD], rules, en));
    expect(r.warnings).toContain("“Normale/Rapide +” does not apply to melee: ignored.");
    expect(r.warnings).toContain("Unknown modifier ignored: ghost.");
    expect(r.warnings).toContain("Unknown option ignored: nope.");
    expect(computeDamageWith(cb({ type: "bow" }), input(), [HEAD], RULES, en)).toEqual({ ok: false, error: "Weapon type not supported by the comparator." });
    expect(computeDamageWith(cb(), input(), [HEAD], { ...RULES, combos: [] }, en)).toEqual({ ok: false, error: "No reference combo for this weapon type." });
    expect(computeDamageWith(cb(), input({ sharpness: 5 }), [HEAD], RULES, en)).toEqual({ ok: false, error: "Sharpness color not available for this weapon." });
  });
});
