import type { EntityKind } from "../data/search";

/** Groupes de la recherche Ctrl+K, dans l'ordre. */
export const KIND_ORDER: EntityKind[] = ["monster", "quest", "item", "weapon", "armor", "skill", "skilltree"];
/** Catégories de la barre latérale (les arbres de talent se trouvent par les talents, les armures et Ctrl+K). */
export const SIDEBAR_KINDS: EntityKind[] = ["monster", "quest", "item", "weapon", "armor", "skill"];
