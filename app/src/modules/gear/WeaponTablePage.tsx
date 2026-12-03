import { useEffect, useMemo, useState } from "react";
import { error } from "@tauri-apps/plugin-log";
import type { GameDb } from "../../data/gameDb";
import { loadWeaponRows } from "../../data/queries/gearTables";
import type { ProgressMap } from "../../domain/forgeTypes";
import {
  chooseSort, DEFAULT_WEAPON_TABLE, filterWeapons, sortWeapons, weaponElementLabel, WEAPON_ELEMENTS,
  type ElementFilter, type WeaponRow, type WeaponSort, type WeaponTableState,
} from "../../domain/gearTable";
import { GearTable, RarityRange, signed, slotsText, stateMark, TableHeader, toggle, type Column } from "./GearTable";
import { useI18n, type Messages } from "../../i18n";

const sorts = (g: Messages["gear"]): [WeaponSort, string][] => [
  ["name", g.name], ["rarity", g.rarity], ["raw", g.rawDamage], ["element", g.elementDamage],
  ["affinity", g.affinity], ["slots", g.slots],
];

function elementText(w: WeaponRow, t: Messages): string {
  if (!w.elements.length) return "—";
  return w.elements.map((e) => {
    const text = `${weaponElementLabel(e.type, t)} ${e.value}`;
    return e.awaken ? `(${text})` : text;
  }).join(" · ");
}

export function WeaponTablePage({ db, showHidden, progress, onOpen, state: s, onState }: {
  db: GameDb; showHidden: boolean; progress: ProgressMap; onOpen: (id: string) => void;
  state: WeaponTableState; onState: (s: WeaponTableState) => void;
}) {
  const { t, lang } = useI18n();
  const { gear } = t;
  const typeNames = t.terms.weaponTypes;
  const [rows, setRows] = useState<WeaponRow[]>([]);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let cancelled = false;
    setFailed(false);
    loadWeaponRows(db, showHidden)
      .then((r) => { if (!cancelled) setRows(r); })
      .catch((e) => {
        if (cancelled) return;
        setFailed(true);
        void error(`Tableau des armes impossible : ${String(e)}`).catch(() => {});
      });
    return () => { cancelled = true; };
  }, [db, showHidden]);

  const shown = useMemo(() => sortWeapons(filterWeapons(rows, s, progress), s, lang), [rows, s, progress, lang]);
  const set = (o: Partial<WeaponTableState>) => onState({ ...s, ...o });

  const columns: Column<WeaponRow>[] = [
    { key: "name", label: gear.name, sort: "name", render: (w) => <button data-testid="list-item" className="gear-name" onClick={() => onOpen(w.id)}>{w.nameFr}</button> },
    { key: "type", label: gear.type, render: (w) => typeNames[w.type] ?? w.type },
    { key: "rarity", label: gear.rarity, sort: "rarity", numeric: true, render: (w) => w.rarity },
    { key: "attack", label: gear.attack, sort: "raw", numeric: true, render: (w) => w.attack },
    { key: "affinity", label: gear.affinity, sort: "affinity", numeric: true, render: (w) => gear.percent(signed(w.affinity)) },
    { key: "element", label: gear.element, sort: "element", render: (w) => <span data-testid="gear-element">{elementText(w, t)}</span> },
    { key: "slots", label: gear.slotsShort, sort: "slots", render: (w) => slotsText(w.slots) },
    { key: "state", label: gear.state, render: (w) => stateMark(progress, w.id) },
  ];

  return (
    <section className="gear-page" data-testid="weapon-table-page">
      <TableHeader title={gear.weapons} text={s.text} onText={(text) => set({ text })} sort={s.sort} sorts={sorts(gear)} desc={s.desc}
        onSort={(k) => onState(chooseSort(s, k as WeaponSort, false))} onDir={() => set({ desc: !s.desc })}
        count={shown.length} onReset={() => onState(DEFAULT_WEAPON_TABLE)} />
      <div className="filters">
        <div className="chips">
          {Object.entries(typeNames).map(([t, label]) => (
            <button key={t} className="chip" data-testid={`gear-type-${t}`} aria-pressed={s.types.includes(t)}
              onClick={() => set({ types: toggle(s.types, t) })}>{label}</button>
          ))}
        </div>
        <div className="filters-row">
          <RarityRange min={s.rarityMin} max={s.rarityMax} onChange={(rarityMin, rarityMax) => set({ rarityMin, rarityMax })} />
          <label>
            {gear.element}{" "}
            <select data-testid="gear-element-filter" value={s.element} onChange={(e) => set({ element: e.target.value as ElementFilter })}>
              <option value="all">{gear.all}</option>
              <option value="none">{gear.noElement}</option>
              {WEAPON_ELEMENTS.map((e) => <option key={e} value={e}>{weaponElementLabel(e, t)}</option>)}
            </select>
          </label>
          <label>
            {gear.mineWeapons}{" "}
            <select data-testid="gear-mine" value={s.mine} onChange={(e) => set({ mine: e.target.value as WeaponTableState["mine"] })}>
              <option value="all">{gear.allFem}</option>
              <option value="forged">{gear.craftedPlural}</option>
              <option value="goal">{gear.goalsPlural}</option>
              <option value="final">{gear.final}</option>
            </select>
          </label>
        </div>
      </div>
      {failed && <p role="alert">{t.common.listUnavailable}</p>}
      <GearTable columns={columns} rows={shown} sort={s.sort} desc={s.desc} onSort={(k) => onState(chooseSort(s, k as WeaponSort, true))} />
    </section>
  );
}
