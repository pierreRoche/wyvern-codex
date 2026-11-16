// app/tests/unit/buildSearch.test.ts
import { describe, expect, it } from "vitest";
import {
  emptyJewels,
  type ArmorSlotId, type BuildArmor, type BuildData, type BuildDecoration, type BuildWeapon, type GearSlot,
  type SkillPoints, type SkillTree, type Talisman,
} from "../../src/domain/build";
import {
  compareResults, dominates, filteredPool, fitsSizes, packJewels, prepare, SEARCH_ORDER, slotCandidates, solveJewels,
  type Candidate, type SearchInput, type SearchRequest, type SearchResult,
} from "../../src/domain/buildSearch";
import type { ProgressMap } from "../../src/domain/forgeTypes";

// --- Petite base inventée -------------------------------------------------------------------------------------------
const TREES: SkillTree[] = [
  { id: "t:torso", nameFr: "Torse +", thresholds: [{ skillId: "s:torso", points: 1, nameFr: "Torse +" }] },
  { id: "t:atk", nameFr: "Attaque", thresholds: [
    { skillId: "s:atk-1", points: -10, nameFr: "Attaque -1" }, { skillId: "s:atk1", points: 10, nameFr: "Attaque +1" },
    { skillId: "s:atk2", points: 15, nameFr: "Attaque +2" }, { skillId: "s:atk3", points: 20, nameFr: "Attaque +3" },
  ] },
  { id: "t:def", nameFr: "Défense", thresholds: [
    { skillId: "s:def-1", points: -10, nameFr: "Défense -1" }, { skillId: "s:def1", points: 10, nameFr: "Défense +1" },
  ] },
  { id: "t:exp", nameFr: "Expert", thresholds: [
    { skillId: "s:exp-1", points: -10, nameFr: "Œil critique -1" }, { skillId: "s:exp1", points: 10, nameFr: "Œil critique +1" },
  ] },
];
const sp = (treeId: string, points: number): SkillPoints => ({ treeId, points });
const res = (fire = 0) => ({ fire, water: 0, thunder: 0, ice: 0, dragon: 0 });
const piece = (id: string, slot: ArmorSlotId, maxDefense: number, slots: number, skills: SkillPoints[], o: Partial<BuildArmor> = {}): BuildArmor => ({
  id, nameFr: id, slot, rank: "G", defense: maxDefense / 2, maxDefense, res: res(), gender: "Both", hunterType: "Blade",
  slots, jpOnly: false, skills, ...o,
});
const TU = [sp("t:torso", 1)];
const ARMOR: BuildArmor[] = [
  piece("b1", "Body", 50, 1, [sp("t:atk", 5), sp("t:def", -3)]),
  piece("b2", "Body", 45, 2, [sp("t:atk", 3), sp("t:exp", 3)]),
  piece("b3", "Body", 60, 3, []),
  piece("b4", "Body", 40, 0, [sp("t:atk", 2)]),
  piece("h1", "Head", 50, 1, [sp("t:atk", 4)]),
  piece("h2", "Head", 48, 0, [sp("t:exp", 4)]),
  piece("h3", "Head", 55, 2, []),
  piece("h4", "Head", 52, 2, []),
  piece("h5", "Head", 70, 0, [sp("t:atk", 10)], { jpOnly: true }),
  piece("r1", "Arms", 50, 1, [sp("t:atk", 3)], { res: res(3) }),
  piece("r2", "Arms", 46, 1, TU),
  piece("r3", "Arms", 58, 0, [], { res: res(-2) }),
  piece("r4", "Arms", 40, 0, [], { res: res(4) }),
  piece("w1", "Waist", 50, 2, [sp("t:atk", 2), sp("t:def", -2)]),
  piece("w2", "Waist", 44, 0, TU),
  piece("w3", "Waist", 57, 1, []),
  piece("l1", "Legs", 50, 0, [sp("t:atk", 3)], { res: res(2) }),
  piece("l2", "Legs", 49, 1, [sp("t:exp", 2)]),
  piece("l3", "Legs", 53, 3, []),
  piece("l4", "Legs", 80, 0, [sp("t:atk", 9)], { hunterType: "Gunner" }),
];
const deco = (id: string, slots: number, skills: SkillPoints[], jpOnly = false): [string, BuildDecoration] =>
  [id, { id, nameFr: id, slots, jpOnly, skills }];
const DATA: BuildData = {
  armor: new Map(ARMOR.map((a) => [a.id, a])),
  weapons: new Map<string, BuildWeapon>([["wp1", { id: "wp1", nameFr: "Épée", type: "great_sword", rank: "G", slots: 1, jpOnly: false }]]),
  decorations: new Map([
    deco("a1", 1, [sp("t:atk", 1), sp("t:def", -1)]),
    deco("a2", 2, [sp("t:atk", 3), sp("t:def", -1)]),
    deco("a3", 3, [sp("t:atk", 5), sp("t:def", -1)]),
    deco("d1", 1, [sp("t:def", 1), sp("t:atk", -1)]),
    deco("e1", 1, [sp("t:exp", 1)]),
    deco("dj", 1, [sp("t:atk", 2)], true),
  ]),
  trees: new Map(TREES.map((t) => [t.id, t])),
  torsoUpTreeId: "t:torso",
};
const TAL: Talisman = { id: "tal", name: "", skill1: sp("t:atk", 3), skill2: null, slots: 1 };

