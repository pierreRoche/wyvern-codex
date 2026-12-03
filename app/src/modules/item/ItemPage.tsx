import { useEffect, useMemo, useState } from "react";
import { error } from "@tauri-apps/plugin-log";
import { formatValue, kindOfId, loadEntity, type LinkSection } from "../../data/entities";
import type { GameDb } from "../../data/gameDb";
import { useI18n } from "../../i18n";
import { pickName } from "../../i18n/lang";
import { loadMaterialSources, type MaterialSources } from "../../data/queries/materialSources";
import type { Assumptions } from "../../domain/assumptions";
import { DEFAULT_FILTERS, type MaterialFilters } from "../../domain/materialFilters";
import type { ProgressMap } from "../../domain/forgeTypes";
import { countAllQuests, rankQuests } from "../../domain/materialRanking";
import { isQuestAvailable } from "../../domain/progression";
import type { RandomOverrides } from "../../domain/randomQuests";
import { useProgression } from "../progression/useProgression";
import { FilterBar } from "./FilterBar";
import { QuestCard } from "./QuestCard";

const PAGE = 20;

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
  const { lang } = useI18n();
  const [data, setData] = useState<MaterialSources | null | undefined>(undefined);
  const [usedIn, setUsedIn] = useState<LinkSection | null>(null);
  const [limit, setLimit] = useState(PAGE);

  useEffect(() => {
    let cancelled = false;
    setData(undefined);
    setLimit(PAGE);
    Promise.all([loadMaterialSources(p.db, p.id), loadEntity(p.db, p.id)])
      .then(([sources, view]) => {
        if (cancelled) return;
        setData(sources);
        setUsedIn(view?.sections.find((s) => s.title === "Utilisé dans") ?? null);
      })
      .catch((e) => {
        void error(`Fiche objet impossible (${p.id}) : ${String(e)}`).catch(() => {});
        if (!cancelled) setData(null);
      });
    return () => {
      cancelled = true;
    };
  }, [p.db, p.id]);

  const progression = useProgression(p.db, p.progress, p.hunterRank);
  const ranked = useMemo(
    () => (data ? rankQuests(data.quests, p.filters, p.assumptions,
      { available: (id) => isQuestAvailable(progression, id), randomOverrides: p.randomOverrides }) : []),
    [data, p.filters, p.assumptions, progression, p.randomOverrides],
  );

  const allCount = useMemo(() => (data ? countAllQuests(data.quests, p.assumptions) : 0), [data, p.assumptions]);
  const obtainable = allCount > 0;
  const hidden = Math.max(0, allCount - ranked.length);
  const hiddenNote = hidden > 0 ? (
    <p className="meta" data-testid="hidden-count">
      {hidden === 1 ? "1 quête masquée" : `${hidden} quêtes masquées`} par les filtres actuels.{" "}
      <button className="link" onClick={() => p.onFilters(DEFAULT_FILTERS)}>Réinitialiser</button>
    </p>
  ) : null;

  if (data === undefined) return <p>Chargement…</p>;
  if (data === null) return <p>Fiche introuvable.</p>;
  const item = data.item;
  const { main, other } = pickName(lang, item.nameFr, item.nameEn);

  return (
    <article className="item-page" data-testid="item-page">
      <h2 data-testid="entity-name">{main}</h2>
      {other ? <p className="subtitle">{other}</p> : null}
      {item.jpOnly ? <p className="banner">Contenu de la version japonaise</p> : null}
      <table className="fields">
        <tbody>
          <tr><th>Rareté</th><td>{formatValue(item.rarity)}</td></tr>
          <tr><th>Prix d'achat</th><td>{formatValue(item.buy)}</td></tr>
          <tr><th>Prix de vente</th><td>{formatValue(item.sell)}</td></tr>
        </tbody>
      </table>
      {item.description ? <p className="description">{item.description}</p> : null}

      <section data-testid="where-to-get">
        <h3>Où l'obtenir</h3>
        <FilterBar filters={p.filters} onChange={p.onFilters} onAssumptions={p.onOpenAssumptions} />
        {!obtainable ? (
          <p className="empty" data-testid="no-source">Cet objet ne s'obtient pas en quête.</p>
        ) : ranked.length === 0 ? (
          <>
            <p className="empty" data-testid="no-match">Aucune quête ne donne cet objet avec ces filtres.</p>
            {hiddenNote}
          </>
        ) : (
          <>
            {ranked.slice(0, limit).map((r) => (
              <QuestCard key={r.quest.id} ranked={r} onOpen={p.onOpen} progression={progression} randomOverrides={p.randomOverrides} />
            ))}
            {ranked.length > limit ? (
              <button data-testid="show-more" onClick={() => setLimit((l) => l + PAGE)}>
                Afficher plus ({ranked.length - limit} restantes)
              </button>
            ) : null}
            {hiddenNote}
          </>
        )}
      </section>

      {usedIn && usedIn.rows.length > 0 ? (
        <section data-testid="section-Utilisé dans">
          <h3>Utilisé dans</h3>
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
