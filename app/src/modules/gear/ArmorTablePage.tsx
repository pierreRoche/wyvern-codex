import { useEffect, useMemo, useState } from "react";
import { error } from "@tauri-apps/plugin-log";
import type { GameDb } from "../../data/gameDb";
import { armorSkillTrees, loadArmorRows } from "../../data/queries/gearTables";
import { ELEMENT_LABELS, ELEMENTS, type ResElement } from "../../domain/build";
import type { ProgressMap } from "../../domain/forgeTypes";
import {
  ARMOR_PART_LABELS, ARMOR_PARTS, armorPoints, chooseSort, DEFAULT_ARMOR_TABLE, filterArmor, resTotal, sortArmor, withSkillTree,
  type ArmorRow, type ArmorSort, type ArmorTableState,
} from "../../domain/gearTable";
import { GearTable, RarityRange, signed, slotsText, stateMark, TableHeader, toggle, type Column } from "./GearTable";

const skillsText = (a: ArmorRow) => a.skills.map((k) => `${k.name} ${signed(k.points)}`).join(", ") || "—";

export function ArmorTablePage({ db, showHidden, progress, onOpen, state: s, onState }: {
  db: GameDb; showHidden: boolean; progress: ProgressMap; onOpen: (id: string) => void;
  state: ArmorTableState; onState: (s: ArmorTableState) => void;
}) {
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

  const trees = useMemo(() => armorSkillTrees(rows), [rows]);
  const treeName = trees.find((t) => t.id === s.skillTree)?.name ?? "";
  const [skillText, setSkillText] = useState(treeName);
  useEffect(() => setSkillText(treeName), [treeName]);
  const pickSkill = (text: string) => {
    setSkillText(text);
    if (!text.trim()) { if (s.skillTree) onState(withSkillTree(s, null)); return; }
    const t = trees.find((x) => x.name.toLowerCase() === text.trim().toLowerCase());
    if (t && t.id !== s.skillTree) onState(withSkillTree(s, t.id));
  };

  const shown = useMemo(() => sortArmor(filterArmor(rows, s, progress), s), [rows, s, progress]);
  const set = (o: Partial<ArmorTableState>) => onState({ ...s, ...o });
  const sorts: [ArmorSort, string][] = [
    ["name", "Nom"], ["rarity", "Rareté"], ["defense", "Défense"], ["res", "Défense élémentaire"], ["slots", "Emplacements"],
    ...(s.skillTree ? [["skill", `Points : ${treeName}`] as [ArmorSort, string]] : []),
  ];

  const columns: Column<ArmorRow>[] = [
    { key: "name", label: "Nom", sort: "name", render: (a) => <button data-testid="list-item" className="gear-name" onClick={() => onOpen(a.id)}>{a.nameFr}</button> },
    { key: "part", label: "Partie", render: (a) => ARMOR_PART_LABELS[a.part] ?? a.part },
    { key: "rarity", label: "Rareté", sort: "rarity", numeric: true, render: (a) => a.rarity },
    { key: "defense", label: "Défense", sort: "defense", numeric: true, render: (a) => `${a.defense} → ${a.maxDefense}` },
    ...ELEMENTS.map((e): Column<ArmorRow> => ({ key: e, label: ELEMENT_LABELS[e], numeric: true, render: (a) => signed(a.res[e]) })),
    ...(s.sort === "res" ? [{ key: "total", label: "Total", sort: "res", numeric: true, render: (a: ArmorRow) => <span data-testid="gear-res-total">{signed(resTotal(a, s.resSort))}</span> }] : []),
    ...(s.skillTree ? [{ key: "points", label: "Points", sort: "skill", numeric: true, render: (a: ArmorRow) => <span data-testid="gear-points">{signed(armorPoints(a, s.skillTree))}</span> }] : []),
    { key: "slots", label: "Empl.", sort: "slots", render: (a) => slotsText(a.slots) },
    { key: "skills", label: "Talents", wrap: true, render: skillsText },
    { key: "state", label: "État", render: (a) => stateMark(progress, a.id) },
  ];

  return (
    <section className="gear-page" data-testid="armor-table-page">
      <TableHeader title="Armures" text={s.text} onText={(text) => set({ text })} sort={s.sort} sorts={sorts} desc={s.desc}
        onSort={(k) => onState(chooseSort(s, k as ArmorSort, false))} onDir={() => set({ desc: !s.desc })}
        count={shown.length} onReset={() => onState(DEFAULT_ARMOR_TABLE)} />
      <div className="filters">
        <div className="chips">
          {ARMOR_PARTS.map((p) => (
            <button key={p} className="chip" data-testid={`gear-part-${p}`} aria-pressed={s.parts.includes(p)}
              onClick={() => set({ parts: toggle(s.parts, p) })}>{ARMOR_PART_LABELS[p]}</button>
          ))}
        </div>
        <div className="filters-row">
          <RarityRange min={s.rarityMin} max={s.rarityMax} onChange={(rarityMin, rarityMax) => set({ rarityMin, rarityMax })} />
          <label>
            Lame / Artilleur{" "}
            <select data-testid="gear-hunter" value={s.hunter} onChange={(e) => set({ hunter: e.target.value as ArmorTableState["hunter"] })}>
              <option value="all">Tous</option>
              <option value="Blade">Lame</option>
              <option value="Gunner">Artilleur</option>
            </select>
          </label>
          <label>
            Résistance{" "}
            <select data-testid="gear-res-element" value={s.resElement ?? ""} onChange={(e) => set({ resElement: (e.target.value || null) as ResElement | null })}>
              <option value="">—</option>
              {ELEMENTS.map((e) => <option key={e} value={e}>{ELEMENT_LABELS[e]}</option>)}
            </select>
            {s.resElement && (
              <>
                {" ≥ "}
                <input data-testid="gear-res-min" aria-label="Résistance minimale" type="number" className="gear-res-min" value={s.resMin}
                  onChange={(e) => { const v = Number(e.target.value); if (Number.isFinite(v)) set({ resMin: Math.round(v) }); }} />
              </>
            )}
          </label>
          <label>
            Talent{" "}
            <input data-testid="gear-skill" list="gear-skill-trees" placeholder="Tous" value={skillText} onChange={(e) => pickSkill(e.target.value)} />
            <datalist id="gear-skill-trees">
              {trees.map((t) => <option key={t.id} value={t.name} />)}
            </datalist>
          </label>
          <label>
            Mes armures{" "}
            <select data-testid="gear-mine" value={s.mine} onChange={(e) => set({ mine: e.target.value as ArmorTableState["mine"] })}>
              <option value="all">Toutes</option>
              <option value="forged">Forgées</option>
              <option value="goal">Objectifs</option>
            </select>
          </label>
        </div>
        {s.sort === "res" && (
          <div className="chips" data-testid="gear-res-sort">
            Éléments additionnés :
            {ELEMENTS.map((e) => (
              <button key={e} className="chip" data-testid={`gear-res-sort-${e}`} aria-pressed={s.resSort.includes(e)}
                onClick={() => set({ resSort: ELEMENTS.filter((x) => (x === e ? !s.resSort.includes(e) : s.resSort.includes(x))) })}>
                {ELEMENT_LABELS[e]}
              </button>
            ))}
          </div>
        )}
      </div>
      {failed && <p role="alert">Liste indisponible</p>}
      <GearTable columns={columns} rows={shown} sort={s.sort} desc={s.desc} onSort={(k) => onState(chooseSort(s, k as ArmorSort, true))} />
    </section>
  );
}
