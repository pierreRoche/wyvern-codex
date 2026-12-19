import type { EntityKind } from "../data/search";
import { useI18n } from "../i18n";
import { SIDEBAR_KINDS } from "./labels";

export function Sidebar({ active, onSelect, onSettings, onAbout, onComparator, comparatorActive, onCollection, collectionActive, onFarm, farmActive, onProgression, progressionActive, onBuilds, buildsActive, onCanteen, canteenActive, dbSchemaVersion }: {
  active: EntityKind | null;
  onSelect: (k: EntityKind) => void;
  onSettings: () => void;
  onAbout: () => void;
  onComparator: () => void;
  comparatorActive: boolean;
  onCollection: () => void;
  collectionActive: boolean;
  onFarm: () => void;
  farmActive: boolean;
  onProgression: () => void;
  progressionActive: boolean;
  onBuilds: () => void;
  buildsActive: boolean;
  onCanteen: () => void;
  canteenActive: boolean;
  /** Version du schéma de la base de jeu chargée (absente tant qu'elle n'est pas ouverte). */
  dbSchemaVersion?: number;
}) {
  const { lang, t } = useI18n();
  return (
    <nav className="sidebar" aria-label={t.sidebar.categories}>
      {SIDEBAR_KINDS.map((k) => (
        <button
          key={k}
          data-testid={`sidebar-${k}`}
          className={k === active ? "active" : ""}
          title={t.kinds[k].full}
          onClick={() => onSelect(k)}
        >
          <span className="full">{t.kinds[k].full}</span>
          <span className="short">{t.kinds[k].short}</span>
        </button>
      ))}
      <button
        data-testid="sidebar-comparator"
        className={comparatorActive ? "active" : ""}
        title={t.sidebar.comparator.title}
        onClick={onComparator}
      >
        <span className="full">{t.sidebar.comparator.full}</span>
        <span className="short">{t.sidebar.comparator.short}</span>
      </button>
      <button
        data-testid="sidebar-collection"
        className={collectionActive ? "active" : ""}
        title={t.sidebar.collection.title}
        onClick={onCollection}
      >
        <span className="full">{t.sidebar.collection.full}</span>
        <span className="short">{t.sidebar.collection.short}</span>
      </button>
      <button
        data-testid="sidebar-farm"
        className={farmActive ? "active" : ""}
        title={t.sidebar.farm.title}
        onClick={onFarm}
      >
        <span className="full">{t.sidebar.farm.full}</span>
        <span className="short">{t.sidebar.farm.short}</span>
      </button>
      <button
        data-testid="sidebar-progression"
        className={progressionActive ? "active" : ""}
        title={t.sidebar.progression.title}
        onClick={onProgression}
      >
        <span className="full">{t.sidebar.progression.full}</span>
        <span className="short">{t.sidebar.progression.short}</span>
      </button>
      <button
        data-testid="sidebar-builds"
        className={buildsActive ? "active" : ""}
        title={t.sidebar.builds.title}
        onClick={onBuilds}
      >
        <span className="full">{t.sidebar.builds.full}</span>
        <span className="short">{t.sidebar.builds.short}</span>
      </button>
      <button
        data-testid="sidebar-canteen"
        className={canteenActive ? "active" : ""}
        title={t.sidebar.canteen.title}
        onClick={onCanteen}
      >
        <span className="full">{t.sidebar.canteen.full}</span>
        <span className="short">{t.sidebar.canteen.short}</span>
      </button>
      <div className="sidebar-bottom">
        <button data-testid="open-settings" title={t.settings.open} onClick={onSettings}>⚙ {t.settings.open}</button>
        <button data-testid="open-about" aria-label={t.settings.openAbout} title={t.settings.openAbout} onClick={onAbout}>
          <svg className="info-icon" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
            <circle cx="8" cy="8" r="7" fill="none" stroke="currentColor" strokeWidth="1.5" />
            <circle cx="8" cy="4.75" r="1" fill="currentColor" />
            <path d="M8 7.25v4.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
          </svg>
        </button>
      </div>
      {lang === "en" && dbSchemaVersion !== undefined && dbSchemaVersion < 10 ? (
        <p className="db-outdated" data-testid="db-outdated" role="note">{t.common.dbOutdated}</p>
      ) : null}
    </nav>
  );
}
