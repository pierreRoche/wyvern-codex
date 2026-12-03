// app/tests/unit/rangedDamage.test.ts
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type {
  CoatingEffects, DamageRules, Distance, Effects, ModifierDef, PartHitzones, PartKey, RangedInput, RangedLoadout, RangedRules,
  RangedShot, ShotHit, WeaponClass, WeaponElement, WeaponStats,
} from "../../src/domain/damageTypes";
import { computeRangedDamage as computeRangedWith, pickShot as pickShotWith, weaponClassOf } from "../../src/domain/rangedDamage";
import { en } from "../../src/i18n/en";
import { fr } from "../../src/i18n/fr";

/** Calcul et choix de tir avec les textes français (les attentes de ce fichier sont en français). */
const computeRangedDamage = (w: WeaponStats, l: RangedLoadout, i: RangedInput, p: PartHitzones[], r: DamageRules, g: RangedRules) =>
  computeRangedWith(w, l, i, p, r, g, fr);
const pickShot = (cls: WeaponClass, l: RangedLoadout, c: { shotId: string | null; charge: number | null }, n: (id: string) => string) =>
  pickShotWith(cls, l, c, n, fr);

// Règles de test : attaque réelle 200 pour les deux armes ; correction du brut des fusarbalètes : légère × 1,3, lourde × 1,48, arc × 1.
const m = (id: string, effects: Effects, nameFr = id, scope: ModifierDef["scope"] = "both", estimate = false): ModifierDef =>
  ({ id, kind: "other", skillId: null, nameFr, group: id, rank: 1, effects, estimate, scope });
const RULES: DamageRules = {
  constants: {
    displayMultiplier: { light_bowgun: 1.3, heavy_bowgun: 1.5, bow: 1.2, charge_blade: 3.6 },
    sharpnessRaw: [0.5, 0.75, 1.0, 1.05, 1.2, 1.32, 1.45],
    sharpnessElement: [0.25, 0.5, 0.75, 1.0, 1.0625, 1.125, 1.2],
    critMultiplier: 1.25, negativeCritMultiplier: 0.75, elementDivisor: 10, weaknessExploit: { threshold: 45, hitzone_add: 5 },
    elementMultCap: 1.2,
  },
  constantsEstimate: false,
  combos: [],
  modifiers: [
    m("atk", { attack_add: 10 }), m("aff100", { affinity_add: 100 }), m("we", { weakness_exploit: true }),
    m("normalUp", { shot_mult: 1.1, shot_groups: ["normal"] }, "Normale/Rapide +", "ranged"),
    m("bomb", { fixed_mult: 1.3, shot_groups: ["crag"] }, "Bombardier", "ranged"),
    m("elemUp", { element_mult: 1.1 }), m("sharp", { sharpness_plus: 1 }, "Tranchant +1", "melee"),
    m("pelletUp", { shot_mult: 1.2, shot_groups: ["pellet"], shot_mult_by_class: { bow: 1.3 } }, "Plomb/Dispers. +", "ranged"),
  ],
  options: [],
};
const shot = (id: string, weaponClass: WeaponClass, nameFr: string, group: string, hits: Partial<ShotHit>[],
  over: Partial<RangedShot> = {}): RangedShot => ({
  id, weaponClass, ghs: id, nameFr, group, criticalDistance: true, estimate: false,
  hits: hits.map((h) => ({ count: 1, mv: 0, fixed: 0, element: null, ...h })), ...over,
});
const RANGED: RangedRules = {
  constants: {
    criticalDistance: { inside: 1, outside: 0.8 },
    bowCharge: { raw: [0.4, 1, 1.5, 1.85], element: [0.7, 0.85, 1, 1.125] },
    rawCorrection: { bow: 1, light_bowgun: 1.3, heavy_bowgun: 1.48 },
    starNote: { bow: "Niveau débloqué par un talent.", bowgun: "Munition chargeable avec un talent." },
  },
  constantsEstimate: false,
  rawCorrectionEstimate: false,
  shots: [
    shot("n2", "bowgun", "Munit. normale NV2", "normal", [{ mv: 12 }]),
    shot("p1", "bowgun", "Balle perçante NV1", "pierce", [{ count: 3, mv: 10 }]),
    shot("p3", "bowgun", "Balle perçante NV3", "pierce", [{ count: 6, mv: 7 }]),
    shot("pel2", "bowgun", "Grenaille NV2", "pellet", [{ count: 4, mv: 5 }], { criticalDistance: { inside: 1, outside: 0.5 } }),
    shot("fire", "bowgun", "Munition de feu", "element", [{ mv: 5, element: { type: "fire", mode: "fixed", value: 45 } }], { estimate: true }),
    shot("ice", "bowgun", "Munition de glace", "element", [{ mv: 5, element: { type: "ice", mode: "attack", value: 0.25 } }]),
    shot("crag", "bowgun", "Antiblindage NV1", "crag", [{ mv: 10, fixed: 30, element: { type: "fire", mode: "fixed", value: 5 } }]),
    shot("paint", "bowgun", "Paintball", "support", []),
    shot("r3", "bow", "Rapide NV3", "normal", [
      { mv: 12, element: { type: null, mode: "weapon", value: 1 } },
      { mv: 4, element: { type: null, mode: "weapon", value: 0.5 } },
      { mv: 3, element: { type: null, mode: "weapon", value: 0.5 } },
    ]),
    shot("s2", "bow", "Flèches dispersées NV2", "pellet", [{ mv: 10 }]),
  ],
  coatings: [
    { id: "power", ghs: "Power", nameFr: "Fiole de force", effects: { raw_mult: 1.5 }, estimate: false },
    { id: "poison", ghs: "Poison", nameFr: "Fiole de poison", effects: {}, estimate: false },
    { id: "close", ghs: "C. Range", nameFr: "Fiole de combat", effects: { raw_mult: 1.2 }, estimate: false },
  ],
};
const weapon = (type: string, displayAttack: number, elements: WeaponElement[] = []): WeaponStats =>
  ({ id: type, nameFr: type, type, displayAttack, affinity: 0, elements, sharpness: null, phial: null, shellingType: null });
