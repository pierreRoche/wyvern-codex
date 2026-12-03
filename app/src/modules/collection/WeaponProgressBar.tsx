import type { ProgressMap, ProgressState } from "../../domain/forgeTypes";
import { useI18n } from "../../i18n";

export function WeaponProgressBar({ id, progress, onProgress, onShowInTree }: {
  id: string; progress: ProgressMap; onProgress: (id: string, s: ProgressState | null) => void; onShowInTree: (id: string) => void;
}) {
  const { gear } = useI18n().t;
  const state = progress.get(id) ?? null;
  return (
    <div className="panel-actions">
      <button data-testid="weapon-progress-forged" aria-pressed={state === "forged"} onClick={() => onProgress(id, state === "forged" ? null : "forged")}>✓ {gear.crafted}</button>
      <button data-testid="weapon-progress-goal" aria-pressed={state === "goal"} onClick={() => onProgress(id, state === "goal" ? null : "goal")}>★ {gear.goal}</button>
      <button data-testid="weapon-progress-tree" onClick={() => onShowInTree(id)}>{gear.progress.showInTree}</button>
    </div>
  );
}

export function ArmorProgressBar({ id, progress, onProgress, onShowInCollection }: {
  id: string; progress: ProgressMap; onProgress: (id: string, s: ProgressState | null) => void; onShowInCollection: () => void;
}) {
  const { gear } = useI18n().t;
  const state = progress.get(id) ?? null;
  return (
    <div className="panel-actions">
      <button data-testid="armor-progress-forged" aria-pressed={state === "forged"} onClick={() => onProgress(id, state === "forged" ? null : "forged")}>✓ {gear.crafted}</button>
      <button data-testid="armor-progress-goal" aria-pressed={state === "goal"} onClick={() => onProgress(id, state === "goal" ? null : "goal")}>★ {gear.goal}</button>
      <button data-testid="armor-progress-collection" onClick={onShowInCollection}>{gear.progress.showInCollection}</button>
    </div>
  );
}
