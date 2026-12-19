import { describe, expect, it } from "vitest";
import type { Trade } from "../../src/data/queries/trades";
import { farmTargets, needLines } from "../../src/domain/inventory";
import type { Progression } from "../../src/domain/progression";
import { expandTrades, tradesToUnlock } from "../../src/domain/tradeNeeds";

const trade = (itemId: string, offerId: string, questId: string): Trade =>
  ({ itemId, itemName: itemId, offerId, offerName: offerId, questId, questName: `Quête ${questId}` });
const line = (itemId: string, quantity: number) => ({ itemId, itemName: itemId, quantity });
const prog = (done: string[]) => ({ quests: new Map([["q1", {}], ["q2", {}]]), done: new Set(done) }) as unknown as Progression;
const TRADES = [trade("miralis", "gog", "q1"), trade("smelter", "gog", "q1"), trade("arzuros", "jaggi", "q2")];
const never = () => false;

describe("report des besoins sur le matériau à donner", () => {
  it("besoin direct + manque du matériau reçu, stock déduit, marge appliquée une fois", () => {
    const inv = { miralis: 1, gog: 3 };
    const r = expandTrades([line("miralis", 6), line("gog", 2)], inv, TRADES, never, null);
    expect(r.items).toEqual([line("miralis", 6), line("gog", 7)]); // 6 − 1 à échanger, + 2
    expect(r.uses.map((u) => [u.trade.itemId, u.quantity])).toEqual([["miralis", 5]]);
    const lines = needLines(r.items, inv, "fr").filter((l) => l.itemId === "gog");
    expect(lines[0]).toMatchObject({ need: 7, owned: 3, missing: 4 });
    expect(farmTargets(lines, 1.5)[0].target).toBe(6);
  });
  it("ajoute la ligne du matériau à donner ; deux matériaux reçus contre le même s'additionnent", () => {
    const r = expandTrades([line("miralis", 4), line("smelter", 2)], {}, TRADES, never, null);
    expect(r.items).toEqual([line("miralis", 4), line("smelter", 2), line("gog", 6)]);
  });
  it("avec une Progression, utilise l'échange déjà ouvert quand le matériau en a deux", () => {
    const two = [trade("miralis", "gog", "q1"), trade("miralis", "jaggi", "q2")];
    const r = expandTrades([line("miralis", 3)], {}, two, never, prog(["q2"]));
    expect(r.uses.map((u) => [u.trade.offerId, u.quantity])).toEqual([["jaggi", 3]]);
    expect(r.items).toEqual([line("miralis", 3), line("jaggi", 3)]);
  });
  it("une quête qui le donne avec les filtres passe avant l'échange", () => {
    expect(expandTrades([line("miralis", 4)], {}, TRADES, (id) => id === "miralis", null)).toEqual({ items: [line("miralis", 4)], uses: [] });
  });
  it("rien à échanger si le matériau reçu est complet ou sans échange ; la liste reçue n'est pas modifiée", () => {
    const items = [line("miralis", 4), line("fer", 1)];
    expect(expandTrades(items, { miralis: 9 }, TRADES, never, null)).toEqual({ items, uses: [] });
    const gog = line("gog", 2);
    expandTrades([line("miralis", 1), gog], {}, TRADES, never, null);
    expect(gog.quantity).toBe(2);
  });
});

describe("échanges à débloquer", () => {
  const { uses } = expandTrades([line("miralis", 4), line("smelter", 2), line("arzuros", 1)], {}, TRADES, never, prog([]));
  it("une entrée par quête, sans doublon", () => {
    expect(tradesToUnlock(uses, prog([])).map((n) => [n.questId, n.questName, n.uses.length])).toEqual([["q1", "Quête q1", 2], ["q2", "Quête q2", 1]]);
  });
  it("garde les quantités dans uses", () => {
    expect(tradesToUnlock(uses, prog([]))[0].uses.map((u) => [u.trade.itemId, u.quantity])).toEqual([["miralis", 4], ["smelter", 2]]);
  });
  it("quête faite ou Progression inconnue : rien à débloquer", () => {
    expect(tradesToUnlock(uses, prog(["q1"])).map((n) => n.questId)).toEqual(["q2"]);
    expect(tradesToUnlock(uses, null)).toEqual([]);
  });
});
