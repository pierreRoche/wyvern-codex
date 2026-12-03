import { describe, expect, it } from "vitest";
import { GAME_SETTING_KEYS } from "../../src/data/userDb";
import {
  DEFAULT_MARGIN, farmTargets, MARGINS, needLines, parseInventory, parseMargin, sanitizeQuantity,
} from "../../src/domain/inventory";

describe("stock du farm", () => {
  it("règles de saisie", () => {
    expect(sanitizeQuantity("2,6", 5)).toBe(3);
    expect(sanitizeQuantity("2.5", 5)).toBe(3);
    expect(sanitizeQuantity(" 2,4 ", 5)).toBe(2);
    expect(sanitizeQuantity("-3", 5)).toBe(0);
    expect(sanitizeQuantity("-2,5", 5)).toBe(0);
    expect(sanitizeQuantity("12", 5)).toBe(5);
    expect(sanitizeQuantity("0", 5)).toBe(0);
    expect(sanitizeQuantity("abc", 5)).toBeNull();
    expect(sanitizeQuantity("", 5)).toBeNull();
    expect(sanitizeQuantity("3a", 5)).toBeNull();
    expect(sanitizeQuantity("1e3", 5)).toBeNull();
  });
  it("marges et clés de réglages", () => {
    expect(MARGINS.none.factor).toBe(1);
    expect(MARGINS.careful.factor).toBe(1.5);
    expect(MARGINS.large.factor).toBe(2);
    expect(DEFAULT_MARGIN).toBe("careful");
    expect(parseMargin(null)).toEqual({ value: "careful", error: false });
    expect(parseMargin(JSON.stringify("large"))).toEqual({ value: "large", error: false });
    expect(parseMargin(JSON.stringify("énorme"))).toEqual({ value: "careful", error: true });
    expect(parseMargin(JSON.stringify("toString"))).toEqual({ value: "careful", error: true });
    expect(GAME_SETTING_KEYS.inventory).toBe("farm.inventory");
    expect(GAME_SETTING_KEYS.margin).toBe("farm.margin");
  });
  it("lecture du stock enregistré", () => {
    expect(parseInventory(null)).toEqual({ value: {}, error: false });
    expect(parseInventory(JSON.stringify({ a: 3, b: 0 }))).toEqual({ value: { a: 3, b: 0 }, error: false });
    expect(parseInventory(JSON.stringify({ a: 3, b: -1, c: 2.5, d: "x" }))).toEqual({ value: { a: 3 }, error: true });
    expect(parseInventory("[1]")).toEqual({ value: {}, error: true });
    expect(parseInventory("{oups")).toEqual({ value: {}, error: true });
  });
  it("lignes de besoins : possédé plafonné au besoin, complets en dernier", () => {
    const lines = needLines(
      [{ itemId: "a", itemName: "Ambre", quantity: 5 }, { itemId: "b", itemName: "Bois", quantity: 2 }, { itemId: "c", itemName: "Cuir", quantity: 4 }],
      { a: 7, c: 1, z: 9 },
      "fr",
    );
    expect(lines).toEqual([
      { itemId: "b", itemName: "Bois", need: 2, owned: 0, missing: 2 },
      { itemId: "c", itemName: "Cuir", need: 4, owned: 1, missing: 3 },
      { itemId: "a", itemName: "Ambre", need: 5, owned: 5, missing: 0 },
    ]);
  });
  it("tri par nom selon la langue", () => {
    const items = [{ itemId: "a", itemName: "Zèbre", quantity: 1 }, { itemId: "b", itemName: "Zebra", quantity: 1 }];
    expect(needLines(items, {}, "en").map((l) => l.itemId)).toEqual(["b", "a"]);
  });
  it("cibles avec marge, matériaux complets exclus", () => {
    const lines = needLines([{ itemId: "a", itemName: "A", quantity: 5 }, { itemId: "b", itemName: "B", quantity: 2 }], { b: 2 }, "fr");
    expect(farmTargets(lines, 1.5)).toEqual([{ itemId: "a", itemName: "A", target: 7.5 }]);
    expect(farmTargets(lines, 1)).toEqual([{ itemId: "a", itemName: "A", target: 5 }]);
  });
});
