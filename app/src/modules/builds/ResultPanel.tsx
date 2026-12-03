import { ELEMENTS, signed, treeLineText, type BuildResult } from "../../domain/build";
import { useI18n } from "../../i18n";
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
  const { t } = useI18n();
  const warnings = [...result.warnings, ...notices];
  return (
    <section className="build-result" data-testid="build-result">
      <h3>{t.builds.result.activeSkills}</h3>
      {result.active.length === 0 ? (
        <p className="empty" data-testid="build-no-skill">{t.builds.result.noActiveSkill}</p>
      ) : (
        <ul data-testid="build-active">
          {result.active.map((s) => (
            <li key={s.skillId} data-testid="build-skill" data-id={s.skillId} data-negative={String(s.negative)} className={s.negative ? "negative" : ""}>
              {s.nameFr}
            </li>
          ))}
        </ul>
      )}
      <h3>{t.builds.result.treePoints}</h3>
      {result.trees.length === 0 ? (
        <p className="empty">{t.builds.result.noPoints}</p>
      ) : (
        <ul data-testid="build-trees">
          {result.trees.map((line) => (
            <li key={line.treeId} data-testid="build-tree" data-id={line.treeId} className={line.total < 0 ? "negative" : ""}>{treeLineText(line, t)}</li>
          ))}
        </ul>
      )}
      <h3>{t.builds.result.defenseAndRes}</h3>
      <p data-testid="build-defense">{t.builds.result.defense(show(result.defense.base), show(result.defense.max))}</p>
      <ul className="build-res">
        {ELEMENTS.map((e) => {
          const v = result.res[e];
          return <li key={e} data-testid={`build-res-${e}`}>{t.terms.elements[e]} {v === null ? "—" : signed(v)}</li>;
        })}
      </ul>
      {warnings.length ? (
        <div data-testid="build-warnings">
          <h3>{t.builds.result.warnings}</h3>
          <ul>
            {warnings.map((w, i) => <li key={`${i}-${w}`} className="warn" data-testid="build-warning">{w}</li>)}
          </ul>
          {notices.length ? <button data-testid="build-notices-clear" onClick={onClearNotices}>{t.builds.result.clearNotices}</button> : null}
        </div>
      ) : null}
      <div className="panel-actions">
        <button data-testid="build-send" disabled={rulesMissing || exported === null} onClick={onSend}>{t.builds.result.send}</button>
      </div>
      {rulesMissing ? <p className="meta">{t.builds.result.rulesMissing}</p> : null}
      {exported && exported.ignored.length ? (
        <p className="meta" data-testid="build-comparator-ignored">{t.builds.result.ignored(exported.ignored.join(", "))}</p>
      ) : null}
    </section>
  );
}
