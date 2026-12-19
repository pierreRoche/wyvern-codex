import { useEffect, useMemo, useState } from "react";
import { error } from "@tauri-apps/plugin-log";
import type { GameDb } from "../../data/gameDb";
import { loadBuildData } from "../../data/queries/builds";
import { loadDamageRules } from "../../data/queries/damageRules";
import {
  addBuild, addJewel, computeBuild, currentBuild, deleteBuild, duplicateBuild, GEAR_SLOTS,
  jewelRemovedMessage, newBuild, nextBuildName, removeJewel, renameBuild, replaceBuild, sanitizeSaved, setGear,
  type Build, type BuildData, type Gender, type GearSlot, type HunterProfile, type SavedBuilds, type Talisman,
} from "../../domain/build";
import { buildToComparator } from "../../domain/buildToComparator";
import type { DamageConfig } from "../../domain/comparatorState";
import type { DamageRules } from "../../domain/damageTypes";
import type { ProgressMap, ProgressState } from "../../domain/forgeTypes";
import { useI18n } from "../../i18n";
import { GearRow } from "./GearRow";
import { ResultPanel } from "./ResultPanel";
import { TalismanSection } from "./TalismanSection";
import { SearchTab } from "./SearchTab";
import { useCraftStates } from "./useCraftStates";
import type { SearchRequest, SearchResult } from "../../domain/buildSearch";
import { nextSearchName, resultToBuild } from "../../domain/buildSearchRequest";

export interface BuildsPageProps {
  db: GameDb;
  showHidden: boolean;
  progress: ProgressMap;
  onProgress: (id: string, s: ProgressState | null) => void;
  saved: SavedBuilds;
  /** Vrai quand `saved` et `talismans` sont chargés depuis la base du jeu courant. */
  loaded: boolean;
  onSaved: (s: SavedBuilds) => void;
  talismans: Talisman[];
  onTalismans: (t: Talisman[]) => void;
  defaultProfile: { hunter: HunterProfile; gender: Gender };
  onOpen: (id: string) => void;
  notify: (text: string) => void;
  onSendToComparator: (config: DamageConfig) => void;
  /** Dernière demande de recherche (`build.search`). */
  search: SearchRequest;
  /** Vrai quand `search` est chargée depuis la base du jeu courant. */
  searchLoaded: boolean;
  onSearch: (r: SearchRequest) => void;
  /** Rang de chasseur de la Progression (null tant qu'il n'est pas choisi). */
  hunterRank: number | null;
  /** Vrai quand `progress` et `hunterRank` sont chargés depuis la base du jeu courant. */
  progressionReady: boolean;
  /** Onglet initial (celui de l'entrée d'historique). */
  tab?: string;
  onTab?: (tab: string) => void;
}

