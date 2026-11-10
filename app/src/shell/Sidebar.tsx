import type { EntityKind } from "../data/search";

export const KIND_LABELS: Record<EntityKind, { full: string; short: string }> = {
  monster: { full: "Monstres", short: "Mon." },
  quest: { full: "Quêtes", short: "Qu." },
  item: { full: "Objets", short: "Obj." },
  weapon: { full: "Armes", short: "Arm." },
  skill: { full: "Talents", short: "Tal." },
};

export const KIND_ORDER: EntityKind[] = ["monster", "quest", "item", "weapon", "skill"];

export function Sidebar({ active, onSelect }: { active: EntityKind | null; onSelect: (k: EntityKind) => void }) {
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
    </nav>
  );
}
