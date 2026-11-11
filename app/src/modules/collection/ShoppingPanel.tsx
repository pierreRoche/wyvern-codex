import type { ShoppingList } from "../../domain/shoppingList";

const fmt = (n: number) => new Intl.NumberFormat("fr-FR").format(n);

export function ShoppingPanel({ list, goalNames, onOpen, onClose, onOpenFarm }: {
  list: ShoppingList; goalNames: Map<string, string>; onOpen: (id: string) => void; onClose: () => void; onOpenFarm?: () => void;
}) {
  return (
    <div className="panel-backdrop" onClick={onClose}>
      <aside className="side-panel" data-testid="shopping-panel" onClick={(e) => e.stopPropagation()}>
        <h2>Liste de courses</h2>
        {list.items.length === 0 ? <p className="empty">Aucun objectif.</p> : (
          <ul>
            {list.items.map((i) => (
              <li key={i.itemId} data-testid="shopping-line">
                <button data-testid="entity-link" onClick={() => onOpen(i.itemId)}>{i.itemName}</button> ×{i.quantity}
              </li>
            ))}
          </ul>
        )}
        <p data-testid="shopping-zenny">Zennys : {fmt(list.zenny)} z</p>
        {list.incomplete.length ? (
          <p className="warn" data-testid="shopping-incomplete">Matériaux incomplets pour : {list.incomplete.map((id) => goalNames.get(id) ?? id).join(", ")}</p>
        ) : null}
        <div className="panel-actions">
          {onOpenFarm ? <button data-testid="open-farm" onClick={onOpenFarm}>Ouvrir le plan de farm</button> : null}
          <button data-testid="shopping-close" onClick={onClose}>Fermer</button>
        </div>
      </aside>
    </div>
  );
}
