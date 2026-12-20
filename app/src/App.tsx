import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { error } from "@tauri-apps/plugin-log";
import { withLang, type GameDb } from "./data/gameDb";
import { LangProvider, MESSAGES } from "./i18n";
import type { Lang } from "./i18n/lang";
import { EntityList } from "./modules/EntityList";
import { renderEntityPage } from "./modules/routes";
import { kindOfId } from "./data/entities";
import { ErrorScreen } from "./shell/ErrorScreen";
import { back, canBack, canForward, current, currentEntry, forward, initialHistory, isTypingTarget, push, resetOnGameChange, setTab, type History, type Route } from "./shell/history";
import { NavButtons } from "./shell/NavButtons";
import { useScrollRestore } from "./shell/useScrollRestore";
import { Notifications } from "./shell/Notifications";
import { SearchPalette } from "./shell/SearchPalette";
import { Sidebar } from "./shell/Sidebar";
import { useAppData } from "./state/useAppData";
import { useGameJson } from "./state/useGameJson";
import { useProgress } from "./state/useProgress";
import { CollectionPage } from "./modules/collection/CollectionPage";
import { DEFAULT_ARMOR_FILTERS, parseArmorFilters } from "./domain/collectionFilters";
import { DEFAULT_PROFILE, parseProfile } from "./domain/collectionStats";
import { GAME_SETTING_KEYS } from "./data/userDb";
import { DEFAULT_ASSUMPTIONS, parseAssumptions } from "./domain/assumptions";
import { DEFAULT_FILTERS, parseFilters } from "./domain/materialFilters";
import { ComparatorPage } from "./modules/comparator/ComparatorPage";
import { changeMonster, defaultComparator, MAX_CONFIGS, parseComparator, parseNamedConfigs, type DamageConfig, type NamedConfig } from "./domain/comparatorState";
import { SettingsPanel, type SettingsSection } from "./modules/settings/SettingsPanel";
import { parsePathChoices, type PathChoices } from "./domain/forgePath";
import { parseExcludedGoals } from "./domain/goalShopping";
import { NO_RANDOM_OVERRIDES, parseRandomOverrides } from "./domain/randomQuests";
import { DEFAULT_ARMOR_TABLE, DEFAULT_WEAPON_TABLE, parseArmorTable, parseWeaponTable } from "./domain/gearTable";
import { WeaponTablePage } from "./modules/gear/WeaponTablePage";
import { ArmorTablePage } from "./modules/gear/ArmorTablePage";
import { FarmPage } from "./modules/farm/FarmPage";
import { ProgressionPage } from "./modules/progression/ProgressionPage";
import { DEFAULT_PROGRESSION_HUB, parseHunterRank, parseProgressionHub } from "./domain/progression";
import { DEFAULT_MARGIN, parseInventory, parseMargin, type Inventory } from "./domain/inventory";
import { BuildsPage } from "./modules/builds/BuildsPage";
import { CanteenPage } from "./modules/canteen/CanteenPage";
import {
  defaultBuildProfile, EMPTY_SAVED, isArmorSlot, jewelRemovedMessage, parseSavedBuilds, parseTalismans, placeArmorInBuild, type BuildData, type Talisman,
} from "./domain/build";
import { loadBuildData } from "./data/queries/builds";
import { DEFAULT_SEARCH, parseSearchRequest } from "./domain/buildSearchRequest";
import type { ArmorPiece } from "./domain/forgeTypes";
import { appendToComparator } from "./domain/buildToComparator";
import type { EntityKind } from "./data/search";
import "./styles.css";

const NO_NAMED: NamedConfig[] = [];
const NO_INVENTORY: Inventory = {};
const NO_TALISMANS: Talisman[] = [];
const NO_CHOICES: PathChoices = {};
const NO_EXCLUDED: string[] = [];

