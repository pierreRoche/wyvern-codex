import { describe, expect, it } from "vitest";
import { craftStates, excludedIds, isExcluded, type CraftData } from "../../src/domain/craftability";

const data = (over: Partial<CraftData> = {}): CraftData => ({
  recipes: new Map([
    ["a:open", [["m:open"]]],
    ["a:locked", [["m:open", "m:locked"]]],
    ["a:event", [["m:locked", "m:event"]]],
    ["a:shop", [["m:shop"]]],
    ["d:two", [["m:event"], ["m:open"]]],
    ["d:lockedOrEvent", [["m:event"], ["m:locked"]]],
  ]),
  sources: new Map([
    ["m:open", ["q:open", "q:event"]],
    ["m:locked", ["q:locked"]],
    ["m:event", ["q:event"]],
  ]),
  eventQuests: new Set(["q:event"]),
  jewelRecipes: true,
  ...over,
});
const available = (q: string) => q === "q:open" || q === "q:event"; // q:event « disponible » pour la Progression

describe("craftStates", () => {
  const s = craftStates(data(), available);
  it("matériau obtenable dans une quête disponible hors événement", () => expect(s.get("a:open")).toBe("ok"));
  it("un matériau dont aucune quête hors événement n'est disponible : pas encore accessible", () => expect(s.get("a:locked")).toBe("locked"));
  it("événement l'emporte sur pas encore accessible", () => expect(s.get("a:event")).toBe("event"));
  it("matériau sans source : obtenable", () => expect(s.get("a:shop")).toBe("ok"));
  it("joyau : la meilleure variante compte", () => {
    expect(s.get("d:two")).toBe("ok");
    expect(s.get("d:lockedOrEvent")).toBe("locked");
  });
  it("élément sans recette : absent (donc jamais écarté)", () => {
    expect(s.get("a:inconnu")).toBeUndefined();
    expect(isExcluded(undefined, { craftableOnly: true, noEvent: true })).toBe(false);
  });
});

describe("filtres", () => {
  it("craftableOnly écarte locked et event ; noEvent seulement event", () => {
    expect(isExcluded("locked", { craftableOnly: true, noEvent: false })).toBe(true);
    expect(isExcluded("event", { craftableOnly: true, noEvent: false })).toBe(true);
    expect(isExcluded("locked", { craftableOnly: false, noEvent: true })).toBe(false);
    expect(isExcluded("event", { craftableOnly: false, noEvent: true })).toBe(true);
    expect(isExcluded("ok", { craftableOnly: true, noEvent: true })).toBe(false);
  });
  it("excludedIds ne garde que les identifiants demandés", () => {
    const s = craftStates(data(), available);
    expect(excludedIds(s, ["a:open", "a:locked", "a:event"], { craftableOnly: false, noEvent: true })).toEqual(new Set(["a:event"]));
  });
});
