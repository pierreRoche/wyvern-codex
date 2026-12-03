import type { GoalEntry } from "../../domain/goalShopping";
import { useI18n } from "../../i18n";

/** Objectifs du farm : case « Pris en compte », lien vers la fiche, retrait de l'objectif. */
export function GoalsSection({ goals, onInclude, onRemove, onOpen }: {
  goals: GoalEntry[];
  onInclude: (id: string, included: boolean) => void;
  onRemove: (id: string) => void;
  onOpen: (id: string) => void;
}) {
  const { t } = useI18n();
  const included = goals.filter((g) => g.included).length;
  return (
    <details className="farm-goals" data-testid="farm-goals" open>
      <summary>
        {t.farm.goals.title} <span className="meta" data-testid="farm-goal-count">{t.farm.goals.count(included, goals.length)}</span>
      </summary>
      <ul className="farm-goal-list">
        {goals.map((g) => (
          <li key={g.id} className={`farm-goal ${g.included ? "" : "excluded"}`} data-testid="farm-goal" data-id={g.id}>
            <label>
              <input type="checkbox" data-testid="farm-goal-include" checked={g.included} onChange={(e) => onInclude(g.id, e.target.checked)} />
              {" "}{t.farm.goals.included}
            </label>
            <button className="link" data-testid="entity-link" onClick={() => onOpen(g.id)}>{g.name}</button>
            <span className="meta">{g.kind === "weapon" ? t.farm.goals.weapon : t.farm.goals.armor}</span>
            <button data-testid="farm-goal-remove" title={t.farm.goals.removeTitle} onClick={() => onRemove(g.id)}>{t.farm.goals.remove}</button>
          </li>
        ))}
      </ul>
    </details>
  );
}
