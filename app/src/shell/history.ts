import type { EntityKind } from "../data/search";

export type Route =
  | { view: "list"; kind: EntityKind }
  | { view: "entity"; id: string }
  | { view: "comparator" }
  | { view: "collection"; tab: "weapons" | "armor"; focus: string | null }
  | { view: "farm" }
  | { view: "progression" }
  | { view: "builds" }
  | { view: "canteen" }
  | { view: "home" };

export interface History {
  entries: Route[];
  index: number;
}

export function push(h: History, r: Route): History {
  return { entries: [...h.entries.slice(0, h.index + 1), r], index: h.index + 1 };
}

export function back(h: History): History {
  return h.index > 0 ? { ...h, index: h.index - 1 } : h;
}

export function forward(h: History): History {
  return h.index < h.entries.length - 1 ? { ...h, index: h.index + 1 } : h;
}

export function current(h: History): Route {
  return h.entries[h.index];
}
