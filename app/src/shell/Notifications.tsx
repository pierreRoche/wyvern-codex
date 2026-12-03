import { useI18n } from "../i18n";
import type { AppNotification } from "../state/useAppData";

export function Notifications({ items, onDismiss }: { items: AppNotification[]; onDismiss: (id: number) => void }) {
  const { t } = useI18n();
  if (items.length === 0) return null;
  return (
    <div className="notifications">
      {items.map((n) => (
        <div key={n.id} className="notification" data-testid="notification" role="status">
          <span>{n.text}</span>
          <button onClick={() => onDismiss(n.id)} aria-label={t.common.close}>×</button>
        </div>
      ))}
    </div>
  );
}