export function BuildsPage(p: BuildsPageProps) {
  const { t, lang } = useI18n();
  const [data, setData] = useState<BuildData | null | undefined>(undefined);
  const [rules, setRules] = useState<DamageRules | null>(null);
  const [notices, setNotices] = useState<string[]>([]);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [tab, setTabState] = useState<"assembler" | "search">(p.tab === "search" ? "search" : "assembler");
  const setTab = (next: "assembler" | "search") => {
    setTabState(next);
    p.onTab?.(next);
  };

  const { onTab } = p;
  useEffect(() => { onTab?.(tab); }, [onTab, tab]);

  useEffect(() => {
    let cancelled = false;
    setData(undefined);
    setRules(null);
    setNotices([]);
    Promise.all([loadBuildData(p.db), loadDamageRules(p.db)])
      .then(([d, r]) => {
        if (cancelled) return;
        setData(d);
        setRules(r);
      })
      .catch((e) => {
        void error(`Builds : chargement impossible : ${String(e)}`).catch(() => {});
        if (!cancelled) setData(null);
      });
    return () => {
      cancelled = true;
    };
  }, [p.db]);

  // Éléments disparus de la base et joyaux qui ne tiennent plus : retirés, enregistrés, signalés.
  useEffect(() => {
    if (!data || !p.loaded) return;
    const r = sanitizeSaved(p.saved, data, p.talismans, t);
    if (r.warnings.length === 0) return;
    p.onSaved(r.saved);
    setNotices((n) => [...n, ...r.warnings]);
  }, [data, p.loaded, p.saved, p.talismans, t]); // eslint-disable-line react-hooks/exhaustive-deps

  const craft = useCraftStates(p.db, p.progress, p.hunterRank, p.progressionReady);
  const build = currentBuild(p.saved);
  const result = useMemo(() => (data && build ? computeBuild(build, data, p.talismans, t, lang) : null), [data, build, p.talismans, t, lang]);
  const exported = useMemo(() => {
    if (!data || !build || !result || !rules) return null;
    const weapon = build.weaponId ? (data.weapons.get(build.weaponId) ?? null) : null;
    return buildToComparator(build.name, weapon, result.active, rules.modifiers);
  }, [data, build, result, rules]);

  if (data === undefined) return <p>{t.app.loading}</p>;
  if (data === null) return <p className="empty" data-testid="builds-error">{t.builds.loadError}</p>;

  const switchTo = (next: SavedBuilds) => {
    setNotices([]);
    setRenaming(null);
    setConfirmDelete(false);
    p.onSaved(next);
  };
  const update = (b: Build) => p.onSaved(replaceBuild(p.saved, b));
  const create = () =>
    switchTo(addBuild(p.saved, newBuild(nextBuildName(p.saved.builds), p.defaultProfile.hunter, p.defaultProfile.gender)));
  const onGear = (slot: GearSlot, id: string | null) => {
    if (!build) return;
    const r = setGear(build, slot, id, data, p.talismans);
    update(r.build);
    if (r.removed.length) setNotices((n) => [...n, ...r.removed.map((name) => jewelRemovedMessage(name, slot, t))]);
  };
  const onAddJewel = (slot: GearSlot, decorationId: string) => {
    if (!build) return;
    const next = addJewel(build, slot, decorationId, data, p.talismans);
    if (next) update(next);
    else p.notify(t.builds.jewelDoesNotFit);
  };

  // « Ouvrir dans l'assembleur » : nouveau build « Recherche N », devenu le build courant, puis onglet Assembleur.
  const openResult = (r: SearchResult, request: SearchRequest) => {
    switchTo(addBuild(p.saved, resultToBuild(r, request, nextSearchName(p.saved.builds, t))));
    setTab("assembler");
  };

  return (
    <article className="builds-page" data-testid="builds-page">
      <h2>{t.builds.title}</h2>
      <div className="tabs" role="tablist">
        <button role="tab" data-testid="builds-tab-assembler" aria-selected={tab === "assembler"} onClick={() => setTab("assembler")}>{t.builds.tabs.assembler}</button>
        <button role="tab" data-testid="builds-tab-search" aria-selected={tab === "search"} onClick={() => setTab("search")}>{t.builds.tabs.search}</button>
      </div>
      {/* L'onglet Recherche reste monté (caché) : une recherche en cours et ses résultats survivent au passage par l'assembleur. */}
      <div hidden={tab !== "search"}>
        <SearchTab data={data} talismans={p.talismans} progress={p.progress} showHidden={p.showHidden} request={p.search}
          craft={craft} loaded={p.searchLoaded && p.loaded} onRequest={p.onSearch} onOpenResult={openResult} />
      </div>
      <div hidden={tab !== "assembler"}>
      <div className="filters-row">
        {p.saved.builds.length ? (
          <label>
            {t.builds.build}{" "}
            <select data-testid="build-select" value={p.saved.currentId ?? ""}
              onChange={(e) => switchTo({ ...p.saved, currentId: e.target.value })}>
              {p.saved.builds.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
          </label>
        ) : null}
        <button data-testid="build-new" onClick={create}>{t.builds.newBuild}</button>
        {build ? (
          <>
            <button data-testid="build-duplicate" onClick={() => switchTo(duplicateBuild(p.saved, build.id, t))}>{t.builds.duplicate}</button>
            <button data-testid="build-rename" onClick={() => setRenaming(build.name)}>{t.builds.rename}</button>
            <button data-testid="build-delete" onClick={() => setConfirmDelete(true)}>{t.common.delete}</button>
            <label>
              {t.builds.profile}{" "}
              <select data-testid="build-hunter" value={build.hunter} onChange={(e) => update({ ...build, hunter: e.target.value as HunterProfile })}>
                {(["Blade", "Gunner"] as const).map((h) => <option key={h} value={h}>{t.terms.hunterTypes[h]}</option>)}
              </select>
            </label>
            <label>
              {t.builds.character}{" "}
              <select data-testid="build-gender" value={build.gender} onChange={(e) => update({ ...build, gender: e.target.value as Gender })}>
                {(["Male", "Female"] as const).map((g) => <option key={g} value={g}>{t.terms.genders[g]}</option>)}
              </select>
            </label>
          </>
        ) : null}
        <label>
          <input type="checkbox" data-testid="build-forged-only" checked={p.saved.forgedOnly}
            onChange={(e) => p.onSaved({ ...p.saved, forgedOnly: e.target.checked })} />{" "}
          {t.builds.forgedOnly}
        </label>
      </div>
      {renaming !== null && build ? (
        <div className="filters-row">
          <input data-testid="build-rename-input" value={renaming} onChange={(e) => setRenaming(e.target.value)} />
          <button data-testid="build-rename-ok" disabled={!renaming.trim()} onClick={() => {
            p.onSaved(renameBuild(p.saved, build.id, renaming));
            setRenaming(null);
          }}>{t.builds.ok}</button>
          <button onClick={() => setRenaming(null)}>{t.common.cancel}</button>
        </div>
      ) : null}
      {confirmDelete && build ? (
        <div className="confirm" data-testid="build-delete-confirm">
          {t.builds.deleteBuildConfirm(build.name)}{" "}
          <button data-testid="build-delete-ok" onClick={() => switchTo(deleteBuild(p.saved, build.id))}>{t.common.delete}</button>{" "}
          <button data-testid="build-delete-cancel" onClick={() => setConfirmDelete(false)}>{t.common.cancel}</button>
        </div>
      ) : null}
      {build === null ? (
        <p className="empty" data-testid="builds-empty">{t.builds.empty}</p>
      ) : (
        <div className="build-columns">
          <section className="build-gear">
            {GEAR_SLOTS.map((slot) => (
              <GearRow key={`${build.id}-${slot}`} slot={slot} build={build} data={data} talismans={p.talismans} progress={p.progress}
                showHidden={p.showHidden} forgedOnly={p.saved.forgedOnly} craft={craft} db={p.db} onGear={onGear} onAddJewel={onAddJewel}
                onRemoveJewel={(s, i) => update(removeJewel(build, s, i))} onProgress={p.onProgress} onOpen={p.onOpen} />
            ))}
          </section>
          {result ? (
            <ResultPanel result={result} notices={notices} onClearNotices={() => setNotices([])} exported={exported}
              rulesMissing={rules === null} onSend={() => {
                if (exported) p.onSendToComparator(exported.config);
              }} />
          ) : null}
        </div>
      )}
      <TalismanSection talismans={p.talismans} trees={data.trees} torsoUpTreeId={data.torsoUpTreeId} saved={p.saved}
        onTalismans={p.onTalismans} onSaved={p.onSaved} />
      </div>
    </article>
  );
}
