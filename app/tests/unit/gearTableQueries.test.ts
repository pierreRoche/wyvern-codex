import { existsSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { openGameDb, type GameDb } from "../../src/data/gameDb";
import { armorSkillTrees, loadArmorRows, loadWeaponRows } from "../../src/data/queries/gearTables";
import { DEFAULT_WEAPON_TABLE, filterWeapons, sortWeapons } from "../../src/domain/gearTable";
import { openNodeDb } from "../support/nodeExecutor";
import { nodeFileOps } from "../support/nodeFileOps";

const FIXTURE = join(import.meta.dirname, "..", "fixtures", "test.game.db");
const REAL = join(import.meta.dirname, "..", "..", "..", "data", "mh4u.game.db");

describe("requêtes des tableaux Armes et Armures (base de test)", () => {
  let db: GameDb;
  beforeAll(async () => {
    db = await openGameDb(FIXTURE, nodeFileOps, async (p) => openNodeDb(p, { readOnly: true }));
  });
  afterAll(async () => {
    await db.close();
  });

  it("armes : JP-only masquées, attaque réelle par le multiplicateur du type, éléments lus", async () => {
    const rows = await loadWeaponRows(db, false);
    expect(rows).toHaveLength(9);
    expect((await loadWeaponRows(db, true))).toHaveLength(10);
    const volto = rows.find((r) => r.id === "mh4u:weapon:9001")!;
    expect(volto.trueAttack).toBeCloseTo(200, 6);
    expect(volto.elements).toEqual([{ type: "ice", value: 300, awaken: true }]);
    const elite = rows.find((r) => r.id === "mh4u:weapon:6635")!;
    expect([elite.slots, elite.isFinal]).toEqual([1, true]);
  });

  it("armures : résistances, partie, talents", async () => {
    const rows = await loadArmorRows(db, false);
    expect(rows).toHaveLength(11);
    const casque = rows.find((r) => r.id === "mh4u:armor:1914")!;
    expect(casque.part).toBe("Head");
    expect(casque.res.fire).toBe(3);
    expect(casque.skills).toEqual([{ treeId: "mh4u:skilltree:1", name: expect.any(String), points: 2 }]);
    expect(armorSkillTrees(rows, "fr").map((t) => t.id)).toEqual(["mh4u:skilltree:1"]);
  });
});

describe.skipIf(!existsSync(REAL))("tableaux Armes et Armures (vraie base)", () => {
  let db: GameDb;
  beforeAll(async () => {
    db = await openGameDb(REAL, nodeFileOps, async (p) => openNodeDb(p, { readOnly: true }));
  });
  afterAll(async () => {
    await db.close();
  });

  it("toutes les armes ont un multiplicateur ; le brut réel range les Morpho-haches parmi les autres", async () => {
    const rows = await loadWeaponRows(db, true);
    expect(rows.length).toBeGreaterThan(2000);
    expect(rows.every((r) => r.trueAttack < r.attack)).toBe(true);
    const top = sortWeapons(filterWeapons(rows, { ...DEFAULT_WEAPON_TABLE, rarityMin: 10 }, new Map()), { ...DEFAULT_WEAPON_TABLE, sort: "raw", desc: true }, "fr");
    expect(new Set(top.slice(0, 40).map((r) => r.type)).size).toBeGreaterThan(3);
  });

  it("armures : talents et arbres proposés", async () => {
    const rows = await loadArmorRows(db, false);
    expect(rows.length).toBeGreaterThan(2500);
    expect(rows.filter((r) => r.skills.length > 0).length / rows.length).toBeGreaterThan(0.9);
    expect(armorSkillTrees(rows, "fr").length).toBeGreaterThan(50);
  });
});