const LBG = weapon("light_bowgun", 260); // attaque réelle 200
const HBG = weapon("heavy_bowgun", 300); // attaque réelle 200
const BOW = weapon("bow", 240, [{ type: "fire", value: 200, awaken: false }]); // attaque réelle 200, feu réel 20
const LBG_LOAD: RangedLoadout = {
  shots: ["n2", "p3", "pel2", "fire", "ice", "crag", "paint"].map((shotId, i) => ({ position: i + 1, shotId, capacity: 2, starred: shotId === "p3" })),
  coatingIds: [],
};
const BOW_LOAD: RangedLoadout = {
  shots: [1, 2, 3, 4].map((position) => ({ position, shotId: "r3", capacity: null, starred: position === 4 })),
  coatingIds: ["power", "poison"],
};
const BOW_SPREAD_LOAD: RangedLoadout = {
  shots: [1, 2].map((position) => ({ position, shotId: "s2", capacity: null, starred: false })),
  coatingIds: [],
};
const hz = (part: string, shotZone: number | null, fire: number, ice: number): PartHitzones =>
  ({ part, values: { cut: 65, impact: 65, shot: shotZone, fire, water: 0, thunder: 0, ice, dragon: 0 } });
const HEAD = hz("Tête", 50, 20, 10);
const TAIL = hz("Queue", 30, 10, 0);
const input = (over: Partial<RangedInput> = {}): RangedInput =>
  ({ shotId: null, charge: null, coatingId: null, hits: null, outOfRange: false, modifierIds: [], ...over });

function ok(r: ReturnType<typeof computeRangedDamage>) {
  if (!r.ok) throw new Error(r.error);
  return r;
}
const run = (w: WeaponStats, load: RangedLoadout, over: Partial<RangedInput>, parts: PartHitzones[] = [HEAD], ranged: RangedRules = RANGED) =>
  ok(computeRangedDamage(w, load, input(over), parts, RULES, ranged));
const withCorrection = (rawCorrection: Record<string, number>): RangedRules => ({ ...RANGED, constants: { ...RANGED.constants, rawCorrection } });

