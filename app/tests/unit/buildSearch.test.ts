// app/tests/unit/buildSearch.test.ts
import { describe, expect, it } from "vitest";
import {
  ARMOR_SLOTS, computeBuild, emptyJewels, isTorsoUp, newBuild, skillTotals,
  type ArmorSlotId, type Build, type BuildArmor, type BuildData, type BuildDecoration, type BuildWeapon, type GearSlot,
  type SkillPoints, type SkillTree, type Talisman,
} from "../../src/domain/build";
import {
  compareResults, diagnose, dominates, filteredPool, fitsSizes, packJewels, prepare, prepareSearch, satisfies, searchBuilds as searchBuildsIn, SEARCH_ORDER, slotCandidates, solveJewels,
  type Candidate, type SearchInput, type SearchOptions, type SearchRequest, type SearchResult,
} from "../../src/domain/buildSearch";
import type { ProgressMap } from "../../src/domain/forgeTypes";
import { en } from "../../src/i18n/en";
import { fr } from "../../src/i18n/fr";

const searchBuilds = (i: SearchInput, o?: SearchOptions) => searchBuildsIn(i, fr, o);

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
  hunter: "Blade", gender: "Male", rank: "G", forgedOnly: false, craftableOnly: false, noEvent: false, weaponId: "wp1", talismanId: null,
  wanted: ["s:atk3"], minRes: {}, noNegative: false, forbidden: [], sort: "defense", sortElement: "fire",
};
const input = (r: Partial<SearchRequest> = {}, o: { progress?: ProgressMap; talismans?: Talisman[] } = {}): SearchInput => ({
  data: DATA, talismans: o.talismans ?? [TAL], progress: o.progress ?? new Map(), showHidden: false, request: { ...REQ, ...r }, lang: "fr",
});
const ids = (list: readonly Candidate[]) => list.map((c) => c.armor.id);
// K = 1 : une pièce est retirée dès qu'une autre la domine et passe avant elle dans le classement.
const cands = (inp: SearchInput) => Object.fromEntries(SEARCH_ORDER.map((s) => [s, ids(slotCandidates(inp, prepare(DATA, inp.request), s, 1))]));

const summary = (r: SearchResult) => `${r.key} j${r.jewelCount} d${r.result.defense.max}`;

// --- Recherche exhaustive de référence ------------------------------------------------------------------------------
// Toutes les armures complètes des listes données ; pour chacune, toutes les répartitions de joyaux élément par élément
// (joyaux utiles seulement : points positifs dans un arbre surveillé) ; on garde le moins de joyaux, puis on vérifie avec computeBuild.
function fillings(cap: number, decos: BuildDecoration[], from = 0): string[][] {
  const out: string[][] = [[]];
  for (let i = from; i < decos.length; i++) {
    if (decos[i].slots > cap) continue;
    for (const rest of fillings(cap - decos[i].slots, decos, i)) out.push([decos[i].id, ...rest]);
  }
  return out;
}
const satisfiesRes = (r: ReturnType<typeof computeBuild>, req: SearchRequest) =>
  Object.entries(req.minRes).every(([e, min]) => { const v = r.res[e as keyof typeof r.res]; return v !== null && v >= min!; });
