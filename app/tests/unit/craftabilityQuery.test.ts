import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { openGameDb, type GameDb } from "../../src/data/gameDb";
import { loadCraftData } from "../../src/data/queries/craftability";
import { openNodeDb } from "../support/nodeExecutor";
import { nodeFileOps } from "../support/nodeFileOps";

const FIXTURE = join(import.meta.dirname, "..", "fixtures", "test.game.db");

describe("loadCraftData", () => {
  let db: GameDb;
  beforeAll(async () => {
    db = await openGameDb(FIXTURE, nodeFileOps, async (p) => openNodeDb(p, { readOnly: true }));
  });
  it("charge les recettes d'armure et les variantes des joyaux", async () => {
    const d = await loadCraftData(db);
    expect(d.recipes.get("mh4u:armor:9100")).toEqual([["mh4u:item:2"]]);
    expect(d.recipes.get("mh4u:decoration:1572")).toEqual([["mh4u:item:2"], ["mh4u:item:3"]]);
    expect(d.jewelRecipes).toBe(true);
  });
  it("donne les quêtes sources des matériaux et les quêtes d'événement", async () => {
    const d = await loadCraftData(db);
    expect(d.eventQuests.has("mh4u:quest:3")).toBe(true);
    expect((d.sources.get("mh4u:item:3") ?? []).length).toBeGreaterThan(0); // récolte du lieu 1 au rang LR
  });
});
