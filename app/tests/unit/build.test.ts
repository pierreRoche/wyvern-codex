// app/tests/unit/build.test.ts
import { describe, expect, it } from "vitest";
import { en } from "../../src/i18n/en";
import { fr } from "../../src/i18n/fr";
import {
  jewelRemovedMessage, activeSkill, addBuild, addJewel, armorCandidates, buildsUsingTalisman, coherenceWarnings, computeBuild, currentBuild,
  defaultBuildProfile, deleteBuild, deleteTalisman, duplicateBuild, elementPoints, EMPTY_SAVED, fitJewels, freeSlots,
  isTorsoUp, jewelCandidates, MAX_ACTIVE_SKILLS, newBuild, nextBuildName, nextThreshold, parseSavedBuilds, parseTalismans,
  pieceFits, placeArmorInBuild, weaponLabels, rankOfRarity, removeJewel, renameBuild, sanitizeBuild, sanitizeSaved, setGear, skillTotals,
  slotCount, talismanFromForm, talismanLabel, talismanToForm, treeLineText, upsertTalisman, weaponCandidates,
  type ArmorSlotId, type Build, type BuildArmor, type BuildData, type BuildDecoration, type BuildWeapon, type GearSlot,
  type PickerFilter, type SkillPoints, type SkillTree, type Talisman,
} from "../../src/domain/build";

const TREES: SkillTree[] = [
  { id: "t:torso", nameFr: "Torse +", thresholds: [{ skillId: "s:torso", points: 1, nameFr: "Torse +" }] },
  { id: "t:atk", nameFr: "Attaque", thresholds: [
    { skillId: "s:atk-1", points: -10, nameFr: "Attaque -1" }, { skillId: "s:atk1", points: 10, nameFr: "Attaque +1" },
    { skillId: "s:atk2", points: 15, nameFr: "Attaque +2" }, { skillId: "s:atk3", points: 20, nameFr: "Attaque +3" },
  ] },
  { id: "t:def", nameFr: "Défense", thresholds: [
    { skillId: "s:def-2", points: -15, nameFr: "Défense -2" }, { skillId: "s:def-1", points: -10, nameFr: "Défense -1" },
    { skillId: "s:def1", points: 10, nameFr: "Défense +1" },
  ] },
  { id: "t:fire", nameFr: "Feu", thresholds: [{ skillId: "s:fire1", points: 10, nameFr: "Attaque Feu +1" }] },
];
const res = (fire: number | null, water: number | null, thunder: number | null, ice: number | null, dragon: number | null) =>
  ({ fire, water, thunder, ice, dragon });
const sp = (treeId: string, points: number): SkillPoints => ({ treeId, points });
const piece = (id: string, nameFr: string, slot: ArmorSlotId, o: Partial<BuildArmor> = {}): BuildArmor => ({
  id, nameFr, slot, rank: "HR", defense: 10, maxDefense: 20, res: res(0, 0, 0, 0, 0), gender: "Both", hunterType: "Blade",
  slots: 0, jpOnly: false, skills: [], ...o,
});
const ARMOR: BuildArmor[] = [
  piece("h1", "Casque A", "Head", { slots: 1, res: res(1, 0, -1, 0, 2), skills: [sp("t:atk", 3), sp("t:def", -2)] }),
  piece("h2", "Casque G", "Head", { rank: "G", slots: 3, skills: [sp("t:atk", 1)] }),
  piece("h3", "Casque JP", "Head", { hunterType: "Both", jpOnly: true }),
  piece("b1", "Plastron A", "Body", { defense: 12, maxDefense: 24, slots: 2, res: res(2, 1, -1, 0, 0), skills: [sp("t:atk", 4), sp("t:fire", 2)] }),
  piece("a1", "Brassards A", "Arms", { res: res(0, 0, 2, 1, -3), skills: [sp("t:atk", 2)] }),
  piece("w1", "Ceinture TU", "Waist", { defense: 8, maxDefense: 16, slots: 1, skills: [sp("t:torso", 1)] }),
  piece("l1", "Jambes TU", "Legs", { defense: 8, maxDefense: 16, skills: [sp("t:torso", 1)] }),
  piece("l2", "Jambes F", "Legs", { gender: "Female", hunterType: "Gunner", defense: null, maxDefense: null, res: res(null, null, null, null, null), skills: [sp("t:def", 3)] }),
];
const DATA: BuildData = {
  armor: new Map(ARMOR.map((a) => [a.id, a])),
  weapons: new Map<string, BuildWeapon>([
    ["wp1", { id: "wp1", nameFr: "Épée", type: "great_sword", rank: "LR", slots: 2, jpOnly: false }],
    ["wp2", { id: "wp2", nameFr: "Arc", type: "bow", rank: "G", slots: 1, jpOnly: false }],
  ]),
  decorations: new Map<string, BuildDecoration>([
    ["d1", { id: "d1", nameFr: "Joyau Attaque 1", slots: 1, jpOnly: false, skills: [sp("t:atk", 1), sp("t:def", -1)] }],
    ["d2", { id: "d2", nameFr: "Joyau Attaque 2", slots: 2, jpOnly: false, skills: [sp("t:atk", 3), sp("t:def", -1)] }],
    ["d3", { id: "d3", nameFr: "Joyau Attaque 3", slots: 3, jpOnly: false, skills: [sp("t:atk", 5), sp("t:def", -1)] }],
    ["dj", { id: "dj", nameFr: "Joyau JP", slots: 1, jpOnly: true, skills: [sp("t:atk", 1)] }],
  ]),
  trees: new Map(TREES.map((t) => [t.id, t])),
  torsoUpTreeId: "t:torso",
};
const TAL: Talisman = { id: "tal", name: "", skill1: sp("t:atk", 4), skill2: sp("t:def", -3), slots: 1 };

