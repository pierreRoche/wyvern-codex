import { describe, expect, it } from "vitest";
import { GAME_SETTING_KEYS } from "../../src/data/userDb";
import { emptyJewels, newBuild, type BuildData, type SkillTree, type Talisman } from "../../src/domain/build";
import type { SearchResult } from "../../src/domain/buildSearch";
import { fr } from "../../src/i18n/fr";
import {
  addWanted, DEFAULT_SEARCH, forbiddenOptions, mergeNotices, minResInput, nextSearchName, parseSearchRequest, resultToBuild, sanitizeSearchRequest, setMinRes,
  sortChanged, wantedChoices, withFilters,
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
  it("une demande enregistrée sans les filtres de fabrication les reçoit à vrai", () => {
    const raw = JSON.stringify({ ...DEFAULT_SEARCH, craftableOnly: undefined, noEvent: undefined });
    const { value, error } = parseSearchRequest(raw);
    expect(error).toBe(false);
    expect([value.craftableOnly, value.noEvent]).toEqual([true, true]);
  });
  it("les filtres de fabrication enregistrés sont relus", () => {
    const { value } = parseSearchRequest(JSON.stringify({ ...DEFAULT_SEARCH, craftableOnly: false, noEvent: true }));
    expect([value.craftableOnly, value.noEvent]).toEqual([false, true]);
  });
  it("un filtre de fabrication d'un mauvais type est une erreur", () => {
    expect(parseSearchRequest(JSON.stringify({ ...DEFAULT_SEARCH, noEvent: "oui" })).error).toBe(true);
  });
  it("« seulement ce que je peux fabriquer » d'un mauvais type est une erreur", () => {
    expect(parseSearchRequest(JSON.stringify({ ...DEFAULT_SEARCH, craftableOnly: 1 })).error).toBe(true);
  });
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
    expect(sanitizeSearchRequest(req, DATA, [TAL], fr)).toEqual({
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
    expect(sanitizeSearchRequest(ok, DATA, [TAL], fr)).toEqual({ request: ok, warnings: [] });
  });
});

describe("formulaire", () => {
  it("options : paliers positifs voulus, paliers négatifs interdits, sans Torse +", () => {
    expect(wantedOptions(DATA, "fr").map((o) => o.label)).toEqual(["Attaque +1 (Attaque 10)", "Attaque +3 (Attaque 20)", "Œil critique +1 (Expert 10)"]);
    expect(forbiddenOptions(DATA, "fr").map((o) => o.label)).toEqual(["Attaque -1 (Attaque -10)"]);
  });

  it("talents voulus : un palier par arbre, 6 au plus ; résistance minimale", () => {
    const [atk1, atk3, exp1] = wantedOptions(DATA, "fr");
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
    expect(nextSearchName([newBuild("Recherche 1", "Blade", "Male", "a"), newBuild("Build 1", "Blade", "Male", "b")], fr)).toBe("Recherche 2");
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
    expect(sanitizeSearchRequest(req, DATA, [TAL], fr)).toEqual({
      request: { ...req, wanted: ["s:exp1", "s:atk3"], forbidden: ["s:atk-1"] },
      warnings: ["Plusieurs paliers voulus pour Attaque : seul Attaque +3 est gardé."],
    });
  });

  it("nettoyage : doublons seuls retirés sans avertissement, mais demande nouvelle (à enregistrer) ; demande propre inchangée", () => {
    const req = { ...DEFAULT_SEARCH, wanted: ["s:atk3", "s:atk3"], forbidden: ["s:atk-1", "s:atk-1"] };
    const r = sanitizeSearchRequest(req, DATA, [TAL], fr);
    expect(r).toEqual({ request: { ...req, wanted: ["s:atk3"], forbidden: ["s:atk-1"] }, warnings: [] });
    expect(r.request).not.toBe(req);
    const clean = { ...DEFAULT_SEARCH, wanted: ["s:atk3"], forbidden: ["s:atk-1"] };
    expect(sanitizeSearchRequest(clean, DATA, [TAL], fr).request).toBe(clean);
  });

  it("résistance minimale : -0 vaut 0", () => {
    expect(Object.is(setMinRes(DEFAULT_SEARCH, "fire", "-0").minRes.fire, 0)).toBe(true);
    expect(Object.is(setMinRes(DEFAULT_SEARCH, "fire", "+0").minRes.fire, 0)).toBe(true);
  });
});

