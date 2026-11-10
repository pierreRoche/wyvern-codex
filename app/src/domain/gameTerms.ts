// app/src/domain/gameTerms.ts
import type { SourceKind } from "./dropChance";

export type Rank = "LR" | "HR" | "G";
export type Hub = "guild" | "caravan" | "event";

export const RANK_ORDER: Rank[] = ["LR", "HR", "G"];
export const RANK_LABELS: Record<Rank, string> = { LR: "Inf.", HR: "Sup.", G: "G" };
export const HUB_ORDER: Hub[] = ["guild", "caravan", "event"];
export const HUB_LABELS: Record<Hub, string> = { guild: "Guilde", caravan: "Caravane", event: "Événement" };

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