function mk(
  armor: Partial<Record<ArmorSlotId, string>>,
  jewels: Partial<Record<GearSlot, string[]>> = {},
  extra: Partial<Pick<Build, "weaponId" | "talismanId" | "hunter" | "gender" | "id" | "name">> = {},
): Build {
  const b = newBuild("Test", "Blade", "Male", "b");
  return { ...b, ...extra, armor: { ...b.armor, ...armor }, jewels: { ...b.jewels, ...jewels } };
}
const totals = (b: Build, t: readonly Talisman[] = []) => Object.fromEntries(skillTotals(b, DATA, t));

describe("points de talent", () => {
  // Attaque : 3 + 1 (casque + joyau) + 4 + 2 (plastron + 2 joyaux) + 2 (bras) + 3 (arme) + 4 + 1 (talisman + joyau) = 20.
  // Défense : -2 - 1 - 2 - 1 - 3 - 1 = -10. Feu : 2.
  const sum = mk({ Head: "h1", Body: "b1", Arms: "a1" }, { weapon: ["d2"], Head: ["d1"], Body: ["d1", "d1"], talisman: ["d1"] },
    { weaponId: "wp1", talismanId: "tal" });

  it("somme des pièces, du talisman et des joyaux", () => {
    expect(totals(sum, [TAL])).toEqual({ "t:atk": 20, "t:def": -10, "t:fire": 2 });
    expect(Object.fromEntries(elementPoints(sum, "Body", DATA, [TAL]))).toEqual({ "t:atk": 6, "t:def": -2, "t:fire": 2 });
    expect(Object.fromEntries(elementPoints(sum, "talisman", DATA, [TAL]))).toEqual({ "t:atk": 5, "t:def": -4 });
  });

  it("résultat : talents actifs, points par arbre, défense et résistances", () => {
    const r = computeBuild(sum, DATA, [TAL], fr, "fr");
    expect(r.active.map((s) => [s.nameFr, s.negative])).toEqual([["Attaque +3", false], ["Défense -1", true]]);
    expect(r.active[0]).toEqual({ treeId: "t:atk", treeName: "Attaque", skillId: "s:atk3", nameFr: "Attaque +3", threshold: 20, total: 20, negative: false });
    expect(r.trees.map((l) => treeLineText(l, fr))).toEqual(["Attaque 20", "Feu 2/10 : encore 8", "Défense -10"]);
    expect(r.defense).toEqual({ base: 32, max: 64 });
    expect(r.res).toEqual({ fire: 3, water: 1, thunder: 0, ice: 1, dragon: -1 });
    expect(r.warnings).toEqual([]);
  });

  it("build vide", () => {
    expect(computeBuild(mk({}), DATA, [], fr, "fr")).toEqual({
      trees: [], active: [], defense: { base: 0, max: 0 }, res: { fire: 0, water: 0, thunder: 0, ice: 0, dragon: 0 }, warnings: [],
    });
  });
});

