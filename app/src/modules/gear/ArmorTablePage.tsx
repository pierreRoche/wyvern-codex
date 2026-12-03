import { useEffect, useMemo, useState } from "react";
import { error } from "@tauri-apps/plugin-log";
import type { GameDb } from "../../data/gameDb";
import { armorSkillTrees, loadArmorRows } from "../../data/queries/gearTables";
import { ELEMENTS, type ResElement } from "../../domain/build";
import type { ProgressMap } from "../../domain/forgeTypes";
import {
  ARMOR_PARTS, armorPoints, chooseSort, DEFAULT_ARMOR_TABLE, filterArmor, resTotal, sortArmor, withSkillTree,
  type ArmorRow, type ArmorSort, type ArmorTableState,
} from "../../domain/gearTable";
import { useI18n } from "../../i18n";
import { GearTable, RarityRange, signed, slotsText, stateMark, TableHeader, toggle, type Column } from "./GearTable";

const skillsText = (a: ArmorRow) => a.skills.map((k) => `${k.name} ${signed(k.points)}`).join(", ") || "—";

export function ArmorTablePage({ db, showHidden, progress, onOpen, state: s, onState }: {
  db: GameDb; showHidden: boolean; progress: ProgressMap; onOpen: (id: string) => void;
  state: ArmorTableState; onState: (s: ArmorTableState) => void;
}) {
  const { t, lang } = useI18n();
  const { gear } = t;
  const partName = t.terms.armorParts;
  const elementName = t.terms.elements;
  const [rows, setRows] = useState<ArmorRow[]>([]);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let cancelled = false;
    setFailed(false);
    loadArmorRows(db, showHidden)
      .then((r) => { if (!cancelled) setRows(r); })
      .catch((e) => {
        if (cancelled) return;
        setFailed(true);
        void error(`Tableau des armures impossible : ${String(e)}`).catch(() => {});
      });
    return () => { cancelled = true; };
  }, [db, showHidden]);

  const trees = useMemo(() => armorSkillTrees(rows, lang), [rows, lang]);
  const treeName = trees.find((x) => x.id === s.skillTree)?.name ?? "";
  const [skillText, setSkillText] = useState(treeName);
  useEffect(() => setSkillText(treeName), [treeName]);
  const pickSkill = (text: string) => {
    setSkillText(text);
    if (!text.trim()) { if (s.skillTree) onState(withSkillTree(s, null)); return; }
    const tree = trees.find((x) => x.name.toLowerCase() === text.trim().toLowerCase());
    if (tree && tree.id !== s.skillTree) onState(withSkillTree(s, tree.id));
  };

  const shown = useMemo(() => sortArmor(filterArmor(rows, s, progress), s, lang), [rows, s, progress, lang]);
  const set = (o: Partial<ArmorTableState>) => onState({ ...s, ...o });
  const sorts: [ArmorSort, string][] = [
    ["name", gear.name], ["rarity", gear.rarity], ["defense", gear.defense], ["res", gear.elementDefense], ["slots", gear.slots],
    ...(s.skillTree ? [["skill", gear.pointsOf(treeName)] as [ArmorSort, string]] : []),
  ];

  const columns: Column<ArmorRow>[] = [
    { key: "name", label: gear.name, sort: "name", render: (a) => <button data-testid="list-item" className="gear-name" onClick={() => onOpen(a.id)}>{a.nameFr}</button> },
    { key: "part", label: gear.part, render: (a) => partName[a.part] ?? a.part },
    { key: "rarity", label: gear.rarity, sort: "rarity", numeric: true, render: (a) => a.rarity },
    { key: "defense", label: gear.defense, sort: "defense", numeric: true, render: (a) => `${a.defense} → ${a.maxDefense}` },
    ...ELEMENTS.map((e): Column<ArmorRow> => ({ key: e, label: elementName[e], numeric: true, render: (a) => signed(a.res[e]) })),
    ...(s.sort === "res" ? [{ key: "total", label: gear.total, sort: "res", numeric: true, render: (a: ArmorRow) => <span data-testid="gear-res-total">{signed(resTotal(a, s.resSort))}</span> }] : []),
    ...(s.skillTree ? [{ key: "points", label: gear.points, sort: "skill", numeric: true, render: (a: ArmorRow) => <span data-testid="gear-points">{signed(armorPoints(a, s.skillTree))}</span> }] : []),
    { key: "slots", label: gear.slotsShort, sort: "slots", render: (a) => slotsText(a.slots) },
    { key: "skills", label: gear.skills, wrap: true, render: skillsText },
    { key: "state", label: gear.state, render: (a) => stateMark(progress, a.id) },
  ];

  return (
    <section className="gear-page" data-testid="armor-table-page">
      <TableHeader title={gear.armor} text={s.text} onText={(text) => set({ text })} sort={s.sort} sorts={sorts} desc={s.desc}
        onSort={(k) => onState(chooseSort(s, k as ArmorSort, false))} onDir={() => set({ desc: !s.desc })}
        count={shown.length} onReset={() => onState(DEFAULT_ARMOR_TABLE)} />
      <div className="filters">
        <div className="chips">
          {ARMOR_PARTS.map((p) => (
            <button key={p} className="chip" data-testid={`gear-part-${p}`} aria-pressed={s.parts.includes(p)}
              onClick={() => set({ parts: toggle(s.parts, p) })}>{partName[p]}</button>
          ))}
        </div>
        <div className="filters-row">
          <RarityRange min={s.rarityMin} max={s.rarityMax} onChange={(rarityMin, rarityMax) => set({ rarityMin, rarityMax })} />
          <label>
            {gear.hunterProfile}{" "}
            <select data-testid="gear-hunter" value={s.hunter} onChange={(e) => set({ hunter: e.target.value as ArmorTableState["hunter"] })}>
              <option value="all">{gear.all}</option>
              <option value="Blade">{t.terms.hunterTypes.Blade}</option>
              <option value="Gunner">{t.terms.hunterTypes.Gunner}</option>
            </select>
          </label>
          <label>
            {gear.resistance}{" "}
            <select data-testid="gear-res-element" value={s.resElement ?? ""} onChange={(e) => set({ resElement: (e.target.value || null) as ResElement | null })}>
              <option value="">—</option>
              {ELEMENTS.map((e) => <option key={e} value={e}>{elementName[e]}</option>)}
            </select>
            {s.resElement && (
              <>
                {" ≥ "}
                <input data-testid="gear-res-min" aria-label={gear.minResistance} type="number" className="gear-res-min" value={s.resMin}
                  onChange={(e) => { const v = Number(e.target.value); if (Number.isFinite(v)) set({ resMin: Math.round(v) }); }} />
              </>
            )}
          </label>
          <label>
            {gear.skill}{" "}
            <input data-testid="gear-skill" list="gear-skill-trees" placeholder={gear.all} value={skillText} onChange={(e) => pickSkill(e.target.value)} />
            <datalist id="gear-skill-trees">
              {trees.map((x) => <option key={x.id} value={x.name} />)}
            </datalist>
          </label>
          <label>
            {gear.mineArmor}{" "}
            <select data-testid="gear-mine" value={s.mine} onChange={(e) => set({ mine: e.target.value as ArmorTableState["mine"] })}>
              <option value="all">{gear.allFem}</option>
              <option value="forged">{gear.craftedPlural}</option>
              <option value="goal">{gear.goalsPlural}</option>
            </select>
          </label>
        </div>
        {s.sort === "res" && (
          <div className="chips" data-testid="gear-res-sort">
            {gear.elementsAdded}
            {ELEMENTS.map((e) => (
              <button key={e} className="chip" data-testid={`gear-res-sort-${e}`} aria-pressed={s.resSort.includes(e)}
                onClick={() => set({ resSort: ELEMENTS.filter((x) => (x === e ? !s.resSort.includes(e) : s.resSort.includes(x))) })}>
                {elementName[e]}
              </button>
            ))}
          </div>
        )}
      </div>
      {failed && <p role="alert">{t.common.listUnavailable}</p>}
      <GearTable columns={columns} rows={shown} sort={s.sort} desc={s.desc} onSort={(k) => onState(chooseSort(s, k as ArmorSort, true))} />
    </section>
  );
}
