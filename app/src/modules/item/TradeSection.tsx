import type { MaterialQuest } from "../../data/queries/materialSources";
import type { Trade } from "../../data/queries/trades";
import type { RankedQuest } from "../../domain/materialRanking";
import type { Progression } from "../../domain/progression";
import type { RandomOverrides } from "../../domain/randomQuests";
import { useI18n } from "../../i18n";
import { TradeUnlock } from "../trade/TradeUnlock";
import { QuestCard } from "./QuestCard";

const BEST = 3;

/** Échanges qui donnent cet objet : matériau à donner, déblocage, meilleures quêtes pour le matériau à donner. */
export function TradeReceived({ trades, offers, rank, progression, randomOverrides, onOpen }: {
  trades: Trade[]; offers: ReadonlyMap<string, MaterialQuest[]>; rank: (quests: MaterialQuest[]) => RankedQuest[];
  progression: Progression | null; randomOverrides: RandomOverrides; onOpen: (id: string) => void;
}) {
  const { t } = useI18n();
  const tr = t.encyclopedia.trade;
  if (trades.length === 0) return null;
  return (
    <div className="trade" data-testid="trade-received">
      <h4>{tr.title}</h4>
      {trades.map((trade) => {
        const ranked = rank(offers.get(trade.offerId) ?? []);
        return (
          <div key={trade.offerId} className="trade-item">
            <p>
              1 <button className="link" data-testid="trade-offer" onClick={() => onOpen(trade.offerId)}>{trade.offerName}</button>
              {" "}→ 1 {trade.itemName} <span className="meta">({tr.rate})</span>
            </p>
            <TradeUnlock questId={trade.questId} questName={trade.questName} progression={progression} onOpen={onOpen} />
            {ranked.length === 0 ? <p className="empty" data-testid="trade-no-quest">{tr.noQuest(trade.offerName)}</p> : (
              <>
                <p className="meta">{tr.bestQuests(trade.offerName)}</p>
                {ranked.slice(0, BEST).map((r) => (
                  <QuestCard key={r.quest.id} ranked={r} onOpen={onOpen} progression={progression} randomOverrides={randomOverrides} />
                ))}
                {ranked.length > BEST ? <button className="link" onClick={() => onOpen(trade.offerId)}>{tr.allQuests} ({ranked.length})</button> : null}
              </>
            )}
          </div>
        );
      })}
    </div>
  );
}

/** Échanges où cet objet est donné. */
export function TradeGiven({ trades, progression, onOpen }: { trades: Trade[]; progression: Progression | null; onOpen: (id: string) => void }) {
  const { t } = useI18n();
  if (trades.length === 0) return null;
  return (
    <section data-testid="trade-given">
      <h3>{t.encyclopedia.trade.givenTitle}</h3>
      <ul>
        {trades.map((trade) => (
          <li key={trade.itemId}>
            <button data-testid="entity-link" onClick={() => onOpen(trade.itemId)}>{trade.itemName}</button>{" "}
            <TradeUnlock questId={trade.questId} questName={trade.questName} progression={progression} onOpen={onOpen} />
          </li>
        ))}
      </ul>
    </section>
  );
}