describe("Torse +", () => {
  it("une pièce recopie le torse, joyaux du torse compris ; ses propres joyaux comptent", () => {
    const b = mk({ Head: "h1", Body: "b1", Arms: "a1", Waist: "w1" }, { Body: ["d1", "d1"], Waist: ["d1"] });
    // Torse avec joyaux : Attaque 6, Défense -2, Feu 2. Attaque 3 + 6 + 2 + 6 (copie) + 1 (joyau de la taille) = 18.
    expect(totals(b)).toEqual({ "t:atk": 18, "t:def": -7, "t:fire": 4 });
    expect(computeBuild(b, DATA, [], fr, "fr").active.map((s) => s.nameFr)).toEqual(["Attaque +2"]);
    expect(isTorsoUp(b, "Waist", DATA)).toBe(true);
    expect(isTorsoUp(b, "Body", DATA)).toBe(false);
    expect(isTorsoUp(b, "Head", DATA)).toBe(false);
  });
  it("seules les entrées Torse + à points positifs comptent", () => {
    const zero = piece("wz", "Ceinture 0", "Waist", { skills: [sp("t:torso", 0), sp("t:atk", 2)] });
    const neg = piece("wn", "Ceinture -", "Waist", { skills: [sp("t:torso", -1)] });
    const d = { ...DATA, armor: new Map([...DATA.armor, ["wz", zero], ["wn", neg]]) };
    expect(isTorsoUp(mk({ Waist: "wz" }), "Waist", d)).toBe(false);
    expect(isTorsoUp(mk({ Waist: "wn" }), "Waist", d)).toBe(false);
    expect(isTorsoUp(mk({ Waist: "w1" }), "Waist", d)).toBe(true);
  });
  it("deux pièces recopient chacune le torse une fois ; l'arbre Torse + n'est jamais compté", () => {
    const b = mk({ Head: "h1", Body: "b1", Arms: "a1", Waist: "w1", Legs: "l1" }, { Body: ["d1", "d1"], Waist: ["d1"] });
    expect(totals(b)).toEqual({ "t:atk": 24, "t:def": -9, "t:fire": 6 });
    expect(computeBuild(b, DATA, [], fr, "fr").active.map((s) => s.nameFr)).toEqual(["Attaque +3"]);
  });
  it("sans torse, une pièce Torse + n'apporte rien", () => {
    expect(totals(mk({ Waist: "w1" }))).toEqual({});
  });
});

describe("paliers", () => {
  const atk = TREES[1];
  const def = TREES[2];
  it("seuils positifs et négatifs, palier le plus haut atteint", () => {
    expect(activeSkill(atk, 9)).toBeNull();
    expect(activeSkill(atk, 14)!.skillId).toBe("s:atk1");
    expect(activeSkill(atk, 15)!.skillId).toBe("s:atk2");
    expect(activeSkill(atk, 25)!.skillId).toBe("s:atk3");
    expect(activeSkill(atk, -9)).toBeNull();
    expect(activeSkill(atk, -10)).toMatchObject({ skillId: "s:atk-1", negative: true, threshold: -10, total: -10 });
    expect(activeSkill(def, -12)!.skillId).toBe("s:def-1");
    expect(activeSkill(def, -16)!.skillId).toBe("s:def-2");
  });
  it("distance au prochain palier (totaux positifs seulement)", () => {
    expect(nextThreshold(atk, 13)).toEqual({ points: 15, nameFr: "Attaque +2", missing: 2 });
    expect(nextThreshold(atk, 20)).toBeNull();
    expect(nextThreshold(atk, -3)).toBeNull();
    expect(treeLineText({ treeId: "t:atk", treeName: "Attaque", total: 13, active: activeSkill(atk, 13), next: nextThreshold(atk, 13) }, fr))
      .toBe("Attaque 13/15 : encore 2");
  });
  it("limite de talents actifs", () => {
    expect(MAX_ACTIVE_SKILLS).toBeNull();
    const b = mk({ Head: "h1", Body: "b1", Arms: "a1" }, { weapon: ["d2"], Head: ["d1"], Body: ["d1", "d1"], talisman: ["d1"] },
      { weaponId: "wp1", talismanId: "tal" });
    const r = computeBuild(b, DATA, [TAL], fr, "fr", 1);
    expect(r.active.map((s) => s.nameFr)).toEqual(["Attaque +3"]);
    expect(r.warnings).toEqual(["Limite de 1 talents actifs dépassée, sans effet en jeu : Défense -1."]);
  });
});

