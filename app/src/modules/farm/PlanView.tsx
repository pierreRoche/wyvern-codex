import { formatChance, formatCount } from "../../domain/format";
import { MAX_STEPS, type FarmPlan, type UnreachableGroups } from "../../domain/farmPlan";
import { starsLabel, type Hub, type Rank } from "../../domain/gameTerms";
import type { RankedQuest } from "../../domain/materialRanking";
import type { Progression } from "../../domain/progression";
import { QuestAccess } from "../progression/QuestAccess";
import { RandomBadge } from "../item/QuestCard";
import { useI18n } from "../../i18n";
import type { TradeUnlockNeed } from "../../domain/tradeNeeds";
import { TradeUnlock } from "../trade/TradeUnlock";

/** Gains moyens plus petits que ce seuil : non affichés dans la ligne d'étape. */
const MIN_SHOWN_GAIN = 0.1;

export function PlanView({ plan, unreachable, names, perItem, onOpen, onReset, progression = null, unlocks = [], readyToTrade = false }: {
  plan: FarmPlan; unreachable: UnreachableGroups; names: Map<string, string>; perItem: Map<string, RankedQuest[]>;
  onOpen: (id: string) => void; onReset: () => void; progression?: Progression | null;
  unlocks?: TradeUnlockNeed[]; readyToTrade?: boolean;
}) {
  const { t, lang } = useI18n();
  const nameOf = (id: string) => names.get(id) ?? id;
  return (
    <section data-testid="farm-plan">
      <h3>{t.farm.plan.title}</h3>
      {unlocks.length ? (
        <div data-testid="farm-unlocks">
          <h4>{t.farm.trade.unlockTitle}</h4>
          <ul>
            {unlocks.map((u) => (
              <li key={u.questId} data-testid="farm-unlock" data-id={u.questId}>
                <TradeUnlock questId={u.questId} questName={u.questName} progression={progression} onOpen={onOpen} />
                <span className="meta">{t.farm.trade.opens(u.uses.map((x) => ({ offer: x.trade.offerName, item: x.trade.itemName })))}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {readyToTrade ? <p className="tips" data-testid="farm-trade-ready">{t.farm.trade.ready}</p> : null}
      {plan.steps.length ? (
        <>
          <ol className="farm-steps">
            {plan.steps.map((s, i) => (
              <li key={`${s.quest.id}-${i}`} className="farm-step" data-testid="farm-step">
                <button data-testid="entity-link" onClick={() => onOpen(s.quest.id)}>{s.quest.name}</button>
                <span className="meta"> · {t.terms.hubs[s.quest.hub as Hub] ?? s.quest.hub} {starsLabel(s.quest.hub, s.quest.stars)} ·{t.terms.ranks[s.quest.rank as Rank] ?? s.quest.rank}{s.quest.location ? ` · ${s.quest.location}` : ""}</span>
                <b> × {s.runs} {t.farm.plan.runs(s.runs)}</b>
                {s.scenario === "capture" ? <span className="tips"> · {t.farm.plan.captureAdvised}</span> : null}
                <QuestAccess progression={progression} questId={s.quest.id} onOpen={onOpen} />
                {s.quest.random ? <RandomBadge /> : null}
                <div className="meta">
                  {s.gains.filter((g) => g.expected >= MIN_SHOWN_GAIN).map((g) => (
                    <span key={g.itemId} className={s.completed.includes(g.itemId) ? "done" : ""}>≈ {formatCount(g.expected, lang)} {g.itemName} </span>
                  ))}
                </div>
              </li>
            ))}
          </ol>
          <p data-testid="farm-total" data-runs={plan.totalRuns}>{plan.truncated ? t.farm.plan.totalAtLeast(t.farm.plan.quests(plan.totalRuns)) : t.farm.plan.total(t.farm.plan.quests(plan.totalRuns))}</p>
        </>
      ) : null}
      {plan.truncated ? <p className="warn" data-testid="farm-truncated">{t.farm.plan.truncated(MAX_STEPS)}</p> : null}
      {unreachable.notInQuest.length ? (
        <p className="warn" data-testid="farm-unreachable-quest">
          {t.farm.plan.notInQuest(unreachable.notInQuest.map((id) => `${nameOf(id)}${unreachable.notInFrOnly.includes(id) ? t.farm.plan.notInFrOnly : ""}`).join(", "))}
        </p>
      ) : null}
      {unreachable.filtered.length ? (
        <p className="warn" data-testid="farm-unreachable-filtered">
          {t.farm.plan.filtered(unreachable.filtered.map(nameOf).join(", "))}{" "}
          <button className="link" onClick={onReset}>{t.farm.plan.resetFilters}</button>
        </p>
      ) : null}
      <p className="meta">{t.farm.plan.note}</p>
      <details data-testid="farm-per-item">
        <summary>{t.farm.plan.perItem}</summary>
        {[...perItem].map(([id, ranked]) => (
          <div key={id}>
            <b>{names.get(id) ?? id}</b>
            {ranked.length === 0 ? <span className="meta"> — {t.farm.plan.noQuest}</span> : (
              <ul>{ranked.map((r) => <li key={r.quest.id}>{r.quest.name} — {formatChance(r.result.chance, lang)}</li>)}</ul>
            )}
          </div>
        ))}
      </details>
    </section>
  );
}
