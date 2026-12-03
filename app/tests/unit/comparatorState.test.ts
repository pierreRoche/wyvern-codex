// app/tests/unit/comparatorState.test.ts
import { describe, expect, it } from "vitest";
import { GAME_SETTING_KEYS } from "../../src/data/userDb";
import {
  addConfig, changeShot, changeWeapon, defaultComparator, DEFAULT_RANGED, duplicateConfig, fromNamed, MAX_CONFIGS, newConfig, parseComparator, parseNamedConfigs,
  rangedOf, removeConfig, saveNamed, toggleModifier, updateConfig, updateRanged, type ComparatorState,
} from "../../src/domain/comparatorState";
import type { ModifierDef } from "../../src/domain/damageTypes";
import { en } from "../../src/i18n/en";
import { fr } from "../../src/i18n/fr";

const DEFAULT_COMPARATOR = defaultComparator(fr);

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
    for (let i = 2; i <= 6; i++) s = addConfig(s, fr, `c${i}`);
    expect(s.configs).toHaveLength(MAX_CONFIGS);
    expect(s.configs[1].name).toBe("Configuration 2");
    s = removeConfig(removeConfig(removeConfig(removeConfig(s, "c1"), "c2"), "c3"), "c4");
    expect(s.configs).toHaveLength(1);
  });
  it("dupliquer : copie juste après, nouveau nom et nouvel id ; refusé à 4", () => {
    const base = updateConfig(DEFAULT_COMPARATOR, "c1", { weaponId: "w1", modifierIds: ["charm"] });
    const s = duplicateConfig(base, "c1", fr, "c2");
    expect(s.configs[1]).toEqual({ ...s.configs[0], id: "c2", name: "Configuration 1 (copie)" });
    const full = { ...s, configs: [s.configs[0], s.configs[1], newConfig("a", "a"), newConfig("b", "b")] };
    expect(duplicateConfig(full, "c1", fr, "z")).toBe(full);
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
    let list = saveNamed([], "VH glace", newConfig("tmp", "t1"), "fr");
    list = saveNamed(list, "Arc", newConfig("tmp", "t2"), "fr");
    list = saveNamed(list, " vh glace ", { ...newConfig("tmp", "t3"), weaponId: "w" }, "fr");
    expect(list.map((n) => n.name)).toEqual(["Arc", "vh glace"]);
    expect(list[1].config.weaponId).toBe("w");
    expect(fromNamed(list[1], "n1")).toEqual({ ...list[1].config, id: "n1", name: "vh glace" });
  });
  it("lecture du JSON enregistré", () => {
    expect(parseComparator(null, fr)).toEqual({ value: DEFAULT_COMPARATOR, error: false });
    const s = { monsterId: "mh4u:monster:51", state: "normal", configs: [{ id: "a", name: "A", weaponId: "w", sharpness: 4, optionId: null, modifierIds: ["m"] }] };
    expect(parseComparator(JSON.stringify(s), fr)).toEqual({ value: s, error: false });
    expect(parseComparator("{oups", fr)).toEqual({ value: DEFAULT_COMPARATOR, error: true });
    expect(parseComparator(JSON.stringify({ ...s, configs: [] }), fr)).toEqual({ value: DEFAULT_COMPARATOR, error: true });
    const bad = parseComparator(JSON.stringify({ ...s, configs: [{ id: "a", name: 3 }, s.configs[0]] }), fr);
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
    expect(parseComparator(JSON.stringify(s), fr)).toEqual({ value: s, error: false });
    const bad = parseComparator(JSON.stringify({ ...s, configs: [{ ...u, ranged: { ...u.ranged, hits: 0 } }, c] }), fr);
    expect(bad).toEqual({ value: { ...s, configs: [{ ...u, ranged: DEFAULT_RANGED }, c] }, error: true });
    expect(parseComparator(JSON.stringify({ ...s, configs: [{ ...u, ranged: { shotId: null } }] }), fr).error).toBe(true);
    const bow = updateRanged(c, { charge: 4, coatingId: "mh4u:coating:power" });
    expect(parseNamedConfigs(JSON.stringify([{ name: "Arc", config: bow }]))).toEqual({ value: [{ name: "Arc", config: bow }], error: false });
    expect(duplicateConfig({ ...s, configs: [u] }, "a", fr, "b").configs[1].ranged).toEqual(u.ranged);
  });
  it("changer de munition remet le nombre d'impacts par défaut", () => {
    const c = updateRanged(newConfig("A", "a"), { shotId: "mh4u:shot:normal_2", hits: 5, outOfRange: true });
    expect(changeShot(c, "mh4u:shot:pierce_3").ranged).toEqual({ ...c.ranged, shotId: "mh4u:shot:pierce_3", hits: null });
  });
  it("changer d'arme réinitialise le tir (sauf hors distance) et élague les talents hors portée", () => {
    const scoped = (id: string, scope: "melee" | "ranged" | "both", groups?: string[]): ModifierDef =>
      ({ ...mod(id, id), scope, effects: groups ? { shot_groups: groups } : {} });
    const mods = [scoped("sharp", "melee"), scoped("normalUp", "ranged", ["normal"]), scoped("crag", "ranged", ["crag"]), scoped("atk", "both")];
    const shots = [{ weaponClass: "bow" as const, group: "normal" }, { weaponClass: "bowgun" as const, group: "crag" }, { weaponClass: "bowgun" as const, group: "normal" }];
    const base = { ...updateRanged(newConfig("A", "a"), { shotId: "s", charge: 2, coatingId: "c", hits: 4, outOfRange: true }), weaponId: "w1", sharpness: 3, optionId: "o", modifierIds: ["sharp", "normalUp", "crag", "atk"] };
    const bow = changeWeapon(base, "w2", "bow", mods, shots);
    expect(bow).toMatchObject({ weaponId: "w2", sharpness: null, optionId: null, modifierIds: ["normalUp", "atk"] });
    expect(bow.ranged).toEqual({ ...DEFAULT_RANGED, outOfRange: true });
    expect(changeWeapon(base, "w3", "bowgun", mods, shots).modifierIds).toEqual(["normalUp", "crag", "atk"]);
    expect(changeWeapon(base, "w4", null, mods, shots).modifierIds).toEqual(["sharp", "atk"]);
  });
  it("un choix de tir mal formé retombe sur le défaut sans perdre la configuration", () => {
    const u = updateRanged(newConfig("A", "a"), { shotId: "mh4u:shot:normal_2", hits: 3 });
    const s = { monsterId: "m", state: "normal", configs: [{ ...u, ranged: { ...u.ranged, hits: 0 } }, newConfig("B", "b")] };
    const r = parseComparator(JSON.stringify(s), fr);
    expect(r.error).toBe(true);
    expect(r.value.configs).toHaveLength(2);
    expect(r.value.configs[0]).toMatchObject({ id: "a", ranged: DEFAULT_RANGED });
    const named = parseNamedConfigs(JSON.stringify([{ name: "X", config: { ...u, ranged: { shotId: 4 } } }]));
    expect(named.error).toBe(true);
    expect(named.value[0].config.ranged).toEqual(DEFAULT_RANGED);
  });
  it("en anglais : noms générés, nom enregistré inchangé", () => {
    const s = addConfig(defaultComparator(en), en, "c2");
    expect(s.configs.map((c) => c.name)).toEqual(["Setup 1", "Setup 2"]);
    expect(duplicateConfig(s, "c1", en, "c3").configs[1].name).toBe("Setup 1 (copy)");
    expect(saveNamed([], "Mon arc", newConfig("tmp", "t1"), "en")[0].name).toBe("Mon arc");
    expect(parseComparator(null, en).value.configs[0].name).toBe("Setup 1");
  });
});