describe("joyaux", () => {
  const h2 = mk({ Head: "h2" });
  it("tailles 1, 2 et 3 ; refus faute de place", () => {
    expect(slotCount(h2, "Head", DATA, [])).toBe(3);
    const big = addJewel(h2, "Head", "d3", DATA, [])!;
    expect(big.jewels.Head).toEqual(["d3"]);
    expect(addJewel(big, "Head", "d1", DATA, [])).toBeNull();
    const mid = addJewel(h2, "Head", "d2", DATA, [])!;
    expect(freeSlots(mid, "Head", DATA, [])).toBe(1);
    const full = addJewel(mid, "Head", "d1", DATA, [])!;
    expect(full.jewels.Head).toEqual(["d2", "d1"]);
    expect(addJewel(full, "Head", "d1", DATA, [])).toBeNull();
    let small: Build = h2;
    for (let i = 0; i < 3; i++) small = addJewel(small, "Head", "d1", DATA, [])!;
    expect(small.jewels.Head).toEqual(["d1", "d1", "d1"]);
    expect(addJewel(small, "Head", "d1", DATA, [])).toBeNull();
  });
  it("arme, talisman, élément vide, joyau jp_only", () => {
    const sword = mk({}, {}, { weaponId: "wp1" });
    expect(addJewel(sword, "weapon", "d3", DATA, [])).toBeNull();
    expect(addJewel(sword, "weapon", "d2", DATA, [])!.jewels.weapon).toEqual(["d2"]);
    const charm = mk({}, {}, { talismanId: "tal" });
    expect(addJewel(charm, "talisman", "d1", DATA, [TAL])!.jewels.talisman).toEqual(["d1"]);
    expect(addJewel(charm, "talisman", "d2", DATA, [TAL])).toBeNull();
    expect(addJewel(mk({}), "Arms", "d1", DATA, [])).toBeNull();
    expect(addJewel(h2, "Head", "dj", DATA, [])).toBeNull();
    expect(jewelCandidates(DATA, 2, "fr").map((d) => d.id)).toEqual(["d1", "d2"]);
  });
  it("retirer, garder ceux qui tiennent quand la pièce change", () => {
    expect(removeJewel(mk({ Head: "h2" }, { Head: ["d1", "d2"] }), "Head", 0).jewels.Head).toEqual(["d2"]);
    const r = setGear(mk({ Head: "h2" }, { Head: ["d2", "d1"] }), "Head", "h1", DATA, []);
    expect(r.build.armor.Head).toBe("h1");
    expect(r.build.jewels.Head).toEqual(["d1"]);
    expect(r.removed).toEqual(["Joyau Attaque 2"]);
    expect(setGear(mk({ Head: "h2" }, { Head: ["d2", "d1"] }), "Head", null, DATA, []).removed).toEqual(["Joyau Attaque 2", "Joyau Attaque 1"]);
    expect(fitJewels(["d2", "zz", "d1", "d1"], 2, DATA)).toEqual({ kept: ["d2"], unknown: ["zz"], noRoom: ["d1", "d1"] });
  });
});

