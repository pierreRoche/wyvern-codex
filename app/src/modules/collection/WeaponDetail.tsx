import type { ForgeWeapon, ProgressMap, ProgressState, Recipes } from "../../domain/forgeTypes";
import { weaponPath } from "../../domain/forgePath";

const fmt = (n: number) => new Intl.NumberFormat("fr-FR").format(n);

export function WeaponDetail({ weapon, weapons, recipes, progress, onProgress, onOpen }: {
  weapon: ForgeWeapon; weapons: ReadonlyMap<string, ForgeWeapon>; recipes: ReadonlyMap<string, Recipes>;
  progress: ProgressMap; onProgress: (id: string, s: ProgressState | null) => void; onOpen: (id: string) => void;
}) {
  const state = progress.get(weapon.id) ?? null;
  const path = state === "goal" ? weaponPath(weapon.id, weapons, recipes, progress) : null;
  const total = path ? path.steps.reduce((a, s) => a + (s.zenny ?? 0), 0) : 0;
  return (
    <aside className="forge-detail" data-testid="forge-detail">
      <h3>{weapon.nameFr}</h3>
      <div className="panel-actions">
        <button data-testid="forge-toggle-forged" aria-pressed={state === "forged"} onClick={() => onProgress(weapon.id, state === "forged" ? null : "forged")}>✓ Forgée</button>
        <button data-testid="forge-toggle-goal" aria-pressed={state === "goal"} onClick={() => onProgress(weapon.id, state === "goal" ? null : "goal")}>★ Objectif</button>
        <button data-testid="forge-open" onClick={() => onOpen(weapon.id)}>Fiche</button>
      </div>
      {path ? (
        <div data-testid="forge-path">
          <p className="meta">{path.startFrom ? `Depuis ${weapons.get(path.startFrom)?.nameFr ?? path.startFrom} :` : "Aucune arme forgée dans cette lignée :"}</p>
          <ol>
            {path.steps.map((s) => (
              <li key={`${s.entityId}:${s.kind}`}>
                {s.kind === "create" ? "Forger" : "Améliorer en"} {weapons.get(s.entityId)?.nameFr ?? s.entityId}
                {s.zenny !== null ? ` · ${fmt(s.zenny)} z` : ""}
                {s.items.length ? ` — ${s.items.map((i) => `${i.itemName} ×${i.quantity}`).join(", ")}` : " — recette inconnue"}
              </li>
            ))}
          </ol>
          <p data-testid="forge-path-total">Total : {fmt(total)} z{path.complete ? "" : " · matériaux incomplets"}</p>
        </div>
      ) : null}
    </aside>
  );
}
