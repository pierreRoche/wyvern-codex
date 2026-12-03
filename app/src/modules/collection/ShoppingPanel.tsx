import { formatCount } from "../../domain/format";
import type { ShoppingList } from "../../domain/shoppingList";
import { useI18n } from "../../i18n";

export function ShoppingPanel({ list, goalNames, onOpen, onClose, onOpenFarm }: {
  list: ShoppingList; goalNames: Map<string, string>; onOpen: (id: string) => void; onClose: () => void; onOpenFarm?: () => void;
}) {
  const { t, lang } = useI18n();
  const { shopping } = t.gear;
  return (
    <div className="panel-backdrop" onClick={onClose}>
      <aside className="side-panel" data-testid="shopping-panel" onClick={(e) => e.stopPropagation()}>
        <h2>{shopping.title}</h2>
        {list.items.length === 0 ? <p className="empty">{shopping.empty}</p> : (
          <ul>
            {list.items.map((i) => (
              <li key={i.itemId} data-testid="shopping-line">
                <button data-testid="entity-link" onClick={() => onOpen(i.itemId)}>{i.itemName}</button> ×{i.quantity}
              </li>
            ))}
          </ul>
        )}
        <p data-testid="shopping-zenny">{shopping.zenny} {formatCount(list.zenny, lang)} z</p>
        {list.incomplete.length ? (
          <p className="warn" data-testid="shopping-incomplete">{shopping.incompleteFor} {list.incomplete.map((id) => goalNames.get(id) ?? id).join(", ")}</p>
        ) : null}
        <div className="panel-actions">
          {onOpenFarm ? <button data-testid="open-farm" onClick={onOpenFarm}>{shopping.openFarm}</button> : null}
          <button data-testid="shopping-close" onClick={onClose}>{t.common.close}</button>
        </div>
      </aside>
    </div>
  );
}
