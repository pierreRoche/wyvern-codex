// app/tests/unit/canteen.test.ts
import { describe, expect, it } from "vitest";
import type { CanteenData, FelyneSkill, FoodCombo, FoodIngredient, FoodRule, SkillSlots } from "../../src/data/queries/canteen";
import {
  bonusText, categories, chanceLabel, chooseIngredient, combosForSkill, composeMeal, cookings, createCanteen, dailySkillName,
  findCombo, ingredientsUnlockedBy, label, labelInfo, splitCombos, levelCondition, levelValue, parseRules, searchSkills, slotChance, unlockedCount, viaText,
  type Meal, type SkillCombo,
} from "../../src/domain/canteen";
import { fr } from "../../src/i18n/fr";
import { en } from "../../src/i18n/en";

const sk = (n: number) => `mh4u:felyne_skill:${n}`;
const qu = (n: number) => `mh4u:quest:${n}`;
const ig = (n: number) => `mh4u:food_ingredient:${n}`;
const skill = (n: number, nameEn: string, nameFr: string): FelyneSkill =>
  ({ id: sk(n), nameFr, nameFrUnverified: false, nameEn, descriptionFr: null, descriptionEn: null });
const ing = (n: number, category: string, nameFr: string, level: number, quest: number | null): FoodIngredient => ({
  id: ig(n), category, nameFr, nameFrUnverified: true, nameEn: nameFr, level,
  unlockQuestId: quest === null ? null : qu(quest), unlockQuestNameFr: quest === null ? null : `Q${quest}`,
});
const combo = (n: number, category1: string, category2: string, cooking: string, bonus: string, s: (number | null)[]): FoodCombo => ({
  id: `mh4u:food_combo:${n}`, number: n, category1, category2, cooking, bonus,
  skills: s.map((x) => (x === null ? null : sk(x))) as SkillSlots,
});

// Seuils de chance volontairement dans le désordre (le domaine les trie).
const RULES: FoodRule[] = [
  { key: "bonus_size", value: { basis: "sum", thresholds: [{ min: 0, size_fr: "(P)" }, { min: 2, size_fr: "(M)" }, { min: 5, size_fr: "(G)" }] }, source: "src", verified: true },
  { key: "daily_skill", value: { text_fr: "Un talent tiré chaque jour.", pool: "all" }, source: "src", verified: true },
  { key: "note:nombre", value: { title_fr: "Nombre d'ingrédients", text_fr: "Sans effet." }, source: "src", verified: true },
  { key: "skill_chance", value: { basis: "sum", thresholds: [{ min: 4, by_slot: [1, 0.75, 0.25] }, { min: 0, by_slot: [1, 0.5, null] }] }, source: "src", verified: true },
  { key: "skill_upgrades", value: { basis: "min", upgrades: [{ from: sk(10), to: sk(11), min: 3 }] }, source: "src", verified: true },
  { key: "tipsy", value: { text_fr: "Effet de l'alcool." }, source: "", verified: false },
];
// Viande : 1 (niv. 0, d'emblée), 2 (niv. 1, quête 214), 4 (niv. 3, quête 271) ; Poisson : 5 (niv. 0), 6 (niv. 1, quête 40).
const DATA: CanteenData = {
  skills: [skill(1, "Daily Skill", "Talent du jour"), skill(10, "Felyne Carver (Lo)", "Dépeceur"), skill(11, "Felyne Carver (Hi)", "Dépeceur+"),
    skill(45, "Felyne Polisher", "Aiguiseur"), skill(67, "Unlucky Cat", "Chat malchanceux")],
  ingredients: [ing(1, "Meat", "Viande A", 0, null), ing(2, "Meat", "Viande B", 1, 214), ing(4, "Meat", "Viande D", 3, 271),
    ing(5, "Fish", "Poisson A", 0, null), ing(6, "Fish", "Poisson B", 1, 40)],
  combos: [combo(5, "Meat", "Fish", "Saute", "Attack Up", [45, 1, null]), combo(8, "Meat", "Fish", "Fry", "Attack Up", [10, 11, null]),
    combo(25, "Fish", "Fish", "Saute", "Fire Res Up", [11, null, null]), combo(30, "Meat", "Meat", "Stew", "Attack Up", [67, 10, null])],
  rules: RULES,
  labels: [{ kind: "category", nameEn: "Meat", nameFr: "Viande", nameFrUnverified: false }, { kind: "category", nameEn: "Fish", nameFr: "Poisson", nameFrUnverified: false },
    { kind: "cooking", nameEn: "Saute", nameFr: "Sauté", nameFrUnverified: false }, { kind: "bonus", nameEn: "Attack Up", nameFr: "Attaque +", nameFrUnverified: false }],
};
const C = createCanteen(DATA, new Map(), "fr");
const rows = (list: SkillCombo[]) => list.map((e) => [e.combo.number, e.slot, e.via, e.chance]);
const mealRows = (m: Meal) => m.skills.map((s) => [s.slot, s.skill.id, s.upgradedFrom?.id ?? null, s.daily, s.chance]);

