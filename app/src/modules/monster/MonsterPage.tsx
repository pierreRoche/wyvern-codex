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
const TABS: Tab[] = ["drops", "hitzones", "items"];
const WEAKNESSES = ["fire", "water", "thunder", "ice", "dragon", "poison", "paralysis", "sleep"] as const satisfies readonly WeaknessKey[];

// Onglet gardé pendant la session, d'une fiche à l'autre.
let lastTab: Tab = "drops";

function isTab(v: string | undefined): v is Tab {
  return TABS.some((id) => id === v);
}

interface MonsterPageProps {
  db: GameDb;
  id: string;
  onOpen: (id: string) => void;
  onCompare?: (monsterId: string) => void;
  /** Onglet initial (celui de l'entrée d'historique) ; à défaut, le dernier onglet utilisé. */
  tab?: string;
  onTab?: (tab: string) => void;
}

export function MonsterPage({ db, id, onOpen, onCompare, tab: initialTab, onTab }: MonsterPageProps) {
  const { t, lang } = useI18n();
  const m = t.encyclopedia.monster;
  const [data, setData] = useState<MonsterPageData | null | undefined>(undefined);
  const [tab, setTab] = useState<Tab>(isTab(initialTab) ? initialTab : lastTab);
  const [phase, setPhase] = useState(0);
  // L'entrée d'historique retient l'onglet réellement affiché, y compris celui choisi par défaut.
  useEffect(() => { onTab?.(tab); }, [onTab, tab, id]);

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

  if (data === undefined) return <p>{t.common.loading}</p>;
  if (data === null) return <p>{t.common.notFound}</p>;

  const { main, other } = pickName(lang, data.nameFr, data.nameEn);
  const weakness = data.weaknesses[phase] ?? null;
  const choose = (next: Tab) => {
    lastTab = next;
    setTab(next);
    onTab?.(next);
  };

  return (
    <article className="monster-page" data-testid="monster-page">
      <h2 data-testid="entity-name">{main}</h2>
      {other ? <p className="subtitle">{other}</p> : null}
      {onCompare ? (
        <button className="link" data-testid="compare-monster" onClick={() => onCompare(data.id)}>{m.compare}</button>
      ) : null}
      <section className="summary">
        {weakness ? (
          <div className="weaknesses">
            {WEAKNESSES.map((k) => (
              <span key={k} data-testid={`weakness-${k}`}>
                <span className="weakness-label">{k === "poison" || k === "paralysis" || k === "sleep" ? t.terms.statuses[k] : t.terms.elements[k]}</span> <span className="stars">{ratingText(weakness.values[k])}</span>
              </span>
            ))}
          </div>
        ) : (
          <p className="empty">{m.weaknessesUnknown}</p>
        )}
        {data.weaknesses.length > 1 ? (
          <div className="chips" role="group" aria-label={m.phase}>
            {m.phaseLabel}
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
          {data.tailCuttable ? <span className="chip static">{m.tailCuttable}</span> : null}
          {!data.capturable ? <span className="chip static warn" data-testid="not-capturable">{m.notCapturable}</span> : null}
        </div>
      </section>
      <div className="tabs" role="tablist">
        {TABS.map((id) => (
          <button key={id} role="tab" aria-selected={tab === id} data-testid={`tab-${id}`} onClick={() => choose(id)}>
            {m.tabs[id]}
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
