import { useEffect, useState } from "react";
import { error } from "@tauri-apps/plugin-log";
import type { GameDb } from "../../data/gameDb";
import { useI18n } from "../../i18n";
import { pickName } from "../../i18n/lang";
import { loadMonsterPage, type MonsterPageData, type WeaknessKey } from "../../data/queries/monster";
import { DropsTab } from "./DropsTab";
import { HitzonesTab } from "./HitzonesTab";
import { ItemsStatusTab } from "./ItemsStatusTab";
import { ratingText } from "./rating";

type Tab = "drops" | "hitzones" | "items";
const TABS: { id: Tab; label: string }[] = [
  { id: "drops", label: "Drops" },
  { id: "hitzones", label: "Hitzones" },
  { id: "items", label: "Objets et statuts" },
];
const WEAKNESSES: [WeaknessKey, string][] = [
  ["fire", "Feu"], ["water", "Eau"], ["thunder", "Foudre"], ["ice", "Glace"], ["dragon", "Dragon"],
  ["poison", "Poison"], ["paralysis", "Paralysie"], ["sleep", "Sommeil"],
];

// Onglet gardé pendant la session, d'une fiche à l'autre.
let lastTab: Tab = "drops";

export function MonsterPage({ db, id, onOpen, onCompare }: { db: GameDb; id: string; onOpen: (id: string) => void; onCompare?: (monsterId: string) => void }) {
  const { lang } = useI18n();
  const [data, setData] = useState<MonsterPageData | null | undefined>(undefined);
  const [tab, setTab] = useState<Tab>(lastTab);
  const [phase, setPhase] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setData(undefined);
    setPhase(0);
    loadMonsterPage(db, id)
      .then((d) => {
        if (!cancelled) setData(d);
      })
      .catch((e) => {
        void error(`Fiche monstre impossible (${id}) : ${String(e)}`).catch(() => {});
        if (!cancelled) setData(null);
      });
    return () => {
      cancelled = true;
    };
  }, [db, id]);

  if (data === undefined) return <p>Chargement…</p>;
  if (data === null) return <p>Fiche introuvable.</p>;

  const { main, other } = pickName(lang, data.nameFr, data.nameEn);
  const weakness = data.weaknesses[phase] ?? null;
  const choose = (t: Tab) => {
    lastTab = t;
    setTab(t);
  };

  return (
    <article className="monster-page" data-testid="monster-page">
      <h2 data-testid="entity-name">{main}</h2>
      {other ? <p className="subtitle">{other}</p> : null}
      {onCompare ? (
        <button className="link" data-testid="compare-monster" onClick={() => onCompare(data.id)}>Comparer sur ce monstre</button>
      ) : null}
      <section className="summary">
        {weakness ? (
          <div className="weaknesses">
            {WEAKNESSES.map(([k, label]) => (
              <span key={k} data-testid={`weakness-${k}`}>
                <span className="weakness-label">{label}</span> <span className="stars">{ratingText(weakness.values[k])}</span>
              </span>
            ))}
          </div>
        ) : (
          <p className="empty">Faiblesses inconnues</p>
        )}
        {data.weaknesses.length > 1 ? (
          <div className="chips" role="group" aria-label="Phase">
            Phase :
            {data.weaknesses.map((w, i) => (
              <button key={w.state} className="chip" aria-pressed={i === phase} data-testid={`phase-${w.state}`} onClick={() => setPhase(i)}>
                {w.stateFr}
              </button>
            ))}
          </div>
        ) : null}
        <div className="chips">
          {data.breakableParts.map((p) => (
            <span key={p} className="chip static">{p}</span>
          ))}
          {data.tailCuttable ? <span className="chip static">Queue (coupe)</span> : null}
          {!data.capturable ? <span className="chip static warn" data-testid="not-capturable">Non capturable</span> : null}
        </div>
      </section>
      <div className="tabs" role="tablist">
        {TABS.map((t) => (
          <button key={t.id} role="tab" aria-selected={tab === t.id} data-testid={`tab-${t.id}`} onClick={() => choose(t.id)}>
            {t.label}
          </button>
        ))}
      </div>
      {tab === "drops" ? (
        <DropsTab data={data} onOpen={onOpen} />
      ) : tab === "hitzones" ? (
        <HitzonesTab rows={data.hitzones} />
      ) : (
        <ItemsStatusTab data={data} phase={phase} />
      )}
    </article>
  );
}
