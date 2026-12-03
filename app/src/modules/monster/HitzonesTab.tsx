import { useState } from "react";
import { bestDamageTypes, columnMaxima, type HitzoneKey, type HitzoneRow } from "../../data/queries/monster";
import { useI18n } from "../../i18n";

const COLUMNS: HitzoneKey[] = ["cut", "impact", "shot", "fire", "water", "thunder", "ice", "dragon", "ko"];

export function HitzonesTab({ rows }: { rows: HitzoneRow[] }) {
  const { t } = useI18n();
  const m = t.encyclopedia.monster;
  const columnLabel = (k: HitzoneKey): string => (k === "ko" ? m.ko : k === "cut" || k === "impact" || k === "shot" ? t.terms.damageTypes[k] : t.terms.elements[k]);
  const states: { state: string; stateFr: string }[] = [];
  for (const r of rows) if (!states.some((s) => s.state === r.state)) states.push({ state: r.state, stateFr: r.stateFr });
  const [state, setState] = useState(states[0]?.state ?? "normal");
  if (rows.length === 0) return <p className="empty">{m.hitzonesUnknown}</p>;
  const shown = rows.filter((r) => r.state === state);
  const max = columnMaxima(shown);

  return (
    <div>
      {states.length > 1 ? (
        <div className="chips" role="group" aria-label={m.state}>
          {m.stateLabel}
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
            <th>{m.part}</th>
            {COLUMNS.map((k) => (
              <th key={k} className="num">{columnLabel(k)}</th>
            ))}
            <th>{m.bestType}</th>
          </tr>
        </thead>
        <tbody>
          {shown.map((r, i) => (
            <tr key={`${r.part}-${i}`}>
              <td>{r.part}</td>
              {COLUMNS.map((k) => {
                const v = r.values[k];
                return (
                  <td key={k} className={v !== null && v > 0 && v === max[k] ? "num best" : "num"}>
                    {v ?? "—"}
                  </td>
                );
              })}
              <td data-testid="best-type">{bestDamageTypes(r).map((d) => t.terms.damageTypes[d]).join(", ") || "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
