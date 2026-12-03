import { describe, expect, it } from "vitest";
import type { MaterialQuest } from "../../src/data/queries/materialSources";
import { applyFilters, DEFAULT_FILTERS, parseFilters, sourceGroupOf, sourceLabel } from "../../src/domain/materialFilters";
import { en } from "../../src/i18n/en";
import { fr } from "../../src/i18n/fr";

function quest(extra: Partial<MaterialQuest>): MaterialQuest {
  return {
    id: "q", name: "Q", hub: "guild", rank: "G", stars: 8, location: null, notInFr: false, hasSubGoal: false, captureOnly: false, goalCount: 1, level: 8, randomDefault: false,
    monsters: [{ id: "m", name: "M", capturable: true, bodyCarves: null, unstable: false, large: true, dropRank: "G" }],
    sources: [{ kind: "body_carve", label: "Dépecer", monsterId: "m", pct: 10, quantity: 1, guaranteed: false, box: null }],
    ...extra,
  };
}

describe("filtres", () => {
  it("défauts de la spec", () => {
    expect(DEFAULT_FILTERS).toEqual({
      hubs: ["guild", "caravan", "event"], ranks: ["LR", "HR", "G"], starsMin: 1, starsMax: 10,
      sources: ["monsters", "rewards", "gathering"], singleMonster: false, showNotInFr: false, availableOnly: false, hideRandom: false,
    });
  });
  it("seulement les quêtes disponibles : écarte les quêtes verrouillées, sans effet sans progression", () => {
    const qs = [quest({ id: "a" }), quest({ id: "b" })];
    const available = (id: string) => id === "a";
    expect(applyFilters(qs, DEFAULT_FILTERS, { available })).toHaveLength(2);
    expect(applyFilters(qs, { ...DEFAULT_FILTERS, availableOnly: true }, { available }).map((q) => q.id)).toEqual(["a"]);
    expect(applyFilters(qs, { ...DEFAULT_FILTERS, availableOnly: true })).toHaveLength(2);
    expect(parseFilters(JSON.stringify({ availableOnly: true })).value.availableOnly).toBe(true);
    expect(parseFilters(JSON.stringify({ availableOnly: "oui" })).error).toBe(true);
  });
  it("masquer les quêtes à apparition aléatoire : marquage par défaut corrigé par le joueur", () => {
    const qs = [quest({ id: "a", randomDefault: true }), quest({ id: "b" }), quest({ id: "c", randomDefault: true })];
    const f = { ...DEFAULT_FILTERS, hideRandom: true };
    expect(applyFilters(qs, DEFAULT_FILTERS)).toHaveLength(3);
    expect(applyFilters(qs, f).map((q) => q.id)).toEqual(["b"]);
    expect(applyFilters(qs, f, { randomOverrides: { a: false, b: true } }).map((q) => q.id)).toEqual(["a"]);
  });
  it("groupe de source", () => {
    expect(sourceGroupOf("capture")).toBe("monsters");
    expect(sourceGroupOf("reward")).toBe("rewards");
    expect(sourceGroupOf("gathering")).toBe("gathering");
  });
  it("lieu, rang, étoiles, contenu non FR", () => {
    expect(applyFilters([quest({})], DEFAULT_FILTERS)).toHaveLength(1);
    expect(applyFilters([quest({ hub: "event" })], { ...DEFAULT_FILTERS, hubs: ["guild"] })).toHaveLength(0);
    expect(applyFilters([quest({ rank: "HR" })], { ...DEFAULT_FILTERS, ranks: ["G"] })).toHaveLength(0);
    expect(applyFilters([quest({ stars: 10, level: 10 })], { ...DEFAULT_FILTERS, starsMax: 9 })).toHaveLength(0);
    expect(applyFilters([quest({ notInFr: true })], DEFAULT_FILTERS)).toHaveLength(0);
    expect(applyFilters([quest({ notInFr: true })], { ...DEFAULT_FILTERS, showNotInFr: true })).toHaveLength(1);
  });
  it("1 seul monstre : ne compte que les gros monstres non instables", () => {
    const m = quest({}).monsters[0];
    const two = quest({ monsters: [m, { ...m, id: "m2" }] });
    const withIntrus = quest({ monsters: [m, { ...m, id: "m2", unstable: true }] });
    const withSmall = quest({ monsters: [m, { ...m, id: "m3", large: false }] });
    const f = { ...DEFAULT_FILTERS, singleMonster: true };
    expect(applyFilters([two, withIntrus, withSmall], f).map((q) => q.monsters.length)).toEqual([2, 2]);
    // « Chasser 2 Zamtrios » : un seul monstre listé, mais deux à chasser.
    expect(applyFilters([quest({ goalCount: 2 })], f)).toEqual([]);
    expect(applyFilters([quest({ goalCount: 2 })], DEFAULT_FILTERS)).toHaveLength(1);
  });
  it("sources décochées retirées ; quête vide retirée", () => {
    const q = quest({ sources: [...quest({}).sources, { kind: "reward", label: "Boîte A", monsterId: null, pct: 5, quantity: 1, guaranteed: false, box: "A" }] });
    const onlyRewards = applyFilters([q], { ...DEFAULT_FILTERS, sources: ["rewards"] });
    expect(onlyRewards[0].sources.map((s) => s.kind)).toEqual(["reward"]);
    expect(applyFilters([quest({})], { ...DEFAULT_FILTERS, sources: ["gathering"] })).toEqual([]);
  });
  it("lecture du JSON enregistré", () => {
    expect(parseFilters(null)).toEqual({ value: DEFAULT_FILTERS, error: false });
    expect(parseFilters(JSON.stringify({ ...DEFAULT_FILTERS, hubs: ["guild"] })).value.hubs).toEqual(["guild"]);
    expect(parseFilters("pas du json")).toEqual({ value: DEFAULT_FILTERS, error: true });
    const bad = parseFilters(JSON.stringify({ hubs: ["lune"], starsMin: 5, starsMax: 2, inconnue: 1 }));
    expect(bad.error).toBe(true);
    expect(bad.value.hubs).toEqual(DEFAULT_FILTERS.hubs);
    expect([bad.value.starsMin, bad.value.starsMax]).toEqual([1, 10]);
  });
});

describe("sourceLabel", () => {
  it("libellés des puces de source dans les deux langues", () => {
    expect(sourceLabel("monsters", fr)).toBe("Monstres");
    expect(sourceLabel("rewards", fr)).toBe("Récompenses");
    expect(sourceLabel("gathering", fr)).toBe("Récolte");
    expect(sourceLabel("monsters", en)).toBe("Monsters");
    expect(sourceLabel("gathering", en)).toBe("Gathering");
  });
});
