import { existsSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { openGameDb, type GameDb } from "../../src/data/gameDb";
import { loadCraftData } from "../../src/data/queries/craftability";
import { craftStates } from "../../src/domain/craftability";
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
  it("charge les échanges de la base de test", async () => {
    expect((await loadCraftData(db)).trades.get("mh4u:item:9300")).toEqual([{ offerId: "mh4u:item:1", questId: "mh4u:quest:2" }]);
  });
  it("charge rangs de drop, quêtes par rang, combinables et joyaux sans recette", async () => {
    const d = await loadCraftData(db);
    for (const ranks of d.dropRanks.values()) {
      expect(ranks.length).toBeGreaterThan(0);
      for (const rank of ranks) expect(d.rankQuests.has(rank)).toBe(true);
    }
    // Les pièces d'armure sans recette comptent aussi (9101 à 9109) ; 9100 a une recette.
    expect([...d.noRecipe].sort()).toEqual([...Array.from({ length: 9 }, (_, i) => `mh4u:armor:910${i + 1}`), "mh4u:decoration:9200"]);
    expect([...(d.dropRanks.get("mh4u:item:2") ?? [])].sort()).toEqual(["G", "HR"]);
    for (const [rank, quests] of d.rankQuests) {
      expect(["LR", "HR", "G"]).toContain(rank);
      expect(quests.some((q) => d.eventQuests.has(q))).toBe(false);
    }
    expect(d.combinable.size).toBeGreaterThan(0);
    for (const id of d.noRecipe) expect(d.recipes.has(id)).toBe(false);
  });
  it("donne les quêtes sources des matériaux et les quêtes d'événement", async () => {
    const d = await loadCraftData(db);
    expect(d.eventQuests.has("mh4u:quest:3")).toBe(true);
    expect((d.sources.get("mh4u:item:3") ?? []).length).toBeGreaterThan(0); // récolte du lieu 1 au rang LR
  });
});

describe("monstres affrontés seulement par événement", () => {
  it("sépare leurs drops des rangs ouverts par les quêtes normales", async () => {
    const db = {
      schemaVersion: 11,
      select: async (sql: string) => {
        if (!/FROM monster_drops d JOIN monsters/.test(sql)) return [];
        const extra = '{"event_only_ranks": ["G"]}';
        return [
          { item_id: "i:blanc", rank: "G", extra },
          { item_id: "i:deux", rank: "G", extra },
          { item_id: "i:deux", rank: "G", extra: "{}" },
          { item_id: "i:haut", rank: "HR", extra },
        ];
      },
    };
    const d = await loadCraftData(db as never);
    expect([...d.eventDrops].sort()).toEqual(["i:blanc", "i:deux"]);
    expect([...d.dropRanks]).toEqual([["i:deux", ["G"]], ["i:haut", ["HR"]]]);
  });
});

describe("loadCraftData sur la vraie base", () => {
  const REAL = join(import.meta.dirname, "..", "..", "..", "data", "mh4u.game.db");
  // La vraie base n'est pas versionnée : sans elle, ce contrôle est sauté.
  it.skipIf(!existsSync(REAL))("pièces Fatalis blanc : événement, même avec toutes les quêtes ouvertes ; Kirin de rang G : fabricable", async () => {
    const real = await openGameDb(REAL, nodeFileOps, async (p) => openNodeDb(p, { readOnly: true }));
    try {
      const states = craftStates(await loadCraftData(real), () => true);
      const byDrop = async (monster: string) => (await real.select<{ id: string }>(
        `SELECT DISTINCT r.entity_id AS id FROM recipes r JOIN monster_drops d ON d.item_id = r.item_id
         WHERE r.kind = 'create' AND r.entity_id LIKE '%:armor:%' AND d.monster_id = ?1 AND d.rank = 'G'`, [monster])).map((r) => states.get(r.id));
      const white = await byDrop("mh4u:monster:106");
      expect(white).toHaveLength(10);
      expect(new Set(white)).toEqual(new Set(["event"]));
      expect(await byDrop("mh4u:monster:93")).toContain("ok");
    } finally {
      await real.close();
    }
  });
  it.skipIf(!existsSync(REAL))("chaque rang de drop d'un matériau a des quêtes normales", async () => {
    const real = await openGameDb(REAL, nodeFileOps, async (p) => openNodeDb(p, { readOnly: true }));
    try {
      const d = await loadCraftData(real);
      expect(d.dropRanks.size).toBeGreaterThan(0);
      for (const ranks of d.dropRanks.values()) for (const rank of ranks) expect(d.rankQuests.has(rank)).toBe(true);
    } finally {
      await real.close();
    }
  });
  it.skipIf(!existsSync(REAL))("une pièce Miralis suit l'échange et ses matériaux", async () => {
    const real = await openGameDb(REAL, nodeFileOps, async (p) => openNodeDb(p, { readOnly: true }));
    try {
      const d = await loadCraftData(real);
      const miralis = "mh4u:armor:4833"; // Diadème Miralis
      expect(d.trades.get("mh4u:item:1219")).toEqual([{ offerId: "mh4u:item:1074", questId: "mh4u:quest:442" }]);
      expect(d.sources.get("mh4u:item:1074")?.length).toBeGreaterThan(0);
      expect(craftStates(d, () => true, undefined, () => false).get(miralis)).toBe("locked");
      expect(craftStates(d, () => true, undefined, () => true).get(miralis)).toBe("ok");
      expect(craftStates(d, () => false, undefined, () => true).get(miralis)).toBe("locked");
    } finally {
      await real.close();
    }
  });
});