describe("formulaire : saisie et filtres", () => {
  it("résistance minimale : une saisie partielle (« - », « + ») ne change pas la demande", () => {
    expect(minResInput(DEFAULT_SEARCH, "fire", "-")).toBeNull();
    expect(minResInput(DEFAULT_SEARCH, "fire", "+")).toBeNull();
    expect(minResInput(DEFAULT_SEARCH, "fire", "1a")).toBeNull();
    expect(minResInput(DEFAULT_SEARCH, "fire", "-4")!.minRes).toEqual({ fire: -4 });
    expect(minResInput({ ...DEFAULT_SEARCH, minRes: { fire: 4 } }, "fire", " ")!.minRes).toEqual({});
  });

  it("profil, sexe, rang, pièces forgées : une arme qui ne passe plus les filtres est retirée", () => {
    const req = { ...DEFAULT_SEARCH, weaponId: "wp1" };
    const f = (change: Parameters<typeof withFilters>[1], progress = new Map()) => withFilters(req, change, DATA, progress, false);
    expect(f({ rank: "G" }).weaponId).toBe("wp1");
    expect(f({ gender: "Female" }).weaponId).toBe("wp1");
    expect(f({ rank: "HR" })).toEqual({ ...req, rank: "HR", weaponId: null });
    expect(f({ forgedOnly: true })).toEqual({ ...req, forgedOnly: true, weaponId: null });
    expect(f({ forgedOnly: true }, new Map([["wp1", "forged"]])).weaponId).toBe("wp1");
    expect(f({ hunter: "Gunner" }).weaponId).toBeNull();
    expect(withFilters(DEFAULT_SEARCH, { rank: "HR" }, DATA, new Map(), false)).toEqual({ ...DEFAULT_SEARCH, rank: "HR" });
  });

  it("indication « relancer » : tri différent, ou élément différent pour le tri par résistance", () => {
    const res = { ...DEFAULT_SEARCH, sort: "resistance" as const, sortElement: "fire" as const };
    expect(sortChanged(DEFAULT_SEARCH, DEFAULT_SEARCH)).toBe(false);
    expect(sortChanged(DEFAULT_SEARCH, res)).toBe(true);
    expect(sortChanged(res, { ...res, sortElement: "ice" })).toBe(true);
    expect(sortChanged(DEFAULT_SEARCH, { ...DEFAULT_SEARCH, sortElement: "ice" })).toBe(false);
  });

  it("avertissements : pas de doublon", () => {
    expect(mergeNotices(["a"], ["a", "b", "b"])).toEqual(["a", "b"]);
  });

  it("6 talents voulus : un autre palier d'un arbre déjà voulu reste proposé (il remplace l'ancien)", () => {
    const opts = wantedOptions(DATA, "fr");
    expect(wantedChoices(opts, DEFAULT_SEARCH).map((o) => o.skillId)).toEqual(opts.map((o) => o.skillId));
    const full = { ...DEFAULT_SEARCH, wanted: ["s:atk1", "x2", "x3", "x4", "x5", "x6"] };
    expect(wantedChoices(opts, full).map((o) => o.skillId)).toEqual(["s:atk3"]);
    expect(addWanted(full, opts.find((o) => o.skillId === "s:atk3")!, DATA).wanted).toEqual(["x2", "x3", "x4", "x5", "x6", "s:atk3"]);
  });
});
