import { useEffect, useMemo, useState } from "react";
import { error } from "@tauri-apps/plugin-log";
import type { GameDb } from "../../data/gameDb";
import { loadWeaponRows } from "../../data/queries/gearTables";
import type { ProgressMap } from "../../domain/forgeTypes";
import {
  chooseSort, DEFAULT_WEAPON_TABLE, filterWeapons, sortWeapons, WEAPON_ELEMENT_LABELS, WEAPON_ELEMENTS,
  type ElementFilter, type WeaponRow, type WeaponSort, type WeaponTableState,
} from "../../domain/gearTable";
import { GearTable, RarityRange, signed, slotsText, stateMark, TableHeader, toggle, type Column } from "./GearTable";
import { useI18n } from "../../i18n";

const SORTS: [WeaponSort, string][] = [
  ["name", "Nom"], ["rarity", "Rareté"], ["raw", "Dégâts bruts"], ["element", "Dégâts élémentaires"],
  ["affinity", "Affinité"], ["slots", "Emplacements"],
];

function elementText(w: WeaponRow): string {
  if (!w.elements.length) return "—";
  return w.elements.map((e) => {
    const t = `${WEAPON_ELEMENT_LABELS[e.type as keyof typeof WEAPON_ELEMENT_LABELS] ?? e.type} ${e.value}`;
    return e.awaken ? `(${t})` : t;
  }).join(" · ");
}

export function WeaponTablePage({ db, showHidden, progress, onOpen, state: s, onState }: {
  db: GameDb; showHidden: boolean; progress: ProgressMap; onOpen: (id: string) => void;
  state: WeaponTableState; onState: (s: WeaponTableState) => void;
}) {
  const typeNames = useI18n().t.terms.weaponTypes;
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

  const shown = useMemo(() => sortWeapons(filterWeapons(rows, s, progress), s), [rows, s, progress]);
  const set = (o: Partial<WeaponTableState>) => onState({ ...s, ...o });

  const columns: Column<WeaponRow>[] = [
    { key: "name", label: "Nom", sort: "name", render: (w) => <button data-testid="list-item" className="gear-name" onClick={() => onOpen(w.id)}>{w.nameFr}</button> },
    { key: "type", label: "Type", render: (w) => typeNames[w.type] ?? w.type },
    { key: "rarity", label: "Rareté", sort: "rarity", numeric: true, render: (w) => w.rarity },
    { key: "attack", label: "Attaque", sort: "raw", numeric: true, render: (w) => w.attack },
    { key: "affinity", label: "Affinité", sort: "affinity", numeric: true, render: (w) => `${signed(w.affinity)} %` },
    { key: "element", label: "Élément", sort: "element", render: (w) => <span data-testid="gear-element">{elementText(w)}</span> },
    { key: "slots", label: "Empl.", sort: "slots", render: (w) => slotsText(w.slots) },
    { key: "state", label: "État", render: (w) => stateMark(progress, w.id) },
  ];

  return (
    <section className="gear-page" data-testid="weapon-table-page">
      <TableHeader title="Armes" text={s.text} onText={(text) => set({ text })} sort={s.sort} sorts={SORTS} desc={s.desc}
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
            Élément{" "}
            <select data-testid="gear-element-filter" value={s.element} onChange={(e) => set({ element: e.target.value as ElementFilter })}>
              <option value="all">Tous</option>
              <option value="none">Aucun (brut)</option>
              {WEAPON_ELEMENTS.map((e) => <option key={e} value={e}>{WEAPON_ELEMENT_LABELS[e]}</option>)}
            </select>
          </label>
          <label>
            Mes armes{" "}
            <select data-testid="gear-mine" value={s.mine} onChange={(e) => set({ mine: e.target.value as WeaponTableState["mine"] })}>
              <option value="all">Toutes</option>
              <option value="forged">Forgées</option>
              <option value="goal">Objectifs</option>
              <option value="final">Finales</option>
            </select>
          </label>
        </div>
      </div>
      {failed && <p role="alert">Liste indisponible</p>}
      <GearTable columns={columns} rows={shown} sort={s.sort} desc={s.desc} onSort={(k) => onState(chooseSort(s, k as WeaponSort, true))} />
    </section>
  );
}