describe("dégâts d'un tir complet", () => {
  it("Munit. normale NV2 sur la tête : brut seul, 1 impact", () => {
    const r = run(LBG, LBG_LOAD, { shotId: "n2" });
    expect(r.kind).toBe("ranged");
    expect(r.attack).toBeCloseTo(200);
    expect(r.parts[0].raw).toBeCloseTo(15.6); // 200 × 12/100 × 1,3 × 50/100
    expect(r.parts[0].element).toBe(0);
    expect(r.parts[0].fixed).toBe(0);
    expect(r.parts[0].total).toBeCloseTo(15.6);
    expect(r.impacts).toBe(1);
    expect(r.shot.id).toBe("n2");
    expect(r.estimate).toBe(false);
    expect(r.warnings).toEqual([]);
  });
  it("distance critique : multiplicateur réduit hors distance (brut seulement)", () => {
    expect(run(LBG, LBG_LOAD, { shotId: "n2", outOfRange: true }).parts[0].total).toBeCloseTo(12.48); // 15,6 × 0,8
  });
  it("Balle perçante NV3 : 6 impacts par défaut, 3 au choix", () => {
    const def = run(LBG, LBG_LOAD, { shotId: "p3" });
    expect(def.impacts).toBe(6);
    expect(def.parts[0].total).toBeCloseTo(54.6); // 6 × 200 × 0,07 × 1,3 × 0,5
    const three = run(LBG, LBG_LOAD, { shotId: "p3", hits: 3 });
    expect(three.impacts).toBe(3);
    expect(three.parts[0].total).toBeCloseTo(27.3); // 3 × 200 × 0,07 × 1,3 × 0,5
    expect(three.weaponShot.starred).toBe(true);
  });
  it("Grenaille NV2 : 4 plombs, distance critique propre au tir", () => {
    expect(run(LBG, LBG_LOAD, { shotId: "pel2" }).parts[0].total).toBeCloseTo(26); // 4 × 200 × 0,05 × 1,3 × 0,5
    expect(run(LBG, LBG_LOAD, { shotId: "pel2", outOfRange: true }).parts[0].total).toBeCloseTo(13); // 26 × 0,5
  });
  it("munition élémentaire : élément fixe ou proportionnel à l'attaque, × hitzone élémentaire ; Élémentaire + plafonné", () => {
    const fire = run(LBG, LBG_LOAD, { shotId: "fire" });
    expect(fire.parts[0].raw).toBeCloseTo(6.5); // 200 × 0,05 × 1,3 × 0,5
    expect(fire.parts[0].element).toBeCloseTo(9); // 45 × 20/100
    expect(fire.parts[0].total).toBeCloseTo(15.5);
    expect(fire.elements).toEqual([{ type: "fire", value: 45 }]);
    expect(fire.estimate).toBe(true);
    expect(run(LBG, LBG_LOAD, { shotId: "fire", modifierIds: ["elemUp"] }).parts[0].element).toBeCloseTo(9.9); // 45 × 1,1 × 0,2
    const ice = run(LBG, LBG_LOAD, { shotId: "ice", modifierIds: ["atk"] });
    expect(ice.parts[0].element).toBeCloseTo(5.25); // 210 × 0,25 × 10/100 (attaque réelle, sans correction)
    expect(ice.parts[0].raw).toBeCloseTo(6.825); // 210 × 0,05 × 1,3 × 0,5
  });
  it("Antiblindage : dégâts fixes sans hitzone ni distance ; Bombardier sur les dégâts fixes de son groupe", () => {
    const r = run(LBG, LBG_LOAD, { shotId: "crag" });
    expect(r.parts[0].raw).toBeCloseTo(13); // 200 × 0,1 × 1,3 × 0,5
    expect(r.parts[0].fixed).toBeCloseTo(30);
    expect(r.parts[0].element).toBeCloseTo(1); // 5 × 0,2
    expect(r.parts[0].total).toBeCloseTo(44);
    expect(run(LBG, LBG_LOAD, { shotId: "crag", outOfRange: true }).parts[0].total).toBeCloseTo(41.4); // 13 × 0,8 + 30 + 1
    expect(run(LBG, LBG_LOAD, { shotId: "crag", modifierIds: ["bomb"] }).parts[0].fixed).toBeCloseTo(39); // 30 × 1,3
  });
  it("talents de tir : Normale/Rapide + sur son groupe seulement, Attaque sur tous", () => {
    const n2 = run(LBG, LBG_LOAD, { shotId: "n2", modifierIds: ["atk", "normalUp"] });
    expect(n2.parts[0].total).toBeCloseTo(18.018); // 210 × 0,12 × 1,3 × 0,5 × 1,1
    expect(n2.applied.map((x) => x.id)).toEqual(["atk", "normalUp"]);
    expect(run(LBG, LBG_LOAD, { shotId: "p3", modifierIds: ["normalUp"] }).parts[0].total).toBeCloseTo(54.6);
  });
  it("affinité et Point faible sur la hitzone de tir", () => {
    expect(run(LBG, LBG_LOAD, { shotId: "n2", modifierIds: ["aff100"] }).parts[0].total).toBeCloseTo(19.5); // 15,6 × 1,25
    const we = run(LBG, LBG_LOAD, { shotId: "n2", modifierIds: ["we"] }, [HEAD, TAIL]);
    expect(we.parts[0].total).toBeCloseTo(17.16); // 200 × 0,12 × 1,3 × (50 + 5)/100
    expect(we.parts[1].total).toBeCloseTo(9.36); // hitzone 30 < 45 : 200 × 0,12 × 1,3 × 0,3
  });
  it("arc : niveau de charge, élément de l'arc, fiole de force", () => {
    const lv2 = run(BOW, BOW_LOAD, { charge: 2 });
    expect(lv2.parts[0].raw).toBeCloseTo(19); // 200 × (12 + 4 + 3)/100 × 0,5 × 1,0
    expect(lv2.parts[0].element).toBeCloseTo(6.8); // 20 × 0,2 × (1 + 0,5 + 0,5) × 0,85
    expect(lv2.parts[0].total).toBeCloseTo(25.8);
    expect(lv2.impacts).toBe(3);
    const power = run(BOW, BOW_LOAD, { charge: 2, coatingId: "power" });
    expect(power.parts[0].raw).toBeCloseTo(28.5);
    expect(power.parts[0].total).toBeCloseTo(35.3);
    expect(power.coating!.id).toBe("power");
    const lv4 = run(BOW, BOW_LOAD, { charge: 4 });
    expect(lv4.parts[0].total).toBeCloseTo(44.15); // 19 × 1,85 + 8 × 1,125
    expect(lv4.weaponShot.starred).toBe(true);
    const first = run(BOW, BOW_LOAD, {});
    expect(first.weaponShot.position).toBe(1);
    expect(first.parts[0].total).toBeCloseTo(13.2); // 19 × 0,4 + 8 × 0,7
    expect(run(BOW, BOW_LOAD, { charge: 2, hits: 1 }).impacts).toBe(3); // le nombre d'impacts ne vaut que pour les fusarbalètes
  });
  it("choix absent de l'arme : premier tir disponible, avec un message ; enrobage indisponible ignoré", () => {
    const lbg = run(LBG, LBG_LOAD, { shotId: "p1" });
    expect(lbg.shot.id).toBe("n2");
    expect(lbg.warnings).toContain("Munition « Balle perçante NV1 » absente de cette arme : « Munit. normale NV2 » utilisée.");
    const bow = run(BOW, BOW_LOAD, { charge: 6 });
    expect(bow.weaponShot.position).toBe(1);
    expect(bow.warnings).toContain("Niveau de charge 6 absent de cet arc : niveau 1 utilisé.");
    const coat = run(BOW, BOW_LOAD, { charge: 2, coatingId: "close" });
    expect(coat.coating).toBeNull();
    expect(coat.parts[0].raw).toBeCloseTo(19);
    expect(coat.warnings).toContain("Enrobage « Fiole de combat » indisponible pour cet arc : ignoré.");
    expect(run(LBG, LBG_LOAD, { shotId: "n2", coatingId: "power" }).parts[0].total).toBeCloseTo(15.6);
  });
  it("talent réservé au corps à corps ignoré avec un message ; munition sans dégâts", () => {
    const r = run(LBG, LBG_LOAD, { shotId: "n2", modifierIds: ["sharp"] });
    expect(r.warnings).toContain("« Tranchant +1 » ne s'applique pas au tir : ignoré.");
    expect(r.applied).toEqual([]);
    const paint = run(LBG, LBG_LOAD, { shotId: "paint" });
    expect(paint.parts[0].total).toBe(0);
    expect(paint.impacts).toBe(0);
    expect(paint.warnings).toContain("« Paintball » ne fait pas de dégâts.");
  });
  it("moyenne des parties ; hitzone de tir inconnue = 0", () => {
    const r = run(LBG, LBG_LOAD, { shotId: "n2" }, [HEAD, TAIL, hz("Aile", null, 0, 0)]);
    expect(r.parts.map((x) => x.total)).toEqual([expect.closeTo(15.6), expect.closeTo(9.36), 0]);
    expect(r.average.total).toBeCloseTo(8.32); // (15,6 + 9,36 + 0) / 3
  });
  it("erreurs : arme de corps à corps, arme sans munition, tir absent des règles", () => {
    const cb = weapon("charge_blade", 720);
    expect(computeRangedDamage(cb, LBG_LOAD, input(), [HEAD], RULES, RANGED)).toEqual({ ok: false, error: "Arme de corps à corps : pas de calcul de tir." });
    expect(computeRangedDamage(LBG, { shots: [], coatingIds: [] }, input(), [HEAD], RULES, RANGED))
      .toEqual({ ok: false, error: "Aucune munition connue pour cette arme." });
    expect(computeRangedDamage(BOW, { shots: [], coatingIds: [] }, input(), [HEAD], RULES, RANGED))
      .toEqual({ ok: false, error: "Aucun niveau de charge connu pour cet arc." });
    expect(computeRangedDamage(LBG, { shots: [{ position: 1, shotId: "x", capacity: 1, starred: false }], coatingIds: [] }, input(), [HEAD], RULES, RANGED))
      .toEqual({ ok: false, error: "Tir absent des règles : reconstruire la base avec le pipeline." });
    expect(computeRangedDamage(weapon("heavy_bowgun", 300), LBG_LOAD, input(), [HEAD], { ...RULES, constants: { ...RULES.constants, displayMultiplier: {} } }, RANGED))
      .toEqual({ ok: false, error: "Type d'arme non pris en charge par le comparateur." });
  });
  it("classe d'arme et tir retenu", () => {
    expect([weaponClassOf("bow"), weaponClassOf("light_bowgun"), weaponClassOf("heavy_bowgun"), weaponClassOf("lance")])
      .toEqual(["bow", "bowgun", "bowgun", null]);
    const name = (id: string) => id;
    expect(pickShot("bowgun", LBG_LOAD, { shotId: null, charge: null }, name)).toEqual({ shot: LBG_LOAD.shots[0], warning: null });
    expect(pickShot("bow", BOW_LOAD, { shotId: null, charge: 3 }, name).shot!.position).toBe(3);
    expect(pickShot("bow", { shots: [], coatingIds: [] }, { shotId: null, charge: 3 }, name)).toEqual({ shot: null, warning: null });
  });
});

