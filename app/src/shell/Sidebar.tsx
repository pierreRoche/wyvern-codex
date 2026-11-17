import type { EntityKind } from "../data/search";
import { KIND_LABELS, KIND_ORDER } from "./labels";

export function Sidebar({ active, onSelect, onAssumptions, onComparator, comparatorActive, onCollection, collectionActive, onFarm, farmActive, onProgression, progressionActive, onBuilds, buildsActive, onCanteen, canteenActive }: {
  active: EntityKind | null;
  onSelect: (k: EntityKind) => void;
  onAssumptions: () => void;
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
}) {
  return (
    <nav className="sidebar" aria-label="Catégories">
      {KIND_ORDER.map((k) => (
        <button
          key={k}
          data-testid={`sidebar-${k}`}
          className={k === active ? "active" : ""}
          title={KIND_LABELS[k].full}
          onClick={() => onSelect(k)}
        >
          <span className="full">{KIND_LABELS[k].full}</span>
          <span className="short">{KIND_LABELS[k].short}</span>
        </button>
      ))}
      <button
        data-testid="sidebar-comparator"
        className={comparatorActive ? "active" : ""}
        title="Comparateur de dégâts"
        onClick={onComparator}
      >
        <span className="full">Comparateur</span>
        <span className="short">Comp.</span>
      </button>
      <button
        data-testid="sidebar-collection"
        className={collectionActive ? "active" : ""}
        title="Collection"
        onClick={onCollection}
      >
        <span className="full">Collection</span>
        <span className="short">Coll.</span>
      </button>
      <button
        data-testid="sidebar-farm"
        className={farmActive ? "active" : ""}
        title="Farm"
        onClick={onFarm}
      >
        <span className="full">Farm</span>
        <span className="short">Farm</span>
      </button>
      <button
        data-testid="sidebar-progression"
        className={progressionActive ? "active" : ""}
        title="Progression"
        onClick={onProgression}
      >
        <span className="full">Progression</span>
        <span className="short">Prog.</span>
      </button>
      <button
        data-testid="sidebar-builds"
        className={buildsActive ? "active" : ""}
        title="Builds"
        onClick={onBuilds}
      >
        <span className="full">Builds</span>
        <span className="short">Build</span>
      </button>
      <button
        data-testid="sidebar-canteen"
        className={canteenActive ? "active" : ""}
        title="Cantine"
        onClick={onCanteen}
      >
        <span className="full">Cantine</span>
        <span className="short">Cant.</span>
      </button>
      <button
        data-testid="sidebar-assumptions"
        className="sidebar-extra"
        title="Hypothèses de calcul"
        onClick={onAssumptions}
      >
        <span className="full">Hypothèses de calcul</span>
        <span className="short">Hyp.</span>
      </button>
    </nav>
  );
}
