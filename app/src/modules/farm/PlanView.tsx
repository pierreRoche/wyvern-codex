import { formatChance, formatCount } from "../../domain/format";
import type { FarmPlan } from "../../domain/farmPlan";
import { HUB_LABELS, RANK_LABELS, type Hub, type Rank } from "../../domain/gameTerms";
import type { RankedQuest } from "../../domain/materialRanking";

export function PlanView({ plan, names, perItem, onOpen, onReset }: {
  plan: FarmPlan; names: Map<string, string>; perItem: Map<string, RankedQuest[]>; onOpen: (id: string) => void; onReset: () => void;
}) {
  return (
    <section data-testid="farm-plan">
      <h3>Plan conseillé</h3>
      <ol className="farm-steps">
        {plan.steps.map((s, i) => (
          <li key={`${s.quest.id}-${i}`} className="farm-step" data-testid="farm-step">
            <button data-testid="entity-link" onClick={() => onOpen(s.quest.id)}>{s.quest.name}</button>
            <span className="meta"> · {HUB_LABELS[s.quest.hub as Hub] ?? s.quest.hub} ★{s.quest.stars} · {RANK_LABELS[s.quest.rank as Rank] ?? s.quest.rank}{s.quest.location ? ` · ${s.quest.location}` : ""}</span>
            <b> × {s.runs} {s.runs > 1 ? "passages" : "passage"}</b>
            {s.scenario === "capture" ? <span className="tips"> · capture conseillée</span> : null}
            <div className="meta">
              {s.gains.map((g) => (
                <span key={g.itemId} className={s.completed.includes(g.itemId) ? "done" : ""}>≈ {formatCount(g.expected)} {g.itemName} </span>
              ))}
            </div>
          </li>
        ))}
      </ol>
      <p data-testid="farm-total">Total ≈ {plan.totalRuns} {plan.totalRuns > 1 ? "quêtes" : "quête"}</p>
      {plan.truncated ? <p className="warn" data-testid="farm-truncated">Plan tronqué à 30 étapes.</p> : null}
      {plan.unreachable.length ? (
        <p className="warn" data-testid="farm-unreachable">
          Introuvables avec ces filtres : {plan.unreachable.map((id) => names.get(id) ?? id).join(", ")}.{" "}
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
