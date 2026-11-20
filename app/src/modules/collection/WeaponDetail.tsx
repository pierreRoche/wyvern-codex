import type { ForgePath, ForgeWeapon, ProgressMap, ProgressState, Recipes } from "../../domain/forgeTypes";
import { certainAncestors, weaponPathOptions, type PathChoices, type PathOption } from "../../domain/forgePath";

const fmt = (n: number) => new Intl.NumberFormat("fr-FR").format(n);
const totalOf = (path: ForgePath) => path.steps.reduce((a, s) => a + (s.zenny ?? 0), 0);

export function WeaponDetail({ weapon, weapons, recipes, progress, onProgress, onOpen, choices, onChoice }: {
  weapon: ForgeWeapon; weapons: ReadonlyMap<string, ForgeWeapon>; recipes: ReadonlyMap<string, Recipes>;
  progress: ProgressMap; onProgress: (id: string, s: ProgressState | null) => void; onOpen: (id: string) => void;
  choices: PathChoices; onChoice: (goalId: string, key: string | null) => void;
}) {
  const state = progress.get(weapon.id) ?? null;
  const name = (id: string) => weapons.get(id)?.nameFr ?? id;
  const options = state === "goal" ? weaponPathOptions(weapon.id, weapons, recipes, progress) : [];
  const chosen = options.find((o) => o.key === choices[weapon.id]) ?? options[0];
  const path = chosen?.path ?? null;
  const label = (o: PathOption) => {
    const [kind, id] = [o.key.slice(0, o.key.indexOf(":")), o.key.slice(o.key.indexOf(":") + 1)];
    if (kind === "upgrade") return `Améliorer depuis ${name(id)}`;
    return id === weapon.id ? "Forger directement" : `Forger ${name(id)} puis améliorer`;
  };
  const toggleForged = () => {
    if (state === "forged") return onProgress(weapon.id, null);
    onProgress(weapon.id, "forged");
    // Les armes précédentes qu'on n'a pu qu'améliorer ont forcément été obtenues.
    for (const id of certainAncestors(weapon.id, weapons, recipes)) if (progress.get(id) !== "forged") onProgress(id, "forged");
  };
  return (
    <aside className="forge-detail" data-testid="forge-detail">
      <h3>{weapon.nameFr}</h3>
      <div className="panel-actions">
        <button data-testid="forge-toggle-forged" aria-pressed={state === "forged"} onClick={toggleForged}>✓ Forgée</button>
        <button data-testid="forge-toggle-goal" aria-pressed={state === "goal"} onClick={() => onProgress(weapon.id, state === "goal" ? null : "goal")}>★ Objectif</button>
        <button data-testid="forge-open" onClick={() => onOpen(weapon.id)}>Fiche</button>
      </div>
      {path ? (
        <div data-testid="forge-path">
          {options.length > 1 ? (
            <fieldset className="forge-path-options" data-testid="forge-path-options">
              <legend>Chemin</legend>
              {options.map((o) => (
                <label key={o.key}>
                  <input type="radio" name={`path-${weapon.id}`} data-testid={`forge-path-option-${o.key}`} checked={o === chosen}
                    onChange={() => onChoice(weapon.id, o === options[0] ? null : o.key)} />
                  {" "}{label(o)} · {fmt(totalOf(o.path))} z{o.path.complete ? "" : " (incomplet)"}
                </label>
              ))}
            </fieldset>
          ) : null}
          <p className="meta">{path.startFrom ? `Depuis ${name(path.startFrom)} :` : options.some((o) => o.key.startsWith("upgrade:")) ? "Nouvelle forge :" : "Aucune arme forgée dans cette lignée :"}</p>
          <ol>
            {path.steps.map((s) => (
              <li key={`${s.entityId}:${s.kind}`}>
                {s.kind === "create" ? "Forger" : "Améliorer en"} {name(s.entityId)}
                {s.zenny !== null ? ` · ${fmt(s.zenny)} z` : ""}
                {s.items.length ? ` — ${s.items.map((i) => `${i.itemName} ×${i.quantity}`).join(", ")}` : " — recette inconnue"}
              </li>
            ))}
          </ol>
          <p data-testid="forge-path-total">Total : {fmt(totalOf(path))} z{path.complete ? "" : " · matériaux incomplets"}</p>
        </div>
      ) : null}
    </aside>
  );
}
