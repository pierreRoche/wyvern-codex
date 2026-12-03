import { useMemo, useState } from "react";
import type { GameDb } from "../../data/gameDb";
import type { StarRule } from "../../data/queries/progression";
import type { ProgressMap, ProgressState } from "../../domain/forgeTypes";
import { starsLabel } from "../../domain/gameTerms";
import {
  createProgression, effectiveLevel, levelLabel, nextStep, PROGRESSION_HUBS, questsByLevel, sanitizeHunterRank,
  shortcutTargets, type Progression, type ProgressionHub, type QuestLine,
} from "../../domain/progression";
import { QuestItem } from "./QuestItem";
import { useProgressionData } from "./useProgressionData";
import { useI18n } from "../../i18n";

export interface ProgressionPageProps {
  db: GameDb;
  progress: ProgressMap;
  onProgress: (id: string, s: ProgressState | null) => void;
  hunterRank: number | null;
  onHunterRank: (v: number | null) => void;
  hub: ProgressionHub;
  onHub: (h: ProgressionHub) => void;
  onOpen: (id: string) => void;
}

function Lines({ lines, testId, empty, progression, onProgress, onOpen }: {
  lines: QuestLine[]; testId: string; empty: string; progression: Progression;
  onProgress: (id: string, s: ProgressState | null) => void; onOpen: (id: string) => void;
}) {
  return (
    <div data-testid={testId}>
      {lines.length === 0 ? (
        <p className="empty">{empty}</p>
      ) : (
        <ul>
          {lines.map((l) => (
            <QuestItem key={l.quest.id} line={l} level={effectiveLevel(progression, l.quest)} onProgress={onProgress} onOpen={onOpen} />
          ))}
        </ul>
      )}
    </div>
  );
}

function RulesPanel({ hub, maxLevel, rules, progression, onOpen }: {
  hub: ProgressionHub; maxLevel: number; rules: StarRule[]; progression: Progression; onOpen: (id: string) => void;
}) {
  const { t } = useI18n();
  return (
    <section data-testid="progression-rules">
      <h3>{t.progression.rules.title(t.terms.hubs[hub])}</h3>
      <ul>
        {Array.from({ length: Math.max(0, maxLevel - 1) }, (_, i) => i + 1).map((n) => {
          const rs = rules.filter((r) => r.stars === n);
          const sources = [...new Set(rs.map((r) => r.source).filter((s) => s !== ""))].join(" ; ");
          return (
            <li key={n}>
              {starsLabel(hub, n)} → {starsLabel(hub, n + 1)} :{" "}
              {rs.length === 0 ? (
                <span className="detail">{t.progression.rules.none}</span>
              ) : (
                <>
                  {rs.map((r, i) => (
                    <span key={r.questId}>
                      {i > 0 ? ", " : ""}
                      <button className="link" onClick={() => onOpen(r.questId)}>{progression.quests.get(r.questId)?.nameFr ?? r.questId}</button>
                    </span>
                  ))}
                  <span className="detail">
                    {sources ? t.progression.rules.source(sources) : ""}
                    {rs.some((r) => !r.verified) ? t.progression.rules.unverified : ""}
                  </span>
                </>
              )}
            </li>
          );
        })}
      </ul>
      <p className="detail">{t.progression.rules.note}</p>
    </section>
  );
}

