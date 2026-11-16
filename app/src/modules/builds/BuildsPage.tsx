import { useEffect, useMemo, useState } from "react";
import { error } from "@tauri-apps/plugin-log";
import type { GameDb } from "../../data/gameDb";
import { loadBuildData } from "../../data/queries/builds";
import { loadDamageRules } from "../../data/queries/damageRules";
import {
  addBuild, addJewel, computeBuild, currentBuild, deleteBuild, duplicateBuild, GEAR_SLOTS, GENDER_LABELS, HUNTER_LABELS,
  jewelRemovedMessage, newBuild, nextBuildName, removeJewel, renameBuild, replaceBuild, sanitizeSaved, setGear,
  type Build, type BuildData, type Gender, type GearSlot, type HunterProfile, type SavedBuilds, type Talisman,
} from "../../domain/build";
import { buildToComparator } from "../../domain/buildToComparator";
import type { DamageConfig } from "../../domain/comparatorState";
import type { DamageRules } from "../../domain/damageTypes";
import type { ProgressMap, ProgressState } from "../../domain/forgeTypes";
import { GearRow } from "./GearRow";
import { ResultPanel } from "./ResultPanel";
import { TalismanSection } from "./TalismanSection";
import { SearchTab } from "./SearchTab";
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
}

export function BuildsPage(p: BuildsPageProps) {
  const [data, setData] = useState<BuildData | null | undefined>(undefined);
  const [rules, setRules] = useState<DamageRules | null>(null);
  const [notices, setNotices] = useState<string[]>([]);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [tab, setTab] = useState<"assembler" | "search">("assembler");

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
    const r = sanitizeSaved(p.saved, data, p.talismans);
    if (r.warnings.length === 0) return;
    p.onSaved(r.saved);
    setNotices((n) => [...n, ...r.warnings]);
  }, [data, p.loaded, p.saved, p.talismans]); // eslint-disable-line react-hooks/exhaustive-deps

  const build = currentBuild(p.saved);
  const result = useMemo(() => (data && build ? computeBuild(build, data, p.talismans) : null), [data, build, p.talismans]);
  const exported = useMemo(() => {
    if (!data || !build || !result || !rules) return null;
    const weapon = build.weaponId ? (data.weapons.get(build.weaponId) ?? null) : null;
    return buildToComparator(build.name, weapon, result.active, rules.modifiers);
  }, [data, build, result, rules]);

  if (data === undefined) return <p>Chargement…</p>;
  if (data === null) return <p className="empty" data-testid="builds-error">Chargement des builds impossible.</p>;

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
    if (r.removed.length) setNotices((n) => [...n, ...r.removed.map((name) => jewelRemovedMessage(name, slot))]);
  };
  const onAddJewel = (slot: GearSlot, decorationId: string) => {
    if (!build) return;
    const next = addJewel(build, slot, decorationId, data, p.talismans);
    if (next) update(next);
    else p.notify("Ce joyau ne tient pas : plus assez d'emplacements libres.");
  };

  // « Ouvrir dans l'assembleur » : nouveau build « Recherche N », devenu le build courant, puis onglet Assembleur.
  const openResult = (r: SearchResult, request: SearchRequest) => {
    switchTo(addBuild(p.saved, resultToBuild(r, request, nextSearchName(p.saved.builds))));
    setTab("assembler");
  };

  return (
    <article className="builds-page" data-testid="builds-page">
      <h2>Builds</h2>
      <div className="tabs" role="tablist">
        <button role="tab" data-testid="builds-tab-assembler" aria-selected={tab === "assembler"} onClick={() => setTab("assembler")}>Assembleur</button>
        <button role="tab" data-testid="builds-tab-search" aria-selected={tab === "search"} onClick={() => setTab("search")}>Recherche</button>
      </div>
      {/* L'onglet Recherche reste monté (caché) : une recherche en cours et ses résultats survivent au passage par l'assembleur. */}
      <div hidden={tab !== "search"}>
        <SearchTab data={data} talismans={p.talismans} progress={p.progress} showHidden={p.showHidden} request={p.search}
          loaded={p.searchLoaded && p.loaded} onRequest={p.onSearch} onOpenResult={openResult} />
      </div>
      <div hidden={tab !== "assembler"}>
      <div className="filters-row">
        {p.saved.builds.length ? (
          <label>
            Build{" "}
            <select data-testid="build-select" value={p.saved.currentId ?? ""}
              onChange={(e) => switchTo({ ...p.saved, currentId: e.target.value })}>
              {p.saved.builds.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
          </label>
        ) : null}
        <button data-testid="build-new" onClick={create}>Nouveau</button>
        {build ? (
          <>
            <button data-testid="build-duplicate" onClick={() => switchTo(duplicateBuild(p.saved, build.id))}>Dupliquer</button>
            <button data-testid="build-rename" onClick={() => setRenaming(build.name)}>Renommer</button>
            <button data-testid="build-delete" onClick={() => setConfirmDelete(true)}>Supprimer</button>
            <label>
              Profil{" "}
              <select data-testid="build-hunter" value={build.hunter} onChange={(e) => update({ ...build, hunter: e.target.value as HunterProfile })}>
                {(Object.keys(HUNTER_LABELS) as HunterProfile[]).map((h) => <option key={h} value={h}>{HUNTER_LABELS[h]}</option>)}
              </select>
            </label>
            <label>
              Personnage{" "}
              <select data-testid="build-gender" value={build.gender} onChange={(e) => update({ ...build, gender: e.target.value as Gender })}>
                {(Object.keys(GENDER_LABELS) as Gender[]).map((g) => <option key={g} value={g}>{GENDER_LABELS[g]}</option>)}
              </select>
            </label>
          </>
        ) : null}
        <label>
          <input type="checkbox" data-testid="build-forged-only" checked={p.saved.forgedOnly}
            onChange={(e) => p.onSaved({ ...p.saved, forgedOnly: e.target.checked })} />{" "}
          Seulement mes pièces forgées
        </label>
      </div>
      {renaming !== null && build ? (
        <div className="filters-row">
          <input data-testid="build-rename-input" value={renaming} onChange={(e) => setRenaming(e.target.value)} />
          <button data-testid="build-rename-ok" disabled={!renaming.trim()} onClick={() => {
            p.onSaved(renameBuild(p.saved, build.id, renaming));
            setRenaming(null);
          }}>OK</button>
          <button onClick={() => setRenaming(null)}>Annuler</button>
        </div>
      ) : null}
      {confirmDelete && build ? (
        <div className="confirm" data-testid="build-delete-confirm">
          Supprimer le build « {build.name} » ? Cette action est définitive.{" "}
          <button data-testid="build-delete-ok" onClick={() => switchTo(deleteBuild(p.saved, build.id))}>Supprimer</button>{" "}
          <button data-testid="build-delete-cancel" onClick={() => setConfirmDelete(false)}>Annuler</button>
        </div>
      ) : null}
      {build === null ? (
        <p className="empty" data-testid="builds-empty">Aucun build : « Nouveau » pour en composer un.</p>
      ) : (
        <div className="build-columns">
          <section className="build-gear">
            {GEAR_SLOTS.map((slot) => (
              <GearRow key={`${build.id}-${slot}`} slot={slot} build={build} data={data} talismans={p.talismans} progress={p.progress}
                showHidden={p.showHidden} forgedOnly={p.saved.forgedOnly} db={p.db} onGear={onGear} onAddJewel={onAddJewel}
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
