import { useEffect, useState } from "react";
import { useI18n } from "../../i18n";
import {
  checkField, DEFAULT_ASSUMPTIONS, FIELDS, MEALS, type Assumptions, type Meal, type NumericKey,
} from "../../domain/assumptions";

const KEYS = Object.keys(FIELDS) as NumericKey[];

function toRaw(a: Assumptions): Record<NumericKey, string> {
  return Object.fromEntries(KEYS.map((k) => [k, String(a[k])])) as Record<NumericKey, string>;
}

export function AssumptionsPanel({ value, onChange, onClose }: {
  value: Assumptions;
  onChange: (a: Assumptions) => void;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const a = t.common.assumptions;
  const [raw, setRaw] = useState(() => toRaw(value));
  const [invalid, setInvalid] = useState<Set<NumericKey>>(new Set());

  // Une valeur changée ailleurs (défauts, autre jeu) remplace la saisie en cours.
  useEffect(() => {
    setRaw(toRaw(value));
    setInvalid(new Set());
  }, [value]);

  function edit(key: NumericKey, text: string) {
    setRaw((r) => ({ ...r, [key]: text }));
    const n = checkField(key, text);
    setInvalid((s) => {
      const next = new Set(s);
      if (n === null) next.add(key);
      else next.delete(key);
      return next;
    });
    if (n !== null && n !== value[key]) onChange({ ...value, [key]: n });
  }

  return (
    <div className="panel-backdrop" onClick={onClose}>
      <aside className="side-panel" data-testid="assumptions-panel" onClick={(e) => e.stopPropagation()}>
        <h2>{a.title}</h2>
        <p className="subtitle">{a.intro}</p>
        {KEYS.map((k) => (
          <label key={k} className={invalid.has(k) ? "field invalid" : "field"}>
            <span>
              {a.fields[k].label}
              {FIELDS[k].estimate ? <span className="badge">{a.estimate}</span> : null}
            </span>
            <input
              type="number"
              min={FIELDS[k].min}
              max={FIELDS[k].max}
              step={1}
              data-testid={`assumption-${k}`}
              aria-invalid={invalid.has(k)}
              value={raw[k]}
              onChange={(e) => edit(k, e.target.value)}
            />
            <small>{a.fields[k].help} {a.range(FIELDS[k].min, FIELDS[k].max)}</small>
          </label>
        ))}
        <label className="field">
          <span>{a.meal}</span>
          <select data-testid="assumption-meal" value={value.meal} onChange={(e) => onChange({ ...value, meal: e.target.value as Meal })}>
            {MEALS.map((m) => <option key={m} value={m}>{a.meals[m]}</option>)}
          </select>
        </label>
        <div className="panel-actions">
          <button data-testid="assumptions-reset" onClick={() => onChange({ ...DEFAULT_ASSUMPTIONS })}>{a.reset}</button>
          <button data-testid="assumptions-close" onClick={onClose}>{t.common.close}</button>
        </div>
      </aside>
    </div>
  );
}