export function ProgressionPage(p: ProgressionPageProps) {
  const { t } = useI18n();
  const load = useProgressionData(p.db);
  const progression = useMemo(
    () => (load.status === "ready" ? createProgression(load.data, p.progress, p.hunterRank) : null),
    [load, p.progress, p.hunterRank],
  );
  const [rankDraft, setRankDraft] = useState<string | null>(null);
  const [rankInvalid, setRankInvalid] = useState(false);
  const [shortcutLevel, setShortcutLevel] = useState<number | null>(null);
  const [pending, setPending] = useState<string[] | null>(null);
  const [rulesOpen, setRulesOpen] = useState(false);

  if (load.status === "loading") return <p>{t.common.loading}</p>;
  if (load.status === "outdated") {
    return (
      <p className="empty" data-testid="progression-outdated">
        {t.progression.outdated}
      </p>
    );
  }
  if (load.status === "error" || progression === null) {
    return <p className="empty" data-testid="progression-error">{t.progression.loadError}</p>;
  }

  const hub = p.hub;
  const step = nextStep(progression, hub, t);
  const levels = questsByLevel(progression, hub, t);
  const level = shortcutLevel ?? step.level;
  const commitRank = (text: string) => {
    const v = sanitizeHunterRank(text);
    if (v === "invalid") {
      setRankInvalid(true);
      return;
    }
    setRankInvalid(false);
    setRankDraft(null);
    if (v !== p.hunterRank) p.onHunterRank(v);
  };
  const confirmShortcut = () => {
    for (const qid of pending ?? []) p.onProgress(qid, "done");
    setPending(null);
    setShortcutLevel(null);
  };
  const lines = { progression, onProgress: p.onProgress, onOpen: p.onOpen };

  return (
    <article className="progression-page" data-testid="progression-page">
      <h2>{t.progression.title}</h2>
      <div className="tabs" role="tablist">
        {PROGRESSION_HUBS.map((h) => (
          <button key={h} role="tab" aria-selected={hub === h} data-testid={`progression-tab-${h}`}
            onClick={() => {
              if (hub === h) return;
              p.onHub(h);
              setShortcutLevel(null);
              setPending(null);
            }}>
            {t.terms.hubs[h]}
          </button>
        ))}
      </div>
      <div className="filters-row">
        <label>
          {t.progression.hunterRank}{" "}
          <input
            data-testid="progression-hunter-rank"
            inputMode="numeric"
            size={4}
            aria-invalid={rankInvalid}
            value={rankDraft ?? (p.hunterRank === null ? "" : String(p.hunterRank))}
            onChange={(e) => {
              setRankDraft(e.target.value);
              setRankInvalid(false);
            }}
            onBlur={(e) => commitRank(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") commitRank(e.currentTarget.value);
            }}
          />
          {rankInvalid ? <span className="detail" role="alert" data-testid="progression-hunter-rank-error"> {t.progression.hunterRankError}</span> : null}
        </label>
        <label>
          {t.progression.shortcutLabel(t.terms.hubs[hub])}{" "}
          <select data-testid="progression-shortcut-level" value={level}
            onChange={(e) => {
              setShortcutLevel(Number(e.target.value));
              setPending(null);
            }}>
            {Array.from({ length: step.maxLevel }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{starsLabel(hub, n)}</option>)}
          </select>
        </label>
        <button data-testid="progression-shortcut" onClick={() => setPending(shortcutTargets(progression, hub, level))}>{t.progression.apply}</button>
        <button className="link" data-testid="progression-rules-toggle" onClick={() => setRulesOpen(!rulesOpen)}>
          {t.progression.rulesToggle}
        </button>
      </div>
      {pending !== null ? (
        <div className="shortcut-confirm" data-testid="progression-shortcut-confirm">
          <p>
            {pending.length === 0
              ? level <= 1
                ? t.progression.shortcut.firstLevel(levelLabel(hub, 1, t), starsLabel(hub, Math.min(step.maxLevel, 8)))
                : t.progression.shortcut.allChecked(levelLabel(hub, 1, t), starsLabel(hub, level - 1))
              : t.progression.shortcut.pending(pending.length, levelLabel(hub, 1, t), starsLabel(hub, level - 1))}
          </p>
          <button data-testid="progression-shortcut-ok" disabled={pending.length === 0} onClick={confirmShortcut}>{t.progression.confirm}</button>{" "}
          <button data-testid="progression-shortcut-cancel" onClick={() => setPending(null)}>{t.common.cancel}</button>
        </div>
      ) : null}
      {rulesOpen ? (
        <RulesPanel hub={hub} maxLevel={step.maxLevel} rules={load.data.starRules.filter((r) => r.hub === hub)}
          progression={progression} onOpen={p.onOpen} />
      ) : null}
      {progression.done.size === 0 ? (
        <p className="empty" data-testid="progression-empty">
          {t.progression.noneChecked}
        </p>
      ) : null}
      <section data-testid="progression-next">
        <h3>{t.progression.next.title}</h3>
        <p className="meta" data-testid="progression-level">
          {t.progression.next.current(levelLabel(hub, step.level, t), step.level === step.maxLevel)}
        </p>
        <h4>{t.progression.next.keys}</h4>
        <Lines lines={step.keys} testId="progression-keys" empty={t.progression.next.keysEmpty} {...lines} />
        <h4>{t.progression.next.urgent(step.urgent.length)}</h4>
        <Lines lines={step.urgent} testId="progression-urgent" empty={t.progression.next.urgentEmpty} {...lines} />
        <h4>{t.progression.next.newly}</h4>
        <Lines lines={step.newlyUnlocked} testId="progression-newly" empty={t.progression.next.none} {...lines} />
        <h4>{t.progression.next.near}</h4>
        <Lines lines={step.near} testId="progression-near" empty={t.progression.next.none} {...lines} />
      </section>
      <section>
        <h3>{t.progression.all.title(t.terms.hubs[hub])}</h3>
        {levels.map((lv) => (
          <details key={`${hub}-${lv.stars}`} data-testid={`progression-level-${lv.stars}`} open={lv.stars === step.level}>
            <summary>
              {t.progression.all.summary(levelLabel(hub, lv.stars, t), lv.lines.filter((l) => l.status === "done").length, lv.lines.length)}
              {lv.open ? "" : t.progression.all.locked}
            </summary>
            <ul>
              {lv.lines.map((l) => <QuestItem key={l.quest.id} line={l} level={lv.stars} onProgress={p.onProgress} onOpen={p.onOpen} />)}
            </ul>
          </details>
        ))}
      </section>
    </article>
  );
}