describe("règles", () => {
  it("lues et triées ; formes invalides ignorées", () => {
    const r = parseRules(RULES);
    expect(r.chance!.thresholds.map((t) => t.min)).toEqual([0, 4]);
    expect(r.chance!.thresholds[0].bySlot).toEqual([1, 0.5, null]);
    expect(r.bonusSize!.thresholds[2]).toEqual({ min: 5, sizeFr: "(G)" });
    expect(r.upgrades!.upgrades).toEqual([{ from: sk(10), to: sk(11), min: 3 }]);
    expect(r.daily).toEqual({ source: "src", verified: true, textFr: "Un talent tiré chaque jour.", pool: "all" });
    expect(r.tipsy).toMatchObject({ textFr: "Effet de l'alcool.", verified: false });
    expect(r.notes).toEqual([{ key: "note:nombre", titleFr: "Nombre d'ingrédients", textFr: "Sans effet.", source: "src", verified: true }]);
    expect(parseRules([{ key: "skill_chance", value: { basis: "moyenne", thresholds: [{ min: 0, by_slot: [1] }] }, source: "", verified: false }]).chance).toBeNull();
    expect(parseRules([{ key: "bonus_size", value: "x", source: "", verified: false }]).bonusSize).toBeNull();
  });

  it("textes dans la langue active, repli sur le français", () => {
    const rules: FoodRule[] = [
      { key: "daily_skill", value: { text_fr: "Un talent par jour.", text_en: "A skill each day.", pool: "all" }, source: "s", verified: true },
      { key: "tipsy", value: { text_fr: "Alcool.", text_en: "Booze." }, source: "", verified: false },
      { key: "note:a", value: { title_fr: "Titre", title_en: "Title", text_fr: "Texte", text_en: "Text" }, source: "s", verified: true },
      { key: "note:b", value: { title_fr: "Seul", text_fr: "Français seul" }, source: "s", verified: true },
    ];
    const e = createCanteen({ ...DATA, rules }, new Map(), "en").rules;
    expect(e.daily!.textFr).toBe("A skill each day.");
    expect(e.tipsy!.textFr).toBe("Booze.");
    expect(e.notes.map((n) => [n.titleFr, n.textFr])).toEqual([["Title", "Text"], ["Seul", "Français seul"]]);
    const f = createCanteen({ ...DATA, rules }, new Map(), "fr").rules;
    expect(f.daily!.textFr).toBe("Un talent par jour.");
    expect(f.notes.map((n) => [n.titleFr, n.textFr])).toEqual([["Titre", "Texte"], ["Seul", "Français seul"]]);
    expect(parseRules(rules).daily!.textFr).toBe("Un talent par jour.");
  });

  it("valeur de niveau et seuils", () => {
    expect(levelValue("none", [1, 3])).toBe(0);
    expect(levelValue("sum", [1, 3])).toBe(4);
    expect(levelValue("min", [1, 3])).toBe(1);
    expect(levelValue("max", [1, 3])).toBe(3);
    expect(levelCondition("none", 0, fr)).toBe("toujours");
    expect(levelCondition("sum", 4, fr)).toBe("somme des niveaux ≥ 4");
    expect(slotChance(C.rules, 1, [1, 3])).toBe(0.75); // somme 4 → seuil 4
    expect(slotChance(C.rules, 2, [0, 1])).toBeNull(); // somme 1 → seuil 0, emplacement 3 inconnu
    expect(slotChance(C.rules, 1, null)).toBe(0.75); // meilleure chance connue
    expect(slotChance(C.rules, 2, null)).toBe(0.25);
    expect(slotChance(parseRules([]), 0, [3, 3])).toBeNull();
  });

  it("libellés de chance", () => {
    expect(chanceLabel(C, 1, fr)).toBe("garanti");
    expect(chanceLabel(C, 0.75, fr)).toBe("chance 75 %");
    expect(chanceLabel(C, null, fr)).toBe("chance non vérifiée");
    const unverified = createCanteen({ ...DATA, rules: [{ ...RULES[3], verified: false }] }, new Map(), "fr");
    expect(chanceLabel(unverified, 0.5, fr)).toBe("chance 50 % (non vérifié)");
  });
});

