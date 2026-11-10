import type { EntityKind } from "../data/search";

export const KIND_LABELS: Record<EntityKind, { full: string; short: string }> = {
  monster: { full: "Monstres", short: "Mon." },
  quest: { full: "Quêtes", short: "Qu." },
  item: { full: "Objets", short: "Obj." },
  weapon: { full: "Armes", short: "Arm." },
  skill: { full: "Talents", short: "Tal." },
};

export const KIND_ORDER: EntityKind[] = ["monster", "quest", "item", "weapon", "skill"];
