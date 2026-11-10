import { useEffect, useState } from "react";
import { error } from "@tauri-apps/plugin-log";
import { listEntities } from "../data/entities";
import type { GameDb } from "../data/gameDb";
import { normalize, type EntityKind } from "../data/search";
import { KIND_LABELS } from "../shell/labels";

export function EntityList({
  db,
  kind,
  showHidden,
  onOpen,
}: {
  db: GameDb;
  kind: EntityKind;
  showHidden: boolean;
  onOpen: (id: string) => void;
}) {
  const [rows, setRows] = useState<{ id: string; nameFr: string }[]>([]);
  const [filter, setFilter] = useState("");

  useEffect(() => {
    let cancelled = false;
    setFilter("");
    setRows([]);
    listEntities(db, kind, showHidden)
      .then((r) => {
        if (!cancelled) setRows(r);
      })
      .catch((e) => void error(`Liste impossible : ${String(e)}`).catch(() => {}));
    return () => {
      cancelled = true;
    };
  }, [db, kind, showHidden]);

  const q = normalize(filter);
  const shown = q ? rows.filter((r) => normalize(r.nameFr).includes(q)) : rows;

  return (
    <section className="entity-list">
      <h2>{KIND_LABELS[kind].full}</h2>
      <input
        data-testid="list-filter"
        type="search"
        placeholder="Filtrer…"
        value={filter}
        onChange={(e) => setFilter(e.target.value)}
      />
      <ul>
        {shown.map((r) => (
          <li key={r.id}>
            <button data-testid="list-item" onClick={() => onOpen(r.id)}>
              {r.nameFr}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
