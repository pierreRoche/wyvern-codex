import { filterStarsLabel, HUB_ORDER, RANK_ORDER } from "../../domain/gameTerms";
import {
  DEFAULT_FILTERS, SOURCE_GROUPS, SOURCE_LABELS, STARS_MAX, STARS_MIN, type MaterialFilters,
} from "../../domain/materialFilters";
import { useI18n } from "../../i18n";

function toggle<T>(list: T[], v: T): T[] {
  return list.includes(v) ? list.filter((x) => x !== v) : [...list, v];
}

function Chip({ id, on, label, onClick }: { id: string; on: boolean; label: string; onClick: () => void }) {
  return (
    <button className="chip" data-testid={`filter-${id}`} aria-pressed={on} onClick={onClick}>
      {label}
    </button>
  );
}

const STARS = Array.from({ length: STARS_MAX - STARS_MIN + 1 }, (_, i) => STARS_MIN + i);

export function FilterBar({ filters: f, onChange, onAssumptions }: {
  filters: MaterialFilters;
  onChange: (f: MaterialFilters) => void;
  onAssumptions: () => void;
}) {
  const { t } = useI18n();
  return (
    <div className="filters" data-testid="filters">
      <div className="chips">
        {HUB_ORDER.map((h) => (
          <Chip key={h} id={`hub-${h}`} on={f.hubs.includes(h)} label={t.terms.hubs[h]} onClick={() => onChange({ ...f, hubs: toggle(f.hubs, h) })} />
        ))}
        {RANK_ORDER.map((r) => (
          <Chip key={r} id={`rank-${r}`} on={f.ranks.includes(r)} label={t.terms.ranks[r]} onClick={() => onChange({ ...f, ranks: toggle(f.ranks, r) })} />
        ))}
        {SOURCE_GROUPS.map((s) => (
          <Chip key={s} id={`source-${s}`} on={f.sources.includes(s)} label={SOURCE_LABELS[s]} onClick={() => onChange({ ...f, sources: toggle(f.sources, s) })} />
        ))}
        <Chip id="single-monster" on={f.singleMonster} label="1 seul monstre" onClick={() => onChange({ ...f, singleMonster: !f.singleMonster })} />
        <Chip id="available-only" on={f.availableOnly} label="Seulement les quêtes disponibles" onClick={() => onChange({ ...f, availableOnly: !f.availableOnly })} />
        <Chip id="hide-random" on={f.hideRandom} label="Masquer les quêtes à apparition aléatoire" onClick={() => onChange({ ...f, hideRandom: !f.hideRandom })} />
        <Chip id="not-in-fr" on={f.showNotInFr} label="Contenu JP / absent de la version FR" onClick={() => onChange({ ...f, showNotInFr: !f.showNotInFr })} />
      </div>
      <div className="filters-row">
        <label>
          Niveau (Guilde){" "}
          <select data-testid="stars-min" value={f.starsMin} onChange={(e) => {
            const v = Number(e.target.value);
            onChange({ ...f, starsMin: v, starsMax: Math.max(v, f.starsMax) });
          }}>
            {STARS.map((s) => <option key={s} value={s}>{filterStarsLabel(s)}</option>)}
          </select>{" "}
          à{" "}
          <select data-testid="stars-max" value={f.starsMax} onChange={(e) => {
            const v = Number(e.target.value);
            onChange({ ...f, starsMax: v, starsMin: Math.min(v, f.starsMin) });
          }}>
            {STARS.map((s) => <option key={s} value={s}>{filterStarsLabel(s)}</option>)}
          </select>
        </label>
        <button className="link" data-testid="filters-reset" onClick={() => onChange(DEFAULT_FILTERS)}>Réinitialiser</button>
        <button className="link" data-testid="open-assumptions" onClick={onAssumptions}>Hypothèses de calcul</button>
      </div>
    </div>
  );
}
