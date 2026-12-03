import type { FoodIngredient, LabelKind } from "../../data/queries/canteen";
import { labelInfo, skillName, viaText, type Canteen, type MealSkill, type SkillCombo } from "../../domain/canteen";
import type { Messages } from "../../i18n";
import { pickName, type Lang } from "../../i18n/lang";

export { skillName };

/** Les ingrédients n'ont pas de nom français : en français, nom anglais avec la mention « nom FR à confirmer » tant que non vérifié ; en anglais, nom anglais. */
export function ingredientName(i: FoodIngredient, lang: Lang, t: Messages): string {
  if (lang === "en") return pickName(lang, i.nameFr, i.nameEn).main;
  return i.nameFrUnverified ? `${i.nameEn}${t.canteen.nameToConfirmSuffix}` : i.nameFr;
}

export function skillNameById(c: Canteen, id: string, t: Messages): string {
  const s = c.skills.get(id);
  return s ? skillName(s, c.lang, t) : id;
}

/** Libellé de catégorie, cuisson ou bonus, marqué « non vérifié » quand son nom français l'est (français seulement). */
export function labelText(c: Canteen, kind: LabelKind, nameEn: string, t: Messages): string {
  const l = labelInfo(c, kind, nameEn);
  return l.unverified ? `${l.name}${t.canteen.unverifiedSuffix}` : l.name;
}

/** « Via » d'une combinaison, avec « (non vérifié) » quand la règle utilisée (amélioration ou talent du jour) ne l'est pas. */
export function viaLabel(c: Canteen, e: SkillCombo, t: Messages): string {
  const text = viaText(c, e, t);
  const unverified = (e.via === "upgrade" && c.rules.upgrades?.verified === false)
    || (e.via === "daily" && c.rules.daily?.verified === false);
  return unverified ? `${text}${t.canteen.unverifiedSuffix}` : text;
}

/** Note d'un talent du repas composé : amélioration ou talent du jour, « (non vérifié) » si la règle utilisée l'est ; « » sinon. */
export function mealSkillNote(c: Canteen, s: MealSkill, t: Messages): string {
  const mark = (rule: { verified: boolean } | null) => (rule?.verified === false ? t.canteen.unverifiedSuffix : "");
  const notes: string[] = [];
  if (s.upgradedFrom !== null) notes.push(`${t.canteen.mealUpgradeOf(skillName(s.upgradedFrom, c.lang, t))}${mark(c.rules.upgrades)}`);
  if (s.daily) notes.push(`${t.canteen.mealDaily}${mark(c.rules.daily)}`);
  return notes.join(" · ");
}
