import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { openGameDb, type GameDb } from "../../src/data/gameDb";
import { loadDamageRules } from "../../src/data/queries/damageRules";
import { loadMonsterPage } from "../../src/data/queries/monster";
import { en } from "../../src/i18n/en";
import { fr } from "../../src/i18n/fr";
import { listMeleeWeapons, loadWeapon, MELEE_TYPES, partHitzones, weaponLabel } from "../../src/data/queries/weapon";
import { openNodeDb } from "../support/nodeExecutor";
import { nodeFileOps } from "../support/nodeFileOps";

const FIXTURE = join(import.meta.dirname, "..", "fixtures", "test.game.db");

describe("requêtes du comparateur", () => {
  let db: GameDb;
  beforeAll(async () => {
    db = await openGameDb(FIXTURE, nodeFileOps, async (p) => openNodeDb(p, { readOnly: true }));
  });
  afterAll(async () => {
    await db.close();
  });

  it("règles : constantes, combos, modificateurs, options", async () => {
    const r = (await loadDamageRules(db))!;
    expect(r.constants.displayMultiplier.charge_blade).toBe(3.6);
    expect(r.constants.sharpnessRaw).toHaveLength(7);
    expect(r.constants.weaknessExploit).toEqual({ threshold: 45, affinity: 50 });
    expect(r.constants.elementMultCap).toBeUndefined();
    expect(r.constantsEstimate).toBe(false);
    const ref = r.combos.find((c) => c.weaponType === "charge_blade" && c.isReference)!;
    expect(ref).toMatchObject({ id: "mh4u:combo:charge_blade_sword", hits: [{ mv: 20, type: "cut" }, { mv: 30, type: "cut" }], elementMult: 1, estimate: false });
    expect(r.combos.find((c) => c.id === "mh4u:combo:dual_blades_combo")).toMatchObject({ elementMult: 0.7, estimate: true });
    expect(r.modifiers.find((m) => m.id === "mh4u:modifier:mega_demondrug")).toEqual({
      id: "mh4u:modifier:mega_demondrug", kind: "item", skillId: null, nameFr: "Méga démoniaque", group: "demondrug", rank: 2, effects: { attack_add: 5 }, estimate: false, scope: "both",
    });
    expect(r.options[0]).toEqual({
      id: "mh4u:option:cb_element_phial", nameFr: "Hache, fiole Élément", weaponTypes: ["charge_blade"], condition: { phial: "Element" },
      effects: { combo: "mh4u:combo:charge_blade_axe", element_mult: 1.3 }, estimate: true,
    });
  });

  it("arme : statistiques et tranchant décodés ; arme inconnue → null", async () => {
    expect(await loadWeapon(db, "mh4u:weapon:9001")).toEqual({
      id: "mh4u:weapon:9001", nameFr: "Volto test", type: "charge_blade", displayAttack: 720, affinity: 10,
      elements: [{ type: "ice", value: 300, awaken: true }], sharpness: { base: [5, 5, 5, 5, 5, 0, 0], plus1: [5, 5, 5, 5, 5, 5, 0] },
      phial: "Element", shellingType: null,
    });
    expect((await loadWeapon(db, "mh4u:weapon:7000"))!.sharpness).toBeNull();
    expect(await loadWeapon(db, "mh4u:weapon:404")).toBeNull();
  });

  it("liste des armes de corps à corps, contenu masqué filtré", async () => {
    expect(MELEE_TYPES).toHaveLength(11);
    expect(fr.terms.weaponTypes.charge_blade).toBe("Volto-hache");
    expect(en.terms.weaponTypes.charge_blade).toBe("Charge Blade");
    const visible = await listMeleeWeapons(db, false);
    expect(visible.map((w) => w.id)).not.toContain("mh4u:weapon:7000");
    expect(weaponLabel(visible.find((w) => w.id === "mh4u:weapon:9000")!, fr)).toBe("Lames jumelles test · Lames doubles");
    expect((await listMeleeWeapons(db, true)).map((w) => w.id)).toContain("mh4u:weapon:7000");
  });

  it("hitzones d'un état pour le moteur", async () => {
    const page = (await loadMonsterPage(db, "mh4u:monster:72"))!;
    const parts = partHitzones(page.hitzones, "normal");
    expect(parts.map((p) => p.part)).toEqual(["Tête", "Queue", "Aile"]);
    expect(parts[0].values).toEqual({ cut: 65, impact: 65, shot: 55, fire: 0, water: 10, thunder: 15, ice: 10, dragon: 20 });
    expect(partHitzones(page.hitzones, "enraged").map((p) => p.part)).toEqual(["Tête"]);
  });
});