describe("correction du brut des fusarbalètes", () => {
  it("même tir, même attaque réelle : brut d'une lourde et d'une légère dans le rapport 1,48 / 1,3", () => {
    const light = run(LBG, LBG_LOAD, { shotId: "n2" });
    const heavy = run(HBG, LBG_LOAD, { shotId: "n2" });
    expect(heavy.attack).toBeCloseTo(200);
    expect(heavy.parts[0].raw).toBeCloseTo(17.76); // 200 × 0,12 × 1,48 × 0,5
    expect(heavy.parts[0].raw / light.parts[0].raw).toBeCloseTo(1.48 / 1.3);
  });
  it("munition élémentaire : la part brute est corrigée, la part élémentaire ne l'est pas", () => {
    const plain = run(LBG, LBG_LOAD, { shotId: "fire" }, [HEAD], withCorrection({ light_bowgun: 1 }));
    const fixedShot = run(LBG, LBG_LOAD, { shotId: "fire" });
    expect(plain.parts[0].raw).toBeCloseTo(5);
    expect(fixedShot.parts[0].raw).toBeCloseTo(6.5); // 5 × 1,3
    expect(fixedShot.parts[0].element).toBeCloseTo(plain.parts[0].element);
    const ice = run(HBG, LBG_LOAD, { shotId: "ice" });
    expect(ice.parts[0].raw).toBeCloseTo(7.4); // 200 × 0,05 × 1,48 × 0,5
    expect(ice.parts[0].element).toBeCloseTo(5); // 200 × 0,25 × 0,1
  });
  it("Antiblindage : la part fixe n'est pas corrigée", () => {
    const r = run(HBG, LBG_LOAD, { shotId: "crag" });
    expect(r.parts[0].raw).toBeCloseTo(14.8); // 200 × 0,1 × 1,48 × 0,5
    expect(r.parts[0].fixed).toBeCloseTo(30);
    expect(r.parts[0].element).toBeCloseTo(1);
  });
  it("arc : correction 1 ; une correction d'arc ne touche pas l'élément", () => {
    const base = run(BOW, BOW_LOAD, { charge: 2 });
    expect(base.parts[0].raw).toBeCloseTo(19);
    const doubled = run(BOW, BOW_LOAD, { charge: 2 }, [HEAD], withCorrection({ bow: 2 }));
    expect(doubled.parts[0].raw).toBeCloseTo(38);
    expect(doubled.parts[0].element).toBeCloseTo(6.8);
  });
  it("correction absente pour le type de l'arme : 1", () => {
    expect(run(LBG, LBG_LOAD, { shotId: "n2" }, [HEAD], withCorrection({})).parts[0].raw).toBeCloseTo(12); // 200 × 0,12 × 0,5
  });
  it("shot_mult_by_class : × 1,3 sur les flèches dispersées, × 1,2 sur la grenaille, × 1 hors du groupe", () => {
    expect(run(BOW, BOW_SPREAD_LOAD, { charge: 2 }).parts[0].raw).toBeCloseTo(10); // 200 × 0,1 × 0,5
    expect(run(BOW, BOW_SPREAD_LOAD, { charge: 2, modifierIds: ["pelletUp"] }).parts[0].raw).toBeCloseTo(13); // 10 × 1,3
    expect(run(LBG, LBG_LOAD, { shotId: "pel2", modifierIds: ["pelletUp"] }).parts[0].raw).toBeCloseTo(31.2); // 26 × 1,2
    expect(run(BOW, BOW_LOAD, { charge: 2, modifierIds: ["pelletUp"] }).parts[0].raw).toBeCloseTo(19);
    expect(run(LBG, LBG_LOAD, { shotId: "n2", modifierIds: ["pelletUp"] }).parts[0].raw).toBeCloseTo(15.6);
  });
  it("estimation : correction estimée = tir de fusarbalète estimé, jamais un tir d'arc", () => {
    const est: RangedRules = { ...RANGED, constantsEstimate: false, rawCorrectionEstimate: true };
    expect(run(LBG, LBG_LOAD, { shotId: "n2" }, [HEAD], est).estimate).toBe(true);
    expect(run(HBG, LBG_LOAD, { shotId: "n2" }, [HEAD], est).estimate).toBe(true);
    expect(run(BOW, BOW_LOAD, { charge: 2 }, [HEAD], est).estimate).toBe(false);
    expect(run(BOW, BOW_LOAD, { charge: 2 }, [HEAD], { ...RANGED, constantsEstimate: true }).estimate).toBe(true);
  });
});

