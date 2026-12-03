// app/tests/unit/moveDefense.test.ts — coup exact et défense de quête (cas calculés à la main).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { computeDamage } from "../../src/domain/damage";
import { en } from "../../src/i18n/en";
import { fr } from "../../src/i18n/fr";
import type {
  ComboHit, DamageInput, DamageRules, Effects, Move, PartHitzones, RangedLoadout, RangedRules, WeaponElement, WeaponOption, WeaponStats,
} from "../../src/domain/damageTypes";
import { groupMoves, meleeColumnLabel, moveLabel, pickMove } from "../../src/domain/moves";
import { computeRangedDamage } from "../../src/domain/rangedDamage";

// Volto-hache de test : attaque réelle 200 (720 ÷ 3,6), bleu (brut 1,2, élément 1,0625), glace 300 → 30 réel.
const phialOpt: WeaponOption = { id: "phial", nameFr: "Hache, fiole Élément", weaponTypes: ["charge_blade"], condition: { phial: "Element" }, effects: { combo: "cb_axe", element_mult: 1.3 }, estimate: false };
const shellOpt: WeaponOption = { id: "shell", nameFr: "Obus", weaponTypes: ["charge_blade"], condition: {}, effects: { fixed_damage_table: { "Normal 4": 30 }, fixed_share: 0.5 }, estimate: false };
const RULES: DamageRules = {
  constants: {
    displayMultiplier: { charge_blade: 3.6, light_bowgun: 1.3 },
    sharpnessRaw: [0.5, 0.75, 1.0, 1.05, 1.2, 1.32, 1.45],
    sharpnessElement: [0.25, 0.5, 0.75, 1.0, 1.0625, 1.125, 1.2],
    critMultiplier: 1.25, negativeCritMultiplier: 0.75, elementDivisor: 10, weaknessExploit: { threshold: 45, affinity: 50 },
  },
  constantsEstimate: false,
  combos: [
    { id: "cb_sword", weaponType: "charge_blade", nameFr: "Épée", hits: [{ mv: 20, type: "cut" }, { mv: 30, type: "cut" }], elementMult: 1, isReference: true, estimate: false },
    { id: "cb_axe", weaponType: "charge_blade", nameFr: "Hache", hits: [{ mv: 40, type: "cut" }], elementMult: 1, isReference: false, estimate: false },
  ],
  modifiers: [],
  options: [phialOpt, shellOpt],
};
const move = (id: string, hits: ComboHit[], over: Partial<Move> = {}): Move => ({
  id, weaponType: "charge_blade", nameFr: id, hits, elementMult: 1, isReference: false, estimate: false, modeFr: "Mode épée",
  sortOrder: 1, nameToConfirm: false, ...over,
});
const ONE = move("one", [{ mv: 40, type: "cut" }]);
const TWO = move("two", [{ mv: 40, type: "cut" }, { mv: 20, type: "cut" }], { sortOrder: 2 });
const EST = move("est", [{ mv: 40, type: "cut" }], { estimate: true, sortOrder: 3, modeFr: "Mode hache", nameToConfirm: true });
const OTHER = move("db", [{ mv: 10, type: "cut" }], { weaponType: "dual_blades" });
const MOVES = [ONE, TWO, EST];
const cb: WeaponStats = {
  id: "w", nameFr: "Volto", type: "charge_blade", displayAttack: 720, affinity: 0, elements: [{ type: "ice", value: 300, awaken: false }],
  sharpness: { base: [5, 5, 5, 5, 5, 0, 0], plus1: [5, 5, 5, 5, 5, 5, 0] }, phial: "Element", shellingType: "Normal 4",
};
const HEAD: PartHitzones = { part: "Tête", values: { cut: 65, impact: 65, shot: 50, fire: 10, water: 0, thunder: 0, ice: 10, dragon: 0 } };
const TAIL: PartHitzones = { part: "Queue", values: { cut: 40, impact: 40, shot: 30, fire: 20, water: 0, thunder: 0, ice: 20, dragon: 0 } };
const input = (over: Partial<DamageInput> = {}): DamageInput => ({ sharpness: null, optionId: null, modifierIds: [], ...over });
const melee = (over: Partial<DamageInput>, defense?: number, parts: PartHitzones[] = [HEAD], moves: Move[] = MOVES) => {
  const r = computeDamage(cb, input(over), parts, RULES, fr, moves, defense);
  if (!r.ok) throw new Error(r.error);
  return r;
};

