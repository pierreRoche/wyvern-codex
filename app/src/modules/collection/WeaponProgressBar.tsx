import type { ProgressMap, ProgressState } from "../../domain/forgeTypes";

export function WeaponProgressBar({ id, progress, onProgress, onShowInTree }: {
  id: string; progress: ProgressMap; onProgress: (id: string, s: ProgressState | null) => void; onShowInTree: (id: string) => void;
}) {
  const state = progress.get(id) ?? null;
  return (
    <div className="panel-actions">
      <button data-testid="weapon-progress-forged" aria-pressed={state === "forged"} onClick={() => onProgress(id, state === "forged" ? null : "forged")}>✓ Forgée</button>
      <button data-testid="weapon-progress-goal" aria-pressed={state === "goal"} onClick={() => onProgress(id, state === "goal" ? null : "goal")}>★ Objectif</button>
      <button data-testid="weapon-progress-tree" onClick={() => onShowInTree(id)}>Voir dans l'arbre</button>
    </div>
  );
}

export function ArmorProgressBar({ id, progress, onProgress, onShowInCollection }: {
  id: string; progress: ProgressMap; onProgress: (id: string, s: ProgressState | null) => void; onShowInCollection: () => void;
}) {
  const state = progress.get(id) ?? null;
  return (
    <div className="panel-actions">
      <button data-testid="armor-progress-forged" aria-pressed={state === "forged"} onClick={() => onProgress(id, state === "forged" ? null : "forged")}>✓ Forgée</button>
      <button data-testid="armor-progress-goal" aria-pressed={state === "goal"} onClick={() => onProgress(id, state === "goal" ? null : "goal")}>★ Objectif</button>
      <button data-testid="armor-progress-collection" onClick={onShowInCollection}>Voir dans la collection</button>
    </div>
  );
}
