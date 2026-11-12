import { ELEMENT_LABELS, ELEMENTS, signed, treeLineText, type BuildResult } from "../../domain/build";
import type { ComparatorExport } from "../../domain/buildToComparator";

const show = (n: number | null) => (n === null ? "—" : String(n));

export function ResultPanel({ result, notices, onClearNotices, exported, rulesMissing, onSend }: {
  result: BuildResult;
  notices: string[];
  onClearNotices: () => void;
  exported: ComparatorExport | null;
  rulesMissing: boolean;
  onSend: () => void;
}) {
  const warnings = [...result.warnings, ...notices];
  return (
    <section className="build-result" data-testid="build-result">
      <h3>Talents actifs</h3>
      {result.active.length === 0 ? (
        <p className="empty" data-testid="build-no-skill">Aucun talent actif.</p>
      ) : (
        <ul data-testid="build-active">
          {result.active.map((s) => (
            <li key={s.skillId} data-testid="build-skill" data-id={s.skillId} data-negative={String(s.negative)} className={s.negative ? "negative" : ""}>
              {s.nameFr}
            </li>
          ))}
        </ul>
      )}
      <h3>Points par arbre</h3>
      {result.trees.length === 0 ? (
        <p className="empty">Aucun point de talent.</p>
      ) : (
        <ul data-testid="build-trees">
          {result.trees.map((t) => (
            <li key={t.treeId} data-testid="build-tree" data-id={t.treeId} className={t.total < 0 ? "negative" : ""}>{treeLineText(t)}</li>
          ))}
        </ul>
      )}
      <h3>Défense et résistances</h3>
      <p data-testid="build-defense">Défense {show(result.defense.base)} → {show(result.defense.max)}</p>
      <ul className="build-res">
        {ELEMENTS.map((e) => {
          const v = result.res[e];
          return <li key={e} data-testid={`build-res-${e}`}>{ELEMENT_LABELS[e]} {v === null ? "—" : signed(v)}</li>;
        })}
      </ul>
      {warnings.length ? (
        <div data-testid="build-warnings">
          <h3>Avertissements</h3>
          <ul>
            {warnings.map((w, i) => <li key={`${i}-${w}`} className="warn" data-testid="build-warning">{w}</li>)}
          </ul>
          {notices.length ? <button data-testid="build-notices-clear" onClick={onClearNotices}>Effacer les messages</button> : null}
        </div>
      ) : null}
      <div className="panel-actions">
        <button data-testid="build-send" disabled={rulesMissing || exported === null} onClick={onSend}>Envoyer au comparateur</button>
      </div>
      {rulesMissing ? <p className="meta">Règles de dégâts absentes de la base de jeu : envoi au comparateur impossible.</p> : null}
      {exported && exported.ignored.length ? (
        <p className="meta" data-testid="build-comparator-ignored">Ignorés par le comparateur : {exported.ignored.join(", ")}.</p>
      ) : null}
      {exported && exported.weaponIgnored ? (
        <p className="meta" data-testid="build-comparator-weapon">Arme à distance : le comparateur ne gère que le corps à corps, la configuration sera créée sans arme.</p>
      ) : null}
    </section>
  );
}
