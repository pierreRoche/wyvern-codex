import { describe, expect, it } from "vitest";
import { countDoneQuests, craftStates, excludedIds, isExcluded, type CraftData } from "../../src/domain/craftability";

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
  dropRanks: new Map(),
  rankQuests: new Map(),
  eventDrops: new Set(),
  trades: new Map(),
  combinable: new Set(),
  noRecipe: [],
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

describe("matériaux sans quête normale connue", () => {
  const recipes = new Map([
    ["a:drop", [["m:drop"]]],
    ["a:dropEvent", [["m:dropEvent"]]],
    ["a:powder", [["m:powder"]]],
    ["a:ticket", [["m:ticket"]]],
    ["a:mixed", [["m:dropEvent", "m:ticket"]]],
    ["a:normalLocked", [["m:normalLocked"]]],
    ["a:shop", [["m:shop"]]],
  ]);
  const base = {
    recipes,
    sources: new Map([
      ["m:dropEvent", ["q:event"]],
      ["m:ticket", ["q:event"]],
      ["m:powder", ["q:event"]],
      ["m:normalLocked", ["q:locked"]],
    ]),
    dropRanks: new Map([["m:drop", ["HR"]], ["m:dropEvent", ["G"]], ["m:normalLocked", ["LR"]]]),
    combinable: new Set(["m:powder"]),
  };
  const withRanks = (open: string[]) => data({ ...base, rankQuests: new Map(open.map((r) => [r, ["q:" + r]])) });
  const avail = (open: string[]) => (q: string) => open.some((r) => q === "q:" + r);

  it("quête normale verrouillée alors que le rang du drop est ouvert : reste locked", () => {
    const s = craftStates(withRanks(["LR"]), avail(["LR"]));
    expect(s.get("a:normalLocked")).toBe("locked");
  });
  it("drop sans quête normale : locked tant que le rang est fermé, ok ensuite", () => {
    expect(craftStates(withRanks(["HR"]), avail([])).get("a:drop")).toBe("locked");
    expect(craftStates(withRanks(["HR"]), avail(["LR"])).get("a:drop")).toBe("locked");
    expect(craftStates(withRanks(["HR"]), avail(["HR"])).get("a:drop")).toBe("ok");
  });
  it("drop dont les seules quêtes sont d'événement : jamais event, suit le rang", () => {
    expect(craftStates(withRanks(["G"]), avail([])).get("a:dropEvent")).toBe("locked");
    expect(craftStates(withRanks(["G"]), avail(["G"])).get("a:dropEvent")).toBe("ok");
  });
  it("drop sans aucune quête : suit le rang", () => {
    const d = withRanks(["HR"]);
    d.sources.delete("m:dropEvent");
    expect(craftStates(d, avail(["HR"])).get("a:drop")).toBe("ok");
  });
  it("drop d'un monstre d'événement, sans quête connue : event même si le rang est ouvert", () => {
    const d = { ...withRanks(["G"]), eventDrops: new Set(["m:shop"]) };
    expect(craftStates(d, avail(["G"])).get("a:shop")).toBe("event");
  });
  it("drop d'un monstre d'événement qui tombe aussi d'un autre monstre : suit le rang", () => {
    const d = { ...withRanks(["HR"]), eventDrops: new Set(["m:drop"]) };
    expect(craftStates(d, avail(["HR"])).get("a:drop")).toBe("ok");
  });
  it("rang sans aucune quête normale : reste locked", () => {
    expect(craftStates(data({ ...base }), avail(["HR"])).get("a:drop")).toBe("locked");
  });
  it("combinable donné par un événement : ok", () => {
    expect(craftStates(withRanks([]), avail([])).get("a:powder")).toBe("ok");
  });
  it("récompense d'événement seule : event", () => {
    expect(craftStates(withRanks([]), avail([])).get("a:ticket")).toBe("event");
  });
  it("pire matériau d'une variante : locked l'emporte sur ok, event sur locked", () => {
    expect(craftStates(withRanks(["G"]), avail(["G"])).get("a:mixed")).toBe("event");
  });
  it("matériau sans source : ok", () => expect(craftStates(withRanks([]), avail([])).get("a:shop")).toBe("ok"));
});

