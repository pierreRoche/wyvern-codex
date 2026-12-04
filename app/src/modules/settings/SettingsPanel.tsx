import { useEffect, useRef } from "react";
import type { GameDb } from "../../data/gameDb";
import type { UserDb } from "../../data/userDb";
import type { Assumptions } from "../../domain/assumptions";
import { MARGINS, type MarginId } from "../../domain/inventory";
import { useI18n } from "../../i18n";
import { GameSelector } from "../../shell/GameSelector";
import { LangSwitch } from "../../shell/LangSwitch";
import { AboutSection } from "./AboutSection";
import { AssumptionsSection } from "./AssumptionsSection";
import { DataSection } from "./DataSection";

export const SETTINGS_SECTIONS = ["general", "display", "calculations", "data", "about"] as const;
export type SettingsSection = (typeof SETTINGS_SECTIONS)[number];

export function SettingsPanel({ section, onClose, db, games, game, onSelectGame, showHidden, onShowHidden, alwaysOnTop, onAlwaysOnTop,
  assumptions, onAssumptions, margin, onMargin, userDb, notify }: {
  section: SettingsSection;
  onClose: () => void;
  db: GameDb | null;
  games: string[];
  game: string | null;
  onSelectGame: (g: string) => void;
  showHidden: boolean;
  onShowHidden: (v: boolean) => void;
  alwaysOnTop: boolean;
  onAlwaysOnTop: (v: boolean) => void;
  assumptions: Assumptions;
  onAssumptions: (a: Assumptions) => void;
  margin: MarginId;
  onMargin: (m: MarginId) => void;
  userDb: UserDb | null;
  notify: (text: string) => void;
}) {
  const { t } = useI18n();
  const s = t.settings;
  const panelRef = useRef<HTMLElement>(null);
  useEffect(() => {
    panelRef.current?.querySelector(`#settings-${section}`)?.scrollIntoView?.({ block: "start" });
  }, [section]);

  // Le focus entre dans le panneau à l'ouverture et revient à l'élément précédent à la fermeture.
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    panelRef.current?.focus();
    return () => previous?.focus?.();
  }, []);

  return (
    <div className="panel-backdrop" onClick={onClose}>
      <aside className="side-panel settings-panel" data-testid="settings-panel" ref={panelRef} role="dialog" aria-modal="true" aria-labelledby="settings-title" tabIndex={-1} onClick={(e) => e.stopPropagation()}>
        <div className="settings-head">
          <h2 id="settings-title">{s.title}</h2>
          <button data-testid="settings-close" aria-label={s.close} title={s.close} onClick={onClose}>✕</button>
        </div>
        <section id="settings-general" data-testid="settings-general">
          <h3>{s.sections.general}</h3>
          <LangSwitch />
          <p><GameSelector games={games} game={game} onSelect={onSelectGame} /></p>
          <label>
            <input type="checkbox" data-testid="toggle-on-top" checked={alwaysOnTop} onChange={(e) => onAlwaysOnTop(e.target.checked)} />{" "}
            {t.app.alwaysOnTop}
          </label>
        </section>
        <section id="settings-display" data-testid="settings-display">
          <h3>{s.sections.display}</h3>
          <label>
            <input type="checkbox" data-testid="toggle-hidden" checked={showHidden} onChange={(e) => onShowHidden(e.target.checked)} />{" "}
            {t.app.showHidden}
          </label>
        </section>
        <section id="settings-calculations" data-testid="settings-calculations">
          <h3>{s.sections.calculations}</h3>
          <AssumptionsSection value={assumptions} onChange={onAssumptions} />
          <label className="field">
            <span>{t.farm.margin.label}</span>
            <select data-testid="settings-margin" value={margin} onChange={(e) => onMargin(e.target.value as MarginId)}>
              {(Object.keys(MARGINS) as MarginId[]).map((m) => <option key={m} value={m}>{t.farm.margin[m]}</option>)}
            </select>
          </label>
        </section>
        <section id="settings-data" data-testid="settings-data">
          <h3>{s.sections.data}</h3>
          <DataSection userDb={userDb} game={game} notify={notify} />
        </section>
        <section id="settings-about" data-testid="settings-about">
          <h3>{s.sections.about}</h3>
          <AboutSection db={db} />
        </section>
      </aside>
    </div>
  );
}
