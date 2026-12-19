import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { openGameDb, type GameDb } from "../../src/data/gameDb";
import { loadCraftData } from "../../src/data/queries/craftability";
import { openNodeDb } from "../support/nodeExecutor";
import { nodeFileOps } from "../support/nodeFileOps";

const FIXTURE = join(import.meta.dirname, "..", "fixtures", "test.game.db");

describe("loadCraftData sur une base de schéma 10", () => {
  it("n'interroge ni items.combinable ni les recettes de joyaux", async () => {
    const seen: string[] = [];
    const old = {
      schemaVersion: 10,
      select: async (sql: string) => {
        seen.push(sql);
        if (/combinable/.test(sql)) throw new Error("no such column: combinable");
        return [];
      },
    };
    const d = await loadCraftData(old as never);
    expect(d.combinable.size).toBe(0);
    expect(d.noRecipe).toEqual([]);
    expect(d.jewelRecipes).toBe(false);
  });
});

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
  it("charge rangs de drop, quêtes par rang, combinables et joyaux sans recette", async () => {
    const d = await loadCraftData(db);
    for (const ranks of d.dropRanks.values()) expect(ranks.length).toBeGreaterThan(0);
    for (const [rank, quests] of d.rankQuests) {
      expect(["LR", "HR", "G"]).toContain(rank);
      expect(quests.some((q) => d.eventQuests.has(q))).toBe(false);
    }
    expect(d.combinable.size).toBeGreaterThan(0);
    expect(Array.isArray(d.noRecipe)).toBe(true);
    for (const id of d.noRecipe) expect(d.recipes.has(id)).toBe(false);
  });
  it("donne les quêtes sources des matériaux et les quêtes d'événement", async () => {
    const d = await loadCraftData(db);
    expect(d.eventQuests.has("mh4u:quest:3")).toBe(true);
    expect((d.sources.get("mh4u:item:3") ?? []).length).toBeGreaterThan(0); // récolte du lieu 1 au rang LR
  });
});
