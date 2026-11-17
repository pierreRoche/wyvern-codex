import type { FelyneSkill, FoodIngredient, LabelKind } from "../../data/queries/canteen";
import { labelInfo, viaText, type Canteen, type SkillCombo } from "../../domain/canteen";

/** Les ingrédients n'ont pas de nom français : nom anglais, avec la mention « nom FR à confirmer » tant que non vérifié. */
export function ingredientName(i: FoodIngredient): string {
  return i.nameFrUnverified ? `${i.nameEn} (nom FR à confirmer)` : i.nameFr;
}

export function skillName(s: FelyneSkill): string {
  return s.nameFrUnverified ? `${s.nameFr} (non vérifié)` : s.nameFr;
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
