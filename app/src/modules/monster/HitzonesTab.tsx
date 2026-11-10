import { useState } from "react";
import { bestDamageTypes, columnMaxima, type DamageType, type HitzoneKey, type HitzoneRow } from "../../data/queries/monster";

const COLUMNS: [HitzoneKey, string][] = [
  ["cut", "Tranchant"], ["impact", "Contondant"], ["shot", "Tir"], ["fire", "Feu"], ["water", "Eau"],
  ["thunder", "Foudre"], ["ice", "Glace"], ["dragon", "Dragon"], ["ko", "KO"],
];
const TYPE_LABELS: Record<DamageType, string> = { cut: "Tranchant", impact: "Contondant", shot: "Tir" };

export function HitzonesTab({ rows }: { rows: HitzoneRow[] }) {
  const states: { state: string; stateFr: string }[] = [];
  for (const r of rows) if (!states.some((s) => s.state === r.state)) states.push({ state: r.state, stateFr: r.stateFr });
  const [state, setState] = useState(states[0]?.state ?? "normal");
  if (rows.length === 0) return <p className="empty">Hitzones inconnues.</p>;
  const shown = rows.filter((r) => r.state === state);
  const max = columnMaxima(shown);

  return (
    <div>
      {states.length > 1 ? (
        <div className="chips" role="group" aria-label="État">
          État :
          {states.map((s) => (
            <button key={s.state} className="chip" aria-pressed={s.state === state} data-testid={`hitzone-state-${s.state}`} onClick={() => setState(s.state)}>
              {s.stateFr}
            </button>
          ))}
        </div>
      ) : null}
      <table className="grid hitzones" data-testid="hitzones">
        <thead>
          <tr>
            <th>Partie</th>
            {COLUMNS.map(([k, label]) => (
              <th key={k} className="num">{label}</th>
            ))}
            <th>Meilleur type</th>
          </tr>
        </thead>
        <tbody>
          {shown.map((r, i) => (
            <tr key={`${r.part}-${i}`}>
              <td>{r.part}</td>
              {COLUMNS.map(([k]) => {
                const v = r.values[k];
                return (
                  <td key={k} className={v !== null && v > 0 && v === max[k] ? "num best" : "num"}>
                    {v ?? "—"}
                  </td>
                );
              })}
              <td data-testid="best-type">{bestDamageTypes(r).map((t) => TYPE_LABELS[t]).join(", ") || "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
