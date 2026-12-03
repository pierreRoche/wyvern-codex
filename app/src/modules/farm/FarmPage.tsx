import { useEffect, useMemo, useState } from "react";
import type { RandomOverrides } from "../../domain/randomQuests";
import { isQuestAvailable } from "../../domain/progression";
import { useProgression } from "../progression/useProgression";
import { error } from "@tauri-apps/plugin-log";
import type { GameDb } from "../../data/gameDb";
import { loadArmorSets } from "../../data/queries/armorSets";
import { loadFarmSources } from "../../data/queries/farmSources";
import { loadForgeData, type ForgeData } from "../../data/queries/forge";
import type { MaterialQuest } from "../../data/queries/materialSources";
import type { Assumptions } from "../../domain/assumptions";
import { buildFarmOptions, classifyUnreachable, planFarm } from "../../domain/farmPlan";
import type { ArmorPiece, ArmorSet, ProgressMap } from "../../domain/forgeTypes";
import type { PathChoices } from "../../domain/forgePath";
import { goalShopping } from "../../domain/goalShopping";
import { farmTargets, MARGINS, needLines, type Inventory, type MarginId } from "../../domain/inventory";
import { DEFAULT_FILTERS, type MaterialFilters } from "../../domain/materialFilters";
import { rankQuests } from "../../domain/materialRanking";
import { useI18n } from "../../i18n";
import { FilterBar } from "../item/FilterBar";
import { InventoryList } from "./InventoryList";
import { GoalsSection } from "./GoalsSection";
import type { ProgressState } from "../../domain/forgeTypes";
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
  pathChoices: PathChoices;
  excludedGoals: string[];
  onExcludedGoals: (ids: string[]) => void;
  onProgress: (id: string, s: ProgressState | null) => void;
  hunterRank: number | null;
  randomOverrides: RandomOverrides;
}

export function FarmPage(p: FarmPageProps) {
  const { t, lang } = useI18n();
  const [forge, setForge] = useState<{ data: ForgeData; armor: { sets: ArmorSet[]; orphans: ArmorPiece[] } } | null | undefined>(undefined);
  // Sources chargées pour une liste de manques donnée (map null : échec) ; ignorées dès que la liste change.
  const [loaded, setLoaded] = useState<{ key: string; map: Map<string, MaterialQuest[]> | null } | null>(null);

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

  const shopping = useMemo(() => (forge ? goalShopping(forge.data, forge.armor, p.progress, p.pathChoices, new Set(p.excludedGoals), lang) : null),
    [forge, p.progress, p.pathChoices, p.excludedGoals, lang]);
  const lines = useMemo(() => (shopping ? needLines(shopping.list.items, p.inventory) : []), [shopping, p.inventory]);
  const missingIds = useMemo(() => lines.filter((l) => l.missing > 0).map((l) => l.itemId), [lines]);
  const missingKey = missingIds.join("|");

  useEffect(() => {
    let cancelled = false;
    if (missingIds.length === 0) return;
    loadFarmSources(p.db, missingIds)
      .then((s) => {
        if (!cancelled) setLoaded({ key: missingKey, map: s });
      })
      .catch((e) => {
        void error(`Farm : sources indisponibles : ${String(e)}`).catch(() => {});
        if (!cancelled) setLoaded({ key: missingKey, map: null });
      });
    return () => {
      cancelled = true;
    };
  }, [p.db, missingKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const current = loaded !== null && loaded.key === missingKey ? loaded : null;
  const sources = current?.map ?? null;
  const sourcesFailed = current !== null && current.map === null;

  const progression = useProgression(p.db, p.progress, p.hunterRank);
  const ctx = useMemo(() => ({ available: (id: string) => isQuestAvailable(progression, id), randomOverrides: p.randomOverrides }), [progression, p.randomOverrides]);
  const plan = useMemo(() => {
    if (!sources) return null;
    const targets = farmTargets(lines, MARGINS[p.margin].factor);
    const plan = planFarm(targets, buildFarmOptions(sources, p.filters, p.assumptions, ctx));
    return { plan, unreachable: classifyUnreachable(plan.unreachable, sources, p.assumptions) };
  }, [sources, lines, p.margin, p.filters, p.assumptions, ctx]);
  const perItem = useMemo(() => {
    const out = new Map<string, ReturnType<typeof rankQuests>>();
    if (sources) for (const [id, quests] of sources) out.set(id, rankQuests(quests, p.filters, p.assumptions, ctx, t, lang).slice(0, 3));
    return out;
  }, [sources, p.filters, p.assumptions, ctx, t, lang]);
  const names = useMemo(() => new Map(lines.map((l) => [l.itemId, l.itemName])), [lines]);

  if (forge === undefined) return <p>Chargement…</p>;
  if (forge === null || !shopping) return <p className="empty" data-testid="farm-error">Chargement du farm impossible.</p>;

  return (
    <article className="farm-page" data-testid="farm-page">
      <h2>Farm</h2>
      <p className="meta">
        <span data-testid="farm-zenny">{fmt(shopping.list.zenny)} z à réunir</span> ·{" "}
        <button className="link" onClick={p.onOpenCollection}>Ajouter des objectifs</button>
      </p>
      {shopping.goals.length > 0 ? (
        <GoalsSection goals={shopping.goals} onOpen={p.onOpen}
          onInclude={(id, inc) => p.onExcludedGoals(inc ? p.excludedGoals.filter((x) => x !== id) : [...p.excludedGoals.filter((x) => x !== id), id])}
          onRemove={(id) => {
            p.onProgress(id, null);
            if (p.excludedGoals.includes(id)) p.onExcludedGoals(p.excludedGoals.filter((x) => x !== id));
          }} />
      ) : null}
      {shopping.goals.length === 0 ? (
        <p className="empty" data-testid="farm-empty">Aucun objectif : marque des armes ou des pièces d'armure « ★ Objectif » dans la collection.</p>
      ) : shopping.goalCount === 0 ? (
        <p className="empty" data-testid="farm-none-included">Aucun objectif pris en compte : coche « Pris en compte » sur ceux à farmer.</p>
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
          {shopping.list.incomplete.length ? (
            <p className="warn" data-testid="farm-incomplete">Matériaux incomplets pour : {shopping.list.incomplete.map((id) => shopping.names.get(id) ?? id).join(", ")}</p>
          ) : null}
          {missingIds.length === 0 ? (
            lines.length > 0 && shopping.list.incomplete.length === 0 ? (
              <p className="tips" data-testid="farm-done">Tout est réuni : direction la forge !</p>
            ) : null
          ) : sourcesFailed ? (
            <p className="warn" data-testid="farm-plan-error">Plan indisponible.</p>
          ) : plan ? (
            <PlanView progression={progression} plan={plan.plan} unreachable={plan.unreachable} names={names} perItem={perItem} onOpen={p.onOpen}
              onReset={() => p.onFilters(DEFAULT_FILTERS)} />
          ) : (
            <p>Calcul du plan…</p>
          )}
        </>
      )}
    </article>
  );
}
