import { unlockChain, type Progression } from "../../domain/progression";
import { isTradeOpen } from "../../domain/trades";
import { useI18n } from "../../i18n";
import { QuestAccess } from "../progression/QuestAccess";
import { UnlockChainList } from "../progression/QuestProgression";

/** État d'un échange : débloqué, ou la quête à faire avec ce qu'il reste avant elle. Rien sans Progression. */
export function TradeUnlock({ questId, questName, progression, onOpen }: {
  questId: string; questName: string; progression: Progression | null; onOpen: (id: string) => void;
}) {
  const { t } = useI18n();
  const tr = t.encyclopedia.trade;
  if (progression === null) return null;
  if (isTradeOpen(progression, questId)) {
    return <span className="quest-access done" data-testid="trade-unlock" data-open="true">✓ {tr.unlocked}</span>;
  }
  return (
    <div data-testid="trade-unlock" data-open="false">
      🔒 {tr.toUnlock} <button className="link" data-testid="trade-quest" onClick={() => onOpen(questId)}>{questName}</button>
      <QuestAccess progression={progression} questId={questId} onOpen={onOpen} />
      {unlockChain(progression, questId, t).length > 0 ? (
        <details data-testid="trade-chain">
          <summary>{tr.chain}</summary>
          <UnlockChainList progression={progression} id={questId} onOpen={onOpen} />
        </details>
      ) : null}
    </div>
  );
}