describe("pièce forgée", () => {
  const forged = (ids: string[]) => (id: string) => ids.includes(id);
  it("forgée + pas encore accessible : fabricable, jamais écartée", () => {
    const s = craftStates(data(), available, forged(["a:locked"]));
    expect(s.get("a:locked")).toBe("ok");
    expect(excludedIds(s, ["a:locked"], { craftableOnly: true, noEvent: true })).toEqual(new Set());
  });
  it("forgée + événement : fabricable, jamais écartée", () => {
    const s = craftStates(data(), available, forged(["a:event"]));
    expect(s.get("a:event")).toBe("ok");
    expect(excludedIds(s, ["a:event"], { craftableOnly: true, noEvent: true })).toEqual(new Set());
  });
  it("une pièce non forgée garde son état", () => {
    expect(craftStates(data(), available, forged(["a:locked"])).get("a:event")).toBe("event");
  });
});

describe("pièces et joyaux sans recette", () => {
  const d = data({ noRecipe: ["d:shogun", "a:gx"] });
  it("pièce sans recette : recette inconnue, sauf si elle est forgée", () => {
    expect(craftStates(d, available).get("a:gx")).toBe("unknown");
    expect(craftStates(d, available, (id) => id === "a:gx").get("a:gx")).toBe("ok");
  });
  it("recette inconnue", () => expect(craftStates(d, available).get("d:shogun")).toBe("unknown"));
  it("craftableOnly l'écarte, pas noEvent", () => {
    expect(isExcluded("unknown", { craftableOnly: true, noEvent: false })).toBe(true);
    expect(isExcluded("unknown", { craftableOnly: false, noEvent: true })).toBe(false);
    const s = craftStates(d, available);
    expect(excludedIds(s, ["d:shogun"], { craftableOnly: true, noEvent: false })).toEqual(new Set(["d:shogun"]));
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

describe("countDoneQuests", () => {
  it("compte les quêtes faites de la Progression", () => {
    const progress = new Map([["mh4u:quest:1", "done"], ["mh4u:quest:2", "done"], ["mh4u:armor:1", "forged"]]) as never;
    expect(countDoneQuests(progress)).toBe(2);
  });
});

describe("matériaux d'échange (Camelot wyvérien)", () => {
  const tradeData = (over: Partial<CraftData> = {}) => data({
    recipes: new Map([["a:trade", [["m:traded"]]]]),
    trades: new Map([["m:traded", [{ offerId: "m:open", questId: "q:unlock" }]]]),
    ...over,
  });
  const state = (d: CraftData, open: boolean) => craftStates(d, available, undefined, () => open).get("a:trade");
  const offering = (offerId: string) => tradeData({ trades: new Map([["m:traded", [{ offerId, questId: "q:unlock" }]]]) });

  it("fabricable si l'échange est débloqué et le matériau à donner obtenable", () => {
    expect(state(tradeData(), true)).toBe("ok");
    expect(state(tradeData(), false)).toBe("locked");
  });
  it("suit le matériau à donner : pas encore accessible, événement", () => {
    expect(state(offering("m:locked"), true)).toBe("locked");
    expect(state(offering("m:event"), true)).toBe("event");
    expect(state(offering("m:event"), false)).toBe("event");
  });
  it("la meilleure voie compte : source directe ou échange", () => {
    const direct = (quest: string) => tradeData({ sources: new Map([["m:traded", [quest]], ["m:open", ["q:open"]]]) });
    expect(state(direct("q:open"), false)).toBe("ok");
    expect(state(direct("q:locked"), true)).toBe("ok");
    expect(state(direct("q:locked"), false)).toBe("locked");
  });
  it("matériau à donner sans aucune source : ok si l'échange est ouvert, locked sinon", () => {
    expect(state(offering("m:shop"), true)).toBe("ok");
    expect(state(offering("m:shop"), false)).toBe("locked");
  });
  it("deux échanges : le meilleur compte", () => {
    const d = tradeData({ trades: new Map([["m:traded", [{ offerId: "m:locked", questId: "q:a" }, { offerId: "m:open", questId: "q:b" }]]]) });
    expect(craftStates(d, available, undefined, (q) => q === "q:b").get("a:trade")).toBe("ok");
  });
});
