import type { Trade } from "../data/queries/trades";
import type { Progression } from "./progression";

/** Échange débloqué : sa quête est faite. Sans Progression, ou quête inconnue d'elle : compté comme débloqué. */
export function isTradeOpen(p: Progression | null, questId: string): boolean {
  return p === null || !p.quests.has(questId) || p.done.has(questId);
}

/** Échange retenu pour obtenir un matériau : un échange débloqué d'abord, sinon le premier de la liste. */
export function chooseTrade(trades: readonly Trade[], itemId: string, p: Progression | null): Trade | null {
  const own = trades.filter((t) => t.itemId === itemId);
  return own.find((t) => isTradeOpen(p, t.questId)) ?? own[0] ?? null;
}