describe("coup exact", () => {
  it("coup choisi à la place de la combinaison de référence : un impact", () => {
    const ref = melee({});
    expect(ref.move).toBeNull();
    expect(ref.parts[0].raw).toBeCloseTo(39); // (200 × 0,2 + 200 × 0,3) ÷ 2 × 1,2 × 0,65
    const r = melee({ moveId: "one" });
    expect(r.move!.id).toBe("one");
    expect(r.combo.id).toBe("cb_sword");
    expect(r.parts[0].raw).toBeCloseTo(62.4); // 200 × 0,4 × 1,2 × 0,65
    expect(r.parts[0].element).toBeCloseTo(3.1875); // 30 × 1,0625 × 0,1
    expect(r.parts[0].total).toBeCloseTo(65.5875);
    expect(r.warnings).toEqual([]);
  });
  it("coup à plusieurs impacts : brut, élément et dégâts fixes de chaque impact additionnés", () => {
    const r = melee({ moveId: "two" });
    expect(r.parts[0].raw).toBeCloseTo(93.6); // 62,4 + 31,2
    expect(r.parts[0].element).toBeCloseTo(6.375); // 2 × 3,1875
    expect(r.parts[0].total).toBeCloseTo(99.975);
    const shell = melee({ moveId: "two", optionId: "shell" });
    expect(shell.parts[0].fixed).toBeCloseTo(30); // 2 × 30 × 0,5
    expect(shell.parts[0].total).toBeCloseTo(129.975);
  });
  it("le coup choisi remplace la combinaison de l'option ; les autres effets de l'option restent", () => {
    const r = melee({ moveId: "two", optionId: "phial" });
    expect(r.option!.id).toBe("phial");
    expect(r.parts[0].raw).toBeCloseTo(93.6);
    expect(r.parts[0].element).toBeCloseTo(8.2875); // 2 × 30 × 1,3 × 1,0625 × 0,1
  });
  it("élément du coup (element_mult) et estimation propagée", () => {
    const r = melee({ moveId: "est" }, 1, [HEAD], [move("est", [{ mv: 40, type: "cut" }], { elementMult: 1.5, estimate: true })]);
    expect(r.parts[0].element).toBeCloseTo(4.78125); // 3,1875 × 1,5
    expect(r.estimate).toBe(true);
  });
  it("coup introuvable ou d'un autre type d'arme : combinaison de référence, avec un message", () => {
    for (const r of [melee({ moveId: "absent" }), melee({ moveId: "db" }, 1, [HEAD], [...MOVES, OTHER]), melee({ moveId: "one" }, 1, [HEAD], [])]) {
      expect(r.move).toBeNull();
      expect(r.parts[0].raw).toBeCloseTo(39);
      expect(r.warnings).toContain("Coup enregistré introuvable pour cette arme : combinaison de référence utilisée.");
    }
  });
  it("choix, regroupement par mode et libellés", () => {
    expect(pickMove(null, MOVES, "charge_blade", fr)).toEqual({ move: null, warning: null });
    expect(pickMove("two", MOVES, "charge_blade", fr)).toEqual({ move: TWO, warning: null });
    expect(groupMoves([EST, TWO, ONE]).map((g) => [g.modeFr, g.moves.map((m) => m.id)])).toEqual([
      ["Mode épée", ["one", "two"]], ["Mode hache", ["est"]],
    ]);
    expect(moveLabel(ONE, fr)).toBe("one");
    expect(moveLabel(TWO, fr)).toBe("two (2 impacts)");
    expect(moveLabel(EST, fr)).toBe("est — nom à confirmer");
  });
});