// Exemples recalculés depuis une source communautaire (Task 1 : docs/research/mh4u-tirs.md).
interface CommunityExample {
  title: string; source: string; weaponType: string; displayAttack: number; affinity: number; weaponElements: WeaponElement[];
  displayMultiplier: number; rawCorrection: number; shot: { weaponClass: WeaponClass; group: string; hits: ShotHit[]; criticalDistance: boolean | Distance };
  chargeLevel: number | null; coating: CoatingEffects | null; criticalDistance: Distance; bowCharge: { raw: number[]; element: number[] };
  critMultiplier: number; elementDivisor: number; modifiers: { effects: Effects }[]; outOfRange: boolean;
  hitzone: Partial<Record<PartKey, number>>; expectedTotal: number; tolerance: number;
}
const COMMUNITY = JSON.parse(readFileSync(join(import.meta.dirname, "..", "fixtures", "ranged-community.json"), "utf-8")) as CommunityExample[];
/** Valeur relevée en jeu : le jeu tronque les dégâts, la source le précise (« le jeu tronque »). */
const truncated = (ex: CommunityExample) => ex.source.includes("le jeu tronque");

function communityTotal(ex: CommunityExample): number {
  const rules: DamageRules = {
    ...RULES,
    constants: { ...RULES.constants, displayMultiplier: { [ex.weaponType]: ex.displayMultiplier }, critMultiplier: ex.critMultiplier, elementDivisor: ex.elementDivisor },
    modifiers: ex.modifiers.map((x, i) => m(`c${i}`, x.effects)),
  };
  const ranged: RangedRules = {
    constants: {
      criticalDistance: ex.criticalDistance, bowCharge: ex.bowCharge, rawCorrection: { [ex.weaponType]: ex.rawCorrection }, starNote: { bow: "", bowgun: "" },
    },
    constantsEstimate: false,
    rawCorrectionEstimate: false,
    shots: [{ id: "ex", weaponClass: ex.shot.weaponClass, ghs: "ex", nameFr: ex.title, group: ex.shot.group, hits: ex.shot.hits, criticalDistance: ex.shot.criticalDistance, estimate: false }],
    coatings: ex.coating ? [{ id: "coat", ghs: "coat", nameFr: "coat", effects: ex.coating, estimate: false }] : [],
  };
  const w: WeaponStats = { ...weapon(ex.weaponType, ex.displayAttack, ex.weaponElements), affinity: ex.affinity };
  const load: RangedLoadout = { shots: [{ position: ex.chargeLevel ?? 1, shotId: "ex", capacity: null, starred: false }], coatingIds: ex.coating ? ["coat"] : [] };
  const values = { cut: 0, impact: 0, shot: 0, fire: 0, water: 0, thunder: 0, ice: 0, dragon: 0, ...ex.hitzone };
  const r = ok(computeRangedDamage(w, load, input({
    shotId: "ex", charge: ex.chargeLevel, coatingId: ex.coating ? "coat" : null, outOfRange: ex.outOfRange, modifierIds: ex.modifiers.map((_, i) => `c${i}`),
  }), [{ part: "Partie", values }], rules, ranged));
  return r.parts[0].total;
}