const REQ: SearchRequest = {
  hunter: "Blade", gender: "Male", rank: "G", forgedOnly: false, weaponId: "wp1", talismanId: null,
  wanted: ["s:atk3"], minRes: {}, noNegative: false, forbidden: [], sort: "defense", sortElement: "fire",
};
const input = (r: Partial<SearchRequest> = {}, o: { progress?: ProgressMap; talismans?: Talisman[] } = {}): SearchInput => ({
  data: DATA, talismans: o.talismans ?? [TAL], progress: o.progress ?? new Map(), showHidden: false, request: { ...REQ, ...r },
});
const ids = (list: readonly Candidate[]) => list.map((c) => c.armor.id);
const cands = (inp: SearchInput) => Object.fromEntries(SEARCH_ORDER.map((s) => [s, ids(slotCandidates(inp, prepare(DATA, inp.request), s))]));

// --- Tests ----------------------------------------------------------------------------------------------------------
describe("préparation", () => {
  it("arbres surveillés, besoins, remplissage maximal d'un élément", () => {
    const p = prepare(DATA, REQ);
    expect(p.trees).toEqual(["t:atk"]);
    expect(p.need).toEqual([20]);
    expect(p.decos.map((d) => d.deco.id)).toEqual(["a1", "a2", "a3"]); // dj est jp_only, d1 n'a que des points négatifs d'Attaque
    expect(p.fill[0]).toEqual([0, 1, 3, 5]);
    const n = prepare(DATA, { ...REQ, noNegative: true });
    expect(n.trees).toEqual(["t:atk", "t:def", "t:exp"]);
    expect(n.need).toEqual([20, -9, -9]);
    const f = prepare(DATA, { ...REQ, forbidden: ["s:def-1"] });
    expect(f.trees).toEqual(["t:atk", "t:def"]);
    expect(f.need).toEqual([20, -9]);
  });
});

describe("candidats", () => {
  it("points voulus, Torse +, meilleure défense par nombre d'emplacements, dominance ; filtres de l'assembleur", () => {
    // b4 dominée par b1 ; h2 (0 emplacement) dominée par h3 ; h4 moins bonne que h3 (2 emplacements) ; h5 jp_only ; l2 dominée par l3 ; l4 Artilleur.
    expect(cands(input())).toEqual({
      Body: ["b1", "b2", "b3"], Head: ["h1", "h3"], Arms: ["r1", "r2", "r3"], Waist: ["w1", "w2", "w3"], Legs: ["l1", "l3"],
    });
  });

  const pool = (r: Partial<SearchRequest>, slot: ArmorSlotId) => {
    const inp = input(r);
    return Object.fromEntries(filteredPool(inp, prepare(DATA, inp.request), slot).map((c) => [c.armor.id, c]));
  };

  it("dominance : points voulus, pas de point négatif de plus dans un talent surveillé", () => {
    const plain = pool({}, "Body");
    expect(dominates(plain.b1, plain.b4, 1, [], false)).toBe(true);
    expect(dominates(plain.b1, plain.b2, 1, [], false)).toBe(false); // 1 emplacement < 2
    // « Aucun talent négatif » : b1 (Défense -3) ne domine plus b4 (Défense 0) ; b2 (Attaque 3, sans négatif) la domine toujours.
    const watched = pool({ noNegative: true }, "Body");
    expect(dominates(watched.b1, watched.b4, 1, [], false)).toBe(false);
    expect(dominates(watched.b2, watched.b4, 1, [], false)).toBe(true);
  });

  it("dominance : même nature, défense, résistances contraintes, forgée", () => {
    const arms = pool({}, "Arms");
    expect(dominates(arms.r1, arms.r2, 1, [], false)).toBe(false); // Torse + contre pièce ordinaire : jamais
    expect(dominates(arms.r1, arms.r3, 1, [], false)).toBe(false); // défense 50 < 58
    const strong = { ...arms.r1, def: 60 };
    expect(dominates(strong, arms.r3, 1, [], false)).toBe(true);
    expect(dominates(strong, arms.r4, 1, [], false)).toBe(true);
    expect(dominates(strong, arms.r4, 1, [0], false)).toBe(false); // Feu : 3 < 4
    expect(dominates(strong, { ...arms.r3, forged: 1 }, 1, [], true)).toBe(false);
  });

  it("résistance minimale : la meilleure pièce pour l'élément est gardée parmi les autres", () => {
    expect(cands(input()).Arms).toEqual(["r1", "r2", "r3"]);
    expect(cands(input({ minRes: { fire: 4 } })).Arms).toEqual(["r1", "r2", "r3", "r4"]);
  });
});

