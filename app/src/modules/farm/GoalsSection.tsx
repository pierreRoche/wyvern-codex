import type { GoalEntry } from "../../domain/goalShopping";

/** Objectifs du farm : case « Pris en compte », lien vers la fiche, retrait de l'objectif. */
export function GoalsSection({ goals, onInclude, onRemove, onOpen }: {
  goals: GoalEntry[];
  onInclude: (id: string, included: boolean) => void;
  onRemove: (id: string) => void;
  onOpen: (id: string) => void;
}) {
  const included = goals.filter((g) => g.included).length;
  return (
    <details className="farm-goals" data-testid="farm-goals" open>
      <summary>
        Objectifs <span className="meta" data-testid="farm-goal-count">({included} pris en compte sur {goals.length})</span>
      </summary>
      <ul className="farm-goal-list">
        {goals.map((g) => (
          <li key={g.id} className={`farm-goal ${g.included ? "" : "excluded"}`} data-testid="farm-goal" data-id={g.id}>
            <label>
              <input type="checkbox" data-testid="farm-goal-include" checked={g.included} onChange={(e) => onInclude(g.id, e.target.checked)} />
              {" "}Pris en compte
            </label>
            <button className="link" data-testid="entity-link" onClick={() => onOpen(g.id)}>{g.name}</button>
            <span className="meta">{g.kind === "weapon" ? "Arme" : "Armure"}</span>
            <button data-testid="farm-goal-remove" title="Retirer l'objectif (★ dans la Collection pour le remettre)" onClick={() => onRemove(g.id)}>Retirer</button>
          </li>
        ))}
      </ul>
    </details>
  );
}