describe("exemples communautaires", () => {
  it("au moins deux exemples sourcés", () => {
    expect(COMMUNITY.length).toBeGreaterThanOrEqual(2);
    for (const ex of COMMUNITY) expect(ex.source).toMatch(/^https?:\/\//);
  });
  it.each(COMMUNITY.map((ex) => [ex.title, ex] as const))("%s", (_title, ex) => {
    const total = communityTotal(ex);
    // Valeur en jeu tronquée : le modèle doit tomber dans [attendu, attendu + 1[ ; sinon tolérance de l'exemple.
    if (truncated(ex)) expect(Math.floor(total)).toBe(ex.expectedTotal);
    else expect(Math.abs(total - ex.expectedTotal)).toBeLessThanOrEqual(ex.tolerance);
  });
  it("les trois valeurs relevées en jeu sont reconnues comme tronquées", () => {
    expect(COMMUNITY.filter(truncated).length).toBe(3);
  });
  it("en anglais : erreurs et avertissement de tir", () => {
    const cb = weapon("charge_blade", 720);
    expect(computeRangedWith(cb, LBG_LOAD, input(), [HEAD], RULES, RANGED, en)).toEqual({ ok: false, error: "Melee weapon: no shot calculation." });
    expect(computeRangedWith(LBG, { shots: [], coatingIds: [] }, input(), [HEAD], RULES, RANGED, en)).toEqual({ ok: false, error: "No known ammo for this weapon." });
    expect(computeRangedWith(BOW, { shots: [], coatingIds: [] }, input(), [HEAD], RULES, RANGED, en)).toEqual({ ok: false, error: "No known charge level for this bow." });
    expect(pickShotWith("bow", BOW_LOAD, { shotId: null, charge: 99 }, (id) => id, en).warning).toMatch(/^Charge level 99 not available on this bow: level \d used\.$/);
  });
});
