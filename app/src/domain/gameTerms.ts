// app/src/domain/gameTerms.ts
import type { SourceKind } from "./dropChance";

export type Rank = "LR" | "HR" | "G";
export type Hub = "guild" | "caravan" | "event";

export const RANK_ORDER: Rank[] = ["LR", "HR", "G"];
export const RANK_LABELS: Record<Rank, string> = { LR: "Inf.", HR: "Sup.", G: "G" };
export const HUB_ORDER: Hub[] = ["guild", "caravan", "event"];
export const HUB_LABELS: Record<Hub, string> = { guild: "Guilde", caravan: "Caravane", event: "Événement" };

/** Premier niveau d'étoiles du Rang G à la Guilde et aux événements (GHS et Kiranico numérotent G★1–G★3 en ★8–★10). */
export const G_RANK_FIRST_STARS = 8;

/** Libellé d'étoiles tel que le jeu l'affiche : « G★1 » pour la Guilde ★8, « ★5 » sinon. La Caravane n'a pas de Rang G. */
export function starsLabel(hub: string, stars: number): string {
  return (hub === "guild" || hub === "event") && stars >= G_RANK_FIRST_STARS ?`G★${stars - G_RANK_FIRST_STARS + 1}` : `★${stars}`;
}

/** Niveau Guilde équivalent de chaque niveau Caravane ★1…★10 (correspondance donnée par le joueur). */
const CARAVAN_TO_GUILD = [1, 1, 1, 2, 3, 3, 4, 5, 6, 7];
/** Premier niveau Guilde du rang supérieur. */
const GUILD_HR_FIRST_STARS = 4;

/**
 * Niveau de progression d'une quête sur l'échelle de la Guilde (★1…★7, puis G★1…G★3 numérotés 8…10).
 * La Caravane suit sa propre numérotation : elle est convertie. Exceptions :
 * - Caravane ★6 aux matériaux du rang supérieur → premier niveau Guilde du rang supérieur (★4) ;
 * - Caravane ★10 au rang G → le niveau G★ qui la débloque (`gUnlock`, ex. « Guilde G★2 ouverte » → 9), G★1 à défaut.
 */
export function guildLevel(hub: string, stars: number, rank: Rank, gUnlock: number | null): number {
  if (hub !== "caravan") return stars;
  if (rank === "G") return gUnlock ?? G_RANK_FIRST_STARS;
  const level = CARAVAN_TO_GUILD[Math.min(CARAVAN_TO_GUILD.length, Math.max(1, stars)) - 1];
  return rank === "HR" ? Math.max(level, GUILD_HR_FIRST_STARS) : level;
}

/** Option du filtre de niveau, sur l'échelle de la Guilde : « ★5 », puis « G★1 » pour 8. */
export function filterStarsLabel(level: number): string {
  return level >= G_RANK_FIRST_STARS ? `G★${level - G_RANK_FIRST_STARS + 1}` : `★${level}`;
}

const BODY_CARVES = new Set(["body_carve", "upper_body_carve", "lower_body_carve"]);

export function sourceKindOf(condition: string, conditionKind: string): SourceKind {
  switch (conditionKind) {
    case "carve":
      if (BODY_CARVES.has(condition)) return "body_carve";
      return condition === "tail_carve" ? "tail_carve" : "other_carve";
    case "break":
      return "break";
    case "capture":
      return "capture";
    case "shiny":
      return "shiny";
    default:
      return "other";
  }
}

const ORDER: SourceKind[] = ["body_carve", "tail_carve", "other_carve", "break", "capture", "shiny", "other", "reward", "gathering"];

export function conditionOrder(kind: SourceKind): number {
  return ORDER.indexOf(kind);
}

/** « Blesser tête » → « Tête ». */
export function partName(conditionFr: string): string {
  const part = conditionFr.replace(/^(Blesser|Casser)\s+/i, "");
  return part.charAt(0).toLocaleUpperCase("fr") + part.slice(1);
}
