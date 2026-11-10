// app/tests/unit/modifierStack.test.ts
import { describe, expect, it } from "vitest";
import type { ModifierDef, WeaponOption, WeaponStats } from "../../src/domain/damageTypes";
import { optionApplies, stackModifiers } from "../../src/domain/modifierStack";

const mod = (id: string, group: string, rank: number, nameFr = id): ModifierDef =>
  ({ id, kind: "item", skillId: null, nameFr, group, rank, effects: {}, estimate: false });

describe("règles de cumul", () => {
  it("garde le plus fort d'un groupe et explique le rejet", () => {
    const r = stackModifiers([mod("a", "demon", 1, "Démoniaque"), mod("b", "demon", 2, "Méga démoniaque"), mod("c", "charm", 1)]);
    expect(r.applied.map((m) => m.id)).toEqual(["b", "c"]);
    expect(r.rejected).toEqual([{ modifier: mod("a", "demon", 1, "Démoniaque"), reason: "Méga démoniaque plus fort (même groupe)" }]);
  });
  it("à rang égal, garde le premier", () => {
    expect(stackModifiers([mod("x", "g", 1), mod("y", "g", 1)]).applied.map((m) => m.id)).toEqual(["x"]);
  });
});

describe("options d'arme", () => {
  const weapon: WeaponStats = { id: "w", nameFr: "W", type: "charge_blade", displayAttack: 720, affinity: 0, elements: [], sharpness: null, phial: "Element", shellingType: "Normal 4" };
  const opt = (weaponTypes: string[], condition: WeaponOption["condition"]): WeaponOption =>
    ({ id: "o", nameFr: "O", weaponTypes, condition, effects: {}, estimate: false });
  it("type d'arme et conditions", () => {
    expect(optionApplies(opt(["charge_blade"], {}), weapon)).toBe(true);
    expect(optionApplies(opt(["switch_axe"], {}), weapon)).toBe(false);
    expect(optionApplies(opt(["charge_blade"], { phial: "Element" }), weapon)).toBe(true);
    expect(optionApplies(opt(["charge_blade"], { phial: "Impact" }), weapon)).toBe(false);
    expect(optionApplies(opt(["charge_blade"], { shelling_type: "Normal" }), weapon)).toBe(true);
    expect(optionApplies(opt(["charge_blade"], { shelling_type: "Long" }), weapon)).toBe(false);
  });
});
