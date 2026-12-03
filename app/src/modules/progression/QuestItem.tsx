import type { ProgressState } from "../../domain/forgeTypes";
import { starsLabel } from "../../domain/gameTerms";
import { type QuestLine } from "../../domain/progression";
import { useI18n } from "../../i18n";

/** `level` : niveau effectif de la quête, s'il diffère de son niveau classé (quête d'ouverture). */
export function QuestItem({ line, onProgress, onOpen, level }: {
  line: QuestLine;
  onProgress: (id: string, s: ProgressState | null) => void;
  onOpen: (id: string) => void;
  level?: number;
}) {
  const { t } = useI18n();
  const q = line.quest;
  const shown = level ?? q.stars;
  return (
    <li className={`progression-quest status-${line.status}`} data-testid="progression-quest" data-id={q.id} data-status={line.status}>
      <input
        type="checkbox"
        data-testid="progression-done"
        aria-label={t.progression.quest.doneAria(q.nameFr)}
        checked={line.status === "done"}
        onChange={(e) => onProgress(q.id, e.target.checked ? "done" : null)}
      />{" "}
      <button className="link" data-testid="progression-open" onClick={() => onOpen(q.id)}>{q.nameFr}</button>
      <span className="detail">
        {" "}· {t.progression.categories[q.category]} · {starsLabel(q.hub, shown)}
        {shown !== q.stars ? ` (${t.progression.quest.ranked(starsLabel(q.hub, q.stars))})` : ""} ·{t.progression.statuses[line.status]}
      </span>
      {line.status === "check" ? <span className="detail"> · {t.progression.checkNote}</span> : null}
      {line.missing.length ? (
        <span className="missing" data-testid="progression-missing">{t.progression.quest.missing(line.missing.map((m) => m.label).join(" ; "))}</span>
      ) : null}
    </li>
  );
}