function App() {
  const data = useAppData();
  const db = useMemo(() => (data.gameDb ? withLang(data.gameDb, data.lang) : null), [data.gameDb, data.lang]);
  const t = MESSAGES[data.lang];
  const dataSetLang = data.setLang;
  const setLang = useCallback((l: Lang) => void dataSetLang(l), [dataSetLang]);
  useEffect(() => { document.documentElement.lang = data.lang; }, [data.lang]);
  const [history, setHistory] = useState<History>(() => initialHistory({ view: "home" }));
  const [paletteOpen, setPaletteOpen] = useState(false);
  // Changement de jeu : l'historique repart de l'accueil.
  const lastGame = useRef<string | null>(null);
  useEffect(() => {
    setHistory((h) => resetOnGameChange(h, lastGame.current, data.game));
    if (data.game !== null) lastGame.current = data.game;
  }, [data.game]);
  const route = current(history);
  const [assumptions, setAssumptions] = useGameJson(
    data.gameSettings, GAME_SETTING_KEYS.assumptions, parseAssumptions, DEFAULT_ASSUMPTIONS, data.notify, t);
  const [filters, setFilters] = useGameJson(
    data.gameSettings, GAME_SETTING_KEYS.filters, parseFilters, DEFAULT_FILTERS, data.notify, t);
  // Le comparateur de départ et ses configurations générées portent le nom de la langue active.
  const parseComparatorT = useCallback((raw: string | null) => parseComparator(raw, t), [t]);
  const defaultComparatorT = useMemo(() => defaultComparator(t), [t]);
  const [comparator, setComparator] = useGameJson(
    data.gameSettings, GAME_SETTING_KEYS.comparison, parseComparatorT, defaultComparatorT, data.notify, t);
  const [namedConfigs, setNamedConfigs] = useGameJson(
    data.gameSettings, GAME_SETTING_KEYS.namedConfigs, parseNamedConfigs, NO_NAMED, data.notify, t);
  const [progress, setProgress, progressLoaded] = useProgress(data.progressStore, data.notify);
  const [armorProfile, setArmorProfile] = useGameJson(
    data.gameSettings, GAME_SETTING_KEYS.armorProfile, parseProfile, DEFAULT_PROFILE, data.notify, t);
  const [armorFilters, setArmorFilters] = useGameJson(
    data.gameSettings, GAME_SETTING_KEYS.armorFilters, parseArmorFilters, DEFAULT_ARMOR_FILTERS, data.notify, t);
  const [pathChoices, setPathChoices] = useGameJson(data.gameSettings, GAME_SETTING_KEYS.pathChoices, parsePathChoices, NO_CHOICES, data.notify, t);
  const [inventory, setInventory] = useGameJson(data.gameSettings, GAME_SETTING_KEYS.inventory, parseInventory, NO_INVENTORY, data.notify, t);
  const [excludedGoals, setExcludedGoals] = useGameJson(data.gameSettings, GAME_SETTING_KEYS.excludedGoals, parseExcludedGoals, NO_EXCLUDED, data.notify, t);
  const [randomOverrides, setRandomOverrides] = useGameJson(data.gameSettings, GAME_SETTING_KEYS.randomOverrides, parseRandomOverrides, NO_RANDOM_OVERRIDES, data.notify, t);
  const [weaponTable, setWeaponTable] = useGameJson(data.gameSettings, GAME_SETTING_KEYS.weaponTable, parseWeaponTable, DEFAULT_WEAPON_TABLE, data.notify, t);
  const [armorTable, setArmorTable] = useGameJson(data.gameSettings, GAME_SETTING_KEYS.armorTable, parseArmorTable, DEFAULT_ARMOR_TABLE, data.notify, t);
  const [margin, setMargin] = useGameJson(data.gameSettings, GAME_SETTING_KEYS.margin, parseMargin, DEFAULT_MARGIN, data.notify, t);
  const [hunterRank, setHunterRank, hunterRankLoaded] = useGameJson(data.gameSettings, GAME_SETTING_KEYS.hunterRank, parseHunterRank, null, data.notify, t);
  const [progressionHub, setProgressionHub] = useGameJson(
    data.gameSettings, GAME_SETTING_KEYS.hub, parseProgressionHub, DEFAULT_PROGRESSION_HUB, data.notify, t);
  const [savedBuilds, setSavedBuilds, savedBuildsLoaded] = useGameJson(
    data.gameSettings, GAME_SETTING_KEYS.savedBuilds, parseSavedBuilds, EMPTY_SAVED, data.notify, t);
  const [talismans, setTalismans, talismansLoaded] = useGameJson(data.gameSettings, GAME_SETTING_KEYS.talismans, parseTalismans, NO_TALISMANS, data.notify, t);
  const [searchRequest, setSearchRequest, searchLoaded] = useGameJson(
    data.gameSettings, GAME_SETTING_KEYS.search, parseSearchRequest, DEFAULT_SEARCH, data.notify, t);
  const [settingsSection, setSettingsSection] = useState<SettingsSection | null>(null);
  const openSettings = useCallback((section: SettingsSection = "general") => setSettingsSection(section), []);

  const mainRef = useRef<HTMLElement>(null);
  const navigate = useCallback((r: Route, skipIfSameView = false) => {
    const scroll = mainRef.current?.scrollTop ?? 0;
    setHistory((h) => (skipIfSameView && current(h).view === r.view ? h : push(h, r, scroll)));
  }, []);
  const goBack = useCallback(() => {
    const scroll = mainRef.current?.scrollTop ?? 0;
    setHistory((h) => back(h, scroll));
  }, []);
  const goForward = useCallback(() => {
    const scroll = mainRef.current?.scrollTop ?? 0;
    setHistory((h) => forward(h, scroll));
  }, []);
  const onTab = useCallback((tab: string) => setHistory((h) => setTab(h, tab)), []);

  const openEntity = useCallback((id: string) => {
    setPaletteOpen(false);
    navigate({ view: "entity", id });
  }, [navigate]);
  const openList = useCallback((kind: EntityKind) => navigate({ view: "list", kind }), [navigate]);

  const openComparator = useCallback(() => navigate({ view: "comparator" }), [navigate]);

  const openCollection = useCallback((tab: "weapons" | "armor", focus: string | null) =>
    navigate({ view: "collection", tab, focus }), [navigate]);

  const openFarm = useCallback(() => navigate({ view: "farm" }, true), [navigate]);
  const openProgression = useCallback(() => navigate({ view: "progression" }, true), [navigate]);
  const openCanteen = useCallback(() => navigate({ view: "canteen" }, true), [navigate]);
  const openBuilds = useCallback(() => navigate({ view: "builds" }, true), [navigate]);
  const sendToComparator = useCallback((config: DamageConfig) => {
    const next = appendToComparator(comparator, config);
    if (!next) {
      data.notify(t.common.notify.comparatorFull(MAX_CONFIGS));
      return;
    }
    setComparator(next);
    openComparator();
  }, [comparator, setComparator, openComparator, data.notify, t]);

  // Dernières valeurs lues par `tryInBuild` après son attente (évite d'écraser une modification faite entre-temps).
  const savedRef = useRef(savedBuilds);
  const talismansRef = useRef(talismans);
  const routeRef = useRef(route);
  const dbRef = useRef(db);
  dbRef.current = db;
  savedRef.current = savedBuilds;
  talismansRef.current = talismans;
  routeRef.current = route;
  const placing = useRef(false);
  const buildDataCache = useRef<{ db: GameDb; promise: Promise<BuildData> } | null>(null);
  const tryInBuild = useCallback((piece: ArmorPiece) => {
    const slot = piece.slot;
    if (!isArmorSlot(slot) || !db || placing.current) return;
    if (!savedBuildsLoaded || !talismansLoaded) {
      data.notify(t.common.notify.buildsLoading);
      return;
    }
    if (buildDataCache.current?.db !== db) buildDataCache.current = { db, promise: loadBuildData(db) };
    const cached = buildDataCache.current;
    placing.current = true;
    cached.promise
      .then((bd) => {
        if (dbRef.current !== db) return;
        const r = placeArmorInBuild(
          savedRef.current, { id: piece.id, slot, hunterType: piece.hunterType, gender: piece.gender }, defaultBuildProfile(armorProfile), bd, talismansRef.current);
        setSavedBuilds(r.saved);
        savedRef.current = r.saved;
        if (r.conflict) data.notify(t.common.notify.armorConflict);
        for (const name of r.removed) data.notify(jewelRemovedMessage(name, slot, t));
        if (routeRef.current.view === "collection") openBuilds();
      })
      .catch((e) => {
        if (buildDataCache.current === cached) buildDataCache.current = null;
        void error(`Essayer dans un build : échec : ${String(e)}`).catch(() => {});
        data.notify(t.common.notify.buildOpenFailed);
      })
      .finally(() => {
        placing.current = false;
      });
  }, [db, data.notify, savedBuildsLoaded, talismansLoaded, setSavedBuilds, armorProfile, openBuilds, t]);

  const ready = data.status === "ready";
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape" && settingsSection !== null) {
        setSettingsSection(null);
        return;
      }
      // Le panneau Paramètres est modal : ni palette ni navigation derrière lui.
      if (settingsSection !== null) return;
      if (e.ctrlKey && !e.altKey && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (ready) setPaletteOpen(true);
      } else if (e.altKey && e.key === "ArrowLeft") {
        if (paletteOpen || isTypingTarget(document.activeElement)) return;
        e.preventDefault();
        goBack();
      } else if (e.altKey && e.key === "ArrowRight") {
        if (paletteOpen || isTypingTarget(document.activeElement)) return;
        e.preventDefault();
        goForward();
      }
    }
    // Boutons « précédent » / « suivant » de la souris.
    function onMouseUp(e: MouseEvent) {
      if (e.button !== 3 && e.button !== 4) return;
      e.preventDefault();
      if (paletteOpen || settingsSection !== null) return;
      if (e.button === 3) goBack();
      else goForward();
    }
    function onMouseDown(e: MouseEvent) {
      if (e.button === 3 || e.button === 4) e.preventDefault();
    }
    window.addEventListener("keydown", onKey);
    window.addEventListener("mouseup", onMouseUp);
    window.addEventListener("mousedown", onMouseDown);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("mouseup", onMouseUp);
      window.removeEventListener("mousedown", onMouseDown);
    };
  }, [ready, paletteOpen, settingsSection, goBack, goForward]);

  const entry = currentEntry(history);
  useScrollRestore(mainRef, entry, history.nav, history.restoring);

  const activeKind: EntityKind | null =
    route.view === "list" ? route.kind : route.view === "entity" ? kindOfId(route.id) : null;

  let content;
  if (data.status === "error" && data.error) content = <ErrorScreen error={data.error} />;
  else if (data.status === "loading" || !db) content = <p>{t.app.loading}</p>;
  else if (route.view === "entity") content = renderEntityPage({
      db, id: route.id, onOpen: openEntity, assumptions, filters,
      onFilters: setFilters, onOpenAssumptions: () => openSettings("calculations"),
      onCompareMonster: (monsterId) => {
        setComparator(changeMonster(comparator, monsterId));
        openComparator();
      },
      progress, onProgress: setProgress, hunterRank, onShowInTree: (id) => openCollection("weapons", id), onShowArmor: () => openCollection("armor", null),
      randomOverrides, onRandomOverrides: setRandomOverrides, tab: entry.tab, onTab,
    });
  else if (route.view === "comparator")
    content = <ComparatorPage key={data.lang} db={db} showHidden={data.settings.showHidden} state={comparator}
      onState={setComparator} named={namedConfigs} onNamed={setNamedConfigs} />;
  else if (route.view === "collection")
    content = <CollectionPage db={db} tab={route.tab} focus={route.focus} showHidden={data.settings.showHidden}
      progress={progress} onProgress={setProgress} onOpen={openEntity} onTab={(tab) => openCollection(tab, null)}
      profile={armorProfile} onProfile={setArmorProfile} armorFilters={armorFilters} onArmorFilters={setArmorFilters} onOpenFarm={openFarm} onTryInBuild={tryInBuild}
      pathChoices={pathChoices} onPathChoices={setPathChoices} />;
  else if (route.view === "farm")
    content = <FarmPage db={db} progress={progress} filters={filters} onFilters={setFilters} assumptions={assumptions}
      onOpenAssumptions={() => openSettings("calculations")} inventory={inventory} onInventory={setInventory} margin={margin}
      onMargin={setMargin} onOpen={openEntity} onOpenCollection={() => openCollection("weapons", null)} pathChoices={pathChoices}
      excludedGoals={excludedGoals} onExcludedGoals={setExcludedGoals} onProgress={setProgress} hunterRank={hunterRank} randomOverrides={randomOverrides} />;
  else if (route.view === "progression")
    content = <ProgressionPage db={db} progress={progress} onProgress={setProgress} hunterRank={hunterRank}
      onHunterRank={setHunterRank} hub={progressionHub} onHub={setProgressionHub} onOpen={openEntity} />;
  else if (route.view === "canteen")
    content = <CanteenPage db={db} progress={progress} onOpen={openEntity} tab={entry.tab} onTab={onTab} />;
  else if (route.view === "builds")
    content = <BuildsPage key={data.game ?? ""} db={db} showHidden={data.settings.showHidden} progress={progress} onProgress={setProgress}
      saved={savedBuilds} onSaved={setSavedBuilds} loaded={savedBuildsLoaded && talismansLoaded} talismans={talismans} defaultProfile={defaultBuildProfile(armorProfile)}
      onOpen={openEntity} notify={data.notify} onSendToComparator={sendToComparator} onTalismans={setTalismans}
      search={searchRequest} searchLoaded={searchLoaded} onSearch={setSearchRequest} hunterRank={hunterRank}
      progressionReady={progressLoaded && (hunterRankLoaded || data.gameSettings === null)} tab={entry.tab} onTab={onTab} />;
  else if (route.view === "list" && route.kind === "weapon")
    content = <WeaponTablePage db={db} showHidden={data.settings.showHidden} progress={progress} onOpen={openEntity}
      state={weaponTable} onState={setWeaponTable} />;
  else if (route.view === "list" && route.kind === "armor")
    content = <ArmorTablePage db={db} showHidden={data.settings.showHidden} progress={progress} onOpen={openEntity}
      state={armorTable} onState={setArmorTable} />;
  else if (route.view === "list")
    content = <EntityList db={db} kind={route.kind} showHidden={data.settings.showHidden} onOpen={openEntity} />;
  else content = <p className="home">{t.app.home}</p>;

  return (
    <LangProvider lang={data.lang} setLang={setLang}>
    <div className="app">
      <header>
        <NavButtons canBack={canBack(history)} canForward={canForward(history)} onBack={goBack} onForward={goForward} />
        <h1 data-testid="app-title">Wyvern Codex</h1>
      </header>
      <div className="body">
        <Sidebar active={activeKind} onSelect={openList} onSettings={() => openSettings()} onAbout={() => openSettings("about")}
          onComparator={openComparator} comparatorActive={route.view === "comparator"}
          onCollection={() => { if (route.view !== "collection") openCollection("weapons", null); }} collectionActive={route.view === "collection"}
          onFarm={openFarm} farmActive={route.view === "farm"}
          onProgression={openProgression} progressionActive={route.view === "progression"} onBuilds={openBuilds} buildsActive={route.view === "builds"}
          onCanteen={openCanteen} canteenActive={route.view === "canteen"} dbSchemaVersion={db?.schemaVersion} />
        <main ref={mainRef}>{content}</main>
      </div>
      <Notifications items={data.notifications} onDismiss={data.dismiss} />
      {settingsSection !== null && data.status !== "loading" ? (
        <SettingsPanel section={settingsSection} onClose={() => setSettingsSection(null)} db={db}
          games={data.games} game={data.game} onSelectGame={(g) => void data.selectGame(g)}
          showHidden={data.settings.showHidden} onShowHidden={(v) => void data.setSetting("showHidden", v)}
          alwaysOnTop={data.settings.alwaysOnTop} onAlwaysOnTop={(v) => void data.setSetting("alwaysOnTop", v)}
          assumptions={assumptions} onAssumptions={setAssumptions} margin={margin} onMargin={setMargin}
          userDb={data.userDb} notify={data.notify} />
      ) : null}
      {paletteOpen && ready ? (
        <SearchPalette
          index={data.index}
          showHidden={data.settings.showHidden}
          onOpen={openEntity}
          onClose={() => setPaletteOpen(false)}
        />
      ) : null}
    </div>
    </LangProvider>
  );
}

export default App;
