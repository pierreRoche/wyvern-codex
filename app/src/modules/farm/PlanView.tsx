import { formatChance, formatCount } from "../../domain/format";
import { MAX_STEPS, type FarmPlan, type UnreachableGroups } from "../../domain/farmPlan";
import { starsLabel, type Hub, type Rank } from "../../domain/gameTerms";
import type { RankedQuest } from "../../domain/materialRanking";
import type { Progression } from "../../domain/progression";
import { QuestAccess } from "../progression/QuestAccess";
import { RandomBadge } from "../item/QuestCard";
import { useI18n } from "../../i18n";

/** Gains moyens plus petits que ce seuil : non affichés dans la ligne d'étape. */
const MIN_SHOWN_GAIN = 0.1;

export function PlanView({ plan, unreachable, names, perItem, onOpen, onReset, progression = null }: {
  plan: FarmPlan; unreachable: UnreachableGroups; names: Map<string, string>; perItem: Map<string, RankedQuest[]>;
  onOpen: (id: string) => void; onReset: () => void; progression?: Progression | null;
}) {
  const { t } = useI18n();
  const nameOf = (id: string) => names.get(id) ?? id;
  const quests = (n: number) => `${n} ${n > 1 ? "quêtes" : "quête"}`;
  return (
    <section data-testid="farm-plan">
      <h3>Plan conseillé</h3>
      {plan.steps.length ? (
        <>
          <ol className="farm-steps">
            {plan.steps.map((s, i) => (
              <li key={`${s.quest.id}-${i}`} className="farm-step" data-testid="farm-step">
                <button data-testid="entity-link" onClick={() => onOpen(s.quest.id)}>{s.quest.name}</button>
                <span className="meta"> · {t.terms.hubs[s.quest.hub as Hub] ?? s.quest.hub} {starsLabel(s.quest.hub, s.quest.stars)} ·{t.terms.ranks[s.quest.rank as Rank] ?? s.quest.rank}{s.quest.location ? ` · ${s.quest.location}` : ""}</span>
                <b> × {s.runs} {s.runs > 1 ? "passages" : "passage"}</b>
                {s.scenario === "capture" ? <span className="tips"> · capture conseillée</span> : null}
                <QuestAccess progression={progression} questId={s.quest.id} onOpen={onOpen} />
                {s.quest.random ? <RandomBadge /> : null}
                <div className="meta">
                  {s.gains.filter((g) => g.expected >= MIN_SHOWN_GAIN).map((g) => (
                    <span key={g.itemId} className={s.completed.includes(g.itemId) ? "done" : ""}>≈ {formatCount(g.expected)} {g.itemName} </span>
                  ))}
                </div>
              </li>
            ))}
          </ol>
          <p data-testid="farm-total" data-runs={plan.totalRuns}>{plan.truncated ? `Total : au moins ${quests(plan.totalRuns)}` : `Total ≈ ${quests(plan.totalRuns)}`}</p>
        </>
      ) : null}
      {plan.truncated ? <p className="warn" data-testid="farm-truncated">Plan tronqué à {MAX_STEPS} étapes.</p> : null}
      {unreachable.notInQuest.length ? (
        <p className="warn" data-testid="farm-unreachable-quest">
          Introuvables en quête : {unreachable.notInQuest.map((id) => `${nameOf(id)}${unreachable.notInFrOnly.includes(id) ? " (contenu hors version FR)" : ""}`).join(", ")}.
        </p>
      ) : null}
      {unreachable.filtered.length ? (
        <p className="warn" data-testid="farm-unreachable-filtered">
          Exclus par les filtres : {unreachable.filtered.map(nameOf).join(", ")}.{" "}
          <button className="link" onClick={onReset}>Réinitialiser les filtres</button>
        </p>
      ) : null}
      <p className="meta">Plan calculé en moyenne et sécurisé par la marge : la malchance reste possible. Mets ton stock à jour entre deux séries de quêtes.</p>
      <details data-testid="farm-per-item">
        <summary>Par matériau</summary>
        {[...perItem].map(([id, ranked]) => (
          <div key={id}>
            <b>{names.get(id) ?? id}</b>
            {ranked.length === 0 ? <span className="meta"> — aucune quête avec ces filtres</span> : (
              <ul>{ranked.map((r) => <li key={r.quest.id}>{r.quest.name} — {formatChance(r.result.chance)}</li>)}</ul>
            )}
          </div>
        ))}
      </details>
    </section>
  );
}