describe("combinaisons d'un talent", () => {
  it("classées : garanti, chance décroissante, direct avant amélioration, talent du jour en dernier", () => {
    // Dépeceur+ (11) : direct en 25 (empl. 1, chance 1) et en 8 (empl. 2, meilleure chance 0,75) ;
    // amélioration de Dépeceur (10) en 8 (empl. 1, chance 1) et en 30 (empl. 2, 0,75) ; talent du jour en 5 (empl. 2).
    const list = combosForSkill(C, sk(11));
    expect(rows(list)).toEqual([
      [25, 0, "direct", 1], [8, 0, "upgrade", 1], [8, 1, "direct", 0.75], [30, 1, "upgrade", 0.75], [5, 1, "daily", null],
    ]);
    expect(list[1]).toMatchObject({ fromSkillId: sk(10), minLevel: 3 });
    expect(viaText(C, list[0], fr)).toBe("talent du repas");
    expect(viaText(C, list[1], fr)).toBe("amélioration de « Dépeceur » (plus petit niveau ≥ 3)");
    expect(viaText(C, list[4], fr)).toBe("si « Talent du jour » tombe sur ce talent");
    expect(dailySkillName(C, fr)).toBe("Talent du jour");
    const unvDaily = createCanteen({ ...DATA, skills: DATA.skills.map((x) => (x.id === sk(1) ? { ...x, nameFrUnverified: true } : x)) }, new Map(), "fr");
    expect(dailySkillName(unvDaily, fr)).toBe("Talent du jour (non vérifié)");
  });

  it("sans règle : talents listés seulement, dans l'ordre GHS ; talent inconnu : aucune", () => {
    const bare = createCanteen({ ...DATA, rules: [] }, new Map(), "fr");
    expect(rows(combosForSkill(bare, sk(11)))).toEqual([[8, 1, "direct", null], [25, 0, "direct", null]]);
    expect(combosForSkill(bare, sk(999))).toEqual([]);
  });

  it("talent du jour limité à une liste", () => {
    const pool = createCanteen({ ...DATA, rules: [{ key: "daily_skill", value: { text_fr: "x", pool: [sk(45)] }, source: "s", verified: true }] }, new Map(), "fr");
    expect(rows(combosForSkill(pool, sk(11)))).toEqual([[8, 1, "direct", null], [25, 0, "direct", null]]);
    expect(rows(combosForSkill(pool, sk(45)))).toEqual([[5, 0, "direct", null], [5, 1, "daily", null]]);
  });
});