describe("défense de quête", () => {
  it("corps à corps : facteur final sur le brut, l'élément et les dégâts fixes ; moyenne des parties", () => {
    const r = melee({ optionId: "shell" }, 0.7, [HEAD, TAIL]);
    expect(r.defense).toBe(0.7);
    expect(r.parts[0].raw).toBeCloseTo(27.3); // 39 × 0,7
    expect(r.parts[0].element).toBeCloseTo(2.23125); // 3,1875 × 0,7
    expect(r.parts[0].fixed).toBeCloseTo(10.5); // 15 × 0,7
    expect(r.parts[0].total).toBeCloseTo(40.03125); // 57,1875 × 0,7
    const plain = melee({ optionId: "shell" }, 1, [HEAD, TAIL]);
    expect(r.average.total).toBeCloseTo(plain.average.total * 0.7);
  });
  it("corps à corps : coup choisi et défense", () => {
    expect(melee({ moveId: "two" }, 0.5).parts[0].total).toBeCloseTo(49.9875); // 99,975 × 0,5
  });
  it("facteur 1 : résultat identique au calcul sans quête", () => {
    expect(computeDamage(cb, input({ optionId: "shell" }), [HEAD, TAIL], RULES, fr, MOVES, 1)).toEqual(computeDamage(cb, input({ optionId: "shell" }), [HEAD, TAIL], RULES, fr));
    const plain = melee({});
    expect(plain.defense).toBe(1);
  });

  // Fusarbalète légère de test : attaque réelle 200 ; correction du brut 1,3 ; Antiblindage : brut 10, fixe 30, feu 5.
  const LBG: WeaponStats = { id: "lbg", nameFr: "lbg", type: "light_bowgun", displayAttack: 260, affinity: 0, elements: [] as WeaponElement[], sharpness: null, phial: null, shellingType: null };
  const RANGED: RangedRules = {
    constants: { criticalDistance: { inside: 1, outside: 0.8 }, bowCharge: { raw: [0.4, 1, 1.5, 1.85], element: [0.7, 0.85, 1, 1.125] }, rawCorrection: { light_bowgun: 1.3 }, starNote: { bow: "", bowgun: "" } },
    constantsEstimate: false, rawCorrectionEstimate: false,
    shots: [{ id: "crag", weaponClass: "bowgun", ghs: "Crag1", nameFr: "Antiblindage NV1", group: "crag", criticalDistance: true, estimate: false,
      hits: [{ count: 1, mv: 10, fixed: 30, element: { type: "fire", mode: "fixed", value: 5 } }] }],
    coatings: [],
  };
  const LOAD: RangedLoadout = { shots: [{ position: 1, shotId: "crag", capacity: 2, starred: false }], coatingIds: [] };
  const HZ: PartHitzones = { part: "Tête", values: { cut: 65, impact: 65, shot: 50, fire: 20, water: 0, thunder: 0, ice: 0, dragon: 0 } };
  const shoot = (defense?: number) => {
    const r = computeRangedDamage(LBG, LOAD, { shotId: "crag", charge: null, coatingId: null, hits: null, outOfRange: false, modifierIds: [] }, [HZ], RULES, RANGED, fr, defense);
    if (!r.ok) throw new Error(r.error);
    return r;
  };
  it("tir : facteur final sur le brut, l'élément et les dégâts fixes", () => {
    const r = shoot(0.5);
    expect(r.defense).toBe(0.5);
    expect(r.parts[0].raw).toBeCloseTo(6.5); // 200 × 0,1 × 1,3 × 0,5 × 0,5
    expect(r.parts[0].element).toBeCloseTo(0.5); // 5 × 0,2 × 0,5
    expect(r.parts[0].fixed).toBeCloseTo(15); // 30 × 0,5
    expect(r.parts[0].total).toBeCloseTo(22);
    expect(r.average.total).toBeCloseTo(22);
  });
  it("tir : facteur 1 identique au calcul sans quête", () => {
    expect(shoot(1)).toEqual(shoot());
    expect(shoot().parts[0].total).toBeCloseTo(44);
  });
});

/** Exemple communautaire (recherche, Task 1) : un coup, une partie, une défense de quête. */
interface MeleeExample {
  title: string; source: string; weaponType: string; displayAttack: number; displayMultiplier: number; affinity: number;
  elements: WeaponElement[]; sharpness: number; move: { hits: ComboHit[]; elementMult: number }; critMultiplier: number;
  elementDivisor: number; modifiers: Effects[]; hitzone: Partial<PartHitzones["values"]>; defense: number; expectedTotal: number; tolerance: number;
}
const COMMUNITY = JSON.parse(readFileSync(join(import.meta.dirname, "..", "fixtures", "melee-community.json"), "utf8")) as MeleeExample[];

