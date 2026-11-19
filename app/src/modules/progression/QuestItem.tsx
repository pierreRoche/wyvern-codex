import type { ProgressState } from "../../domain/forgeTypes";
import { starsLabel } from "../../domain/gameTerms";
import { CATEGORY_LABELS, CHECK_NOTE, STATUS_LABELS, type QuestLine } from "../../domain/progression";

/** `level` : niveau effectif de la quête, s'il diffère de son niveau classé (quête d'ouverture). */
export function QuestItem({ line, onProgress, onOpen, level }: {
  line: QuestLine;
  onProgress: (id: string, s: ProgressState | null) => void;
  onOpen: (id: string) => void;
  level?: number;
}) {
  const q = line.quest;
  const shown = level ?? q.stars;
  return (
    <li className={`progression-quest status-${line.status}`} data-testid="progression-quest" data-id={q.id} data-status={line.status}>
      <input
        type="checkbox"
        data-testid="progression-done"
        aria-label={`${q.nameFr} : faite`}
        checked={line.status === "done"}
        onChange={(e) => onProgress(q.id, e.target.checked ? "done" : null)}
      />{" "}
      <button className="link" data-testid="progression-open" onClick={() => onOpen(q.id)}>{q.nameFr}</button>
      <span className="detail">
        {" "}· {CATEGORY_LABELS[q.category]} · {starsLabel(q.hub, shown)}
        {shown !== q.stars ? ` (classée ${starsLabel(q.hub, q.stars)})` : ""} ·{STATUS_LABELS[line.status]}
      </span>
      {line.status === "check" ? <span className="detail"> · {CHECK_NOTE}</span> : null}
      {line.missing.length ? (
        <span className="missing" data-testid="progression-missing"> — manque : {line.missing.map((m) => m.label).join(" ; ")}</span>
      ) : null}
    </li>
  );
}
