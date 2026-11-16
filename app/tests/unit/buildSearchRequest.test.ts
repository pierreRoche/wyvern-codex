import { describe, expect, it } from "vitest";
import { GAME_SETTING_KEYS } from "../../src/data/userDb";
import { emptyJewels, newBuild, type BuildData, type SkillTree, type Talisman } from "../../src/domain/build";
import type { SearchResult } from "../../src/domain/buildSearch";
import {
  addWanted, DEFAULT_SEARCH, forbiddenOptions, nextSearchName, parseSearchRequest, resultToBuild, sanitizeSearchRequest, setMinRes,
  wantedOptions,
} from "../../src/domain/buildSearchRequest";

const TREES: SkillTree[] = [
  { id: "t:torso", nameFr: "Torse +", thresholds: [{ skillId: "s:torso", points: 1, nameFr: "Torse +" }] },
  { id: "t:atk", nameFr: "Attaque", thresholds: [
    { skillId: "s:atk-1", points: -10, nameFr: "Attaque -1" }, { skillId: "s:atk1", points: 10, nameFr: "Attaque +1" },
    { skillId: "s:atk3", points: 20, nameFr: "Attaque +3" },
  ] },
  { id: "t:exp", nameFr: "Expert", thresholds: [{ skillId: "s:exp1", points: 10, nameFr: "Œil critique +1" }] },
];
const DATA: BuildData = {
  armor: new Map(), decorations: new Map(), trees: new Map(TREES.map((t) => [t.id, t])), torsoUpTreeId: "t:torso",
  weapons: new Map([["wp1", { id: "wp1", nameFr: "Épée", type: "great_sword", rank: "G", slots: 1, jpOnly: false }]]),
};
const TAL: Talisman = { id: "tal", name: "", skill1: { treeId: "t:atk", points: 3 }, skill2: null, slots: 1 };

describe("demande de recherche enregistrée", () => {
  it("clé de réglage", () => {
    expect(GAME_SETTING_KEYS.search).toBe("build.search");
  });

  it("lecture : absente, valide, illisible", () => {
    expect(parseSearchRequest(null)).toEqual({ value: DEFAULT_SEARCH, error: false });
    const req = {
      ...DEFAULT_SEARCH, rank: "G", weaponId: "wp1", wanted: ["s:atk3"], minRes: { fire: 5, ice: -3 }, noNegative: true,
      sort: "resistance", sortElement: "ice",
    };
    expect(parseSearchRequest(JSON.stringify(req))).toEqual({ value: req, error: false });
    for (const raw of [
      "{", "[]", JSON.stringify({ ...req, hunter: "X" }), JSON.stringify({ ...req, rank: "MR" }), JSON.stringify({ ...req, wanted: [1] }),
      JSON.stringify({ ...req, wanted: ["a", "b", "c", "d", "e", "f", "g"] }), JSON.stringify({ ...req, minRes: { fire: 1.5 } }),
      JSON.stringify({ ...req, minRes: { earth: 1 } }), JSON.stringify({ ...req, sort: "name" }), JSON.stringify({ ...req, noNegative: "oui" }),
      JSON.stringify({ ...req, forbidden: undefined }),
    ]) expect(parseSearchRequest(raw)).toEqual({ value: DEFAULT_SEARCH, error: true });
  });

  it("nettoyage : talent, talent négatif, arme ou talisman disparus retirés, avec avertissement", () => {
    const req = { ...DEFAULT_SEARCH, weaponId: "wpX", talismanId: "talX", wanted: ["s:atk3", "s:gone", "s:torso"], forbidden: ["s:atk-1", "s:atk1"] };
    expect(sanitizeSearchRequest(req, DATA, [TAL])).toEqual({
      request: { ...req, weaponId: null, talismanId: null, wanted: ["s:atk3"], forbidden: ["s:atk-1"] },
      warnings: [
        "Talent voulu disparu de la base (s:gone) : retiré de la demande.",
        "Talent voulu disparu de la base (s:torso) : retiré de la demande.",
        "Talent négatif disparu de la base (s:atk1) : retiré de la demande.",
        "Arme disparue de la base (wpX) : retirée de la demande.",
        "Talisman supprimé : retiré de la demande.",
      ],
    });
    const ok = { ...DEFAULT_SEARCH, weaponId: "wp1", talismanId: "tal", wanted: ["s:atk3"] };
    expect(sanitizeSearchRequest(ok, DATA, [TAL])).toEqual({ request: ok, warnings: [] });
  });
});

