import { useI18n } from "../i18n";

interface NavButtonsProps {
  canBack: boolean;
  canForward: boolean;
  onBack: () => void;
  onForward: () => void;
}

export function NavButtons({ canBack, canForward, onBack, onForward }: NavButtonsProps) {
  const { t } = useI18n();
  return (
    <div className="nav-buttons">
      <button data-testid="nav-back" disabled={!canBack} onClick={onBack} title={t.common.nav.back} aria-label={t.common.nav.back}>←</button>
      <button data-testid="nav-forward" disabled={!canForward} onClick={onForward} title={t.common.nav.forward} aria-label={t.common.nav.forward}>→</button>
    </div>
  );
}