describe("repas composé", () => {
  it("ordre des catégories indifférent ; combinaison absente", () => {
    expect(findCombo(C, "Fish", "Meat", "Fry")?.number).toBe(8);
    expect(findCombo(C, "Meat", "Fish", "Fry")?.number).toBe(8);
    expect(findCombo(C, "Meat", "Fish", "Steam")).toBeNull();
    expect(composeMeal(C, "Meat", "Fish", "Steam", [0, 0])).toEqual({ combo: null, bonusSize: null, skills: [] });
  });

  it("taille du bonus et chances selon le niveau ; amélioration", () => {
    // Niveaux 1 et 3 : somme 4 → bonus (M), chances [1, 0,75] ; plus petit niveau 1 < 3 → pas d'amélioration.
    const m1 = composeMeal(C, "Fish", "Meat", "Fry", [1, 3]);
    expect(m1.combo?.number).toBe(8);
    expect(m1.bonusSize).toBe("(M)");
    expect(mealRows(m1)).toEqual([[0, sk(10), null, false, 1], [1, sk(11), null, false, 0.75]]);
    // Niveaux 3 et 3 : somme 6 → (G) ; plus petit niveau 3 → Dépeceur devient Dépeceur+.
    const m2 = composeMeal(C, "Meat", "Fish", "Fry", [3, 3]);
    expect(m2.bonusSize).toBe("(G)");
    expect(mealRows(m2)).toEqual([[0, sk(11), sk(10), false, 1], [1, sk(11), null, false, 0.75]]);
    // Niveaux 0 et 0 : (P) ; talent du jour en emplacement 2, chance 0,5.
    const m3 = composeMeal(C, "Meat", "Fish", "Saute", [0, 0]);
    expect(bonusText(C, m3, fr)).toBe("Attaque + (P)");
    expect(mealRows(m3)).toEqual([[0, sk(45), null, false, 1], [1, sk(1), null, true, 0.5]]);
  });

  it("niveaux inconnus ou règle absente : taille non vérifiée", () => {
    const m = composeMeal(C, "Meat", "Fish", "Fry", null);
    expect(m.bonusSize).toBeNull();
    expect(bonusText(C, m, fr)).toBe("Attaque + (taille non vérifiée)");
    expect(mealRows(m)).toEqual([[0, sk(10), null, false, 1], [1, sk(11), null, false, 0.75]]);
    const bare = createCanteen({ ...DATA, rules: [] }, new Map(), "fr");
    // Libellé de bonus absent de food_labels : repli anglais, donc marqué « non vérifié ».
    expect(bonusText(bare, composeMeal(bare, "Fish", "Fish", "Saute", [3, 3]), fr)).toBe("Fire Res Up (non vérifié) (taille non vérifiée)");
  });

  it("libellé de bonus non vérifié : marqué dans le texte du bonus", () => {
    const unv = createCanteen({ ...DATA, labels: DATA.labels.map((l) => (l.nameEn === "Attack Up" ? { ...l, nameFrUnverified: true } : l)) }, new Map(), "fr");
    expect(bonusText(unv, composeMeal(unv, "Meat", "Fish", "Saute", [0, 0]), fr)).toBe("Attaque + (non vérifié) (P)");
  });
});

describe("ingrédients", () => {
  it("débloqués d'emblée, puis après une quête faite (« objectif » ne compte pas)", () => {
    expect([...C.unlocked]).toEqual([ig(1), ig(5)]);
    expect(unlockedCount(C)).toEqual({ unlocked: 2, total: 5 });
    const after = createCanteen(DATA, new Map([[qu(214), "done"], [qu(40), "goal"]]), "fr");
    expect([...after.unlocked]).toEqual([ig(1), ig(2), ig(5)]);
    expect(unlockedCount(after)).toEqual({ unlocked: 3, total: 5 });
    expect(ingredientsUnlockedBy(C, qu(214)).map((i) => i.id)).toEqual([ig(2)]);
    expect(ingredientsUnlockedBy(C, qu(1))).toEqual([]);
  });

  it("choix par défaut : le meilleur débloqué ; choix explicite conservé s'il est de la catégorie", () => {
    expect(chooseIngredient(C, "Meat", null)?.id).toBe(ig(1));
    const after = createCanteen(DATA, new Map([[qu(214), "done"]]), "fr");
    expect(chooseIngredient(after, "Meat", null)?.id).toBe(ig(2));
    expect(chooseIngredient(C, "Meat", ig(4))?.id).toBe(ig(4));
    expect(chooseIngredient(C, "Meat", ig(5))?.id).toBe(ig(1));
    expect(chooseIngredient(C, "Grain", null)).toBeNull();
  });

  it("catégories, cuissons, libellés, recherche de talent", () => {
    expect(categories(C)).toEqual(["Meat", "Fish"]);
    expect(cookings(C)).toEqual(["Saute", "Fry", "Stew"]);
    expect(label(C, "category", "Meat")).toBe("Viande");
    expect(label(C, "bonus", "Fire Res Up")).toBe("Fire Res Up");
    expect(searchSkills(C, "depeceur").map((s) => s.nameFr)).toEqual(["Dépeceur", "Dépeceur+"]);
    expect(searchSkills(C, "Carver (Hi)").map((s) => s.nameFr)).toEqual(["Dépeceur+"]);
    expect(searchSkills(C, "  ")).toEqual([]);
    // Le méta-talent « Talent du jour » n'est pas un talent à chercher.
    expect(searchSkills(C, "talent du jour")).toEqual([]);
    expect(searchSkills(C, "daily")).toEqual([]);
  });
});

