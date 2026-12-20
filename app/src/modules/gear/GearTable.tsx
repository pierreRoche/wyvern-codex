import { useEffect, useState, type ReactNode } from "react";
import type { ProgressMap } from "../../domain/forgeTypes";
import { useI18n } from "../../i18n";

export interface Column<R> {
  key: string;
  label: string;
  /** Clé de tri associée à la colonne (en-tête cliquable), absente si la colonne ne trie pas. */
  sort?: string;
  numeric?: boolean;
  /** Texte long, peut passer à la ligne. */
  wrap?: boolean;
  render: (row: R) => ReactNode;
}

/** Tableau d'équipement : en-têtes triables, nom cliquable (ouvre la fiche). */
export function GearTable<R extends { id: string }>({ columns, rows, sort, desc, onSort }: {
  columns: Column<R>[];
  rows: R[];
  sort: string;
  desc: boolean;
  onSort: (key: string) => void;
}) {
  return (
    <div className="gear-scroller">
      <table className="grid gear-table" data-testid="gear-table">
        <thead>
          <tr>
            {columns.map((c) => (
              <th key={c.key} className={c.numeric ? "num" : ""} aria-sort={c.sort && c.sort === sort ? (desc ? "descending" : "ascending") : undefined}>
                {c.sort ? (
                  <button className="gear-th" data-testid={`gear-th-${c.sort}`} onClick={() => onSort(c.sort!)}>
                    {c.label}{c.sort === sort ? (desc ? " ▼" : " ▲") : ""}
                  </button>
                ) : c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} data-testid="gear-row" data-id={r.id}>
              {columns.map((c) => <td key={c.key} className={c.numeric ? "num" : c.wrap ? "wrap" : ""}>{c.render(r)}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function toggle<T>(list: T[], v: T): T[] {
  return list.includes(v) ? list.filter((x) => x !== v) : [...list, v];
}

export const slotsText = (n: number) => "◯".repeat(Math.max(0, Math.min(3, n))) + "–".repeat(Math.max(0, 3 - n));
export const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : "0");
export function stateMark(progress: ProgressMap, id: string): string {
  const s = progress.get(id);
  return s === "forged" ? "✓" : s === "goal" ? "★" : "";
}

const RARITIES = Array.from({ length: 10 }, (_, i) => i + 1);

/** Rareté min/max : déplacer une borne au-delà de l'autre emmène l'autre avec elle. */
export function RarityRange({ min, max, onChange }: { min: number; max: number; onChange: (min: number, max: number) => void }) {
  const { gear } = useI18n().t;
  return (
    <label>
      {gear.rarity}{" "}
      <select data-testid="gear-rarity-min" aria-label={gear.rarityRange.min} value={min}
        onChange={(e) => { const v = Number(e.target.value); onChange(v, Math.max(v, max)); }}>
        {RARITIES.map((r) => <option key={r} value={r}>{r}</option>)}
      </select>
      {gear.rarityRange.to}
      <select data-testid="gear-rarity-max" aria-label={gear.rarityRange.max} value={max}
        onChange={(e) => { const v = Number(e.target.value); onChange(Math.min(min, v), v); }}>
        {RARITIES.map((r) => <option key={r} value={r}>{r}</option>)}
      </select>
    </label>
  );
}

/** Choix d'un talent par son nom (liste de suggestions) ; un texte vide retire le filtre. */
export function SkillFilter({ trees, value, onChange }: { trees: { id: string; name: string }[]; value: string | null; onChange: (id: string | null) => void }) {
  const { gear } = useI18n().t;
  const name = trees.find((x) => x.id === value)?.name ?? "";
  const [text, setText] = useState(name);
  useEffect(() => setText(name), [name]);
  const pick = (typed: string) => {
    setText(typed);
    if (!typed.trim()) { if (value) onChange(null); return; }
    const tree = trees.find((x) => x.name.toLowerCase() === typed.trim().toLowerCase());
    if (tree && tree.id !== value) onChange(tree.id);
  };
  return (
    <label>
      {gear.skill}{" "}
      <input data-testid="gear-skill" list="gear-skill-trees" placeholder={gear.all} value={text} onChange={(e) => pick(e.target.value)} />
      <datalist id="gear-skill-trees">
        {trees.map((x) => <option key={x.id} value={x.name} />)}
      </datalist>
    </label>
  );
}

/** Ligne commune : texte, tri (menu + sens), compteur, réinitialisation. */
export function TableHeader({ title, text, onText, sort, sorts, desc, onSort, onDir, count, onReset }: {
  title: string; text: string; onText: (t: string) => void;
  sort: string; sorts: [string, string][]; desc: boolean; onSort: (s: string) => void; onDir: () => void;
  count: number; onReset: () => void;
}) {
  const { gear } = useI18n().t;
  return (
    <>
      <h2>{title}</h2>
      <div className="filters-row">
        <input data-testid="list-filter" type="search" placeholder={gear.header.filterPlaceholder} value={text} onChange={(e) => onText(e.target.value)} />
        <label>
          {gear.header.sortBy}{" "}
          <select data-testid="gear-sort" value={sort} onChange={(e) => onSort(e.target.value)}>
            {sorts.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </label>
        <button className="chip" data-testid="gear-sort-dir" title={desc ? gear.header.descending : gear.header.ascending} onClick={onDir}>{desc ? gear.header.descendingButton : gear.header.ascendingButton}</button>
        <span data-testid="gear-count">{gear.header.results(count)}</span>
        <button className="chip" data-testid="gear-reset" onClick={onReset}>{gear.header.reset}</button>
      </div>
    </>
  );
}
