import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { openGameDb, withLang, type GameDb } from "../../src/data/gameDb";
import { loadTrades, type Trade } from "../../src/data/queries/trades";
import type { Progression } from "../../src/domain/progression";
import { chooseTrade, isTradeOpen } from "../../src/domain/trades";
import { openNodeDb } from "../support/nodeExecutor";
import { nodeFileOps } from "../support/nodeFileOps";

const FIXTURE = join(import.meta.dirname, "..", "fixtures", "test.game.db");
const trade = (itemId: string, offerId: string, questId: string): Trade =>
  ({ itemId, itemName: itemId, offerId, offerName: offerId, questId, questName: questId });
const prog = (done: string[], known = ["q1", "q2"]) =>
  ({ quests: new Map(known.map((q) => [q, {}])), done: new Set(done) }) as unknown as Progression;

describe("loadTrades", () => {
  let db: GameDb;
  beforeAll(async () => { db = await openGameDb(FIXTURE, nodeFileOps, async (p) => openNodeDb(p, { readOnly: true })); });
  afterAll(() => db.close());
  it("lit les échanges, triés par objet donné", async () => {
    const trades = await loadTrades(db);
    expect(trades.map((t) => [t.itemId, t.offerId, t.questId])).toEqual([
      ["mh4u:item:9300", "mh4u:item:1", "mh4u:quest:2"],
      ["mh4u:item:5", "mh4u:item:2", "mh4u:quest:1"],
    ]);
    expect(trades[0]).toMatchObject({ itemName: "Carapace test échange", offerName: "Éclat Rathalos" });
  });
  it("noms dans la langue de la base", async () => {
    expect((await loadTrades(withLang(db, "en")))[0]).toMatchObject({ itemName: "Test trade shell", offerName: "Rathalos Shard" });
  });
  it("à objet donné égal, départage par le numéro de l'objet reçu", async () => {
    const row = (item: number) => ({
      item_id: `mh4u:item:${item}`, item_name: "r", offer_item_id: "mh4u:item:2", offer_name: "o", unlock_quest_id: "q", quest_name: "q",
    });
    const stub = { schemaVersion: 12, select: async () => [row(10), row(9)] };
    expect((await loadTrades(stub as never)).map((t) => t.itemId)).toEqual(["mh4u:item:9", "mh4u:item:10"]);
  });
  it("base de schéma 11 : aucun échange, aucune requête", async () => {
    const old = { schemaVersion: 11, select: async () => { throw new Error("no such table: trades"); } };
    expect(await loadTrades(old as never)).toEqual([]);
  });
});

describe("règles d'échange", () => {
  it("débloqué seulement si la quête est faite ; sans Progression ou quête inconnue : débloqué", () => {
    expect(isTradeOpen(prog(["q1"]), "q1")).toBe(true);
    expect(isTradeOpen(prog([]), "q1")).toBe(false);
    expect(isTradeOpen(null, "q1")).toBe(true);
    expect(isTradeOpen(prog([]), "inconnue")).toBe(true);
  });
  it("choisit un échange débloqué d'abord, sinon le premier", () => {
    const trades = [trade("a", "x", "q1"), trade("a", "y", "q2"), trade("b", "z", "q1")];
    expect(chooseTrade(trades, "a", prog(["q2"]))?.offerId).toBe("y");
    expect(chooseTrade(trades, "a", prog([]))?.offerId).toBe("x");
    expect(chooseTrade(trades, "c", prog([]))).toBeNull();
  });
  it("sans Progression, choisit le premier échange de l'objet", () => {
    const trades = [trade("a", "x", "q1"), trade("a", "y", "q2")];
    expect(chooseTrade(trades, "a", null)?.offerId).toBe("x");
  });
});
