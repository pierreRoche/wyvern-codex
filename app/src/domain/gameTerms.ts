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

/**
 * Option du filtre d'étoiles, commun à tous les lieux : « ★8 (Guilde G★1) ». La numérotation G★ ne vaut que pour la
 * Guilde et les événements ; une quête Caravane ★8 ou ★9 reste au rang supérieur (le filtre de rang les distingue).
 */
export function filterStarsLabel(stars: number): string {
  return stars >= G_RANK_FIRST_STARS ? `★${stars} (Guilde G★${stars - G_RANK_FIRST_STARS + 1})` : `★${stars}`;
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
