import { useEffect, useMemo, useState } from "react";
import { error } from "@tauri-apps/plugin-log";
import type { GameDb } from "../../data/gameDb";
import { loadArmorSets } from "../../data/queries/armorSets";
import { loadForgeData, type ForgeData } from "../../data/queries/forge";
import { armorSkillTrees, loadArmorRows } from "../../data/queries/gearTables";
import type { ArmorFilters } from "../../domain/collectionFilters";
import type { ArmorRow } from "../../domain/gearTable";
import { weaponStats, type ArmorProfile } from "../../domain/collectionStats";
import type { ArmorPiece, ArmorSet, ProgressMap, ProgressState } from "../../domain/forgeTypes";
import { goalShopping } from "../../domain/goalShopping";
import type { PathChoices } from "../../domain/forgePath";
import { formatPct } from "../../domain/format";
import { useI18n } from "../../i18n";
import { ArmorTab } from "./ArmorTab";
import { ShoppingPanel } from "./ShoppingPanel";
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
  armorFilters: ArmorFilters;
  onArmorFilters: (f: ArmorFilters) => void;
  onOpenFarm: () => void;
  onTryInBuild: (piece: ArmorPiece) => void;
  pathChoices: PathChoices;
  onPathChoices: (c: PathChoices) => void;
}

/** Choix mis à jour : `null` retire l'objectif (chemin par défaut). */
function withChoice(choices: PathChoices, goalId: string, key: string | null): PathChoices {
  const next = { ...choices };
  if (key === null) delete next[goalId];
  else next[goalId] = key;
  return next;
}

export function CollectionPage(p: CollectionPageProps) {
  const { t, lang } = useI18n();
  const { gear } = t;
  const [data, setData] = useState<ForgeData | null | undefined>(undefined);
  const [armor, setArmor] = useState<{ sets: ArmorSet[]; orphans: ArmorPiece[]; rows: ArmorRow[] } | null>(null);
  const [shoppingOpen, setShoppingOpen] = useState(false);
  useEffect(() => {
    let cancelled = false;
    Promise.all([loadForgeData(p.db), loadArmorSets(p.db), loadArmorRows(p.db, true)])
      .then(([d, a, rows]) => {
        if (cancelled) return;
        setData(d);
        setArmor({ ...a, rows });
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
  const shopping = useMemo(() => (data && armor ? goalShopping(data, armor, p.progress, p.pathChoices, new Set(), lang) : null), [data, armor, p.progress, p.pathChoices, lang]);

  const skills = useMemo(() => new Map(armor?.rows.map((r) => [r.id, r.skills])), [armor]);
  const skillTrees = useMemo(() => armorSkillTrees(armor?.rows ?? [], lang), [armor, lang]);

  if (data === undefined) return <p>{t.common.loading}</p>;
  if (data === null || !armor) return <p className="empty" data-testid="collection-error">{gear.collection.loadFailed}</p>;

  return (
    <article className="collection-page" data-testid="collection-page">
      <h2>{gear.collection.title}</h2>
      <div className="tabs" role="tablist">
        <button role="tab" aria-selected={p.tab === "weapons"} data-testid="collection-tab-weapons" onClick={() => { if (p.tab !== "weapons") p.onTab("weapons"); }}>{gear.weapons}</button>
        <button role="tab" aria-selected={p.tab === "armor"} data-testid="collection-tab-armor" onClick={() => { if (p.tab !== "armor") p.onTab("armor"); }}>{gear.armor}</button>
      </div>
      <button data-testid="open-shopping" onClick={() => setShoppingOpen(true)}>{gear.collection.shopping}</button>
      {p.tab === "weapons" ? (
        <>
          {total ? <p className="meta" data-testid="collection-total">{gear.collection.weaponsTotal(total.done, total.total, formatPct(total.pct, lang))}</p> : null}
          <WeaponsTab key={p.focus ?? "none"} data={data} progress={p.progress} onProgress={p.onProgress} onOpen={p.onOpen} focus={p.focus} showHidden={p.showHidden}
            choices={p.pathChoices} onChoice={(goalId, key) => p.onPathChoices(withChoice(p.pathChoices, goalId, key))} />
        </>
      ) : (
        <ArmorTab sets={armor.sets} orphans={armor.orphans} progress={p.progress} onProgress={p.onProgress} profile={p.profile} onProfile={p.onProfile} showHidden={p.showHidden}
          filters={p.armorFilters} onFilters={p.onArmorFilters} skills={skills} skillTrees={skillTrees} onTryInBuild={p.onTryInBuild} />
      )}
      {shoppingOpen && shopping ? <ShoppingPanel list={shopping.list} goalNames={shopping.names} onOpen={p.onOpen} onClose={() => setShoppingOpen(false)} onOpenFarm={p.onOpenFarm} /> : null}
    </article>
  );
}