describe.skipIf(COMMUNITY.length === 0)("exemples communautaires (corps à corps)", () => {
  it.each(COMMUNITY.map((ex) => [ex.title, ex] as const))("%s", (_title, ex) => {
    expect(ex.source).toMatch(/^https?:\/\//);
    const rules: DamageRules = {
      constants: { ...RULES.constants, displayMultiplier: { [ex.weaponType]: ex.displayMultiplier }, critMultiplier: ex.critMultiplier,
        elementDivisor: ex.elementDivisor, weaknessExploit: { threshold: 45, hitzone_add: 5 }, elementMultCap: 1.2 },
      constantsEstimate: false,
      combos: [{ id: "ref", weaponType: ex.weaponType, nameFr: "Référence", hits: ex.move.hits, elementMult: 1, isReference: true, estimate: false }],
      modifiers: ex.modifiers.map((effects, i) => ({ id: `c${i}`, kind: "other", skillId: null, nameFr: `c${i}`, group: `c${i}`, rank: 1, effects, estimate: false })),
      options: [],
    };
    const bar = [0, 1, 2, 3, 4, 5, 6].map((i) => (i <= ex.sharpness ? 10 : 0));
    const weapon: WeaponStats = { id: "w", nameFr: "w", type: ex.weaponType, displayAttack: ex.displayAttack, affinity: ex.affinity, elements: ex.elements,
      sharpness: { base: bar, plus1: bar }, phial: null, shellingType: null };
    const part: PartHitzones = { part: "Partie", values: { cut: 0, impact: 0, shot: 0, fire: 0, water: 0, thunder: 0, ice: 0, dragon: 0, ...ex.hitzone } };
    const coup = move("coup", ex.move.hits, { weaponType: ex.weaponType, elementMult: ex.move.elementMult });
    const r = computeDamage(weapon, { sharpness: ex.sharpness, optionId: null, modifierIds: rules.modifiers.map((m) => m.id), moveId: "coup" }, [part], rules, fr, [coup], ex.defense);
    if (!r.ok) throw new Error(r.error);
    expect(Math.abs(r.parts[0].total - ex.expectedTotal)).toBeLessThanOrEqual(ex.tolerance);
  });
});

describe("coup choisi sans combinaison de référence", () => {
  const noCombos: DamageRules = { ...RULES, combos: [] };
  it("le coup suffit : calcul fait, le coup tient lieu de combinaison", () => {
    const r = computeDamage(cb, input({ moveId: "one" }), [HEAD], noCombos, fr, MOVES);
    expect(r.ok).toBe(true);
    if (r.ok && r.kind === "melee") {
      expect(r.move!.id).toBe("one");
      expect(r.parts[0].raw).toBeCloseTo(62.4);
    }
  });
  it("sans coup utilisable : toujours l'erreur", () => {
    expect(computeDamage(cb, input(), [HEAD], noCombos, fr, MOVES)).toEqual({ ok: false, error: "Aucun combo de référence pour ce type d'arme." });
    expect(computeDamage(cb, input({ moveId: "inconnu" }), [HEAD], noCombos, fr, MOVES)).toEqual({ ok: false, error: "Aucun combo de référence pour ce type d'arme." });
  });
});

describe("légende de colonne", () => {
  it("coup, combinaison de référence ou combinaison d'option", () => {
    const ref = melee({});
    expect(meleeColumnLabel(ref, fr)).toBe("combinaison de référence");
    expect(meleeColumnLabel(melee({ moveId: "one" }), fr)).toBe("one");
    const axe = melee({ optionId: "phial" });
    expect(axe.combo.id).toBe("cb_axe");
    expect(meleeColumnLabel(axe, fr)).toBe("Hache");
  });

describe("textes anglais", () => {
  it("coup introuvable, libellés et légende de colonne", () => {
    expect(pickMove("absent", MOVES, "charge_blade", en).warning).toBe("Saved move not found for this weapon: reference combo used.");
    expect(moveLabel(TWO, en)).toBe("two (2 hits)");
    expect(moveLabel(EST, en)).toBe("est — name to confirm");
    expect(meleeColumnLabel(melee({}), en)).toBe("reference combo");
  });
});
});
