import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { openGameDb, type GameDb } from "../../src/data/gameDb";
import { loadArmorSets } from "../../src/data/queries/armorSets";
import { loadFarmSources } from "../../src/data/queries/farmSources";
import { loadForgeData } from "../../src/data/queries/forge";
import { goalShopping } from "../../src/domain/goalShopping";
import { openNodeDb } from "../support/nodeExecutor";
import { nodeFileOps } from "../support/nodeFileOps";

describe("liste de courses des objectifs et sources du farm", () => {
  let db: GameDb;
  beforeAll(async () => {
    db = await openGameDb(join(import.meta.dirname, "..", "fixtures", "test.game.db"), nodeFileOps, async (p) => openNodeDb(p, { readOnly: true }));
  });
  afterAll(async () => {
    await db.close();
  });

  it("objectifs arme et armure, identifiant inconnu ignoré", async () => {
    const data = await loadForgeData(db);
    const armor = await loadArmorSets(db);
    const progress = new Map<string, "forged" | "goal">([["mh4u:weapon:9002", "goal"], ["mh4u:armor:9100", "goal"], ["mh4u:weapon:999999", "goal"]]);
    const g = goalShopping(data, armor, progress, {}, new Set(), "fr");
    expect(g.goalCount).toBe(2);
    // 9002 : créer 6634 (Minerai ×5, 1 000 z) + améliorer en 9002 (Fouet ×3, 3 000 z) ; 9100 : Fouet ×2, 4 000 z.
    expect(g.list.items.map((i) => [i.itemId, i.quantity])).toEqual([["mh4u:item:2", 5], ["mh4u:item:3", 5]]);
    expect(g.list.zenny).toBe(8000);
    expect(g.names.get("mh4u:armor:9100")).toBe("Pièce test 0");
  });

  it("sources du farm par matériau", async () => {
    const sources = await loadFarmSources(db, ["mh4u:item:1", "mh4u:item:999"]);
    expect([...sources.keys()]).toEqual(["mh4u:item:1", "mh4u:item:999"]);
    expect(sources.get("mh4u:item:1")!.map((q) => q.id).sort()).toEqual(["mh4u:quest:1", "mh4u:quest:2", "mh4u:quest:3", "mh4u:quest:5"]);
    expect(sources.get("mh4u:item:999")).toEqual([]);
  });
});