describe("cohérence et sélecteurs", () => {
  it("profil et sexe : signalés, le build reste calculé", () => {
    const b = mk({ Legs: "l2" }, {}, { weaponId: "wp2" });
    expect(coherenceWarnings(b, DATA, fr)).toEqual([
      "« Arc » : arme d'Artilleur avec le profil Lame.",
      "« Jambes F » : pièce réservée aux Artilleurs.",
      "« Jambes F » : pièce réservée aux femmes.",
    ]);
    expect(coherenceWarnings(b, DATA, en)).toEqual([
      "“Arc”: Gunner weapon with the Blademaster profile.",
      "“Jambes F”: piece reserved for Gunners.",
      "“Jambes F”: piece reserved for female hunters.",
    ]);
    const r = computeBuild(b, DATA, [], fr, "fr");
    expect(r.warnings).toHaveLength(3);
    expect(r.trees.map((l) => treeLineText(l, fr))).toEqual(["Défense 3/10 : encore 7"]);
    expect(r.defense).toEqual({ base: null, max: null });
    expect(r.res).toEqual({ fire: null, water: null, thunder: null, ice: null, dragon: null });
    expect(coherenceWarnings({ ...b, hunter: "Gunner", gender: "Female" }, DATA, fr)).toEqual([]);
    expect(pieceFits({ hunterType: "Both", gender: "" }, "Gunner", "Male")).toBe(true);
  });
  it("candidats : profil, sexe, rang, forgées, contenu masqué", () => {
    const f: PickerFilter = { hunter: "Blade", gender: "Male", rank: "all", forgedOnly: false, showHidden: false };
    const ids = (list: { id: string }[]) => list.map((x) => x.id);
    expect(ids(armorCandidates(DATA, "Head", f, new Map(), "fr"))).toEqual(["h1", "h2"]);
    expect(ids(armorCandidates(DATA, "Head", { ...f, rank: "G" }, new Map(), "fr"))).toEqual(["h2"]);
    expect(ids(armorCandidates(DATA, "Head", { ...f, forgedOnly: true }, new Map([["h2", "forged" as const], ["h1", "goal" as const]]), "fr"))).toEqual(["h2"]);
    expect(ids(armorCandidates(DATA, "Head", { ...f, showHidden: true }, new Map(), "fr"))).toEqual(["h1", "h2", "h3"]);
    expect(ids(armorCandidates(DATA, "Head", { ...f, hunter: "Gunner" }, new Map(), "fr"))).toEqual([]);
    expect(ids(armorCandidates(DATA, "Legs", f, new Map(), "fr"))).toEqual(["l1"]);
    expect(ids(weaponCandidates(DATA, f, new Map(), "fr"))).toEqual(["wp1"]);
    expect(ids(weaponCandidates(DATA, { ...f, hunter: "Gunner" }, new Map(), "fr"))).toEqual(["wp2"]);
    expect(ids(weaponCandidates(DATA, { ...f, rank: "G" }, new Map(), "fr"))).toEqual([]);
    expect([rankOfRarity(null), rankOfRarity(3), rankOfRarity(4), rankOfRarity(7), rankOfRarity(8)]).toEqual([null, "LR", "HR", "HR", "G"]);
  });
});

describe("nettoyage", () => {
  it("pièce absente de la base : « disparue de la base »", () => {
    const r = sanitizeBuild(mk({ Head: "zz" }), DATA, [], fr);
    expect(r.warnings).toEqual(["Tête : pièce disparue de la base (zz), emplacement vidé."]);
  });
  it("élément disparu, pièce au mauvais emplacement, talisman supprimé, joyaux inconnus ou sans place", () => {
    const b = mk({ Head: "h1", Arms: "h2" }, { Head: ["d2", "d1"], Body: ["zz"] }, { weaponId: "gone", talismanId: "deleted" });
    const r = sanitizeBuild(b, DATA, [TAL], fr);
    expect(r.warnings).toEqual([
      "Arme disparue de la base (gone) : emplacement vidé.",
      "Bras : pièce posée au mauvais emplacement (h2), emplacement vidé.",
      "Talisman supprimé : emplacement vidé.",
      "Joyau « Joyau Attaque 2 » retiré (Tête) : plus de place.",
      "Joyau disparu de la base (zz) : retiré.",
    ]);
    expect(r.build).toEqual({ ...b, weaponId: null, talismanId: null, armor: { ...b.armor, Arms: null }, jewels: { ...b.jewels, Head: ["d1"], Body: [] } });
    const saved = addBuild(EMPTY_SAVED, b);
    const s = sanitizeSaved(saved, DATA, [TAL], fr);
    expect(s.warnings[0]).toBe("« Test » : Arme disparue de la base (gone) : emplacement vidé.");
    expect(s.saved.builds[0]).toEqual(r.build);
    const clean = addBuild(EMPTY_SAVED, mk({ Head: "h1" }, { Head: ["d1"] }));
    expect(sanitizeSaved(clean, DATA, [], fr).saved).toBe(clean);
  });
});

