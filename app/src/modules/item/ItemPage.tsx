import { useCallback, useEffect, useMemo, useState } from "react";
import { error } from "@tauri-apps/plugin-log";
import { formatValue, kindOfId, loadEntity, type LinkSection } from "../../data/entities";
import type { GameDb } from "../../data/gameDb";
import { useI18n } from "../../i18n";
import { pickName } from "../../i18n/lang";
import { loadFarmSources } from "../../data/queries/farmSources";
import { loadMaterialSources, type MaterialQuest, type MaterialSources } from "../../data/queries/materialSources";
import { loadTrades, type Trade } from "../../data/queries/trades";
import type { Assumptions } from "../../domain/assumptions";
import { DEFAULT_FILTERS, type MaterialFilters } from "../../domain/materialFilters";
import type { ProgressMap } from "../../domain/forgeTypes";
import { countAllQuests, rankQuests } from "../../domain/materialRanking";
import { isQuestAvailable } from "../../domain/progression";
import type { RandomOverrides } from "../../domain/randomQuests";
import { useProgression } from "../progression/useProgression";
import { FilterBar } from "./FilterBar";
import { QuestCard } from "./QuestCard";
import { TradeGiven, TradeReceived } from "./TradeSection";

const PAGE = 20;

interface ItemTrades { received: Trade[]; given: Trade[]; offers: Map<string, MaterialQuest[]>; failed: boolean }
const NO_TRADES: ItemTrades = { received: [], given: [], offers: new Map(), failed: false };

/** Échanges de l'objet et quêtes des matériaux à donner ; un échec n'empêche pas d'afficher la fiche. */
async function loadItemTrades(db: GameDb, id: string): Promise<ItemTrades> {
  try {
    const all = await loadTrades(db);
    const received = all.filter((x) => x.itemId === id);
    return {
      received, given: all.filter((x) => x.offerId === id),
      offers: await loadFarmSources(db, received.map((x) => x.offerId)), failed: false,
    };
  } catch (e) {
    void error(`Échanges illisibles (${id}) : ${String(e)}`).catch(() => {});
    return { ...NO_TRADES, failed: true };
  }
}

export interface ItemPageProps {
  db: GameDb;
  id: string;
  onOpen: (id: string) => void;
  assumptions: Assumptions;
  filters: MaterialFilters;
  onFilters: (f: MaterialFilters) => void;
  onOpenAssumptions: () => void;
  progress: ProgressMap;
  hunterRank: number | null;
  randomOverrides: RandomOverrides;
}

export function ItemPage(p: ItemPageProps) {
  const { t, lang } = useI18n();
  const it = t.encyclopedia.item;
  const [data, setData] = useState<MaterialSources | null | undefined>(undefined);
  const [usedIn, setUsedIn] = useState<LinkSection | null>(null);
  const [limit, setLimit] = useState(PAGE);
  const [trades, setTrades] = useState<ItemTrades>(NO_TRADES);

  useEffect(() => {
    let cancelled = false;
    setData(undefined);
    setLimit(PAGE);
    Promise.all([loadMaterialSources(p.db, p.id), loadEntity(p.db, p.id, t), loadItemTrades(p.db, p.id)])
      .then(([sources, view, itemTrades]) => {
        if (cancelled) return;
        setTrades(itemTrades);
        setData(sources);
        setUsedIn(view?.sections.find((s) => s.key === "usedIn") ?? null);
      })
      .catch((e) => {
        void error(`Fiche objet impossible (${p.id}) : ${String(e)}`).catch(() => {});
        if (!cancelled) setData(null);
      });
    return () => {
      cancelled = true;
    };
  }, [p.db, p.id, t]);

  const progression = useProgression(p.db, p.progress, p.hunterRank);
  const rank = useCallback(
    (quests: MaterialQuest[]) => rankQuests(quests, p.filters, p.assumptions,
      { available: (id) => isQuestAvailable(progression, id, t), randomOverrides: p.randomOverrides }, t, lang),
    [p.filters, p.assumptions, progression, p.randomOverrides, t, lang],
  );
  const ranked = useMemo(() => (data ? rank(data.quests) : []), [data, rank]);

  const allCount = useMemo(() => (data ? countAllQuests(data.quests, p.assumptions, t, lang) : 0), [data, p.assumptions, t, lang]);
  const obtainable = allCount > 0;
  const hidden = Math.max(0, allCount - ranked.length);
  const hiddenNote = hidden > 0 ? (
    <p className="meta" data-testid="hidden-count">
      {it.hidden(hidden)}{" "}
      <button className="link" onClick={() => p.onFilters(DEFAULT_FILTERS)}>{t.encyclopedia.filters.reset}</button>
    </p>
  ) : null;

  if (data === undefined) return <p>{t.common.loading}</p>;
  if (data === null) return <p>{t.common.notFound}</p>;
  const item = data.item;
  const { main, other } = pickName(lang, item.nameFr, item.nameEn);

  return (
    <article className="item-page" data-testid="item-page">
      <h2 data-testid="entity-name">{main}</h2>
      {other ? <p className="subtitle">{other}</p> : null}
      {item.jpOnly ? <p className="banner">{it.banner}</p> : null}
      <table className="fields">
        <tbody>
          <tr><th>{it.rarity}</th><td>{formatValue(item.rarity)}</td></tr>
          <tr><th>{it.buy}</th><td>{formatValue(item.buy)}</td></tr>
          <tr><th>{it.sell}</th><td>{formatValue(item.sell)}</td></tr>
        </tbody>
      </table>
      {item.description ? <p className="description">{item.description}</p> : null}

      <section data-testid="where-to-get">
        <h3>{it.whereToGet}</h3>
        <FilterBar filters={p.filters} onChange={p.onFilters} onAssumptions={p.onOpenAssumptions} />
        {trades.failed ? <p className="warn" data-testid="trades-unavailable">{t.encyclopedia.trade.unavailable}</p> : null}
        <TradeReceived trades={trades.received} offers={trades.offers} rank={rank} progression={progression}
          randomOverrides={p.randomOverrides} onOpen={p.onOpen} />
        {!obtainable ? (
          trades.received.length > 0 ? null : <p className="empty" data-testid="no-source">{it.noSource}</p>
        ) : ranked.length === 0 ? (
          <>
            <p className="empty" data-testid="no-match">{it.noMatch}</p>
            {hiddenNote}
          </>
        ) : (
          <>
            {ranked.slice(0, limit).map((r) => (
              <QuestCard key={r.quest.id} ranked={r} onOpen={p.onOpen} progression={progression} randomOverrides={p.randomOverrides} />
            ))}
            {ranked.length > limit ? (
              <button data-testid="show-more" onClick={() => setLimit((l) => l + PAGE)}>
                {it.showMore(ranked.length - limit)}
              </button>
            ) : null}
            {hiddenNote}
          </>
        )}
      </section>

      <TradeGiven trades={trades.given} progression={progression} onOpen={p.onOpen} />

      {usedIn && usedIn.rows.length > 0 ? (
        <section data-testid="section-Utilisé dans">
          <h3>{t.common.entity.sections.usedIn}</h3>
          <ul>
            {usedIn.rows.map((r, i) => (
              <li key={`${r.id ?? "x"}-${i}`}>
                {r.id !== null && kindOfId(r.id) !== null ? (
                  <button data-testid="entity-link" onClick={() => p.onOpen(r.id as string)}>{r.label}</button>
                ) : (
                  <span>{r.label}</span>
                )}
                {r.detail ? <span className="detail"> — {r.detail}</span> : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </article>
  );
}
