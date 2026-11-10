import { useEffect, useMemo, useRef, useState } from "react";
import { search, type SearchEntry } from "../data/search";
import { KIND_LABELS, KIND_ORDER } from "./labels";

export function SearchPalette({
  index,
  showHidden,
  onOpen,
  onClose,
}: {
  index: SearchEntry[];
  showHidden: boolean;
  onOpen: (id: string) => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const results = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    input.current?.focus();
    return () => previous?.focus?.();
  }, []);

  // Résultats regroupés par type, dans l'ordre d'affichage ; la sélection suit cet ordre.
  const groups = useMemo(() => {
    const hits = search(index, query, { showHidden });
    return KIND_ORDER.map((kind) => ({ kind, entries: hits.filter((h) => h.entry.kind === kind).map((h) => h.entry) })).filter(
      (g) => g.entries.length > 0,
    );
  }, [index, query, showHidden]);
  const flat = groups.flatMap((g) => g.entries);

  useEffect(() => setSelected(0), [query]);
  useEffect(() => {
    results.current?.querySelector(".selected")?.scrollIntoView({ block: "nearest" });
  }, [selected, groups]);

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setSelected((s) => Math.min(s + 1, flat.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setSelected((s) => Math.max(s - 1, 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      const hit = flat[selected];
      if (hit) onOpen(hit.id);
    }
  }

  let position = 0;
  return (
    <div className="palette-backdrop" onMouseDown={onClose}>
      <div className="palette" role="dialog"
        aria-modal="true"
        aria-label="Recherche"
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.preventDefault();
            onClose();
          }
        }}
        onMouseDown={(e) => e.stopPropagation()}>
        <input
          ref={input}
          data-testid="search-input"
          placeholder="Rechercher un monstre, un objet, une quête…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={onKeyDown}
        />
        <div className="palette-results" ref={results}>
          {groups.map((g) => (
            <div key={g.kind}>
              <h4>{KIND_LABELS[g.kind].full}</h4>
              {g.entries.map((entry) => {
                const i = position++;
                return (
                  <button
                    key={entry.id}
                    data-testid="search-result"
                    className={i === selected ? "selected" : ""}
                    onMouseEnter={() => setSelected(i)}
                    onClick={() => onOpen(entry.id)}
                  >
                    {entry.nameFr}
                    <span className="detail"> {entry.nameEn}</span>
                  </button>
                );
              })}
            </div>
          ))}
          {query && flat.length === 0 ? <p className="empty">Aucun résultat</p> : null}
        </div>
      </div>
    </div>
  );
}
