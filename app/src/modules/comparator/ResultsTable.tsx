// app/src/modules/comparator/ResultsTable.tsx
import { Fragment, useState } from "react";
import type { ComparatorResult } from "../../domain/damageTypes";
import type { DamageConfig } from "../../domain/comparatorState";
import { meleeColumnLabel } from "../../domain/moves";
import { formatDefense, type DefenseInfo } from "../../domain/questDefense";

type Ok = Extract<ComparatorResult, { ok: true }>;
const fmt = (x: number) => new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 }).format(x);
const impactsLabel = (n: number) => `par tir complet : ${n} impact${n > 1 ? "s" : ""}`;

/** Ce que mesure la colonne : le coup choisi ou la combinaison (corps à corps), le tir choisi (arc, fusarbalète). */
function measured(r: Ok): string {
  if (r.kind === "melee") {
    if (!r.move) return `combo « ${r.combo.nameFr} »`;
    const n = r.move.hits.length;
    return `coup « ${r.move.nameFr} » (${n} impact${n > 1 ? "s" : ""})`;
  }
  return `${r.shot.nameFr}${r.coating ? `, ${r.coating.nameFr}` : ""} (${impactsLabel(r.impacts)})`;
}

export function ResultsTable({ configs, results, defense }: { configs: DamageConfig[]; results: (ComparatorResult | null)[]; defense: DefenseInfo }) {
  const [detail, setDetail] = useState<string | null>(null); // `${partIndex}:${configId}`
  const first = results.find((r): r is Ok => !!r && r.ok);
  if (!first) return <p className="empty">Choisir un monstre et au moins une arme pour voir les dégâts.</p>;
  const partNames = first.parts.map((p) => p.part);
  const rows = [...partNames.map((name, i) => ({ name, index: i })), { name: "Moyenne des parties", index: -1 }];

  return (
    <table className="grid results" data-testid="results-table">
      {defense.origin === "quest" || defense.origin === "manual" ? (
        <caption data-testid="results-defense">
          défense de quête ×{formatDefense(defense.factor)}{defense.origin === "manual" ? " (valeur manuelle)" : ""}
        </caption>
      ) : null}
      <thead>
        <tr>
          <th>Partie</th>
          {configs.map((c, ci) => {
            const r = results[ci];
            return (
              <th key={c.id} className="num">
                {c.name}
                {r && r.ok && r.kind === "ranged" ? <><br /><small data-testid="result-impacts">{impactsLabel(r.impacts)}</small></> : null}
                {r && r.ok && r.kind === "melee" ? (
                  <><br /><small data-testid="result-move">{meleeColumnLabel(r)}</small></>
                ) : null}
              </th>
            );
          })}
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => {
          const values = results.map((r) => (r && r.ok ? (row.index < 0 ? r.average.total : r.parts[row.index]?.total ?? null) : null));
          const present = values.filter((v): v is number => v !== null);
          const best = Math.max(...present);
          const multi = present.length > 1;
          const open = configs.find((c) => detail === `${row.index}:${c.id}`);
          return (
            <Fragment key={row.index}>
              <tr className={row.index < 0 ? "average" : ""}>
                <td>{row.name}</td>
                {configs.map((c, ci) => {
                  const r = results[ci];
                  if (!r || !r.ok) return <td key={c.id} className="num">—</td>;
                  const p = row.index < 0 ? r.average : r.parts[row.index];
                  const isBest = multi && p.total === best;
                  return (
                    <td key={c.id} className={isBest ? "num best" : "num"} data-testid={isBest ? "result-best" : "result-cell"}
                      onClick={() => setDetail(detail === `${row.index}:${c.id}` ? null : `${row.index}:${c.id}`)}>
                      <b>{fmt(p.total)}</b>
                      <small> {fmt(p.raw)} + {fmt(p.element)}{p.fixed ? ` + ${fmt(p.fixed)}` : ""}</small>
                    </td>
                  );
                })}
              </tr>
              {open ? (() => {
                const r = results[configs.indexOf(open)];
                if (!r || !r.ok) return null;
                const p = row.index >= 0 ? r.parts[row.index] : null;
                return (
                  <tr className="detail-row">
                    <td colSpan={configs.length + 1} data-testid="result-detail">
                      <b>{open.name}</b> — {measured(r)}, attaque réelle {fmt(r.attack)}
                      {p ? `, affinité ${p.affinity} %` : ""}
                      {r.defense !== 1 ? `, défense de quête ×${formatDefense(r.defense)}` : ""}
                      {r.elements.length ? `, élément ${r.elements.map((e) => `${e.type} ${fmt(e.value)}`).join(", ")}` : ""}.
                      {r.applied.length ? <div>Retenus : {r.applied.map((m) => m.nameFr).join(", ")}</div> : null}
                      {r.rejected.length ? <div>Écartés : {r.rejected.map((x) => `${x.modifier.nameFr} (${x.reason})`).join(", ")}</div> : null}
                    </td>
                  </tr>
                );
              })() : null}
            </Fragment>
          );
        })}
      </tbody>
    </table>
  );
}
