import { existsSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { openGameDb, type GameDb } from "../../src/data/gameDb";
import { loadMaterialSources } from "../../src/data/queries/materialSources";
import { loadMonsterPage } from "../../src/data/queries/monster";
import { DEFAULT_ASSUMPTIONS } from "../../src/domain/assumptions";
import { DEFAULT_FILTERS } from "../../src/domain/materialFilters";
import { rankQuests } from "../../src/domain/materialRanking";
import { openNodeDb } from "../support/nodeExecutor";
import { nodeFileOps } from "../support/nodeFileOps";

const REAL = join(import.meta.dirname, "..", "..", "..", "data", "mh4u.game.db");

describe.skipIf(!existsSync(REAL))("vraie base MH4U", () => {
  let db: GameDb;
  beforeAll(async () => {
    db = await openGameDb(REAL, nodeFileOps, async (p) => openNodeDb(p, { readOnly: true }));
  });
  afterAll(async () => {
    await db.close();
  });

  it("Rubis Rathalos : des quêtes de rang G, une chance non nulle, un scénario capture", async () => {
    const s = (await loadMaterialSources(db, "mh4u:item:695"))!;
    expect(s.item.nameFr).toBe("Rubis Rathalos");
    const ranked = rankQuests(s.quests, DEFAULT_FILTERS, DEFAULT_ASSUMPTIONS);
    expect(ranked.length).toBeGreaterThan(5);
    expect(ranked.some((r) => r.quest.rank === "G")).toBe(true);
    expect(ranked[0].result.chance).toBeGreaterThan(0);
    expect(ranked.some((r) => r.result.otherChance !== null)).toBe(true);
  });

  it("Fatalis : non capturable, découpes du corps renseignées", async () => {
    const m = (await loadMonsterPage(db, "mh4u:monster:104"))!;
    expect(m.capturable).toBe(false);
    expect(m.bodyCarves).toBeGreaterThan(3);
  });

  it("Rathalos : drops sur les trois rangs, faiblesses connues", async () => {
    const m = (await loadMonsterPage(db, "mh4u:monster:72"))!;
    expect(m.drops.map((d) => d.rank)).toEqual(["LR", "HR", "G"]);
    expect(m.weaknesses.length).toBeGreaterThan(0);
    expect(m.breakableParts.length).toBeGreaterThan(0);
  });
});
