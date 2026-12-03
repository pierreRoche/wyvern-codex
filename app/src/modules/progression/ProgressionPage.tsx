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
      <h3>Règles d'ouverture ({t.terms.hubs[hub]})</h3>
      <ul>
        {Array.from({ length: Math.max(0, maxLevel - 1) }, (_, i) => i + 1).map((n) => {
          const rs = rules.filter((r) => r.stars === n);
          const sources = [...new Set(rs.map((r) => r.source).filter((s) => s !== ""))].join(" ; ");
          return (
            <li key={n}>
              {starsLabel(hub, n)} → {starsLabel(hub, n + 1)} :{" "}
              {rs.length === 0 ? (
                <span className="detail">aucune règle connue (ouvert sans condition)</span>
              ) : (
                <>
                  {rs.map((r, i) => (
                    <span key={r.questId}>
                      {i > 0 ? ", " : ""}
                      <button className="link" onClick={() => onOpen(r.questId)}>{progression.quests.get(r.questId)?.nameFr ?? r.questId}</button>
                    </span>
                  ))}
                  <span className="detail">
                    {sources ? ` — source : ${sources}` : ""}
                    {rs.some((r) => !r.verified) ? " · non vérifiée" : ""}
                  </span>
                </>
              )}
            </li>
          );
        })}
      </ul>
      <p className="detail">Les conditions spéciales et leurs sources sont sur chaque fiche de quête (« Comment la débloquer »).</p>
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

  if (load.status === "loading") return <p>Chargement…</p>;
  if (load.status === "outdated") {
    return (
      <p className="empty" data-testid="progression-outdated">
        Base de jeu à mettre à jour : elle ne contient pas les règles de déblocage. Reconstruire la base avec
        « .venv/Scripts/python -m pipeline build mh4u --offline ».
      </p>
    );
  }
  if (load.status === "error" || progression === null) {
    return <p className="empty" data-testid="progression-error">Chargement de la progression impossible.</p>;
  }

  const hub = p.hub;
  const step = nextStep(progression, hub);
  const levels = questsByLevel(progression, hub);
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
      <h2>Progression</h2>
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
          Rang de chasseur{" "}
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
          {rankInvalid ? <span className="detail" role="alert" data-testid="progression-hunter-rank-error"> Entier de 1 à 999</span> : null}
        </label>
        <label>
          J'en suis à {t.terms.hubs[hub]}{" "}
          <select data-testid="progression-shortcut-level" value={level}
            onChange={(e) => {
              setShortcutLevel(Number(e.target.value));
              setPending(null);
            }}>
            {Array.from({ length: step.maxLevel }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{starsLabel(hub, n)}</option>)}
          </select>
        </label>
        <button data-testid="progression-shortcut" onClick={() => setPending(shortcutTargets(progression, hub, level))}>Appliquer</button>
        <button className="link" data-testid="progression-rules-toggle" onClick={() => setRulesOpen(!rulesOpen)}>
          Règles d'ouverture et sources
        </button>
      </div>
      {pending !== null ? (
        <div className="shortcut-confirm" data-testid="progression-shortcut-confirm">
          <p>
            {pending.length === 0
              ? level <= 1
                ? `${levelLabel(hub, 1, t)} est le premier niveau : aucune quête à cocher en dessous. Choisis le niveau où tu en es (par exemple ${starsLabel(hub, Math.min(step.maxLevel, 8))}).`
                : `Les quêtes clés et urgentes de ${levelLabel(hub, 1, t)} à ${starsLabel(hub, level - 1)} sont déjà toutes cochées.`
              : `${pending.length} ${pending.length > 1 ? "quêtes clés et urgentes seront cochées" : "quête clé ou urgente sera cochée"} `
                + `(${levelLabel(hub, 1, t)} à ${starsLabel(hub, level - 1)}). Les quêtes normales ne sont pas touchées ; rien n'est décoché.`}
          </p>
          <button data-testid="progression-shortcut-ok" disabled={pending.length === 0} onClick={confirmShortcut}>Confirmer</button>{" "}
          <button data-testid="progression-shortcut-cancel" onClick={() => setPending(null)}>Annuler</button>
        </div>
      ) : null}
      {rulesOpen ? (
        <RulesPanel hub={hub} maxLevel={step.maxLevel} rules={load.data.starRules.filter((r) => r.hub === hub)}
          progression={progression} onOpen={p.onOpen} />
      ) : null}
      {progression.done.size === 0 ? (
        <p className="empty" data-testid="progression-empty">
          Aucune quête cochée. Indique où tu en es avec « J'en suis à … » ci-dessus, ou coche les quêtes déjà faites.
        </p>
      ) : null}
      <section data-testid="progression-next">
        <h3>Prochaine étape</h3>
        <p className="meta" data-testid="progression-level">
          Niveau actuel : {levelLabel(hub, step.level, t)}{step.level === step.maxLevel ? " (dernier niveau)" : ""}
        </p>
        <h4>Quêtes clés restantes</h4>
        <Lines lines={step.keys} testId="progression-keys" empty="Toutes les quêtes clés de ce niveau sont faites." {...lines} />
        <h4>{step.urgent.length > 1 ? "Quêtes urgentes" : "Quête urgente"}</h4>
        <Lines lines={step.urgent} testId="progression-urgent" empty="Pas de quête urgente à ce niveau." {...lines} />
        <h4>Nouvellement débloquées</h4>
        <Lines lines={step.newlyUnlocked} testId="progression-newly" empty="Aucune." {...lines} />
        <h4>Proches</h4>
        <Lines lines={step.near} testId="progression-near" empty="Aucune." {...lines} />
      </section>
      <section>
        <h3>Toutes les quêtes ({t.terms.hubs[hub]})</h3>
        {levels.map((lv) => (
          <details key={`${hub}-${lv.stars}`} data-testid={`progression-level-${lv.stars}`} open={lv.stars === step.level}>
            <summary>
              {levelLabel(hub, lv.stars, t)} — {lv.lines.filter((l) => l.status === "done").length} / {lv.lines.length} faites
              {lv.open ? "" : " · verrouillé"}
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
