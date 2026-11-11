import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { openGameDb, type GameDb } from "../../src/data/gameDb";
import { loadArmorSets } from "../../src/data/queries/armorSets";
import { loadForgeData } from "../../src/data/queries/forge";
import { openNodeDb } from "../support/nodeExecutor";
import { nodeFileOps } from "../support/nodeFileOps";

const FIXTURE = join(import.meta.dirname, "..", "fixtures", "test.game.db");

describe("requêtes de la collection", () => {
  let db: GameDb;
  beforeAll(async () => {
    db = await openGameDb(FIXTURE, nodeFileOps, async (p) => openNodeDb(p, { readOnly: true }));
  });
  afterAll(async () => {
    await db.close();
  });

  it("armes et recettes", async () => {
    const d = await loadForgeData(db);
    const w = d.weapons.find((x) => x.id === "mh4u:weapon:9003")!;
    expect(w).toEqual({ id: "mh4u:weapon:9003", nameFr: "Lame test feu +", type: "charge_blade", parentId: "mh4u:weapon:9002", rarity: 3, attack: 350, jpOnly: false, creationCost: 20000, upgradeCost: 5000 });
    expect(d.weaponRecipes.get("mh4u:weapon:9003")).toEqual({
      create: [{ itemId: "mh4u:item:3", itemName: "Minerai de fer (K)", quantity: 10 }],
      upgrade: [{ itemId: "mh4u:item:1", itemName: "Éclat Rathalos", quantity: 1 }, { itemId: "mh4u:item:2", itemName: "Fouet Rathalos", quantity: 1 }],
    });
    expect(d.weaponRecipes.get("mh4u:weapon:6635")!.upgrade.map((l) => l.itemId)).not.toContain("mh4u:item:6634");
    expect(d.armorRecipes.get("mh4u:armor:9100")).toEqual({ create: [{ itemId: "mh4u:item:2", itemName: "Fouet Rathalos", quantity: 2 }], upgrade: [] });
  });

  it("sets d'armure, pièces dans l'ordre des emplacements, pièces sans set", async () => {
    const { sets, orphans } = await loadArmorSets(db);
    const gunner = sets.find((s) => s.id === "mh4u:armor_set:2")!;
    expect(gunner).toMatchObject({ nameFr: "Test", rank: "HR", hunterType: "Gunner", rarity: 5 });
    expect(gunner.pieces.map((p) => p.slot)).toEqual(["Head", "Body", "Arms", "Waist", "Legs"]);
    expect(gunner.pieces.find((p) => p.id === "mh4u:armor:9109")!.gender).toBe("Female");
    expect(orphans.map((p) => p.id)).toContain("mh4u:armor:1914");
  });
});
