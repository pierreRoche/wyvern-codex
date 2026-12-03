import { conditionLabel, questLine, type Progression } from "../../domain/progression";
import { useI18n } from "../../i18n";

/** État d'une quête d'après la Progression : faite, disponible, à vérifier en jeu ou à débloquer (avec ce qui manque). */
export function QuestAccess({ progression: p, questId, onOpen }: { progression: Progression | null; questId: string; onOpen: (id: string) => void }) {
  const { t } = useI18n();
  const line = p ? questLine(p, questId, t) : null;
  if (!p || !line) return null;
  if (line.status === "done") return <span className="quest-access done" data-testid="quest-access" data-status="done"> · ✓ {t.encyclopedia.quest.access.done}</span>;
  if (line.status === "available") return <span className="quest-access available" data-testid="quest-access" data-status="available"> · {t.encyclopedia.quest.access.available}</span>;
  if (line.status === "check") {
    return (
      <span className="quest-access check" data-testid="quest-access" data-status="check">
        {" "}· {t.encyclopedia.quest.access.check} {line.toCheck.map((c) => conditionLabel(p, c, t)).join(" ; ")}
      </span>
    );
  }
  return (
    <span className="quest-access locked" data-testid="quest-access" data-status="locked">
      {" "}· 🔒 {t.encyclopedia.quest.access.locked}{" "}
      {line.missing.map((m, i) => (
        <span key={i}>
          {i > 0 ? " ; " : ""}
          {m.questId ? <button className="link" data-testid="quest-access-link" onClick={() => onOpen(m.questId!)}>{m.label}</button> : m.label}
        </span>
      ))}
    </span>
  );
}