describe("formulaire", () => {
  it("options : paliers positifs voulus, paliers négatifs interdits, sans Torse +", () => {
    expect(wantedOptions(DATA).map((o) => o.label)).toEqual(["Attaque +1 (Attaque 10)", "Attaque +3 (Attaque 20)", "Œil critique +1 (Expert 10)"]);
    expect(forbiddenOptions(DATA).map((o) => o.label)).toEqual(["Attaque -1 (Attaque -10)"]);
  });

  it("talents voulus : un palier par arbre, 6 au plus ; résistance minimale", () => {
    const [atk1, atk3, exp1] = wantedOptions(DATA);
    let req = addWanted(DEFAULT_SEARCH, atk1, DATA);
    req = addWanted(req, exp1, DATA);
    req = addWanted(req, atk3, DATA);
    expect(req.wanted).toEqual(["s:exp1", "s:atk3"]);
    const full = { ...DEFAULT_SEARCH, wanted: ["a", "b", "c", "d", "e", "f"] };
    expect(addWanted(full, atk1, DATA)).toBe(full);
    expect(setMinRes(DEFAULT_SEARCH, "fire", " 8 ").minRes).toEqual({ fire: 8 });
    expect(setMinRes(DEFAULT_SEARCH, "fire", "-4").minRes).toEqual({ fire: -4 });
    expect(setMinRes({ ...DEFAULT_SEARCH, minRes: { fire: 8 } }, "fire", "").minRes).toEqual({});
    expect(setMinRes(DEFAULT_SEARCH, "fire", "abc").minRes).toEqual({});
  });
});

describe("ouvrir dans l'assembleur", () => {
  it("nom « Recherche N » et build complet", () => {
    expect(nextSearchName([newBuild("Recherche 1", "Blade", "Male", "a"), newBuild("Build 1", "Blade", "Male", "b")])).toBe("Recherche 2");
    const r: SearchResult = {
      key: "h|b|a|w|l", armor: { Head: "h", Body: "b", Arms: "a", Waist: "w", Legs: "l" },
      jewels: { ...emptyJewels(), weapon: ["d1"], Body: ["d2"] }, jewelCount: 2, forgedCount: 0,
      result: { trees: [], active: [], warnings: [], defense: { base: 1, max: 2 }, res: { fire: 0, water: 0, thunder: 0, ice: 0, dragon: 0 } },
    };
    const req = { ...DEFAULT_SEARCH, hunter: "Gunner" as const, gender: "Female" as const, weaponId: "wp1", talismanId: "tal" };
    expect(resultToBuild(r, req, "Recherche 2", "id")).toEqual({
      ...newBuild("Recherche 2", "Gunner", "Female", "id"), weaponId: "wp1", talismanId: "tal", armor: r.armor, jewels: r.jewels,
    });
  });
});

describe("demande : cas limites", () => {
  it("lecture : une copie de la demande par défaut, jamais l'objet partagé", () => {
    for (const raw of [null, "{", "[]"]) {
      const { value } = parseSearchRequest(raw);
      expect(value).toEqual(DEFAULT_SEARCH);
      expect(value).not.toBe(DEFAULT_SEARCH);
      value.wanted.push("s:atk1");
      value.forbidden.push("s:atk-1");
      value.minRes.fire = 3;
    }
    expect(DEFAULT_SEARCH.wanted).toEqual([]);
    expect(DEFAULT_SEARCH.forbidden).toEqual([]);
    expect(DEFAULT_SEARCH.minRes).toEqual({});
  });

  it("nettoyage : doublons retirés, un seul palier voulu par arbre (le plus haut), avec avertissement", () => {
    const req = { ...DEFAULT_SEARCH, wanted: ["s:atk1", "s:exp1", "s:atk3", "s:exp1"], forbidden: ["s:atk-1", "s:atk-1"] };
    expect(sanitizeSearchRequest(req, DATA, [TAL])).toEqual({
      request: { ...req, wanted: ["s:exp1", "s:atk3"], forbidden: ["s:atk-1"] },
      warnings: ["Plusieurs paliers voulus pour Attaque : seul Attaque +3 est gardé."],
    });
  });

  it("résistance minimale : -0 vaut 0", () => {
    expect(Object.is(setMinRes(DEFAULT_SEARCH, "fire", "-0").minRes.fire, 0)).toBe(true);
    expect(Object.is(setMinRes(DEFAULT_SEARCH, "fire", "+0").minRes.fire, 0)).toBe(true);
  });
});
