import { copyFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { openGameDb, type GameDb } from "../../src/data/gameDb";
import { loadProgressionData, questNumber } from "../../src/data/queries/progression";
import { GAME_SETTING_KEYS } from "../../src/data/userDb";
import { openNodeDb } from "../support/nodeExecutor";
import { nodeFileOps } from "../support/nodeFileOps";

const FIXTURE = join(import.meta.dirname, "..", "fixtures", "test.game.db");

describe("données de progression", () => {
  let db: GameDb;
  beforeAll(async () => {
    db = await openGameDb(FIXTURE, nodeFileOps, async (p) => openNodeDb(p, { readOnly: true }));
  });
  afterAll(async () => {
    await db.close();
  });

  it("quêtes, conditions, règles d'ouverture et cibles", async () => {
    const data = (await loadProgressionData(db))!;
    expect(data.quests.map((q) => q.id)).toEqual(["mh4u:quest:1", "mh4u:quest:5", "mh4u:quest:3", "mh4u:quest:2"]);
    expect(data.quests[0]).toEqual({ id: "mh4u:quest:1", nameFr: "Quête du steak", hub: "caravan", category: "key", rank: "LR", stars: 1, notInFr: false });
    expect(data.quests.find((q) => q.id === "mh4u:quest:3")!.notInFr).toBe(true);
    expect(data.conditions).toEqual([
      { questId: "mh4u:quest:2", kind: "other", value: "", labelFr: "Parler au chef de la Guilde", source: "", verified: false },
      { questId: "mh4u:quest:2", kind: "quest", value: "mh4u:quest:1", labelFr: "Terminer « Quête du steak »", source: "GHS", verified: true },
      { questId: "mh4u:quest:2", kind: "star", value: "caravan:2", labelFr: "Caravane ★2 ouverte", source: "test", verified: true },
      { questId: "mh4u:quest:5", kind: "hunter_rank", value: "3", labelFr: "Rang de chasseur 3 minimum", source: "test", verified: true },
      { questId: "mh4u:quest:5", kind: "monster", value: "mh4u:monster:72", labelFr: "Avoir chassé un Rathalos", source: "test", verified: true },
    ]);
    expect(data.starRules).toEqual([{ hub: "caravan", stars: 1, questId: "mh4u:quest:1", source: "test", verified: true }]);
    expect(data.targets).toContainEqual({ questId: "mh4u:quest:5", monsterId: "mh4u:monster:72", unstable: true });
    expect(data.targets).toContainEqual({ questId: "mh4u:quest:1", monsterId: "mh4u:monster:1", unstable: false });
    expect(questNumber("mh4u:quest:42")).toBe(42);
  });

  it("ancienne base sans tables de déblocage : null", async () => {
    const path = join(mkdtempSync(join(tmpdir(), "mh-")), "v5.game.db");
    copyFileSync(FIXTURE, path);
    const raw = new DatabaseSync(path);
    raw.exec("DROP TABLE quest_unlocks; DROP TABLE star_unlocks; UPDATE meta SET value = '5' WHERE key = 'schema_version'");
    raw.close();
    const old = await openGameDb(path, nodeFileOps, async (p) => openNodeDb(p, { readOnly: true }));
    expect(await loadProgressionData(old)).toBeNull();
    await old.close();
  });

  it("clés de réglages", () => {
    expect(GAME_SETTING_KEYS.hunterRank).toBe("progression.hunterRank");
    expect(GAME_SETTING_KEYS.hub).toBe("progression.hub");
  });
});
