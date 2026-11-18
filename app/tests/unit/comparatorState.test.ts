// app/tests/unit/comparatorState.test.ts
import { describe, expect, it } from "vitest";
import { GAME_SETTING_KEYS } from "../../src/data/userDb";
import {
  addConfig, DEFAULT_COMPARATOR, DEFAULT_RANGED, duplicateConfig, fromNamed, MAX_CONFIGS, newConfig, parseComparator, parseNamedConfigs,
  rangedOf, removeConfig, saveNamed, toggleModifier, updateConfig, updateRanged, type ComparatorState,
} from "../../src/domain/comparatorState";
import type { ModifierDef } from "../../src/domain/damageTypes";

const mod = (id: string, group: string): ModifierDef => ({ id, kind: "item", skillId: null, nameFr: id, group, rank: 1, effects: {}, estimate: false });
const MODS = [mod("demon", "demondrug"), mod("mega", "demondrug"), mod("charm", "charm")];

describe("état du comparateur", () => {
  it("défaut : une configuration vide", () => {
    expect(DEFAULT_COMPARATOR.monsterId).toBeNull();
    expect(DEFAULT_COMPARATOR.state).toBe("normal");
    expect(DEFAULT_COMPARATOR.configs).toEqual([{ id: "c1", name: "Configuration 1", weaponId: null, sharpness: null, optionId: null, modifierIds: [] }]);
    expect(GAME_SETTING_KEYS.comparison).toBe("damage.comparison");
    expect(GAME_SETTING_KEYS.namedConfigs).toBe("damage.namedConfigs");
  });
  it("ajouter jusqu'à 4, supprimer en gardant au moins 1", () => {
    let s: ComparatorState = DEFAULT_COMPARATOR;
    for (let i = 2; i <= 6; i++) s = addConfig(s, `c${i}`);
    expect(s.configs).toHaveLength(MAX_CONFIGS);
    expect(s.configs[1].name).toBe("Configuration 2");
    s = removeConfig(removeConfig(removeConfig(removeConfig(s, "c1"), "c2"), "c3"), "c4");
    expect(s.configs).toHaveLength(1);
  });
  it("dupliquer : copie juste après, nouveau nom et nouvel id ; refusé à 4", () => {
    const base = updateConfig(DEFAULT_COMPARATOR, "c1", { weaponId: "w1", modifierIds: ["charm"] });
    const s = duplicateConfig(base, "c1", "c2");
    expect(s.configs[1]).toEqual({ ...s.configs[0], id: "c2", name: "Configuration 1 (copie)" });
    const full = { ...s, configs: [s.configs[0], s.configs[1], newConfig("a", "a"), newConfig("b", "b")] };
    expect(duplicateConfig(full, "c1", "z")).toBe(full);
  });
  it("cocher un modificateur décoche l'autre du même groupe ; recocher décoche", () => {
    let c = newConfig("x", "x");
    c = toggleModifier(c, "demon", MODS);
    c = toggleModifier(c, "charm", MODS);
    c = toggleModifier(c, "mega", MODS);
    expect(c.modifierIds).toEqual(["charm", "mega"]);
    expect(toggleModifier(c, "mega", MODS).modifierIds).toEqual(["charm"]);
  });
  it("configurations nommées : remplacement par nom, tri, rappel", () => {
    let list = saveNamed([], "VH glace", newConfig("tmp", "t1"));
    list = saveNamed(list, "Arc", newConfig("tmp", "t2"));
    list = saveNamed(list, " vh glace ", { ...newConfig("tmp", "t3"), weaponId: "w" });
    expect(list.map((n) => n.name)).toEqual(["Arc", "vh glace"]);
    expect(list[1].config.weaponId).toBe("w");
    expect(fromNamed(list[1], "n1")).toEqual({ ...list[1].config, id: "n1", name: "vh glace" });
  });
  it("lecture du JSON enregistré", () => {
    expect(parseComparator(null)).toEqual({ value: DEFAULT_COMPARATOR, error: false });
    const s = { monsterId: "mh4u:monster:51", state: "normal", configs: [{ id: "a", name: "A", weaponId: "w", sharpness: 4, optionId: null, modifierIds: ["m"] }] };
    expect(parseComparator(JSON.stringify(s))).toEqual({ value: s, error: false });
    expect(parseComparator("{oups")).toEqual({ value: DEFAULT_COMPARATOR, error: true });
    expect(parseComparator(JSON.stringify({ ...s, configs: [] }))).toEqual({ value: DEFAULT_COMPARATOR, error: true });
    const bad = parseComparator(JSON.stringify({ ...s, configs: [{ id: "a", name: 3 }, s.configs[0]] }));
    expect(bad.error).toBe(true);
    expect(bad.value.configs).toEqual(s.configs);
    expect(parseNamedConfigs(null)).toEqual({ value: [], error: false });
    expect(parseNamedConfigs(JSON.stringify([{ name: "A", config: s.configs[0] }, { name: 1 }]))).toEqual({ value: [{ name: "A", config: s.configs[0] }], error: true });
  });
  it("choix de tir : défaut, mise à jour, ancienne configuration lue sans changement, valeurs invalides refusées", () => {
    const c = newConfig("A", "a");
    expect(c.ranged).toBeUndefined();
    expect(rangedOf(c)).toEqual(DEFAULT_RANGED);
    const u = updateRanged(c, { shotId: "mh4u:shot:normal_2", hits: 3 });
    expect(u.ranged).toEqual({ shotId: "mh4u:shot:normal_2", charge: null, coatingId: null, hits: 3, outOfRange: false });
    expect(updateRanged(u, { outOfRange: true }).ranged).toEqual({ ...u.ranged, outOfRange: true });
    const s = { monsterId: null, state: "normal", configs: [u, c] };
    expect(parseComparator(JSON.stringify(s))).toEqual({ value: s, error: false });
    const bad = parseComparator(JSON.stringify({ ...s, configs: [{ ...u, ranged: { ...u.ranged, hits: 0 } }, c] }));
    expect(bad).toEqual({ value: { ...s, configs: [c] }, error: true });
    expect(parseComparator(JSON.stringify({ ...s, configs: [{ ...u, ranged: { shotId: null } }] })).error).toBe(true);
    const bow = updateRanged(c, { charge: 4, coatingId: "mh4u:coating:power" });
    expect(parseNamedConfigs(JSON.stringify([{ name: "Arc", config: bow }]))).toEqual({ value: [{ name: "Arc", config: bow }], error: false });
    expect(duplicateConfig({ ...s, configs: [u] }, "a", "b").configs[1].ranged).toEqual(u.ranged);
  });
});
