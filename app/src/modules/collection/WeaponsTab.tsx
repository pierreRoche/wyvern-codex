import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { MELEE_TYPES, RANGED_TYPES } from "../../data/queries/weapon";
import type { ForgeData } from "../../data/queries/forge";
import { weaponStats } from "../../domain/collectionStats";
import { formatPct } from "../../domain/format";
import { layoutTrees } from "../../domain/forgeLayout";
import type { ProgressMap, ProgressState } from "../../domain/forgeTypes";
import { WeaponDetail } from "./WeaponDetail";
import type { PathChoices } from "../../domain/forgePath";
import { useI18n } from "../../i18n";

const NODE_W = 190;
const NODE_H = 46;
const GAP_X = 34;
const GAP_Y = 10;
/** Marge sous le cadre de l'arbre (padding de la page) et hauteur minimale du cadre. */
const FIT_MARGIN = 16;
const MIN_TREE_HEIGHT = 200;
const TYPES = [...MELEE_TYPES, ...RANGED_TYPES];
let lastType = "great_sword";

export function WeaponsTab({ data, progress, onProgress, onOpen, focus, showHidden, choices, onChoice }: {
  data: ForgeData; progress: ProgressMap; onProgress: (id: string, s: ProgressState | null) => void;
  onOpen: (id: string) => void; focus: string | null; showHidden: boolean;
  choices: PathChoices; onChoice: (goalId: string, key: string | null) => void;
}) {
  const { t, lang } = useI18n();
  const typeNames = t.terms.weaponTypes;
  const byId = useMemo(() => new Map(data.weapons.map((w) => [w.id, w])), [data]);
  const focused = focus ? byId.get(focus) : undefined;
  const [type, setType] = useState(focused?.type ?? lastType);
  const [selected, setSelected] = useState<string | null>(focused?.id ?? null);
  const [search, setSearch] = useState("");
  const [scrollReq, setScrollReq] = useState<{ id: string; n: number } | null>(focused ? { id: focused.id, n: 1 } : null);
  const scroller = useRef<HTMLDivElement>(null);
  const stats = useMemo(() => weaponStats(data.weapons, progress, showHidden), [data, progress, showHidden]);
  const shown = useMemo(() => data.weapons.filter((w) => w.type === type && (showHidden || !w.jpOnly)), [data, type, showHidden]);
  const trees = useMemo(() => layoutTrees(shown).map((t) => ({ ...t, index: new Map(t.nodes.map((n) => [n.id, n])) })), [shown]);
  const visible = useMemo(() => data.weapons.filter((w) => showHidden || !w.jpOnly), [data, showHidden]);

  const visibleIds = useMemo(() => new Set(visible.map((w) => w.id)), [visible]);
  const effective = selected && visibleIds.has(selected) ? selected : null;

  // Le cadre de l'arbre tient dans la hauteur restante de la fenêtre : sa barre de défilement horizontale reste visible
  // même quand la fenêtre n'est pas en plein écran (sinon elle tombe sous le bas de l'écran).
  const [maxHeight, setMaxHeight] = useState<number | null>(null);
  useLayoutEffect(() => {
    const box = scroller.current;
    if (!box) return;
    const fit = () => {
      const main = box.closest("main");
      const top = box.getBoundingClientRect().top + (main?.scrollTop ?? 0) - (main?.getBoundingClientRect().top ?? 0);
      const available = (main?.clientHeight ?? window.innerHeight) - top - FIT_MARGIN;
      setMaxHeight(Math.max(MIN_TREE_HEIGHT, Math.round(available)));
    };
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, [type, trees.length]);

  // Centre l'arbre uniquement sur une demande explicite (recherche, « Voir dans l'arbre »).
  useEffect(() => {
    if (!scrollReq) return;
    const box = scroller.current;
    const el = box?.querySelector<HTMLElement>(`[data-id="${CSS.escape(scrollReq.id)}"]`);
    if (!box || !el) return;
    const b = box.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    box.scrollTo({
      left: Math.max(0, box.scrollLeft + (r.left - b.left) - (box.clientWidth - r.width) / 2),
      top: Math.max(0, box.scrollTop + (r.top - b.top) - (box.clientHeight - r.height) / 2),
    });
  }, [scrollReq]);

  const choose = (t: string) => {
    lastType = t;
    setType(t);
    setSelected(null);
  };

  return (
    <div className="weapons-tab">
      <div className="chips">
        {TYPES.map((ty) => (
          <button key={ty} className="chip" aria-pressed={ty === type} data-testid={`weapon-type-${ty}`} onClick={() => choose(ty)}>
            {typeNames[ty]} {stats.byType[ty] ? formatPct(stats.byType[ty].pct, lang) : ""}
          </button>
        ))}
      </div>
      <input data-testid="weapon-search" list="forge-weapons" placeholder={t.gear.collection.searchWeapon} value={search}
        onChange={(e) => {
          setSearch(e.target.value);
          const w = visible.find((x) => x.nameFr === e.target.value);
          if (w) {
            lastType = w.type;
            setType(w.type);
            setSelected(w.id);
            setScrollReq((r) => ({ id: w.id, n: (r?.n ?? 0) + 1 }));
          }
        }} />
      <datalist id="forge-weapons">{visible.map((w) => <option key={w.id} value={w.nameFr} />)}</datalist>
      <div className="forge-layout">
        <div className="forge-scroller" ref={scroller} style={maxHeight !== null ? { maxHeight } : undefined}>
          {trees.map((tree) => (
            <div key={tree.rootId} className="forge-tree" data-testid="forge-tree"
              style={{ width: tree.cols * (NODE_W + GAP_X), height: tree.rows * (NODE_H + GAP_Y) }}>
              <svg className="forge-edges" width={tree.cols * (NODE_W + GAP_X)} height={tree.rows * (NODE_H + GAP_Y)}>
                {tree.edges.map((e) => {
                  const a = tree.index.get(e.from);
                  const b = tree.index.get(e.to);
                  if (!a || !b) return null;
                  const x1 = a.col * (NODE_W + GAP_X) + NODE_W;
                  const y1 = a.row * (NODE_H + GAP_Y) + NODE_H / 2;
                  const x2 = b.col * (NODE_W + GAP_X);
                  const y2 = b.row * (NODE_H + GAP_Y) + NODE_H / 2;
                  return <path key={`${e.from}-${e.to}`} d={`M${x1},${y1} H${x1 + GAP_X / 2} V${y2} H${x2}`} />;
                })}
              </svg>
              {tree.nodes.map((n) => {
                const w = byId.get(n.id)!;
                const state = progress.get(n.id) ?? "";
                return (
                  <button key={n.id} data-testid="forge-node" data-id={n.id}
                    className={`forge-node ${state} ${effective === n.id ? "selected" : ""}`}
                    style={{ left: n.col * (NODE_W + GAP_X), top: n.row * (NODE_H + GAP_Y), width: NODE_W, height: NODE_H }}
                    onClick={() => setSelected(n.id)}>
                    <span className="forge-name">{state === "forged" ? "✓ " : state === "goal" ? "★ " : ""}{w.nameFr}</span>
                    <small>{t.gear.collection.nodeInfo(w.rarity ?? "—", w.attack)}</small>
                  </button>
                );
              })}
            </div>
          ))}
        </div>
        {effective && byId.get(effective) ? (
          <WeaponDetail weapon={byId.get(effective)!} weapons={byId} recipes={data.weaponRecipes} progress={progress} onProgress={onProgress} onOpen={onOpen} choices={choices} onChoice={onChoice} />
        ) : null}
      </div>
    </div>
  );
}
