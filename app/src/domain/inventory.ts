// app/src/domain/inventory.ts
import type { Lang } from "../i18n/lang";
import type { ShoppingLine } from "./shoppingList";

export type Inventory = Readonly<Record<string, number>>;
export type MarginId = "none" | "careful" | "large";

/** Les libellés des marges sont dans le dictionnaire (`t.farm.margin`). */
export const MARGINS: Record<MarginId, { factor: number }> = {
  none: { factor: 1 },
  careful: { factor: 1.5 },
  large: { factor: 2 },
};
export const DEFAULT_MARGIN: MarginId = "careful";

const NUMBER = /^-?\d+([.,]\d+)?$/;

/** Quantité saisie : arrondie (,5 vers le haut), négatif → 0, au-delà du besoin → besoin ; null si ce n'est pas un nombre. */
export function sanitizeQuantity(raw: string, need: number): number | null {
  const text = raw.trim();
  if (!NUMBER.test(text)) return null;
  const n = Math.round(Number(text.replace(",", ".")));
  if (n <= 0) return 0;
  return Math.min(n, need);
}

export function parseInventory(raw: string | null): { value: Inventory; error: boolean } {
  if (raw === null) return { value: {}, error: false };
  let o: unknown;
  try {
    o = JSON.parse(raw);
  } catch {
    return { value: {}, error: true };
  }
  if (typeof o !== "object" || o === null || Array.isArray(o)) return { value: {}, error: true };
  const value: Record<string, number> = {};
  let error = false;
  for (const [k, v] of Object.entries(o)) {
    if (Number.isInteger(v) && (v as number) >= 0) value[k] = v as number;
    else error = true;
  }
  return { value, error };
}

export function parseMargin(raw: string | null): { value: MarginId; error: boolean } {
  if (raw === null) return { value: DEFAULT_MARGIN, error: false };
  try {
    const v = JSON.parse(raw);
    if (typeof v === "string" && Object.prototype.hasOwnProperty.call(MARGINS, v)) return { value: v as MarginId, error: false };
  } catch {
    // valeur illisible : défaut
  }
  return { value: DEFAULT_MARGIN, error: true };
}

/** `uncapped` : `owned` est le stock réel, qui peut dépasser le besoin (matériau à donner au Camelot wyvérien). */
export interface NeedLine { itemId: string; itemName: string; need: number; owned: number; missing: number; uncapped?: boolean }

const NONE: ReadonlySet<string> = new Set();

/** `lang` : langue du tri par nom. `uncapped` : matériaux dont le stock n'est pas plafonné au besoin. */
export function needLines(items: ShoppingLine[], inventory: Inventory, lang: Lang, uncapped: ReadonlySet<string> = NONE): NeedLine[] {
  const lines = items.map((i) => {
    const stock = inventory[i.itemId] ?? 0;
    if (uncapped.has(i.itemId)) {
      return { itemId: i.itemId, itemName: i.itemName, need: i.quantity, owned: stock, missing: Math.max(0, i.quantity - stock), uncapped: true };
    }
    const owned = Math.min(stock, i.quantity);
    return { itemId: i.itemId, itemName: i.itemName, need: i.quantity, owned, missing: i.quantity - owned };
  });
  const byName = (a: NeedLine, b: NeedLine) => a.itemName.localeCompare(b.itemName, lang);
  return [...lines.filter((l) => l.missing > 0).sort(byName), ...lines.filter((l) => l.missing === 0).sort(byName)];
}

export interface FarmTarget { itemId: string; itemName: string; target: number }

export function farmTargets(lines: NeedLine[], factor: number): FarmTarget[] {
  return lines.filter((l) => l.missing > 0).map((l) => ({ itemId: l.itemId, itemName: l.itemName, target: l.missing * factor }));
}
