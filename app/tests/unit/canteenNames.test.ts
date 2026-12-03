// app/tests/unit/canteenNames.test.ts
import { describe, expect, it } from "vitest";
import type { CanteenData, FelyneSkill, FoodIngredient, FoodRule } from "../../src/data/queries/canteen";
import { combosForSkill, composeMeal, createCanteen } from "../../src/domain/canteen";
import { fr } from "../../src/i18n/fr";
import { en } from "../../src/i18n/en";
import { ingredientName, labelText, mealSkillNote, skillName, skillNameById, viaLabel } from "../../src/modules/canteen/names";

const sk = (n: number) => `mh4u:felyne_skill:${n}`;
const skill = (n: number, nameEn: string, nameFr: string, unverified = false): FelyneSkill =>
  ({ id: sk(n), nameFr, nameFrUnverified: unverified, nameEn, descriptionFr: null, descriptionEn: null });
const rule = (key: string, value: unknown, verified: boolean): FoodRule => ({ key, value: value as FoodRule["value"], source: "src", verified });
const ing = (n: number, nameFr: string, unverified: boolean): FoodIngredient =>
  ({ id: `mh4u:food_ingredient:${n}`, category: "Meat", nameFr, nameFrUnverified: unverified, nameEn: "Raw Meat", level: 0, unlockQuestId: null, unlockQuestNameFr: null });

function build(verified: boolean, lang: "fr" | "en" = "fr") {
  const data: CanteenData = {
    skills: [skill(1, "Daily Skill", "Talent du jour"), skill(10, "Felyne Carver (Lo)", "Dépeceur"), skill(11, "Felyne Carver (Hi)", "Dépeceur+"), skill(45, "Felyne Polisher", "Aiguiseur", true)],
    ingredients: [ing(1, "Viande", false)],
    combos: [
      { id: "mh4u:food_combo:8", number: 8, category1: "Meat", category2: "Fish", cooking: "Fry", bonus: "Attack Up", skills: [sk(10), sk(1), null] },
    ],
    rules: [
      rule("skill_chance", { basis: "sum", thresholds: [{ min: 0, by_slot: [1, 0.5, null] }] }, true),
      rule("skill_upgrades", { basis: "min", upgrades: [{ from: sk(10), to: sk(11), min: 3 }] }, verified),
      rule("daily_skill", { text_fr: "Tirage.", pool: "all" }, verified),
    ],
    labels: [{ kind: "category", nameEn: "Meat", nameFr: "Viande", nameFrUnverified: false }, { kind: "cooking", nameEn: "Fry", nameFr: "Friture", nameFrUnverified: true }],
  };
  return createCanteen(data, new Map(), lang);
}

describe("names.ts", () => {
  it("ingredientName, skillName, skillNameById", () => {
    expect(ingredientName(ing(1, "Viande", false), "fr", fr)).toBe("Viande");
    expect(ingredientName(ing(2, "Viande", true), "fr", fr)).toBe("Raw Meat (nom FR à confirmer)");
    expect(skillName(skill(1, "A", "Nom"), "fr", fr)).toBe("Nom");
    expect(skillName(skill(1, "A", "Nom", true), "fr", fr)).toBe("Nom (non vérifié)");
    const c = build(true);
    expect(skillNameById(c, sk(45), fr)).toBe("Aiguiseur (non vérifié)");
    expect(skillNameById(c, "inconnu", fr)).toBe("inconnu");
  });

  it("labelText : vérifié, non vérifié, absent", () => {
    const c = build(true);
    expect(labelText(c, "category", "Meat", fr)).toBe("Viande");
    expect(labelText(c, "cooking", "Fry", fr)).toBe("Friture (non vérifié)");
    expect(labelText(c, "bonus", "Attack Up", fr)).toBe("Attack Up (non vérifié)");
  });

  it("viaLabel : « non vérifié » seulement pour une règle non vérifiée", () => {
    for (const verified of [true, false]) {
      const c = build(verified);
      const [direct, upgrade] = [sk(10), sk(11)].map((id) => combosForSkill(c, id)[0]);
      expect(viaLabel(c, direct, fr)).toBe("talent du repas");
      expect(viaLabel(c, upgrade, fr).endsWith("(non vérifié)")).toBe(!verified);
    }
    const c = build(false);
    const viaDaily = combosForSkill(c, sk(11)).find((e) => e.via === "daily")!;
    expect(viaLabel(c, viaDaily, fr)).toBe("si « Talent du jour » tombe sur ce talent (non vérifié)");
  });

  it("mealSkillNote : talent amélioré et talent du jour", () => {
    for (const verified of [true, false]) {
      const c = build(verified);
      const mark = verified ? "" : " (non vérifié)";
      const meal = composeMeal(c, "Meat", "Fish", "Fry", [3, 3]);
      const [first, second] = meal.skills;
      expect(first.upgradedFrom).not.toBeNull();
      expect(mealSkillNote(c, first, fr)).toBe(`amélioration de « Dépeceur »${mark}`);
      expect(second.daily).toBe(true);
      expect(mealSkillNote(c, second, fr)).toBe(`talent tiré au hasard chaque jour (voir les règles)${mark}`);
      const plain = composeMeal(c, "Meat", "Fish", "Fry", [0, 0]).skills[0];
      expect(mealSkillNote(c, plain, fr)).toBe("");
    }
  });

  it("en anglais : nom anglais, pas de mention « nom FR », « unverified » seulement pour les règles", () => {
    expect(ingredientName(ing(2, "Viande", true), "en", en)).toBe("Raw Meat");
    expect(ingredientName(ing(2, "Viande", true), "fr", fr)).toBe("Raw Meat (nom FR à confirmer)");
    const c = build(false, "en");
    expect(skillNameById(c, sk(45), en)).toBe("Felyne Polisher");
    expect(labelText(c, "cooking", "Fry", en)).toBe("Fry");
    const viaDaily = combosForSkill(c, sk(11)).find((e) => e.via === "daily")!;
    expect(viaLabel(c, viaDaily, en)).toBe("if « Daily Skill » lands on this skill (unverified)");
    const first = composeMeal(c, "Meat", "Fish", "Fry", [3, 3]).skills[0];
    expect(mealSkillNote(c, first, en)).toBe("upgrade of « Felyne Carver (Lo) » (unverified)");
  });
});
