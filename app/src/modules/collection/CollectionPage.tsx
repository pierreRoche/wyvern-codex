import { useEffect, useMemo, useState } from "react";
import { error } from "@tauri-apps/plugin-log";
import type { GameDb } from "../../data/gameDb";
import { loadArmorSets } from "../../data/queries/armorSets";
import { loadForgeData, type ForgeData } from "../../data/queries/forge";
import { weaponStats, type ArmorProfile } from "../../domain/collectionStats";
import type { ArmorPiece, ArmorSet, ProgressMap, ProgressState } from "../../domain/forgeTypes";
import { WeaponsTab } from "./WeaponsTab";

export interface CollectionPageProps {
  db: GameDb;
  tab: "weapons" | "armor";
  focus: string | null;
  showHidden: boolean;
  progress: ProgressMap;
  onProgress: (id: string, s: ProgressState | null) => void;
  onOpen: (id: string) => void;
  onTab: (tab: "weapons" | "armor") => void;
  profile: ArmorProfile;
  onProfile: (p: ArmorProfile) => void;
}

export function CollectionPage(p: CollectionPageProps) {
  const [data, setData] = useState<ForgeData | null | undefined>(undefined);
  const [armor, setArmor] = useState<{ sets: ArmorSet[]; orphans: ArmorPiece[] } | null>(null);
  useEffect(() => {
    let cancelled = false;
    Promise.all([loadForgeData(p.db), loadArmorSets(p.db)])
      .then(([d, a]) => {
        if (cancelled) return;
        setData(d);
        setArmor(a);
      })
      .catch((e) => {
        void error(`Collection : chargement impossible : ${String(e)}`).catch(() => {});
        if (!cancelled) setData(null);
      });
    return () => {
      cancelled = true;
    };
  }, [p.db]);
  const total = useMemo(() => (data ? weaponStats(data.weapons, p.progress, p.showHidden).all : null), [data, p.progress, p.showHidden]);

  if (data === undefined) return <p>Chargement…</p>;
  if (data === null || !armor) return <p className="empty" data-testid="collection-error">Chargement de la collection impossible.</p>;

  return (
    <article className="collection-page" data-testid="collection-page">
      <h2>Collection</h2>
      <div className="tabs" role="tablist">
        <button role="tab" aria-selected={p.tab === "weapons"} data-testid="collection-tab-weapons" onClick={() => p.onTab("weapons")}>Armes</button>
        <button role="tab" aria-selected={p.tab === "armor"} data-testid="collection-tab-armor" onClick={() => p.onTab("armor")}>Armures</button>
      </div>
      {p.tab === "weapons" ? (
        <>
          {total ? <p className="meta" data-testid="collection-total">{total.done} / {total.total} armes forgées ({total.pct} %)</p> : null}
          <WeaponsTab key={p.focus ?? "none"} data={data} progress={p.progress} onProgress={p.onProgress} onOpen={p.onOpen} focus={p.focus} showHidden={p.showHidden} />
        </>
      ) : (
        <p className="empty">Armures : disponible à la Task 7.</p>
      )}
    </article>
  );
}