function bruteForce(inp: SearchInput, pools: Record<ArmorSlotId, BuildArmor[]>): SearchResult[] {
  const prep = prepare(inp.data, inp.request);
  const useful = [...inp.data.decorations.values()].filter((d) => !d.jpOnly && d.skills.some((s) => prep.index.has(s.treeId) && s.points > 0));
  const talisman = inp.talismans.find((t) => t.id === inp.request.talismanId) ?? null;
  const weaponSlots = inp.request.weaponId ? (inp.data.weapons.get(inp.request.weaponId)?.slots ?? 0) : 0;
  const out: SearchResult[] = [];
  // Meilleur remplissage déjà calculé pour les mêmes capacités d'éléments, le même nombre de copies du torse et les mêmes totaux.
  const memo = new Map<string, { jewels: Record<GearSlot, string[]>; count: number } | null>();
  const combo = (i: number, armor: Partial<Record<ArmorSlotId, string>>) => {
    if (i === ARMOR_SLOTS.length) {
      const base: Build = {
        ...newBuild("x", inp.request.hunter, inp.request.gender, "x"), weaponId: inp.request.weaponId, talismanId: talisman?.id ?? null,
        armor: armor as Record<ArmorSlotId, string>,
      };
      const elements: GearSlot[] = ["weapon", ...ARMOR_SLOTS, "talisman"];
      const push = (jewels: Record<GearSlot, string[]>, count: number) => {
        const b: Build = { ...base, jewels };
        expect(satisfies(computeBuild(b, inp.data, inp.talismans, fr, "fr"), prep, inp.request)).toBe(true);
        out.push({
          key: ARMOR_SLOTS.map((s) => armor[s]).join("|"), armor: b.armor as Record<ArmorSlotId, string>, jewels: b.jewels,
          jewelCount: count, forgedCount: ARMOR_SLOTS.filter((s) => inp.progress.get(armor[s]!) === "forged").length,
          result: computeBuild(b, inp.data, inp.talismans, fr, "fr"),
        });
      };
      const caps = elements.map((g) => (g === "weapon" ? weaponSlots : g === "talisman" ? (talisman?.slots ?? 0) : inp.data.armor.get(armor[g]!)!.slots));
      if (!satisfiesRes(computeBuild(base, inp.data, inp.talismans, fr, "fr"), inp.request)) return;
      // Totaux sans joyaux, puis chaque joyau compté une fois (une fois de plus par pièce Torse + s'il est dans le torse).
      const start = skillTotals(base, inp.data, inp.talismans);
      const copies = 1 + ARMOR_SLOTS.filter((s) => isTorsoUp(base, s, inp.data)).length;
      const totals = prep.trees.map((t) => start.get(t) ?? 0);
      const key = `${caps.join(",")}|${copies}|${totals.join(",")}`;
      const known = memo.get(key);
      if (known !== undefined) {
        if (known) push(known.jewels, known.count);
        return;
      }
      const choices = caps.map((c, k) => fillings(c, useful).map((f) => ({
        f, gain: prep.trees.map((t) => f.reduce((n, id) => n + (inp.data.decorations.get(id)!.skills.find((s) => s.treeId === t)?.points ?? 0), 0)
          * (elements[k] === "Body" ? copies : 1)),
      })));
      let best: Record<GearSlot, string[]> | null = null;
      let bestCount = Infinity;
      const pick = (k: number, jewels: Record<GearSlot, string[]>, count: number) => {
        if (count >= bestCount) return;
        if (k === elements.length) {
          if (totals.every((v, i) => v >= prep.need[i])) {
            best = jewels;
            bestCount = count;
          }
          return;
        }
        for (const { f, gain } of choices[k]) {
          gain.forEach((g, i) => (totals[i] += g));
          pick(k + 1, { ...jewels, [elements[k]]: f }, count + f.length);
          gain.forEach((g, i) => (totals[i] -= g));
        }
      };
      pick(0, emptyJewels(), 0);
      memo.set(key, best ? { jewels: best, count: bestCount } : null);
      if (best) push(best, bestCount);
      return;
    }
    for (const p of pools[ARMOR_SLOTS[i]]) combo(i + 1, { ...armor, [ARMOR_SLOTS[i]]: p.id });
  };
  combo(0, {});
  return out.sort((a, b) => compareResults(a, b, inp.request.sort, inp.request.sortElement)).slice(0, 50);
}
// Candidats du moteur (arbres surveillés réduits à ceux qui peuvent passer sous leur seuil) ; la référence garde, elle, tous les arbres.
const candidatePools = (inp: SearchInput) => {
  const prep = prepareSearch(inp);
  return Object.fromEntries(ARMOR_SLOTS.map((s) => [s, slotCandidates(inp, prep, s).map((c) => c.armor)])) as Record<ArmorSlotId, BuildArmor[]>;
};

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
  it("dominance (K = 1) ; filtres de l'assembleur", () => {
    // b4 dominée par b1 ; h2 (0 emplacement) et h4 dominées par h3 (défense plus haute) ; r4 dominée par r3 ; h5 jp_only ;
    // l2 dominée par l3 ; l4 Artilleur.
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
    expect(dominates(plain.b1, plain.b4, [], false)).toBe(true);
    expect(dominates(plain.b1, plain.b2, [], false)).toBe(false); // 1 emplacement < 2
    // « Aucun talent négatif » : b1 (Défense -3) ne domine plus b4 (Défense 0) ; b2 (Attaque 3, sans négatif) la domine toujours.
    const watched = pool({ noNegative: true }, "Body");
    expect(dominates(watched.b1, watched.b4, [], false)).toBe(false);
    expect(dominates(watched.b2, watched.b4, [], false)).toBe(true);
  });

  it("dominance : même nature, défense, résistances contraintes, forgée", () => {
    const arms = pool({}, "Arms");
    expect(dominates(arms.r1, arms.r2, [], false)).toBe(false); // Torse + contre pièce ordinaire : jamais
    expect(dominates(arms.r1, arms.r3, [], false)).toBe(false); // défense 50 < 58
    const strong = { ...arms.r1, def: 60 };
    expect(dominates(strong, arms.r3, [], false)).toBe(true);
    expect(dominates(strong, arms.r4, [], false)).toBe(true);
    expect(dominates(strong, arms.r4, [0], false)).toBe(false); // Feu : 3 < 4
    expect(dominates(strong, { ...arms.r3, forged: 1 }, [], true)).toBe(false);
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

describe("recherche", () => {
  it("mêmes résultats qu'une recherche exhaustive sur les candidats, avec élagage", () => {
    for (const r of [
      {}, { noNegative: true }, { sort: "jewels" as const }, { sort: "resistance" as const, sortElement: "fire" as const },
      { minRes: { fire: 3 } }, { wanted: ["s:atk2", "s:exp1"] }, { talismanId: "tal" }, { weaponId: null },
    ]) {
      const inp = input(r);
      const out = searchBuilds(inp);
      expect(out.status).toBe("complete");
      expect(out.rejected).toBe(0);
      expect(out.results.map(summary)).toEqual(bruteForce(inp, candidatePools(inp)).map(summary));
      const pools = candidatePools(inp);
      expect(out.stats.leaves).toBeLessThan(ARMOR_SLOTS.reduce((n, s) => n * pools[s].length, 1));
    }
  });

  it("la réduction des candidats garde le meilleur build (exhaustif sur toutes les pièces filtrées)", () => {
    const inp = input();
    const all = Object.fromEntries(ARMOR_SLOTS.map((s) => [s, ARMOR.filter((a) => a.slot === s && !a.jpOnly && a.hunterType !== "Gunner")])) as Record<ArmorSlotId, BuildArmor[]>;
    const full = bruteForce(inp, all);
    const out = searchBuilds(inp);
    expect(out.results.length).toBeGreaterThan(0);
    expect(summary(out.results[0])).toBe(summary(full[0]));
  });

  it("Torse + : une pièce Torse + recopie le torse, joyaux du torse compris", () => {
    const out = searchBuilds(input());
    const tu = out.results.find((r) => r.armor.Arms === "r2" && r.armor.Waist === "w2")!;
    expect(tu).toBeDefined();
    const b: Build = { ...newBuild("x", "Blade", "Male", "x"), weaponId: "wp1", armor: tu.armor, jewels: tu.jewels };
    const atk = skillTotals(b, DATA, [TAL]).get("t:atk")!;
    expect(atk).toBeGreaterThanOrEqual(20);
    expect(tu.result.trees.find((t) => t.treeId === "t:atk")!.total).toBe(atk);
  });

  it("résistances minimales et talents négatifs : chaque résultat vérifie la demande avec computeBuild", () => {
    for (const r of [{ minRes: { fire: 3 } }, { noNegative: true }, { forbidden: ["s:def-1"] }]) {
      const inp = input(r);
      const prep = prepare(DATA, inp.request);
      const out = searchBuilds(inp);
      expect(out.results.length).toBeGreaterThan(0);
      for (const x of out.results) {
        const b: Build = { ...newBuild("x", "Blade", "Male", "x"), weaponId: "wp1", armor: x.armor, jewels: x.jewels };
        expect(satisfies(computeBuild(b, DATA, [TAL], fr, "fr"), prep, inp.request)).toBe(true);
      }
    }
    // Contrôle : un build qui n'atteint pas le palier est refusé.
    const prep = prepare(DATA, REQ);
    const weak: Build = { ...newBuild("x", "Blade", "Male", "x"), armor: { Head: "h3", Body: "b3", Arms: "r3", Waist: "w3", Legs: "l3" } };
    expect(satisfies(computeBuild(weak, DATA, [], fr, "fr"), prep, REQ)).toBe(false);
  });

  it("limite : les N meilleurs, dans l'ordre", () => {
    const full = searchBuilds(input());
    const top = searchBuilds(input(), { limit: 3 });
    expect(top.results.map(summary)).toEqual(full.results.slice(0, 3).map(summary));
  });

  it("limite de 50 résultats", () => {
    // Base élargie : 8 pièces équivalentes par emplacement (ids différents, défenses différentes) → bien plus de 50 armures valides.
    const many = new Map(DATA.armor);
    for (const s of ARMOR_SLOTS) {
      for (let i = 0; i < 8; i++) many.set(`${s}-x${i}`, piece(`${s}-x${i}`, s, 40 + i, 0, [sp("t:atk", 5 + i)]));
    }
    const out = searchBuilds({ ...input(), data: { ...DATA, armor: many } });
    expect(out.results).toHaveLength(50);
  });

  it("progression, annulation, arrêt au bout du temps imparti : résultats partiels", () => {
    const seen: number[] = [];
    const done = searchBuilds(input(), { onProgress: (p) => seen.push(p.ratio), progressEveryMs: 0, checkEvery: 1 });
    expect(seen[seen.length - 1]).toBe(1);
    // Passages à seuil décroissant : la progression ne recule pas d'un passage à l'autre.
    expect(seen.every((r, i) => i === 0 || r >= seen[i - 1])).toBe(true);
    let calls = 0;
    const cancelled = searchBuilds(input(), { checkEvery: 1, shouldStop: () => ++calls > 20 });
    expect(cancelled.status).toBe("cancelled");
    expect(cancelled.results.length).toBeLessThanOrEqual(done.results.length);
    expect(cancelled.diagnosis).toBeNull();
    let clock = 0;
    const timeout = searchBuilds(input(), { checkEvery: 1, timeLimitMs: 60_000, now: () => (clock += 1000) });
    expect(timeout.status).toBe("timeout");
    expect(timeout.diagnosis).toBeNull();
  });
});

describe("pièces et joyaux écartés", () => {
  it("les pièces et joyaux écartés ne sont jamais proposés", () => {
    const base = searchBuilds(input({ talismanId: "tal" }));
    const armorId = base.results[0].armor.Head;
    const jewelId = Object.values(base.results[0].jewels).flat()[0];
    expect(base.results.some((r) => r.armor.Head === armorId)).toBe(true);
    const inp = input({ talismanId: "tal" });
    const out = searchBuilds({ ...inp, excluded: { armor: new Set([armorId]), decorations: new Set(jewelId ? [jewelId] : []) } });
    expect(out.results.length).toBeGreaterThan(0);
    for (const r of out.results) {
      expect(r.armor.Head).not.toBe(armorId);
      if (jewelId) expect(Object.values(r.jewels).flat()).not.toContain(jewelId);
    }
  });
  it("prepare ignore les joyaux écartés, y compris pour le contrôle du diagnostic", () => {
    const decoId = [...DATA.decorations.keys()][0];
    expect(prepare(DATA, REQ).decos.map((d) => d.deco.id)).toContain(decoId);
    expect(prepare(DATA, REQ, undefined, new Set([decoId])).decos.map((d) => d.deco.id)).not.toContain(decoId);
  });
  it("filteredPool écarte les pièces exclues", () => {
    const inp = input();
    const id = ids(filteredPool(inp, prepare(DATA, inp.request), "Head"))[0];
    const ex = { ...inp, excluded: { armor: new Set([id]), decorations: new Set<string>() } };
    expect(ids(filteredPool(ex, prepare(DATA, ex.request), "Head"))).not.toContain(id);
  });
});

describe("diagnostic sans résultat", () => {
  it("talent voulu : maximum atteignable seul avec ces filtres", () => {
    // Seulement les pièces forgées : b2 (Attaque 3 + 2 emplacements → 6), h3 (3), r3 (0), w3 (1), l3 (5) ; ni arme ni talisman : 15.
    const forged: ProgressMap = new Map(["b2", "h3", "r3", "w3", "l3"].map((id) => [id, "forged"]));
    const out = searchBuilds(input({ forgedOnly: true, weaponId: null }, { progress: forged }));
    expect(out.results).toEqual([]);
    expect(out.diagnosis).toEqual([{
      kind: "skill", id: "s:atk3", wanted: 20, best: 15, text: "Attaque +3 (Attaque 20) impossible avec ces filtres : au mieux 15 points.",
    }]);
  });

  it("résistance minimale : maximum atteignable seul", () => {
    // Feu : r4 (+4) et l1 (+2), 0 ailleurs.
    const out = searchBuilds(input({ minRes: { fire: 10 } }));
    expect(out.diagnosis).toEqual([{
      kind: "resistance", id: "fire", wanted: 10, best: 6, text: "Résistance Feu +10 impossible avec ces filtres : au mieux +6.",
    }]);
  });

  it("chaque contrainte atteignable seule mais pas ensemble ; aucune armure complète", () => {
    const inp = input({ minRes: { fire: 5 }, wanted: ["s:atk3", "s:exp1"], talismanId: null, weaponId: null });
    expect(searchBuilds(inp).diagnosis).toEqual([{
      kind: "combination", id: "combination", wanted: null, best: null,
      text: "Chaque talent et chaque résistance est atteignable seul, mais aucune combinaison ne réunit toute la demande avec ces filtres.",
    }]);
    const empty = input({ rank: "LR" });
    expect(diagnose(empty, prepare(DATA, empty.request), fr)[0].text).toBe("Attaque +3 (Attaque 20) impossible avec ces filtres : aucune armure complète.");
    expect(diagnose(empty, prepare(DATA, empty.request), en)[0].text).toBe("Attaque +3 (Attaque 20) impossible with these filters: no complete armor.");
  });
});

// --- Correctifs (relectures) ------------------------------------------------------------------------------------------
describe("correctifs du moteur", () => {
  /** Petite base dédiée : une pièce par emplacement sauf indication, aucune défense inconnue. */
  const mini = (armor: BuildArmor[], decos: [string, BuildDecoration][], weaponSlots: number): BuildData => ({
    armor: new Map(armor.map((a) => [a.id, a])),
    weapons: new Map<string, BuildWeapon>([["wp", { id: "wp", nameFr: "Arme", type: "great_sword", rank: "G", slots: weaponSlots, jpOnly: false }]]),
    decorations: new Map(decos), trees: new Map(TREES.map((t) => [t.id, t])), torsoUpTreeId: "t:torso",
  });
  const miniInput = (data: BuildData, r: Partial<SearchRequest>): SearchInput => ({
    data, talismans: [], progress: new Map(), showHidden: false, request: { ...REQ, weaponId: "wp", talismanId: null, ...r }, lang: "fr",
  });

  it("pièce à défense inconnue : le cumul de défense reste fini et la borne de tri élague toujours", () => {
    const unknown = piece("hx", "Head", 0, 3, [sp("t:atk", 12)], { defense: null, maxDefense: null });
    const withUnknown: BuildData = { ...DATA, armor: new Map([...DATA.armor, [unknown.id, unknown]]) };
    const r = { wanted: ["s:atk3"], noNegative: true, minRes: { fire: 3 } };
    const out = searchBuilds({ ...input(r), data: withUnknown }, { limit: 50 });
    expect(out.status).toBe("complete");
    expect(out.rejected).toBe(0);
    expect(out.results).toHaveLength(50);
    // Sans le correctif, le cumul devenait NaN après la pièce inconnue et plus aucune branche n'était élaguée (199 feuilles au lieu de 145).
    expect(out.stats.leaves).toBeLessThan(170);
  });

  it("Torse + et talents négatifs : les joyaux du torse comptent (1 + Torse +) fois dans la marge à risque", () => {
    // Torse : 3 emplacements, Attaque 2, Défense -1 ; 4 pièces Torse + (×5) ; arme à 1 emplacement.
    // Seul build valide : a1 dans le torse (Attaque 15, Défense -10) + dd dans l'arme (Défense -7).
    const data = mini([
      piece("B", "Body", 50, 3, [sp("t:atk", 2), sp("t:def", -1)]),
      piece("H", "Head", 50, 0, TU), piece("R", "Arms", 50, 0, TU), piece("W", "Waist", 50, 0, TU), piece("L", "Legs", 50, 0, TU),
    ], [deco("a1", 1, [sp("t:atk", 1), sp("t:def", -1)]), deco("dd", 1, [sp("t:def", 3)])], 1);
    const inp = miniInput(data, { wanted: ["s:atk2"], noNegative: true });
    const out = searchBuilds(inp);
    expect(out.rejected).toBe(0);
    expect(out.results.map((r) => r.jewels)).toEqual([{ ...emptyJewels(), weapon: ["dd"], Body: ["a1"] }]);
    expect(out.results.map(summary)).toEqual(bruteForce(inp, candidatePools(inp)).map(summary));
  });

  it("dominance : les points positifs dans un talent négatif surveillé comptent", () => {
    // hx et hy identiques, sauf Défense +3 pour hy : seule hy compense la Défense -12 du torse.
    const data = mini([
      piece("P", "Body", 50, 0, [sp("t:atk", 10), sp("t:def", -12)]),
      piece("hx", "Head", 50, 0, []), piece("hy", "Head", 50, 0, [sp("t:def", 3)]),
      piece("R", "Arms", 50, 0, []), piece("W", "Waist", 50, 0, []), piece("L", "Legs", 50, 0, []),
    ], [], 0);
    const inp = miniInput(data, { wanted: ["s:atk1"], noNegative: true });
    const prep = prepare(data, inp.request);
    const heads = Object.fromEntries(filteredPool(inp, prep, "Head").map((c) => [c.armor.id, c]));
    expect(dominates(heads.hx, heads.hy, [], false)).toBe(false);
    expect(dominates(heads.hy, heads.hx, [], false)).toBe(true);
    // K = 1 : hy domine hx mais, à défense et joyaux égaux, le build avec hx passe avant (identifiants) : hx n'est pas retirée.
    // Avec l'ancienne règle (points positifs ignorés), hx dominait hy et hy était retirée.
    expect(ids(slotCandidates(inp, prep, "Head", 1))).toEqual(["hx", "hy"]);
    expect(searchBuilds(inp).results.map((r) => r.key)).toEqual(["hy|P|R|W|L"]);
  });

  it("joyaux non exclusifs (points dans deux talents voulus) : pas de borne par somme", () => {
    // Un seul emplacement ; le joyau ax (Attaque 2, Expert 2) comble les deux manques à la fois.
    const data = mini([
      piece("B", "Body", 50, 0, [sp("t:atk", 8), sp("t:exp", 8)]),
      piece("H", "Head", 50, 0, []), piece("R", "Arms", 50, 0, []), piece("W", "Waist", 50, 0, []), piece("L", "Legs", 50, 0, []),
    ], [deco("ax", 1, [sp("t:atk", 2), sp("t:exp", 2)]), deco("a1", 1, [sp("t:atk", 1), sp("t:def", -1)]), deco("e1", 1, [sp("t:exp", 1)])], 1);
    const inp = miniInput(data, { wanted: ["s:atk1", "s:exp1"] });
    expect(prepare(data, inp.request).exclusive).toBe(false);
    expect(searchBuilds(inp).results.map((r) => r.jewels.weapon)).toEqual([["ax"]]);
    // Base inventée complète, élargie d'un joyau à deux talents : mêmes résultats que la recherche exhaustive.
    const wide: BuildData = { ...DATA, decorations: new Map([...DATA.decorations, deco("ax", 2, [sp("t:atk", 2), sp("t:exp", 2)])]) };
    for (const r of [{ wanted: ["s:atk2", "s:exp1"] }, { wanted: ["s:atk3", "s:exp1"], talismanId: "tal" }, { wanted: ["s:atk2", "s:exp1"], noNegative: true }]) {
      const w: SearchInput = { ...input(r), data: wide };
      expect(prepare(wide, w.request).exclusive).toBe(false);
      const out = searchBuilds(w);
      expect(out.rejected).toBe(0);
      expect(out.results.map(summary)).toEqual(bruteForce(w, candidatePools(w)).map(summary));
    }
  });

  it("deux paliers du même arbre : un seul talent voulu par arbre (le plus haut)", () => {
    const p = prepare(DATA, { ...REQ, wanted: ["s:atk1", "s:atk3"], noNegative: true });
    expect(p.wanted.map((w) => w.skillId)).toEqual(["s:atk3"]);
    expect(p.trees).toEqual(["t:atk", "t:def", "t:exp"]);
    expect(p.need).toEqual([20, -9, -9]);
    // Candidats et résultats identiques à la demande avec le seul palier le plus haut.
    const dup = input({ wanted: ["s:atk1", "s:atk3"], noNegative: true });
    const one = input({ wanted: ["s:atk3"], noNegative: true });
    expect(cands(dup)).toEqual(cands(one));
    expect(searchBuilds(dup).results.map(summary)).toEqual(searchBuilds(one).results.map(summary));
  });

  it("autres pièces : la meilleure défense sans point négatif dans un arbre de R est gardée (talent voulu compris)", () => {
    // hA (60, Attaque -2) a la meilleure défense parmi les têtes sans point voulu positif ; hB (50, aucun point) est indispensable.
    const data = mini([
      piece("B", "Body", 50, 0, [sp("t:atk", 6)]),
      piece("hA", "Head", 60, 0, [sp("t:atk", -2)]), piece("hB", "Head", 50, 0, []),
      piece("R", "Arms", 50, 0, [sp("t:atk", 4)]), piece("W", "Waist", 50, 0, []), piece("L", "Legs", 50, 0, []),
    ], [], 0);
    for (const r of [{}, { noNegative: true }, { forbidden: ["s:def-1"] }]) {
      const inp = miniInput(data, { wanted: ["s:atk1"], ...r });
      expect(ids(slotCandidates(inp, prepare(data, inp.request), "Head"))).toContain("hB");
      expect(searchBuilds(inp).results.map((x) => x.key)).toEqual(["hB|B|R|W|L"]);
    }
  });

  it("talents négatifs surveillés : seulement les arbres qui peuvent passer sous leur seuil", () => {
    // Base inventée : Expert n'a aucun point négatif (pièces ni joyaux) → jamais surveillé. Défense : aucune pièce ni aucun joyau
    // n'atteint -10 seul, mais la combinaison (b1 -3, w1 -2, Torse +, joyaux Attaque) peut y arriver → surveillé.
    expect(prepareSearch(input({ noNegative: true })).trees).toEqual(["t:atk", "t:def"]);
    expect(prepareSearch(input({ forbidden: ["s:exp-1"] })).trees).toEqual(["t:atk"]);
    expect(prepareSearch(input({ forbidden: ["s:def-1"] })).trees).toEqual(["t:atk", "t:def"]);
    // Sans pièce ni joyau négatif en Défense, plus rien n'est surveillé.
    const clean: BuildData = { ...DATA, armor: new Map(ARMOR.map((a) => [a.id, { ...a, skills: a.skills.filter((s) => s.points > 0) }])),
      decorations: new Map([deco("a3", 3, [sp("t:atk", 5)])]) };
    expect(prepareSearch({ ...input({ noNegative: true }), data: clean }).trees).toEqual(["t:atk"]);
  });

  it("talent négatif atteint seulement par une combinaison de pièces : toujours surveillé", () => {
    // Défense -2 sur chaque pièce : -10 au total (Défense -1), aucune pièce seule n'y arrive. Les têtes, bras… sans point sont moins solides.
    const neg = [sp("t:def", -2)];
    const data = mini([
      piece("B", "Body", 50, 0, [sp("t:atk", 10), ...neg]),
      piece("H", "Head", 60, 0, neg), piece("H2", "Head", 40, 0, []),
      piece("R", "Arms", 60, 0, neg), piece("R2", "Arms", 40, 0, []),
      piece("W", "Waist", 60, 0, neg), piece("L", "Legs", 60, 0, neg),
    ], [], 0);
    const inp = miniInput(data, { wanted: ["s:atk1"], noNegative: true });
    expect(prepareSearch(inp).trees).toEqual(["t:atk", "t:def"]);
    const out = searchBuilds(inp);
    expect(out.rejected).toBe(0);
    expect(out.results.map((r) => r.key)).toEqual(["H2|B|R|W|L", "H|B|R2|W|L", "H2|B|R2|W|L"]);
    expect(out.results.map(summary)).toEqual(bruteForce(inp, candidatePools(inp)).map(summary));
  });

  it("talent négatif atteint par un joyau utile à un autre talent négatif surveillé : surveillé aussi", () => {
    // Défense : -2 × 5 pièces = -10 → surveillée ; dx (Défense +2, Expert -2) devient utile, et Expert peut alors atteindre
    // -5 (H) -3 (R) -2 (dx) = -10. Sans dx, Expert ne descend qu'à -8 : la surveillance d'Expert vient de celle de Défense.
    const neg = (x: number) => [sp("t:def", -2), sp("t:exp", x)];
    const data = mini([
      piece("B", "Body", 50, 0, [sp("t:atk", 10), sp("t:def", -2)]),
      piece("H", "Head", 60, 0, neg(-5)), piece("H2", "Head", 40, 0, []),
      piece("R", "Arms", 50, 0, neg(-3)), piece("W", "Waist", 50, 0, neg(0)), piece("L", "Legs", 50, 0, neg(0)),
    ], [deco("a1", 1, [sp("t:atk", 1), sp("t:def", -1)]), deco("dx", 1, [sp("t:def", 2), sp("t:exp", -2)])], 3);
    const inp = miniInput(data, { wanted: ["s:atk1"], noNegative: true });
    expect(prepareSearch(inp).trees).toEqual(["t:atk", "t:def", "t:exp"]);
    const out = searchBuilds(inp);
    expect(out.rejected).toBe(0);
    expect(out.results.map((r) => r.key)).toEqual(["H2|B|R|W|L"]);
    expect(out.results.map(summary)).toEqual(bruteForce(inp, candidatePools(inp)).map(summary));
  });

  it("limite de temps vérifiée aussi pendant le placement des joyaux", () => {
    const p = prepare(DATA, REQ);
    const bins = { normal: [{ slot: "Head" as GearSlot, cap: 1 }, { slot: "Arms" as GearSlot, cap: 2 }, { slot: "Legs" as GearSlot, cap: 2 }], body: null };
    expect(solveJewels(p, [5], bins, () => true)).toBeNull();
    expect(solveJewels(p, [5], bins, () => false)).toEqual({ count: 2, normal: ["a2", "a2"], body: [] });
    // Aucun contrôle entre les nœuds (checkEvery énorme) : l'échéance est vue dans le placement des joyaux.
    let clock = 0;
    const out = searchBuilds(input(), { checkEvery: 1e9, timeLimitMs: 60_000, now: () => (clock += 30_000) });
    expect(out.status).toBe("timeout");
    expect(out.diagnosis).toBeNull();
  });
});

// --- Top 50 exact : K-dominance -------------------------------------------------------------------------------------
describe("top N exact (K-dominance)", () => {
  // Base inventée élargie : doublons exacts (égalités départagées par les identifiants), défense inconnue, résistances,
  // pièces dominées par une seule autre ou par plusieurs.
  const EXTRA: BuildArmor[] = [
    piece("b5", "Body", 52, 1, [sp("t:atk", 5)]), piece("b6", "Body", 50, 1, [sp("t:atk", 5), sp("t:def", -3)]),
    piece("h6", "Head", 55, 2, []), piece("h7", "Head", 0, 1, [sp("t:atk", 4)], { maxDefense: null, defense: null }),
    piece("r5", "Arms", 58, 0, [], { res: res(-1) }), piece("r6", "Arms", 50, 1, [sp("t:atk", 3)], { res: res(3) }),
    piece("w4", "Waist", 57, 1, [], { res: res(1) }), piece("w5", "Waist", 56, 1, [sp("t:atk", 1)]),
    piece("l5", "Legs", 53, 3, [], { res: res(1) }), piece("l6", "Legs", 50, 0, [sp("t:atk", 3)], { res: res(2) }),
  ];
  const BIG: BuildData = { ...DATA, armor: new Map([...ARMOR, ...EXTRA].map((a) => [a.id, a])) };
  const TAL2: Talisman = { id: "tal2", name: "", skill1: sp("t:atk", 2), skill2: sp("t:def", -2), slots: 2 };
  const all = (inp: SearchInput) => Object.fromEntries(ARMOR_SLOTS.map((s) => [s, filteredPool(inp, prepare(inp.data, inp.request), s).map((c) => c.armor)])) as Record<ArmorSlotId, BuildArmor[]>;

  it("mêmes N premiers qu'une recherche exhaustive sur toutes les pièces filtrées (N = K = 3)", () => {
    const forged: ProgressMap = new Map(["b2", "r6", "w5", "l6", "h3"].map((id) => [id, "forged"]));
    let removed = 0;
    for (const [r, progress] of [
      [{}], [{ noNegative: true }], [{ forbidden: ["s:def-1"] }], [{ minRes: { fire: 3 } }], [{ sort: "jewels" as const }],
      [{ sort: "resistance" as const, sortElement: "fire" as const }], [{ sort: "forged" as const }, forged],
      [{ wanted: ["s:atk2", "s:exp1"] }], [{ talismanId: "tal2", noNegative: true }], [{ weaponId: null, minRes: { fire: 2 }, noNegative: true }],
    ] as [Partial<SearchRequest>, ProgressMap?][]) {
      const inp: SearchInput = { ...input(r, { progress, talismans: [TAL, TAL2] }), data: BIG };
      const out = searchBuilds(inp, { limit: 3 });
      expect(out.status).toBe("complete");
      expect(out.rejected).toBe(0);
      expect(out.results.map(summary)).toEqual(bruteForce(inp, all(inp)).slice(0, 3).map(summary));
      const prep = prepareSearch(inp);
      removed += ARMOR_SLOTS.reduce((n, s) => n + filteredPool(inp, prep, s).length - slotCandidates(inp, prep, s, 3).length, 0);
    }
    // La K-dominance retire bien des pièces : la comparaison n'est pas faite sur des listes complètes.
    expect(removed).toBeGreaterThan(0);
  }, 60_000);

  it("dominateur qui ne passe pas forcément avant : défense ou résistance inconnue ailleurs, forgée hors tri « forgées »", () => {
    // Deux torses identiques sauf un point : « z1 » plus solide (ou plus résistant, ou forgé), « a1 » premier par identifiant.
    // Si une autre pièce rend le total inconnu (ou si le critère ne compte pas), les builds sont à égalité et « a1 » passe avant.
    const unknownFire = { ...res(), fire: null };
    const cases: [BuildArmor[], Partial<SearchRequest>, ProgressMap][] = [
      [[piece("z1", "Body", 60, 0, [sp("t:atk", 10)]), piece("a1", "Body", 50, 0, [sp("t:atk", 10)]),
        piece("H", "Head", 0, 0, [], { maxDefense: null, defense: null })], {}, new Map()],
      [[piece("z1", "Body", 50, 0, [sp("t:atk", 10)], { res: res(5) }), piece("a1", "Body", 50, 0, [sp("t:atk", 10)]),
        piece("H", "Head", 50, 0, [], { res: unknownFire })], { sort: "resistance", sortElement: "fire" }, new Map()],
      [[piece("z1", "Body", 50, 0, [sp("t:atk", 10)]), piece("a1", "Body", 50, 0, [sp("t:atk", 10)]), piece("H", "Head", 50, 0, [])],
        {}, new Map([["z1", "forged"]])],
    ];
    for (const [armor, r, progress] of cases) {
      const data: BuildData = {
        ...DATA, decorations: new Map(), armor: new Map([...armor,
          piece("R", "Arms", 50, 0, []), piece("W", "Waist", 50, 0, []), piece("L", "Legs", 50, 0, [])].map((a) => [a.id, a])),
      };
      const inp: SearchInput = { ...input({ wanted: ["s:atk1"], weaponId: null, ...r }, { progress }), data };
      const out = searchBuilds(inp, { limit: 1 });
      expect(out.results.map((x) => x.key)).toEqual(["H|a1|R|W|L"]);
      expect(out.results.map(summary)).toEqual(bruteForce(inp, all(inp)).slice(0, 1).map(summary));
    }
  });

  it("le 2e meilleur build emploie une pièce dominée par une seule autre : il est trouvé", () => {
    const data: BuildData = {
      ...DATA, decorations: new Map(), armor: new Map([
        piece("B", "Body", 50, 0, [sp("t:atk", 10)]), piece("hA", "Head", 60, 0, []), piece("hB", "Head", 55, 0, []),
        piece("R", "Arms", 50, 0, []), piece("W", "Waist", 50, 0, []), piece("L", "Legs", 50, 0, []),
      ].map((a) => [a.id, a])),
    };
    const inp: SearchInput = { ...input({ wanted: ["s:atk1"], weaponId: null }), data };
    expect(searchBuilds(inp).results.map(summary)).toEqual(["hA|B|R|W|L j0 d260", "hB|B|R|W|L j0 d255"]);
    expect(searchBuilds(inp, { limit: 1 }).results.map(summary)).toEqual(["hA|B|R|W|L j0 d260"]);
  });

  it("arbre négatif surveillé atteint seulement grâce au talisman (points ou emplacements)", () => {
    // Défense -2 sur quatre pièces : -8 ; le talisman apporte -2 (points), ou deux emplacements remplis de a1 (Défense -1).
    const neg = [sp("t:def", -2)];
    const armor = [
      piece("B", "Body", 50, 0, [sp("t:atk", 9), ...neg]), piece("H", "Head", 60, 0, neg), piece("H2", "Head", 40, 0, []),
      piece("R", "Arms", 50, 0, neg), piece("W", "Waist", 50, 0, neg), piece("L", "Legs", 50, 0, []),
    ];
    const data: BuildData = {
      ...DATA, armor: new Map(armor.map((a) => [a.id, a])),
      decorations: new Map([deco("a1", 1, [sp("t:atk", 1), sp("t:def", -1)]), deco("dd", 1, [sp("t:def", 1)])]),
    };
    const byPoints: Talisman = { id: "tp", name: "", skill1: sp("t:atk", 1), skill2: sp("t:def", -2), slots: 0 };
    const bySlots: Talisman = { id: "ts", name: "", skill1: sp("t:exp", 1), skill2: null, slots: 2 };
    const plain: Talisman = { id: "t0", name: "", skill1: sp("t:exp", 1), skill2: null, slots: 0 };
    for (const [tal, watched] of [[byPoints, true], [bySlots, true], [plain, false]] as const) {
      const inp: SearchInput = { ...input({ wanted: ["s:atk1"], weaponId: null, talismanId: tal.id, noNegative: true }, { talismans: [tal] }), data };
      expect(prepareSearch(inp).trees).toEqual(watched ? ["t:atk", "t:def"] : ["t:atk"]);
      const out = searchBuilds(inp);
      expect(out.rejected).toBe(0);
      expect(out.results.map(summary)).toEqual(bruteForce(inp, all(inp)).map(summary));
    }
  });
});
