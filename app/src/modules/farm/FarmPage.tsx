import { useEffect, useMemo, useState } from "react";
import { error } from "@tauri-apps/plugin-log";
import type { GameDb } from "../../data/gameDb";
import { loadArmorSets } from "../../data/queries/armorSets";
import { loadFarmSources } from "../../data/queries/farmSources";
import { loadForgeData, type ForgeData } from "../../data/queries/forge";
import type { MaterialQuest } from "../../data/queries/materialSources";
import type { Assumptions } from "../../domain/assumptions";
import { buildFarmOptions, planFarm } from "../../domain/farmPlan";
import type { ArmorPiece, ArmorSet, ProgressMap } from "../../domain/forgeTypes";
import { goalShopping } from "../../domain/goalShopping";
import { farmTargets, MARGINS, needLines, type Inventory, type MarginId } from "../../domain/inventory";
import { DEFAULT_FILTERS, type MaterialFilters } from "../../domain/materialFilters";
import { rankQuests } from "../../domain/materialRanking";
import { FilterBar } from "../item/FilterBar";
import { InventoryList } from "./InventoryList";
import { PlanView } from "./PlanView";

const fmt = (n: number) => new Intl.NumberFormat("fr-FR").format(n);

export interface FarmPageProps {
  db: GameDb;
  progress: ProgressMap;
  filters: MaterialFilters;
  onFilters: (f: MaterialFilters) => void;
  assumptions: Assumptions;
  onOpenAssumptions: () => void;
  inventory: Inventory;
  onInventory: (inv: Inventory) => void;
  margin: MarginId;
  onMargin: (m: MarginId) => void;
  onOpen: (id: string) => void;
  onOpenCollection: () => void;
}

export function FarmPage(p: FarmPageProps) {
  const [forge, setForge] = useState<{ data: ForgeData; armor: { sets: ArmorSet[]; orphans: ArmorPiece[] } } | null | undefined>(undefined);
  const [sources, setSources] = useState<Map<string, MaterialQuest[]> | null>(null);
  const [sourcesFailed, setSourcesFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    Promise.all([loadForgeData(p.db), loadArmorSets(p.db)])
      .then(([data, armor]) => {
        if (!cancelled) setForge({ data, armor });
      })
      .catch((e) => {
        void error(`Farm : chargement impossible : ${String(e)}`).catch(() => {});
        if (!cancelled) setForge(null);
      });
    return () => {
      cancelled = true;
    };
  }, [p.db]);

  const shopping = useMemo(() => (forge ? goalShopping(forge.data, forge.armor, p.progress) : null), [forge, p.progress]);
  const lines = useMemo(() => (shopping ? needLines(shopping.list.items, p.inventory) : []), [shopping, p.inventory]);
  const missingIds = useMemo(() => lines.filter((l) => l.missing > 0).map((l) => l.itemId), [lines]);
  const missingKey = missingIds.join("|");

  useEffect(() => {
    let cancelled = false;
    setSources(null);
    setSourcesFailed(false);
    if (missingIds.length === 0) return;
    loadFarmSources(p.db, missingIds)
      .then((s) => {
        if (!cancelled) setSources(s);
      })
      .catch((e) => {
        void error(`Farm : sources indisponibles : ${String(e)}`).catch(() => {});
        if (!cancelled) setSourcesFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [p.db, missingKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const plan = useMemo(() => {
    if (!sources) return null;
    const targets = farmTargets(lines, MARGINS[p.margin].factor);
    return planFarm(targets, buildFarmOptions(sources, p.filters, p.assumptions));
  }, [sources, lines, p.margin, p.filters, p.assumptions]);
  const perItem = useMemo(() => {
    const out = new Map<string, ReturnType<typeof rankQuests>>();
    if (sources) for (const [id, quests] of sources) out.set(id, rankQuests(quests, p.filters, p.assumptions).slice(0, 3));
    return out;
  }, [sources, p.filters, p.assumptions]);
  const names = useMemo(() => new Map(lines.map((l) => [l.itemId, l.itemName])), [lines]);

  if (forge === undefined) return <p>Chargement…</p>;
  if (forge === null || !shopping) return <p className="empty" data-testid="farm-error">Chargement du farm impossible.</p>;

  return (
    <article className="farm-page" data-testid="farm-page">
      <h2>Farm</h2>
      <p className="meta">
        <span data-testid="farm-goal-count">{shopping.goalCount} {shopping.goalCount > 1 ? "objectifs" : "objectif"}</span> ·{" "}
        <span data-testid="farm-zenny">{fmt(shopping.list.zenny)} z à réunir</span> ·{" "}
        <button className="link" onClick={p.onOpenCollection}>Modifier les objectifs</button>
      </p>
      {shopping.goalCount === 0 ? (
        <p className="empty" data-testid="farm-empty">Aucun objectif : marque des armes ou des pièces d'armure « ★ Objectif » dans la collection.</p>
      ) : (
        <>
          <div className="filters-row">
            <label>Marge de sécurité{" "}
              <select data-testid="farm-margin" value={p.margin} onChange={(e) => p.onMargin(e.target.value as MarginId)}>
                {(Object.keys(MARGINS) as MarginId[]).map((m) => <option key={m} value={m}>{MARGINS[m].label}</option>)}
              </select>
            </label>
          </div>
          <FilterBar filters={p.filters} onChange={p.onFilters} onAssumptions={p.onOpenAssumptions} />
          <section>
            <h3>Ce qu'il te faut</h3>
            <InventoryList lines={lines} inventory={p.inventory} onInventory={p.onInventory} onOpen={p.onOpen} />
          </section>
          {missingIds.length === 0 ? (
            <p className="tips" data-testid="farm-done">Tout est réuni : direction la forge !</p>
          ) : sourcesFailed ? (
            <p className="warn" data-testid="farm-error">Plan indisponible.</p>
          ) : plan ? (
            <PlanView plan={plan} names={names} perItem={perItem} onOpen={p.onOpen} onReset={() => p.onFilters(DEFAULT_FILTERS)} />
          ) : (
            <p>Calcul du plan…</p>
          )}
        </>
      )}
    </article>
  );
}
