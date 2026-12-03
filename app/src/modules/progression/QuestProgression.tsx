import { useEffect, useMemo, useState } from "react";
import { extraRandom, isRandomQuest, setRandomOverride, type RandomOverrides } from "../../domain/randomQuests";
import type { GameDb } from "../../data/gameDb";
import type { ProgressMap, ProgressState } from "../../domain/forgeTypes";
import { starsLabel } from "../../domain/gameTerms";
import {
  CATEGORY_LABELS, CHECK_NOTE, conditionLabel, conditionState, createProgression, dependents, effectiveLevel, levelLabel, questLine, STATUS_LABELS,
  unlockChain, type Progression,
} from "../../domain/progression";
import type { ProgressionQuest } from "../../data/queries/progression";
import { useProgressionData } from "./useProgressionData";
import { useI18n } from "../../i18n";
import type { Messages } from "../../i18n";

const CONDITION_LABELS = { met: "remplie", unmet: "non remplie", check: CHECK_NOTE } as const;
const sourceText = (s: string) => (s ? ` · source : ${s}` : "");

/** Niveau d'une quête, avec la mention « classée ★N+1 » pour une quête d'ouverture jouable depuis ★N. */
function levelText(p: Progression, q: ProgressionQuest, t: Messages): string {
  const eff = effectiveLevel(p, q);
  return eff !== q.stars ? `${levelLabel(q.hub, eff, t)} (classée ${starsLabel(q.hub, q.stars)})` : levelLabel(q.hub, q.stars, t);
}

/** Case « faite », pour toutes les quêtes (événements compris). */
export function QuestDoneBar({ id, progress, onProgress }: {
  id: string; progress: ProgressMap; onProgress: (id: string, s: ProgressState | null) => void;
}) {
  return (
    <div className="filters-row">
      <label>
        <input type="checkbox" data-testid="quest-done" checked={progress.get(id) === "done"}
          onChange={(e) => onProgress(id, e.target.checked ? "done" : null)} />{" "}
        Quête faite
      </label>
    </div>
  );
}

/** Marquage « apparition aléatoire » d'une quête : défaut de la base, corrigeable par le joueur. */
export function QuestRandomToggle({ db, id, overrides, onOverrides }: {
  db: GameDb; id: string; overrides: RandomOverrides; onOverrides: (o: RandomOverrides) => void;
}) {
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
      <label title="Pas toujours affichée en jeu : finir une autre quête ou relancer le jeu la fait apparaître">
        <input type="checkbox" data-testid="quest-random-toggle" checked={random}
          onChange={(e) => onOverrides(setRandomOverride(overrides, id, e.target.checked, byDefault))} />{" "}
        🎲 Apparition aléatoire{byDefault ? " (marquée par défaut : dragon ancien)" : ""}
      </label>
    </div>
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
    return <p className="empty" data-testid="quest-unlock-outdated">Comment la débloquer : base de jeu à mettre à jour.</p>;
  }
  if (load.status === "error" || p === null) return <p className="empty">Comment la débloquer : informations indisponibles.</p>;
  const line = questLine(p, id);
  if (line === null) return null;
  const chain = unlockChain(p, id);
  const own = p.conditions.get(id) ?? [];
  const next = dependents(p, id);

  return (
    <>
      <section className="quest-unlock" data-testid="quest-unlock">
        <h3>Comment la débloquer</h3>
        <p className="meta" data-testid="quest-unlock-status">
          {levelText(p, line.quest, t)} · {CATEGORY_LABELS[line.quest.category]} · {STATUS_LABELS[line.status]}
          {line.status === "check" ? ` (${CHECK_NOTE})` : ""}
        </p>
        {chain.length === 0 ? (
          <p className="empty">Rien à faire avant cette quête.</p>
        ) : (
          <ol data-testid="quest-unlock-chain">
            {chain.map((s) =>
              s.type === "quest" ? (
                <li key={s.quest.id} data-testid="quest-chain-quest" data-id={s.quest.id}>
                  <button className="link" onClick={() => onOpen(s.quest.id)}>{s.quest.nameFr}</button>
                  <span className="detail"> — {levelText(p, s.quest, t)} · {CATEGORY_LABELS[s.quest.category]} · {STATUS_LABELS[s.status]}</span>
                </li>
              ) : (
                <li key={`${s.condition.questId}|${s.condition.kind}|${s.condition.value}|${s.condition.labelFr}`} data-testid="quest-chain-condition">
                  {s.condition.labelFr}
                  {s.condition.questId !== id ? ` (pour « ${p.quests.get(s.condition.questId)?.nameFr ?? s.condition.questId} »)` : ""}
                  <span className="detail">
                    {" "}— {CONDITION_LABELS[s.state]}{s.condition.verified ? "" : " · condition non vérifiée"}{sourceText(s.condition.source)}
                  </span>
                </li>
              ),
            )}
          </ol>
        )}
        {own.length > 0 ? (
          <>
            <h4>Conditions de cette quête</h4>
            <ul data-testid="quest-unlock-conditions">
              {own.map((c) => (
                <li key={`${c.kind}|${c.value}|${c.labelFr}`}>
                  {c.kind === "quest" ? <button className="link" onClick={() => onOpen(c.value)}>{conditionLabel(p, c, t)}</button> : c.labelFr}
                  <span className="detail">
                    {" "}— {CONDITION_LABELS[conditionState(p, c)]}{c.verified ? "" : " · condition non vérifiée"}{sourceText(c.source)}
                  </span>
                </li>
              ))}
            </ul>
          </>
        ) : null}
      </section>
      <section className="quest-unlock" data-testid="quest-unlocks-next">
        <h3>Débloque</h3>
        {next.quests.length === 0 && next.opens.length === 0 ? (
          <p className="empty">Aucune quête.</p>
        ) : (
          <ul>
            {next.opens.map((o) => (
              <li key={`${o.hub}:${o.stars}`} data-testid="quest-opens-level">
                Ouverture de {levelLabel(o.hub, o.stars, t)} (avec les autres quêtes de la règle d'ouverture)
              </li>
            ))}
            {next.quests.map((q) => (
              <li key={q.id} data-testid="quest-dependent" data-id={q.id}>
                <button className="link" onClick={() => onOpen(q.id)}>{q.nameFr}</button>
                <span className="detail"> — {levelText(p, q, t)} · {STATUS_LABELS[questLine(p, q.id)!.status]}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
