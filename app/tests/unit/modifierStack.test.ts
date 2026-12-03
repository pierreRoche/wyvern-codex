// app/tests/unit/modifierStack.test.ts
import { describe, expect, it } from "vitest";
import type { ModifierDef, WeaponOption, WeaponStats } from "../../src/domain/damageTypes";
import { en } from "../../src/i18n/en";
import { fr } from "../../src/i18n/fr";
import { modifierOffered, optionApplies, stackModifiers } from "../../src/domain/modifierStack";

const mod = (id: string, group: string, rank: number, nameFr = id): ModifierDef =>
  ({ id, kind: "item", skillId: null, nameFr, group, rank, effects: {}, estimate: false });

describe("règles de cumul", () => {
  it("garde le plus fort d'un groupe et explique le rejet", () => {
    const r = stackModifiers([mod("a", "demon", 1, "Démoniaque"), mod("b", "demon", 2, "Méga démoniaque"), mod("c", "charm", 1)], fr);
    expect(r.applied.map((m) => m.id)).toEqual(["b", "c"]);
    expect(r.rejected).toEqual([{ modifier: mod("a", "demon", 1, "Démoniaque"), reason: "Méga démoniaque plus fort (même groupe)" }]);
  });
  it("à rang égal, garde le premier", () => {
    expect(stackModifiers([mod("x", "g", 1), mod("y", "g", 1)], fr).applied.map((m) => m.id)).toEqual(["x"]);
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

describe("modificateurs proposés pour une arme", () => {
  const m = (scope: "melee" | "ranged" | "both" | undefined, groups?: string[]): ModifierDef =>
    ({ ...mod("x", "g", 1), scope, effects: groups ? { shot_groups: groups } : {} });
  const shots = [{ weaponClass: "bow" as const, group: "normal" }, { weaponClass: "bowgun" as const, group: "crag" }];
  it("portée corps à corps / tir", () => {
    expect(modifierOffered(m("melee"), null, shots)).toBe(true);
    expect(modifierOffered(m("melee"), "bow", shots)).toBe(false);
    expect(modifierOffered(m("ranged"), null, shots)).toBe(false);
    expect(modifierOffered(m(undefined), "bowgun", shots)).toBe(true);
  });
  it("un talent de groupes de tirs n'est proposé que si une munition de la classe en fait partie", () => {
    expect(modifierOffered(m("ranged", ["crag"]), "bow", shots)).toBe(false);
    expect(modifierOffered(m("ranged", ["crag"]), "bowgun", shots)).toBe(true);
    expect(modifierOffered(m("ranged", ["normal"]), "bow", shots)).toBe(true);
    expect(modifierOffered(m("ranged", ["normal"]), "bowgun", shots)).toBe(false);
  });
  it("en anglais : raison du rejet", () => {
    const r = stackModifiers([mod("a", "demon", 1), mod("b", "demon", 2, "Mega Demon")], en);
    expect(r.rejected[0].reason).toBe("Mega Demon is stronger (same group)");
  });
});
