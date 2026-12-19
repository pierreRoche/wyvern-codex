import { useEffect, useMemo, useState } from "react";
import { extraRandom, isRandomQuest, setRandomOverride, type RandomOverrides } from "../../domain/randomQuests";
import type { GameDb } from "../../data/gameDb";
import type { ProgressMap, ProgressState } from "../../domain/forgeTypes";
import { starsLabel } from "../../domain/gameTerms";
import {
  conditionLabel, conditionState, createProgression, dependents, effectiveLevel, levelLabel, questLine,
  unlockChain, type Progression,
} from "../../domain/progression";
import type { ProgressionQuest } from "../../data/queries/progression";
import { useProgressionData } from "./useProgressionData";
import { useI18n } from "../../i18n";
import type { Messages } from "../../i18n";

/** Texte de l'état d'une condition. */
const conditionText = (state: "met" | "unmet" | "check", t: Messages): string => (state === "check" ? t.progression.checkNote : t.progression.conditionStates[state]);

/** Niveau d'une quête, avec la mention « classée ★N+1 » pour une quête d'ouverture jouable depuis ★N. */
function levelText(p: Progression, q: ProgressionQuest, t: Messages): string {
  const eff = effectiveLevel(p, q);
  return eff !== q.stars ? `${levelLabel(q.hub, eff, t)} (${t.progression.quest.ranked(starsLabel(q.hub, q.stars))})` : levelLabel(q.hub, q.stars, t);
}

/** Case « faite », pour toutes les quêtes (événements compris). */
export function QuestDoneBar({ id, progress, onProgress }: {
  id: string; progress: ProgressMap; onProgress: (id: string, s: ProgressState | null) => void;
}) {
  const { t } = useI18n();
  return (
    <div className="filters-row">
      <label>
        <input type="checkbox" data-testid="quest-done" checked={progress.get(id) === "done"}
          onChange={(e) => onProgress(id, e.target.checked ? "done" : null)} />{" "}
        {t.progression.questPage.done}
      </label>
    </div>
  );
}

/** Marquage « apparition aléatoire » d'une quête : défaut de la base, corrigeable par le joueur. */
export function QuestRandomToggle({ db, id, overrides, onOverrides }: {
  db: GameDb; id: string; overrides: RandomOverrides; onOverrides: (o: RandomOverrides) => void;
}) {
  const { t } = useI18n();
  const [byDefault, setByDefault] = useState<boolean | null>(null);
  useEffect(() => {
    let cancelled = false;
    setByDefault(null);
    db.select<{ extra: unknown }>("SELECT extra FROM quests WHERE id = ?1", [id])
      .then((rows) => { if (!cancelled) setByDefault(extraRandom(rows[0]?.extra)); })
      .catch(() => { if (!cancelled) setByDefault(false); });
    return () => { cancelled = true; };
  }, [db, id]);
  if (byDefault === null) return null;
  const random = isRandomQuest(id, byDefault, overrides);
  return (
    <div className="filters-row">
      <label title={t.encyclopedia.quest.randomHint}>
        <input type="checkbox" data-testid="quest-random-toggle" checked={random}
          onChange={(e) => onOverrides(setRandomOverride(overrides, id, e.target.checked, byDefault))} />{" "}
        🎲 {t.progression.questPage.randomToggle}{byDefault ? t.progression.questPage.randomDefault : ""}
      </label>
    </div>
  );
}

