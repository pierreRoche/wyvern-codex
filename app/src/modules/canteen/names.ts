import type { FoodIngredient, LabelKind } from "../../data/queries/canteen";
import { labelInfo, skillName, viaText, type Canteen, type MealSkill, type SkillCombo } from "../../domain/canteen";

export { skillName };

/** Les ingrédients n'ont pas de nom français : nom anglais, avec la mention « nom FR à confirmer » tant que non vérifié. */
export function ingredientName(i: FoodIngredient): string {
  return i.nameFrUnverified ? `${i.nameEn} (nom FR à confirmer)` : i.nameFr;
}

export function skillNameById(c: Canteen, id: string): string {
  const s = c.skills.get(id);
  return s ? skillName(s) : id;
}

/** Libellé de catégorie, cuisson ou bonus, marqué « non vérifié » quand son nom français l'est. */
export function labelText(c: Canteen, kind: LabelKind, nameEn: string): string {
  const l = labelInfo(c, kind, nameEn);
  return l.unverified ? `${l.name} (non vérifié)` : l.name;
}

/** « Via » d'une combinaison, avec « (non vérifié) » quand la règle utilisée (amélioration ou talent du jour) ne l'est pas. */
export function viaLabel(c: Canteen, e: SkillCombo): string {
  const text = viaText(c, e);
  const unverified = (e.via === "upgrade" && c.rules.upgrades?.verified === false)
    || (e.via === "daily" && c.rules.daily?.verified === false);
  return unverified ? `${text} (non vérifié)` : text;
}

/** Note d'un talent du repas composé : amélioration ou talent du jour, « (non vérifié) » si la règle utilisée l'est ; « » sinon. */
export function mealSkillNote(c: Canteen, s: MealSkill): string {
  const mark = (rule: { verified: boolean } | null) => (rule?.verified === false ? " (non vérifié)" : "");
  const notes: string[] = [];
  if (s.upgradedFrom !== null) notes.push(`amélioration de « ${skillName(s.upgradedFrom)} »${mark(c.rules.upgrades)}`);
  if (s.daily) notes.push(`talent tiré au hasard chaque jour (voir les règles)${mark(c.rules.daily)}`);
  return notes.join(" · ");
}
