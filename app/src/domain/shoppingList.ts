import type { ForgePath } from "./forgeTypes";

export interface ShoppingLine { itemId: string; itemName: string; quantity: number }
export interface ShoppingList { items: ShoppingLine[]; zenny: number; incomplete: string[] }

export function shoppingList(paths: ForgePath[]): ShoppingList {
  const seen = new Set<string>();
  const totals = new Map<string, ShoppingLine>();
  let zenny = 0;
  for (const path of paths) {
    for (const step of path.steps) {
      const key = `${step.entityId}:${step.kind}`;
      if (seen.has(key)) continue;
      seen.add(key);
      zenny += step.zenny ?? 0;
      for (const item of step.items) {
        const current = totals.get(item.itemId);
        totals.set(item.itemId, { ...item, quantity: (current?.quantity ?? 0) + item.quantity });
      }
    }
  }
  return {
    items: [...totals.values()].sort((a, b) => a.itemName.localeCompare(b.itemName, "fr")),
    zenny,
    incomplete: paths.filter((p) => !p.complete).map((p) => p.goalId),
  };
}