describe("joyaux", () => {
  const p = prepare(DATA, REQ);
  const n = prepare(DATA, { ...REQ, noNegative: true });

  it("tailles : un joyau de taille N occupe N emplacements d'un même élément", () => {
    expect(fitsSizes([0, 2, 0, 0], [0, 0, 1, 0])).toBe(true);
    expect(fitsSizes([0, 0, 1, 1], [0, 0, 0, 1])).toBe(false);
    expect(fitsSizes([0, 1, 1, 0], [0, 0, 1, 1])).toBe(true);
    expect(fitsSizes([0, 0, 2, 0], [0, 0, 1, 1])).toBe(true);
    expect(fitsSizes([0, 0, 2, 0], [0, 1, 0, 1])).toBe(false);
  });

  it("le moins de joyaux : tailles 1, 2 et 3", () => {
    expect(solveJewels(p, [5], { normal: [{ slot: "weapon", cap: 3 }], body: null })).toEqual({ count: 1, normal: ["a3"], body: [] });
    expect(solveJewels(p, [5], { normal: [{ slot: "Head", cap: 1 }, { slot: "Arms", cap: 2 }, { slot: "Legs", cap: 2 }], body: null }))
      .toEqual({ count: 2, normal: ["a2", "a2"], body: [] });
    expect(solveJewels(p, [3], { normal: [{ slot: "Head", cap: 1 }, { slot: "Arms", cap: 1 }, { slot: "Legs", cap: 1 }], body: null }))
      .toEqual({ count: 3, normal: ["a1", "a1", "a1"], body: [] });
    expect(solveJewels(p, [4], { normal: [{ slot: "Head", cap: 1 }, { slot: "Arms", cap: 1 }, { slot: "Legs", cap: 1 }], body: null })).toBeNull();
    expect(solveJewels(p, [0], { normal: [], body: null })).toEqual({ count: 0, normal: [], body: [] });
  });

  it("Torse + : un joyau du torse compte une fois de plus par pièce Torse +", () => {
    expect(solveJewels(p, [9], { normal: [{ slot: "Head", cap: 2 }], body: { cap: 2, mult: 3 } })).toEqual({ count: 1, normal: [], body: ["a2"] });
  });

  it("annulation d'un talent négatif par joyau", () => {
    // Attaque manque 2, Défense pile au besoin (-9) : Joyau Attaque 2 (Défense -1) plus Joyau Défense 1 (Attaque -1).
    expect(solveJewels(n, [2, 0, -5], { normal: [{ slot: "weapon", cap: 3 }], body: null })).toEqual({ count: 2, normal: ["a2", "d1"], body: [] });
    // Sans talent négatif surveillé, un seul joyau suffit (à nombre égal, le plus gros est essayé d'abord).
    expect(solveJewels(p, [2], { normal: [{ slot: "weapon", cap: 3 }], body: null })).toEqual({ count: 1, normal: ["a3"], body: [] });
  });

  it("répartition dans les éléments : les gros joyaux d'abord, chacun dans l'élément le plus juste", () => {
    const bins = { normal: [{ slot: "Head" as GearSlot, cap: 1 }, { slot: "weapon" as GearSlot, cap: 3 }], body: null };
    expect(packJewels({ count: 3, normal: ["a1", "a2", "a1"], body: [] }, bins, "Body", DATA))
      .toEqual({ ...emptyJewels(), Head: ["a1"], weapon: ["a2", "a1"] });
  });
});

describe("classement", () => {
  const fake = (key: string, max: number | null, jewelCount: number, forgedCount: number, fire: number | null): SearchResult => ({
    key, armor: { Head: "", Body: "", Arms: "", Waist: "", Legs: "" }, jewels: emptyJewels(), jewelCount, forgedCount,
    result: { trees: [], active: [], warnings: [], defense: { base: null, max }, res: { fire, water: 0, thunder: 0, ice: 0, dragon: 0 } },
  });
  const a = fake("a", 500, 3, 1, 2);
  const b = fake("b", 520, 5, 0, -1);
  const c = fake("c", 500, 2, 2, null);
  const d = fake("d", 500, 2, 2, 4);
  const order = (sort: SearchRequest["sort"]) => [a, b, c, d].sort((x, y) => compareResults(x, y, sort, "fire")).map((r) => r.key).join("");

  it("tris et égalités : défense max, puis moins de joyaux, puis identifiants", () => {
    expect(order("defense")).toBe("bcda");
    expect(order("jewels")).toBe("cdab");
    expect(order("resistance")).toBe("dabc");
    expect(order("forged")).toBe("cdab");
    expect(compareResults(fake("x", null, 0, 0, 0), fake("y", 1, 9, 0, 0), "defense", "fire")).toBeGreaterThan(0);
  });
});