describe("lecture du JSON enregistré", () => {
  const valid = mk({ Head: "h1" }, { Head: ["d1"] });
  it("builds", () => {
    expect(parseSavedBuilds(null)).toEqual({ value: EMPTY_SAVED, error: false });
    const saved = { ...addBuild(EMPTY_SAVED, valid), forgedOnly: true };
    expect(parseSavedBuilds(JSON.stringify(saved))).toEqual({ value: saved, error: false });
    const partial = { id: "x", name: "X", hunter: "Gunner", gender: "Female", weaponId: null, talismanId: null, armor: { Head: "h1" }, jewels: { Head: ["d1"] } };
    const p = parseSavedBuilds(JSON.stringify({ currentId: "x", builds: [partial] }));
    expect(p.error).toBe(false);
    expect(p.value).toEqual({
      currentId: "x", forgedOnly: false,
      builds: [{ ...partial, armor: { Head: "h1", Body: null, Arms: null, Waist: null, Legs: null }, jewels: { weapon: [], Head: ["d1"], Body: [], Arms: [], Waist: [], Legs: [], talisman: [] } }],
    });
    const raw = JSON.stringify({ currentId: "absent", forgedOnly: false, builds: [
      valid, { ...valid, id: "y", name: " " }, { ...valid, id: "z", hunter: "Both" }, 42, { ...valid }, { ...valid, id: "w", jewels: { Head: [1] } },
    ] });
    expect(parseSavedBuilds(raw)).toEqual({ value: { currentId: "b", forgedOnly: false, builds: [valid] }, error: true });
    expect(parseSavedBuilds("{oups")).toEqual({ value: EMPTY_SAVED, error: true });
    expect(parseSavedBuilds("[1]")).toEqual({ value: EMPTY_SAVED, error: true });
    expect(parseSavedBuilds('{"builds": 3}')).toEqual({ value: EMPTY_SAVED, error: true });
  });
  it("talismans", () => {
    expect(parseTalismans(null)).toEqual({ value: [], error: false });
    const other: Talisman = { id: "t2", name: "Mon talisman", skill1: sp("t:fire", 7), skill2: null, slots: 0 };
    expect(parseTalismans(JSON.stringify([TAL, other]))).toEqual({ value: [TAL, other], error: false });
    const noSecond = { id: "t3", name: "", skill1: sp("t:atk", 2), slots: 3 };
    expect(parseTalismans(JSON.stringify([noSecond]))).toEqual({ value: [{ ...noSecond, skill2: null }], error: false });
    const bad = [
      { ...TAL, id: "a", skill1: sp("t:atk", 0) }, { ...TAL, id: "b", slots: 4 }, { ...TAL, id: "c", skill2: sp("t:def", 21) },
      { ...TAL, id: "d", skill1: sp("t:atk", 2.5) }, { ...TAL, id: "e", skill1: sp("t:atk", -3) }, { ...TAL, id: "f", skill1: sp("t:atk", 21) }, { ...TAL, id: "" }, TAL, TAL,
    ];
    expect(parseTalismans(JSON.stringify(bad))).toEqual({ value: [TAL], error: true });
    expect(parseTalismans("{")).toEqual({ value: [], error: true });
  });
});

describe("talismans", () => {
  it("libellé", () => {
    expect(talismanLabel(TAL, DATA.trees, fr)).toBe("Attaque +4, Défense -3, 1 emplacement");
    expect(talismanLabel({ ...TAL, name: " Chance ", slots: 2 }, DATA.trees, fr)).toBe("Chance (Attaque +4, Défense -3, 2 emplacements)");
    expect(talismanLabel({ ...TAL, skill2: null, slots: 0 }, DATA.trees, fr)).toBe("Attaque +4");
    expect(talismanLabel({ ...TAL, name: "Luck", slots: 2 }, DATA.trees, en)).toBe("Luck (Attaque +4, Défense -3, 2 slots)");
    expect(jewelRemovedMessage("X", "Head", en)).toBe("Decoration “X” removed (Head): no room left.");
  });
  it("formulaire", () => {
    expect(talismanFromForm({ name: " Chance ", tree1: "t:atk", points1: "+5", tree2: "t:def", points2: "-3", slots: "2" }, fr, "x")).toEqual({
      ok: true, talisman: { id: "x", name: "Chance", skill1: sp("t:atk", 5), skill2: sp("t:def", -3), slots: 2 },
    });
    expect(talismanFromForm({ name: "", tree1: "t:atk", points1: "5", tree2: "", points2: "abc", slots: "0" }, fr, "y")).toEqual({
      ok: true, talisman: { id: "y", name: "", skill1: sp("t:atk", 5), skill2: null, slots: 0 },
    });
    const err = (patch: Partial<Parameters<typeof talismanFromForm>[0]>) =>
      talismanFromForm({ name: "", tree1: "t:atk", points1: "5", tree2: "", points2: "", slots: "0", ...patch }, fr);
    expect(err({ tree1: "" })).toEqual({ ok: false, error: "Choisir le talent principal." });
    expect(err({ points1: "0" })).toEqual({ ok: false, error: "Points du talent principal : entier de 1 à 20." });
    expect(err({ points1: "-3" })).toEqual({ ok: false, error: "Points du talent principal : entier de 1 à 20." });
    expect(err({ points1: "21" })).toEqual({ ok: false, error: "Points du talent principal : entier de 1 à 20." });
    expect(err({ tree2: "t:def", points2: "-20" })).toMatchObject({ ok: true });
    expect(err({ points1: "abc" })).toEqual({ ok: false, error: "Points du talent principal : entier de 1 à 20." });
    expect(err({ tree2: "t:atk", points2: "2" })).toEqual({ ok: false, error: "Les deux talents doivent être différents." });
    expect(err({ tree2: "t:def", points2: "" })).toEqual({ ok: false, error: "Points du second talent : entier non nul de -20 à 20." });
    expect(talismanToForm(TAL)).toEqual({ name: "", tree1: "t:atk", points1: "4", tree2: "t:def", points2: "-3", slots: "1" });
  });
  it("ajout, modification, suppression d'un talisman utilisé", () => {
    const other: Talisman = { ...TAL, id: "t2" };
    expect(upsertTalisman([TAL], other)).toEqual([TAL, other]);
    expect(upsertTalisman([TAL, other], { ...TAL, slots: 3 })).toEqual([{ ...TAL, slots: 3 }, other]);
    const used = mk({}, { talisman: ["d1"] }, { talismanId: "tal", id: "u" });
    const free = mk({}, {}, { id: "f" });
    const saved = addBuild(addBuild(EMPTY_SAVED, used), free);
    expect(buildsUsingTalisman(saved, "tal")).toBe(1);
    const r = deleteTalisman(saved, [TAL, other], "tal");
    expect(r.talismans).toEqual([other]);
    expect(r.saved.builds[0]).toEqual({ ...used, talismanId: null, jewels: { ...used.jewels, talisman: [] } });
    expect(r.saved.builds[1]).toBe(free);
  });
});

