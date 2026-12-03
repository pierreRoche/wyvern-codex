// app/tests/unit/buildToComparator.test.ts
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { openGameDb } from "../../src/data/gameDb";
import { loadBuildData } from "../../src/data/queries/builds";
import { loadDamageRules } from "../../src/data/queries/damageRules";
import { addJewel, computeBuild, newBuild, type ActiveSkill, type BuildWeapon } from "../../src/domain/build";
import { appendToComparator, buildToComparator } from "../../src/domain/buildToComparator";
import { fr } from "../../src/i18n/fr";
import { defaultComparator, MAX_CONFIGS, newConfig, parseComparator } from "../../src/domain/comparatorState";
import type { ModifierDef, ModifierKind } from "../../src/domain/damageTypes";
import { openNodeDb } from "../support/nodeExecutor";
import { nodeFileOps } from "../support/nodeFileOps";

const mod = (id: string, skillId: string | null, group: string, rank: number, kind: ModifierKind = "skill"): ModifierDef =>
  ({ id, kind, skillId, nameFr: id, group, rank, effects: {}, estimate: false });
const MODS: ModifierDef[] = [
  mod("m:atk1", "s:atk1", "attack_skill", 1), mod("m:atk2", "s:atk2", "attack_skill", 2),
  mod("m:fort1", "s:fort", "fortify", 1), mod("m:fort2", "s:fort", "fortify", 2),
  mod("m:eye3", "s:eye3", "expert", 3), mod("m:god", "s:god", "expert", 4),
  mod("m:item", "s:rec", "demondrug", 1, "item"),
];
const act = (skillId: string, nameFr: string, negative = false): ActiveSkill =>
  ({ treeId: "t", treeName: "T", skillId, nameFr, threshold: negative ? -10 : 10, total: negative ? -10 : 10, negative });
const SWORD: BuildWeapon = { id: "wp1", nameFr: "Épée", type: "great_sword", rank: "LR", slots: 2, jpOnly: false };
const BOW: BuildWeapon = { id: "wp2", nameFr: "Arc", type: "bow", rank: "G", slots: 1, jpOnly: false };

describe("envoi au comparateur", () => {
  it("talents convertis et talents ignorés", () => {
    const out = buildToComparator("Mon build", SWORD,
      [act("s:atk2", "Attaque +2"), act("s:fort", "Ténacité"), act("s:rec", "Restauration -", true)], MODS, "id1");
    expect(out.config).toEqual({ id: "id1", name: "Mon build", weaponId: "wp1", sharpness: null, optionId: null, modifierIds: ["m:atk2", "m:fort1"] });
    expect(out.converted).toEqual([{ skill: "Attaque +2", modifier: "m:atk2" }, { skill: "Ténacité", modifier: "m:fort1" }]);
    expect(out.ignored).toEqual(["Restauration -"]);
  });
  it("un seul modificateur par groupe de cumul : le rang le plus haut", () => {
    expect(buildToComparator("B", SWORD, [act("s:eye3", "Œil critique +3"), act("s:god", "Vision critique")], MODS, "x").config.modifierIds)
      .toEqual(["m:god"]);
  });
  it("deux talents du même groupe de cumul : seul le gagnant est converti, l'autre est ignoré", () => {
    const out = buildToComparator("B", SWORD, [act("s:eye3", "Œil critique +3"), act("s:god", "Vision critique")], MODS, "x");
    expect(out.converted).toEqual([{ skill: "Vision critique", modifier: "m:god" }]);
    expect(out.ignored).toEqual(["Œil critique +3"]);
    expect(out.config.modifierIds).toEqual(["m:god"]);
  });
  it("arme à distance gardée ; sans arme, pas d'arme", () => {
    const bow = buildToComparator("B", BOW, [], MODS, "x");
    expect(bow.config.weaponId).toBe("wp2");
    expect(bow.config.ranged).toBeUndefined();
    expect(buildToComparator("B", null, [], MODS, "x").config.weaponId).toBeNull();
  });
  it("portée des talents : réservés au corps à corps ignorés pour un arc, réservés au tir ignorés pour une épée", () => {
    const scoped: ModifierDef[] = [
      ...MODS,
      { ...mod("m:sharp", "s:sharp", "sharpness_plus", 1), scope: "melee" },
      { ...mod("m:normal", "s:normal", "normal_up", 1), scope: "ranged" },
    ];
    const skills = [act("s:atk1", "Attaque +1"), act("s:sharp", "Tranchant +1"), act("s:normal", "Normale/Rapide +")];
    const bow = buildToComparator("B", BOW, skills, scoped, "x");
    expect(bow.config.modifierIds).toEqual(["m:atk1", "m:normal"]);
    expect(bow.ignored).toEqual(["Tranchant +1"]);
    const sword = buildToComparator("B", SWORD, skills, scoped, "x");
    expect(sword.config.modifierIds).toEqual(["m:atk1", "m:sharp"]);
    expect(sword.ignored).toEqual(["Normale/Rapide +"]);
    expect(buildToComparator("B", null, skills, scoped, "x").config.modifierIds).toEqual(["m:atk1", "m:sharp", "m:normal"]);
  });
  it("ajout au comparateur dans son format réel ; refus quand il est plein", () => {
    const config = buildToComparator("Mon build", SWORD, [act("s:atk1", "Attaque +1")], MODS, "id1").config;
    const next = appendToComparator(defaultComparator(fr), config)!;
    expect(next.configs).toHaveLength(2);
    expect(next.configs[1]).toBe(config);
    expect(parseComparator(JSON.stringify(next), fr)).toEqual({ value: next, error: false });
    const full = { ...defaultComparator(fr), configs: Array.from({ length: MAX_CONFIGS }, (_, i) => newConfig(`C${i}`, `c${i}`)) };
    expect(appendToComparator(full, config)).toBeNull();
  });
  it("base de test : « Attaque + (P) » devient « Attaque +1 » du comparateur", async () => {
    const db = await openGameDb(join(import.meta.dirname, "..", "fixtures", "test.game.db"), nodeFileOps,
      async (p) => openNodeDb(p, { readOnly: true }));
    try {
      const data = await loadBuildData(db);
      const rules = (await loadDamageRules(db))!;
      const tal = { id: "t", name: "", skill1: { treeId: "mh4u:skilltree:1", points: 7 }, skill2: null, slots: 0 };
      const base = newBuild("Test", "Blade", "Male", "b");
      const b = addJewel({ ...base, weaponId: "mh4u:weapon:6635", talismanId: "t", armor: { ...base.armor, Head: "mh4u:armor:1914" } },
        "Head", "mh4u:decoration:1572", data, [tal])!;
      const r = computeBuild(b, data, [tal], fr, "fr");
      const out = buildToComparator("Test", data.weapons.get("mh4u:weapon:6635")!, r.active, rules.modifiers);
      expect(out.config.weaponId).toBe("mh4u:weapon:6635");
      expect(out.config.modifierIds).toEqual(["mh4u:modifier:attack_up_s"]);
      expect(out.ignored).toEqual([]);
    } finally {
      await db.close();
    }
  });
});