/** Ce qu'il reste à faire avant une quête, dans l'ordre ; rien si elle n'attend rien. */
export function UnlockChainList({ progression: p, id, onOpen }: { progression: Progression; id: string; onOpen: (id: string) => void }) {
  const { t } = useI18n();
  const chain = unlockChain(p, id, t);
  if (chain.length === 0) return null;
  return (
    <ol data-testid="quest-unlock-chain">
      {chain.map((s) =>
        s.type === "quest" ? (
          <li key={s.quest.id} data-testid="quest-chain-quest" data-id={s.quest.id}>
            <button className="link" onClick={() => onOpen(s.quest.id)}>{s.quest.nameFr}</button>
            <span className="detail"> — {levelText(p, s.quest, t)} · {t.progression.categories[s.quest.category]} · {t.progression.statuses[s.status]}</span>
          </li>
        ) : (
          <li key={`${s.condition.questId}|${s.condition.kind}|${s.condition.value}|${s.condition.labelFr}`} data-testid="quest-chain-condition">
            {s.condition.labelFr}
            {s.condition.questId !== id ? t.progression.questPage.forQuest(p.quests.get(s.condition.questId)?.nameFr ?? s.condition.questId) : ""}
            <span className="detail">
              {" "}— {conditionText(s.state, t)}{s.condition.verified ? "" : t.progression.questPage.unverified}{t.progression.questPage.source(s.condition.source)}
            </span>
          </li>
        ),
      )}
    </ol>
  );
}

export function QuestUnlockSections({ db, id, progress, hunterRank, onOpen }: {
  db: GameDb; id: string; progress: ProgressMap; hunterRank: number | null; onOpen: (id: string) => void;
}) {
  const { t } = useI18n();
  const load = useProgressionData(db);
  const p = useMemo(
    () => (load.status === "ready" ? createProgression(load.data, progress, hunterRank) : null),
    [load, progress, hunterRank],
  );
  if (load.status === "loading") return null;
  if (load.status === "outdated") {
    return <p className="empty" data-testid="quest-unlock-outdated">{t.progression.questPage.unlockOutdated}</p>;
  }
  if (load.status === "error" || p === null) return <p className="empty">{t.progression.questPage.unlockUnavailable}</p>;
  const line = questLine(p, id, t);
  if (line === null) return null;
  const chain = unlockChain(p, id, t);
  const own = p.conditions.get(id) ?? [];
  const next = dependents(p, id);

  return (
    <>
      <section className="quest-unlock" data-testid="quest-unlock">
        <h3>{t.progression.questPage.howToUnlock}</h3>
        <p className="meta" data-testid="quest-unlock-status">
          {levelText(p, line.quest, t)} · {t.progression.categories[line.quest.category]} · {t.progression.statuses[line.status]}
          {line.status === "check" ? ` (${t.progression.checkNote})` : ""}
        </p>
        {chain.length === 0 ? (
          <p className="empty">{t.progression.questPage.nothingBefore}</p>
        ) : (
          <UnlockChainList progression={p} id={id} onOpen={onOpen} />
        )}
        {own.length > 0 ? (
          <>
            <h4>{t.progression.questPage.ownConditions}</h4>
            <ul data-testid="quest-unlock-conditions">
              {own.map((c) => (
                <li key={`${c.kind}|${c.value}|${c.labelFr}`}>
                  {c.kind === "quest" ? <button className="link" onClick={() => onOpen(c.value)}>{conditionLabel(p, c, t)}</button> : c.labelFr}
                  <span className="detail">
                    {" "}— {conditionText(conditionState(p, c), t)}{c.verified ? "" : t.progression.questPage.unverified}{t.progression.questPage.source(c.source)}
                  </span>
                </li>
              ))}
            </ul>
          </>
        ) : null}
      </section>
      <section className="quest-unlock" data-testid="quest-unlocks-next">
        <h3>{t.progression.questPage.unlocks}</h3>
        {next.quests.length === 0 && next.opens.length === 0 ? (
          <p className="empty">{t.progression.questPage.noQuest}</p>
        ) : (
          <ul>
            {next.opens.map((o) => (
              <li key={`${o.hub}:${o.stars}`} data-testid="quest-opens-level">
                {t.progression.questPage.opens(levelLabel(o.hub, o.stars, t))}
              </li>
            ))}
            {next.quests.map((q) => (
              <li key={q.id} data-testid="quest-dependent" data-id={q.id}>
                <button className="link" onClick={() => onOpen(q.id)}>{q.nameFr}</button>
                <span className="detail"> — {levelText(p, q, t)} · {t.progression.statuses[questLine(p, q.id, t)!.status]}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