describe("décisions du joueur : talent du jour, noms à confirmer, règles absentes", () => {
  // Données réelles : ni amélioration, ni taille de bonus, ni pompette ; talent du jour sur tout l'ensemble.
  const real = createCanteen({ ...DATA, rules: RULES.filter((r) => r.key === "skill_chance" || r.key === "daily_skill") }, new Map(), "fr");

  it("un talent joignable seulement par le talent du jour : groupe direct vide", () => {
    // Dépeceur+ (11) reste listé en 8 et 25 ; Aiguiseur (45) est listé en 5 : seul le talent du jour (1) manque d'entrées directes.
    const g = splitCombos(combosForSkill(real, sk(11)));
    expect(g.direct.map((e) => [e.combo.number, e.via])).toEqual([[25, "direct"], [8, "direct"]]);
    expect(g.daily.map((e) => [e.combo.number, e.slot, e.via, e.chance])).toEqual([[5, 1, "daily", null]]);
    // Chat malchanceux (67) : listé en 30 ; le talent du jour y arrive aussi via la combinaison 5 (empl. 2).
    const unlucky = splitCombos(combosForSkill(real, sk(67)));
    expect(unlucky.direct.map((e) => e.combo.number)).toEqual([30]);
    expect(unlucky.daily.map((e) => e.combo.number)).toEqual([5]);
    // Aucune combinaison directe : tout est dans le groupe « talent du jour ».
    const only = createCanteen({ ...DATA, combos: DATA.combos.filter((k) => k.number !== 8 && k.number !== 25), rules: real.data.rules }, new Map(), "fr");
    const s = splitCombos(combosForSkill(only, sk(11)));
    expect(s.direct).toEqual([]);
    expect(s.daily).toHaveLength(1);
  });

  it("règles absentes : taille, amélioration inconnues ; talent du jour jamais cherché pour lui-même", () => {
    expect(real.rules.bonusSize).toBeNull();
    expect(real.rules.upgrades).toBeNull();
    expect(real.rules.tipsy).toBeNull();
    expect(splitCombos(combosForSkill(real, sk(1))).daily).toEqual([]);
    const m = composeMeal(real, "Meat", "Fish", "Fry", [3, 3]);
    expect(m.bonusSize).toBeNull();
    expect(mealRows(m)).toEqual([[0, sk(10), null, false, 1], [1, sk(11), null, false, 0.75]]);
  });

  it("le drapeau « nom FR à confirmer » est transmis", () => {
    const flagged = createCanteen({ ...DATA, labels: [{ kind: "cooking", nameEn: "Fry", nameFr: "Fry", nameFrUnverified: true }] }, new Map(), "fr");
    expect(labelInfo(flagged, "cooking", "Fry")).toEqual({ name: "Fry", unverified: true });
    expect(labelInfo(C, "category", "Meat")).toEqual({ name: "Viande", unverified: false });
    expect(labelInfo(C, "bonus", "Fire Res Up")).toEqual({ name: "Fire Res Up", unverified: true });
    expect(C.data.ingredients.every((i) => i.nameFrUnverified)).toBe(true);
  });
});

describe("anglais", () => {
  const E = createCanteen(DATA, new Map(), "en");
  it("noms, libellés et textes du domaine en anglais, sans mention « nom FR »", () => {
    expect(levelCondition("none", 0, en)).toBe("always");
    expect(levelCondition("min", 3, en)).toBe("lowest level ≥ 3");
    expect(chanceLabel(E, 1, en)).toBe("guaranteed");
    expect(chanceLabel(E, 0.75, en)).toBe("75% chance");
    expect(chanceLabel(E, null, en)).toBe("chance unverified");
    expect(dailySkillName(E, en)).toBe("Daily Skill");
    expect(dailySkillName(createCanteen({ ...DATA, skills: [] }, new Map(), "en"), en)).toBe("Daily skill");
    const list = combosForSkill(E, sk(11));
    expect(viaText(E, list[1], en)).toBe("upgrade of “Felyne Carver (Lo)” (lowest level ≥ 3)");
    expect(viaText(E, list[4], en)).toBe("if “Daily Skill” lands on this skill");
    expect(viaText(E, list[0], en)).toBe("meal skill");
    expect(label(E, "category", "Meat")).toBe("Meat");
    expect(labelInfo(E, "bonus", "Fire Res Up")).toEqual({ name: "Fire Res Up", unverified: false });
    expect(bonusText(E, composeMeal(E, "Meat", "Fish", "Saute", [0, 0]), en)).toBe("Attack Up (P)");
    expect(bonusText(E, composeMeal(E, "Meat", "Fish", "Fry", null), en)).toBe("Attack Up (size unverified)");
    expect(searchSkills(E, "carver").map((s) => s.nameEn)).toEqual(["Felyne Carver (Hi)", "Felyne Carver (Lo)"]);
  });
});
