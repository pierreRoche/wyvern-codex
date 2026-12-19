import { useEffect, useMemo, useState } from "react";
import type { RandomOverrides } from "../../domain/randomQuests";
import { isQuestAvailable } from "../../domain/progression";
import { useProgression } from "../progression/useProgression";
import { error } from "@tauri-apps/plugin-log";
import type { GameDb } from "../../data/gameDb";
import { loadArmorSets } from "../../data/queries/armorSets";
import { loadFarmSources } from "../../data/queries/farmSources";
import { loadTrades, type Trade } from "../../data/queries/trades";
import { expandTrades, keepOffersInStock, tradesToUnlock, type TradeUse } from "../../domain/tradeNeeds";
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
  const fmt = (n: number) => new Intl.NumberFormat(lang === "fr" ? "fr-FR" : "en-US").format(n);
  const [forge, setForge] = useState<{ data: ForgeData; armor: { sets: ArmorSet[]; orphans: ArmorPiece[] } } | null | undefined>(undefined);
  // Sources chargées pour une liste de matériaux donnée (map null : échec) ; ignorées dès que la liste change.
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
  // Échanges du Camelot wyvérien (undefined : en cours ; null : échec).
  const [trades, setTrades] = useState<Trade[] | null | undefined>(undefined);
  useEffect(() => {
    let cancelled = false;
    setTrades(undefined);
    loadTrades(p.db)
      .then((x) => { if (!cancelled) setTrades(x); })
      .catch((e) => {
        void error(`Farm : échanges illisibles : ${String(e)}`).catch(() => {});
        if (!cancelled) setTrades(null);
      });
    return () => { cancelled = true; };
  }, [p.db]);

  const hasMissing = useMemo(
    () => (shopping ? needLines(shopping.list.items, p.inventory, lang).some((l) => l.missing > 0) : false),
    [shopping, p.inventory, lang],
  );
  // Sources de tous les matériaux de la liste et de leurs matériaux à donner : la saisie du stock ne recharge rien.
  const sourceIds = useMemo(() => {
    if (!shopping || trades === undefined) return [];
    const needed = new Set(shopping.list.items.map((i) => i.itemId));
    const offers = (trades ?? []).filter((x) => needed.has(x.itemId)).map((x) => x.offerId);
    return [...new Set([...needed, ...offers])];
  }, [shopping, trades]);
  const sourceKey = sourceIds.join("|");

  useEffect(() => {
    let cancelled = false;
    if (sourceIds.length === 0) return;
    loadFarmSources(p.db, sourceIds)
      .then((s) => {
        if (!cancelled) setLoaded({ key: sourceKey, map: s });
      })
      .catch((e) => {
        void error(`Farm : sources indisponibles : ${String(e)}`).catch(() => {});
        if (!cancelled) setLoaded({ key: sourceKey, map: null });
      });
    return () => {
      cancelled = true;
    };
  }, [p.db, sourceKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const current = loaded !== null && loaded.key === sourceKey ? loaded : null;
  const sources = current?.map ?? null;
  const sourcesFailed = current !== null && current.map === null;

  const progression = useProgression(p.db, p.progress, p.hunterRank);
  const ctx = useMemo(() => ({ available: (id: string) => isQuestAvailable(progression, id, t), randomOverrides: p.randomOverrides }), [progression, p.randomOverrides, t]);
  const options = useMemo(() => (sources ? buildFarmOptions(sources, p.filters, p.assumptions, ctx) : null), [sources, p.filters, p.assumptions, ctx]);
  const expanded = useMemo(() => {
    const items = shopping?.list.items ?? [];
    if (!options || !trades) return { items, uses: [] as TradeUse[] };
    const inQuest = new Set(options.flatMap((o) => Object.keys(o.expected)));
    return expandTrades(items, p.inventory, trades, (id) => inQuest.has(id), progression);
  }, [shopping, options, trades, p.inventory, progression]);
  const lines = useMemo(() => {
    const kept = keepOffersInStock(expanded.items, p.inventory, trades ?? []);
    return needLines(kept.items, p.inventory, lang, kept.offerIds);
  }, [expanded, trades, p.inventory, lang]);
  const traded = useMemo(() => new Set(expanded.uses.map((u) => u.trade.itemId)), [expanded]);
  const unlocks = useMemo(() => tradesToUnlock(expanded.uses, progression), [expanded, progression]);
  const notes = useMemo(() => {
    const out = new Map<string, string>();
    const byOffer = new Map<string, { quantity: number; name: string }[]>();
    for (const u of expanded.uses) {
      out.set(u.trade.itemId, t.farm.trade.byTrade);
      byOffer.set(u.trade.offerId, [...(byOffer.get(u.trade.offerId) ?? []), { quantity: u.quantity, name: u.trade.itemName }]);
    }
    for (const [id, list] of byOffer) out.set(id, t.farm.trade.toTrade(list));
    return out;
  }, [expanded, t]);
  // Les matériaux reçus par échange ne sont plus des cibles de farm.
  const plan = useMemo(() => {
    if (!sources || !options) return null;
    const targets = farmTargets(lines.filter((l) => !traded.has(l.itemId)), MARGINS[p.margin].factor);
    const plan = planFarm(targets, options, lang);
    return {
      plan, unreachable: classifyUnreachable(plan.unreachable, sources, p.assumptions),
      readyToTrade: traded.size > 0 && targets.length === 0,
    };
  }, [sources, options, lines, traded, p.margin, p.assumptions, lang]);
  const perItem = useMemo(() => {
    const out = new Map<string, ReturnType<typeof rankQuests>>();
    for (const l of lines) {
      const quests = sources?.get(l.itemId);
      if (quests && l.missing > 0 && !traded.has(l.itemId)) out.set(l.itemId, rankQuests(quests, p.filters, p.assumptions, ctx, t, lang).slice(0, 3));
    }
    return out;
  }, [sources, lines, traded, p.filters, p.assumptions, ctx, t, lang]);
  const names = useMemo(() => new Map(lines.map((l) => [l.itemId, l.itemName])), [lines]);

  if (forge === undefined) return <p>{t.common.loading}</p>;
  if (forge === null || !shopping) return <p className="empty" data-testid="farm-error">{t.farm.loadError}</p>;

  return (
    <article className="farm-page" data-testid="farm-page">
      <h2>{t.farm.title}</h2>
      <p className="meta">
        <span data-testid="farm-zenny">{t.farm.zennyToGather(fmt(shopping.list.zenny))}</span> ·{" "}
        <button className="link" onClick={p.onOpenCollection}>{t.farm.addGoals}</button>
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
        <p className="empty" data-testid="farm-empty">{t.farm.empty}</p>
      ) : shopping.goalCount === 0 ? (
        <p className="empty" data-testid="farm-none-included">{t.farm.noneIncluded}</p>
      ) : (
        <>
          <div className="filters-row">
            <label>{t.farm.margin.label}{" "}
              <select data-testid="farm-margin" value={p.margin} onChange={(e) => p.onMargin(e.target.value as MarginId)}>
                {(Object.keys(MARGINS) as MarginId[]).map((m) => <option key={m} value={m}>{t.farm.margin[m]}</option>)}
              </select>
            </label>
          </div>
          <FilterBar filters={p.filters} onChange={p.onFilters} onAssumptions={p.onOpenAssumptions} />
          <section>
            <h3>{t.farm.needs}</h3>
            <InventoryList lines={lines} inventory={p.inventory} onInventory={p.onInventory} onOpen={p.onOpen} notes={notes} />
          </section>
          {trades === null ? <p className="warn" data-testid="trades-unavailable">{t.encyclopedia.trade.unavailable}</p> : null}
          {shopping.list.incomplete.length ? (
            <p className="warn" data-testid="farm-incomplete">{t.farm.incomplete(shopping.list.incomplete.map((id) => shopping.names.get(id) ?? id).join(", "))}</p>
          ) : null}
          {!hasMissing ? (
            lines.length > 0 && shopping.list.incomplete.length === 0 ? (
              <p className="tips" data-testid="farm-done">{t.farm.allGathered}</p>
            ) : null
          ) : sourcesFailed ? (
            <p className="warn" data-testid="farm-plan-error">{t.farm.planUnavailable}</p>
          ) : plan ? (
            <PlanView progression={progression} plan={plan.plan} unreachable={plan.unreachable} names={names} perItem={perItem} onOpen={p.onOpen} unlocks={unlocks} readyToTrade={plan.readyToTrade}
              onReset={() => p.onFilters(DEFAULT_FILTERS)} />
          ) : (
            <p>{t.farm.computing}</p>
          )}
        </>
      )}
    </article>
  );
}
