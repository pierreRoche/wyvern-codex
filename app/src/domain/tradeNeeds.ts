import type { Trade } from "../data/queries/trades";
import type { Inventory } from "./inventory";
import type { Progression } from "./progression";
import type { ShoppingLine } from "./shoppingList";
import { chooseTrade, isTradeOpen } from "./trades";

/** Échange utilisé par le farm : `quantity` exemplaires à échanger, à 1 contre 1. */
export interface TradeUse { trade: Trade; quantity: number }
export interface TradeUnlockNeed { questId: string; questName: string; uses: TradeUse[] }

/**
 * Reporte le manque des matériaux d'échange sur le matériau à donner, qui s'ajoute à la liste ou à son besoin direct.
 * L'échange ne sert que si aucune quête ne donne le matériau avec les filtres choisis (`hasQuest`).
 */
export function expandTrades(
  items: ShoppingLine[], inventory: Inventory, trades: readonly Trade[], hasQuest: (itemId: string) => boolean, p: Progression | null,
): { items: ShoppingLine[]; uses: TradeUse[] } {
  const uses: TradeUse[] = [];
  const out = new Map(items.map((i) => [i.itemId, { ...i }]));
  for (const item of items) {
    const missing = item.quantity - (inventory[item.itemId] ?? 0);
    if (missing <= 0 || hasQuest(item.itemId)) continue;
    const trade = chooseTrade(trades, item.itemId, p);
    if (!trade) continue;
    uses.push({ trade, quantity: missing });
    const offer = out.get(trade.offerId);
    if (offer) offer.quantity += missing;
    else out.set(trade.offerId, { itemId: trade.offerId, itemName: trade.offerName, quantity: missing });
  }
  return { items: [...out.values()], uses };
}

/**
 * Garde une ligne aux matériaux à donner encore en stock, même quand plus rien n'est à échanger : après un échange en jeu,
 * le joueur peut saisir le matériau reçu en premier, puis baisser le matériau donné. `offerIds` : lignes à ne pas plafonner.
 */
export function keepOffersInStock(
  items: ShoppingLine[], inventory: Inventory, trades: readonly Trade[],
): { items: ShoppingLine[]; offerIds: ReadonlySet<string> } {
  const ids = new Set(items.map((i) => i.itemId));
  const offers = new Map(trades.filter((t) => ids.has(t.itemId)).map((t) => [t.offerId, t.offerName]));
  const spare = [...offers].filter(([id]) => !ids.has(id) && (inventory[id] ?? 0) > 0);
  return {
    items: [...items, ...spare.map(([itemId, itemName]) => ({ itemId, itemName, quantity: 0 }))],
    offerIds: new Set(offers.keys()),
  };
}

/** Quêtes à faire pour ouvrir les échanges utilisés, une entrée par quête. */
export function tradesToUnlock(uses: TradeUse[], p: Progression | null): TradeUnlockNeed[] {
  const byQuest = new Map<string, TradeUnlockNeed>();
  for (const use of uses) {
    const { questId, questName } = use.trade;
    if (isTradeOpen(p, questId)) continue;
    const need = byQuest.get(questId);
    if (need) need.uses.push(use);
    else byQuest.set(questId, { questId, questName, uses: [use] });
  }
  return [...byQuest.values()];
}
