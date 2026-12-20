import { describe, expect, it } from "vitest";
import { GAME_SETTING_KEYS } from "../../src/data/userDb";
import { DEFAULT_ARMOR_FILTERS, filterCollection, parseArmorFilters, type ArmorFilters } from "../../src/domain/collectionFilters";
import type { ArmorPiece, ArmorSet } from "../../src/domain/forgeTypes";

const piece = (id: string, nameFr: string, slot: string, o: Partial<ArmorPiece> = {}): ArmorPiece =>
  ({ id, nameFr, slot, hunterType: "Both", gender: "Both", rarity: 2, jpOnly: false, setId: "S", creationCost: null, ...o });
const sets: ArmorSet[] = [
  { id: "low", nameFr: "Épée", rank: "LR", hunterType: "Both", rarity: 2, pieces: [piece("l1", "Casque Alpha", "Head"), piece("l2", "Cotte Bêta", "Body")] },
  { id: "g", nameFr: "Rathalos Z", rank: "G", hunterType: "Both", rarity: 9, pieces: [
    piece("g1", "Heaume Rathalos", "Head", { rarity: 9 }), piece("g2", "Gants Rathalos", "Arms", { rarity: 10, hunterType: "Blade" }), piece("jp", "Jambes Rathalos", "Legs", { rarity: 9, jpOnly: true }),
  ] },
];
const orphans = [piece("o1", "Boucle", "Head", { rarity: null, setId: null })];
const skills = new Map([["l1", [{ treeId: "t1", name: "Expert", points: 2 }]], ["g1", [{ treeId: "t1", name: "Expert", points: -1 }]]]);
const progress = new Map<string, "forged" | "goal">([["l1", "forged"], ["l2", "goal"]]);
const run = (o: Partial<ArmorFilters> = {}, hunter: "Both" | "Gunner" = "Both", showHidden = false) => {
  const r = filterCollection(sets, orphans, { ...DEFAULT_ARMOR_FILTERS, ...o }, { profile: { hunter, gender: "Male" }, showHidden, progress, skills });
  const ids = [...r.sets.flatMap((s) => s.pieces), ...r.orphans].map((p) => p.id);
  expect(r.count).toBe(ids.length);
  return ids;
};

describe("filtres des armures de la collection", () => {
  it("sans filtre : toutes les pièces du profil, contenu masqué exclu", () => {
    expect(run()).toEqual(["l1", "l2", "g1", "g2", "o1"]);
    expect(run({}, "Gunner")).toEqual(["l1", "l2", "g1", "o1"]);
    expect(run({}, "Both", true)).toContain("jp");
  });
  it("texte : nom de pièce, ou nom de set (toutes ses pièces), sans accents ni casse", () => {
    expect(run({ text: "beta" })).toEqual(["l2"]);
    expect(run({ text: " EPEE " })).toEqual(["l1", "l2"]);
    expect(run({ text: "epee", parts: ["Head"] })).toEqual(["l1"]);
    expect(run({ text: "introuvable" })).toEqual([]);
  });
  it("rang : une pièce sans set n'a pas de rang", () => {
    expect(run({ ranks: ["G"] })).toEqual(["g1", "g2"]);
    expect(run({ ranks: ["LR", "G"] })).toEqual(["l1", "l2", "g1", "g2"]);
  });
  it("partie et rareté : une rareté inconnue n'est écartée que si la plage est réduite", () => {
    expect(run({ parts: ["Head"] })).toEqual(["l1", "g1", "o1"]);
    expect(run({ rarityMin: 10 })).toEqual(["g2"]);
    expect(run({ rarityMax: 9 })).toEqual(["l1", "l2", "g1"]);
  });
  it("talent : points positifs seulement", () => {
    expect(run({ skillTree: "t1" })).toEqual(["l1"]);
  });
  it("état : « pas encore forgées » comprend les objectifs", () => {
    expect(run({ mine: "forged" })).toEqual(["l1"]);
    expect(run({ mine: "goal" })).toEqual(["l2"]);
    expect(run({ mine: "todo" })).toEqual(["l2", "g1", "g2", "o1"]);
  });
  it("les sets sans pièce retenue disparaissent et les données d'origine ne changent pas", () => {
    const r = filterCollection(sets, orphans, { ...DEFAULT_ARMOR_FILTERS, parts: ["Arms"] }, { profile: { hunter: "Both", gender: "Male" }, showHidden: false, progress, skills });
    expect(r.sets.map((s) => s.id)).toEqual(["g"]);
    expect(sets[1].pieces).toHaveLength(3);
  });
  it("lecture tolérante du réglage", () => {
    expect(GAME_SETTING_KEYS.armorFilters).toBe("collection.armorFilters");
    expect(parseArmorFilters(null)).toEqual({ value: DEFAULT_ARMOR_FILTERS, error: false });
    expect(parseArmorFilters("{oups")).toEqual({ value: DEFAULT_ARMOR_FILTERS, error: true });
    const f: ArmorFilters = { text: "a", ranks: ["HR"], parts: ["Legs"], rarityMin: 2, rarityMax: 5, skillTree: "t1", mine: "todo" };
    expect(parseArmorFilters(JSON.stringify(f))).toEqual({ value: f, error: false });
    expect(parseArmorFilters(JSON.stringify({ ranks: ["X", "G"], parts: 3, rarityMin: 99, mine: "x" })).value).toEqual({ ...DEFAULT_ARMOR_FILTERS, ranks: ["G"] });
  });
});
