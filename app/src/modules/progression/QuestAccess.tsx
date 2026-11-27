import { conditionLabel, questLine, type Progression } from "../../domain/progression";

/** État d'une quête d'après la Progression : faite, disponible, à vérifier en jeu ou à débloquer (avec ce qui manque). */
export function QuestAccess({ progression: p, questId, onOpen }: { progression: Progression | null; questId: string; onOpen: (id: string) => void }) {
  const line = p ? questLine(p, questId) : null;
  if (!p || !line) return null;
  if (line.status === "done") return <span className="quest-access done" data-testid="quest-access" data-status="done"> · ✓ faite</span>;
  if (line.status === "available") return <span className="quest-access available" data-testid="quest-access" data-status="available"> · disponible</span>;
  if (line.status === "check") {
    return (
      <span className="quest-access check" data-testid="quest-access" data-status="check">
        {" "}· à vérifier en jeu : {line.toCheck.map((c) => conditionLabel(p, c)).join(" ; ")}
      </span>
    );
  }
  return (
    <span className="quest-access locked" data-testid="quest-access" data-status="locked">
      {" "}· 🔒 à débloquer :{" "}
      {line.missing.map((m, i) => (
        <span key={i}>
          {i > 0 ? " ; " : ""}
          {m.questId ? <button className="link" data-testid="quest-access-link" onClick={() => onOpen(m.questId!)}>{m.label}</button> : m.label}
        </span>
      ))}
    </span>
  );
}
