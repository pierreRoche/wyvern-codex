import type { AppNotification } from "../state/useAppData";

export function Notifications({ items, onDismiss }: { items: AppNotification[]; onDismiss: (id: number) => void }) {
  if (items.length === 0) return null;
  return (
    <div className="notifications">
      {items.map((n) => (
        <div key={n.id} className="notification" data-testid="notification" role="status">
          <span>{n.text}</span>
          <button onClick={() => onDismiss(n.id)} aria-label="Fermer">×</button>
        </div>
      ))}
    </div>
  );
}