describe("builds enregistrés", () => {
  const a = mk({}, {}, { id: "A", name: "Build 1" });
  const b = mk({ Head: "h1" }, { Head: ["d1"] }, { id: "B", name: "Build 3" });
  const c = mk({}, {}, { id: "C", name: "C" });
  it("nom, ajout, duplication, renommage", () => {
    expect(nextBuildName([])).toBe("Build 1");
    expect(nextBuildName([a, b])).toBe("Build 2");
    const s = addBuild(addBuild(EMPTY_SAVED, a), b);
    expect(s.currentId).toBe("B");
    expect(currentBuild(s)).toBe(b);
    const d = duplicateBuild(s, "B", fr, "B2");
    expect(d.builds.map((x) => x.name)).toEqual(["Build 1", "Build 3", "Build 3 (copie)"]);
    expect(d.currentId).toBe("B2");
    expect(d.builds[2].jewels.Head).toEqual(["d1"]);
    expect(d.builds[2].jewels.Head).not.toBe(b.jewels.Head);
    expect(renameBuild(s, "A", "  Nouveau nom ").builds[0].name).toBe("Nouveau nom");
    expect(renameBuild(s, "A", "   ")).toBe(s);
  });
  it("suppression : le build courant passe au voisin", () => {
    const s = { ...addBuild(addBuild(addBuild(EMPTY_SAVED, a), b), c), currentId: "B" };
    expect(deleteBuild(s, "B")).toMatchObject({ currentId: "C", builds: [a, c] });
    expect(deleteBuild({ ...s, currentId: "C" }, "C").currentId).toBe("B");
    expect(deleteBuild(s, "A").currentId).toBe("B");
    expect(deleteBuild(addBuild(EMPTY_SAVED, a), "A")).toEqual({ ...EMPTY_SAVED, builds: [] });
  });
  it("« Essayer dans un build » : pièce d'un autre profil que le build courant : nouveau build", () => {
    const s = addBuild(EMPTY_SAVED, mk({}, {}, { id: "G" }));
    const cur = s.builds[0];
    const other = cur.hunter === "Blade" ? "Gunner" : "Blade";
    const r = placeArmorInBuild(s, { id: "h2", slot: "Head", hunterType: other }, { hunter: cur.hunter, gender: "Male" }, DATA, [], "n2");
    expect(r.conflict).toBe(true);
    expect(r.newBuild).toBe(true);
    expect(r.saved.builds).toHaveLength(2);
    expect(r.saved.currentId).toBe("n2");
    expect(r.saved.builds[1]).toMatchObject({ id: "n2", hunter: other, armor: { Head: "h2" } });
    expect(r.saved.builds[0]).toEqual(cur);
  });
  it("« Essayer dans un build » : nouveau build sans build courant : genre de la pièce si Male/Female, sinon celui du profil", () => {
    const f = placeArmorInBuild(EMPTY_SAVED, { id: "l2", slot: "Legs", hunterType: "Gunner", gender: "Female" }, { hunter: "Blade", gender: "Male" }, DATA, [], "n").saved;
    expect(f.builds[0].gender).toBe("Female");
    const both = placeArmorInBuild(EMPTY_SAVED, { id: "l2", slot: "Legs", hunterType: "Gunner", gender: "Both" }, { hunter: "Blade", gender: "Female" }, DATA, [], "n").saved;
    expect(both.builds[0].gender).toBe("Female");
    const none = placeArmorInBuild(EMPTY_SAVED, { id: "l2", slot: "Legs", hunterType: "Gunner" }, { hunter: "Blade", gender: "Male" }, DATA, [], "n").saved;
    expect(none.builds[0].gender).toBe("Male");
  });
  it("libellés d'armes : le rang puis l'identifiant lèvent les doublons", () => {
    const w = (id: string, nameFr: string, type: string, rank: BuildWeapon["rank"]): BuildWeapon => ({ id, nameFr, type, rank, slots: 0, jpOnly: false });
    const labels = weaponLabels([
      w("mh4u:weapon:1", "Épée", "great_sword", "LR"),
      w("mh4u:weapon:2", "Lancecanon Akantor", "gunlance", "HR"),
      w("mh4u:weapon:3", "Lancecanon Akantor", "gunlance", "G"),
      w("mh4u:weapon:4", "Hache", "sword_and_shield", "HR"),
      w("mh4u:weapon:5", "Hache", "sword_and_shield", "HR"),
    ], fr);
    expect(labels.get("mh4u:weapon:1")).toBe("Épée · Grande épée");
    expect(weaponLabels([w("mh4u:weapon:1", "Blade", "great_sword", "LR")], en).get("mh4u:weapon:1")).toBe("Blade · Great Sword");
    expect(labels.get("mh4u:weapon:2")).toBe("Lancecanon Akantor · Lancecanon · Rang Haut");
    expect(labels.get("mh4u:weapon:3")).toBe("Lancecanon Akantor · Lancecanon · Rang G");
    expect(labels.get("mh4u:weapon:4")).toBe("Hache · Épée et bouclier · Rang Haut · 4");
    expect(new Set(labels.values()).size).toBe(5);
  });
  it("« Essayer dans un build » : build courant, sinon nouveau build au profil de la pièce", () => {
    const fresh = placeArmorInBuild(EMPTY_SAVED, { id: "l2", slot: "Legs", hunterType: "Gunner" }, { hunter: "Blade", gender: "Male" }, DATA, [], "n").saved;
    expect(fresh.currentId).toBe("n");
    expect(fresh.builds[0]).toMatchObject({ id: "n", name: "Build 1", hunter: "Gunner", gender: "Male", armor: { Legs: "l2" } });
    const s = addBuild(EMPTY_SAVED, b);
    const r = placeArmorInBuild(s, { id: "h2", slot: "Head", hunterType: "Blade" }, { hunter: "Blade", gender: "Male" }, DATA, []);
    const placed = r.saved;
    expect(r.removed).toEqual([]);
    expect(r.conflict).toBe(false);
    expect(placed.builds).toHaveLength(1);
    expect(placed.builds[0].armor.Head).toBe("h2");
    expect(placed.builds[0].jewels.Head).toEqual(["d1"]);
    // Pièce à 1 emplacement posée sur une pièce à 3 emplacements portant trois joyaux de taille 1 : deux joyaux retirés.
    const full = addBuild(EMPTY_SAVED, mk({ Head: "h2" }, { Head: ["d1", "d1", "d1"] }, { id: "F" }));
    const fewer = placeArmorInBuild(full, { id: "h1", slot: "Head", hunterType: "Blade" }, { hunter: "Blade", gender: "Male" }, DATA, []);
    expect(fewer.saved.builds[0].armor.Head).toBe("h1");
    expect(fewer.saved.builds[0].jewels.Head).toEqual(["d1"]);
    expect(fewer.removed).toEqual(["Joyau Attaque 1", "Joyau Attaque 1"]);
    expect(defaultBuildProfile({ hunter: "Both", gender: "Female" })).toEqual({ hunter: "Blade", gender: "Female" });
  });
});
