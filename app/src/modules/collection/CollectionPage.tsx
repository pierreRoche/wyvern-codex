import { useEffect, useMemo, useState } from "react";
import { error } from "@tauri-apps/plugin-log";
import type { GameDb } from "../../data/gameDb";
import { loadArmorSets } from "../../data/queries/armorSets";
import { loadForgeData, type ForgeData } from "../../data/queries/forge";
import { weaponStats, type ArmorProfile } from "../../domain/collectionStats";
import type { ArmorPiece, ArmorSet, ProgressMap, ProgressState } from "../../domain/forgeTypes";
import { armorPath, weaponPath } from "../../domain/forgePath";
import { shoppingList } from "../../domain/shoppingList";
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
}

export function CollectionPage(p: CollectionPageProps) {
  const [data, setData] = useState<ForgeData | null | undefined>(undefined);
  const [armor, setArmor] = useState<{ sets: ArmorSet[]; orphans: ArmorPiece[] } | null>(null);
  const [shoppingOpen, setShoppingOpen] = useState(false);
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
  const shopping = useMemo(() => {
    if (!data || !armor) return null;
    const byId = new Map(data.weapons.map((w) => [w.id, w]));
    const pieces = new Map([...armor.sets.flatMap((s) => s.pieces), ...armor.orphans].map((x) => [x.id, x]));
    const goals = [...p.progress].filter(([, s]) => s === "goal").map(([id]) => id);
    const paths = goals.flatMap((id) =>
      byId.has(id) ? [weaponPath(id, byId, data.weaponRecipes, p.progress)]
        : pieces.has(id) ? [armorPath(pieces.get(id)!, data.armorRecipes)] : []);
    const names = new Map<string, string>([...data.weapons.map((w) => [w.id, w.nameFr] as [string, string]), ...[...pieces.values()].map((x) => [x.id, x.nameFr] as [string, string])]);
    return { list: shoppingList(paths), names };
  }, [data, armor, p.progress]);

  if (data === undefined) return <p>Chargement…</p>;
  if (data === null || !armor) return <p className="empty" data-testid="collection-error">Chargement de la collection impossible.</p>;

  return (
    <article className="collection-page" data-testid="collection-page">
      <h2>Collection</h2>
      <div className="tabs" role="tablist">
        <button role="tab" aria-selected={p.tab === "weapons"} data-testid="collection-tab-weapons" onClick={() => { if (p.tab !== "weapons") p.onTab("weapons"); }}>Armes</button>
        <button role="tab" aria-selected={p.tab === "armor"} data-testid="collection-tab-armor" onClick={() => { if (p.tab !== "armor") p.onTab("armor"); }}>Armures</button>
      </div>
      <button data-testid="open-shopping" onClick={() => setShoppingOpen(true)}>Liste de courses</button>
      {p.tab === "weapons" ? (
        <>
          {total ? <p className="meta" data-testid="collection-total">{total.done} / {total.total} armes forgées ({total.pct} %)</p> : null}
          <WeaponsTab key={p.focus ?? "none"} data={data} progress={p.progress} onProgress={p.onProgress} onOpen={p.onOpen} focus={p.focus} showHidden={p.showHidden} />
        </>
      ) : (
        <ArmorTab sets={armor.sets} orphans={armor.orphans} progress={p.progress} onProgress={p.onProgress} profile={p.profile} onProfile={p.onProfile} showHidden={p.showHidden} />
      )}
      {shoppingOpen && shopping ? <ShoppingPanel list={shopping.list} goalNames={shopping.names} onOpen={p.onOpen} onClose={() => setShoppingOpen(false)} /> : null}
    </article>
  );
}
