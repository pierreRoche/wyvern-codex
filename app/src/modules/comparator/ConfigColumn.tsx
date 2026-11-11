// app/src/modules/comparator/ConfigColumn.tsx
import { useEffect, useState } from "react";
import type { WeaponListEntry } from "../../data/queries/weapon";
import { WEAPON_TYPE_LABELS } from "../../data/queries/weapon";
import { availableSharpness } from "../../domain/damage";
import type { DamageResult, DamageRules, ModifierKind, WeaponStats } from "../../domain/damageTypes";
import { optionApplies } from "../../domain/modifierStack";
import { toggleModifier, type DamageConfig, type NamedConfig } from "../../domain/comparatorState";

const COLORS = ["Rouge", "Orange", "Jaune", "Vert", "Bleu", "Blanc", "Violet"];
const KIND_LABELS: Record<ModifierKind, string> = { skill: "Talents", item: "Objets", food: "Repas", felyne: "Talents Félyne", other: "Autres" };
const KIND_ORDER: ModifierKind[] = ["skill", "item", "food", "felyne", "other"];

export interface ConfigColumnProps {
  config: DamageConfig;
  weapons: WeaponListEntry[];
  weapon: WeaponStats | null | undefined; // undefined = pas d'arme choisie ; null = arme introuvable
  rules: DamageRules;
  result: DamageResult | null;
  named: NamedConfig[];
  canAdd: boolean;
  canRemove: boolean;
  onChange: (c: DamageConfig) => void;
  onDuplicate: () => void;
  onRemove: () => void;
  onSave: (name: string) => void;
  onLoad: (n: NamedConfig) => void;
}

export function ConfigColumn(p: ConfigColumnProps) {
  const c = p.config;
  const current = p.weapons.find((w) => w.id === c.weaponId);
  const [text, setText] = useState(current?.label ?? "");
  // La liste des armes arrive après le premier rendu : afficher le nom dès qu'elle est là.
  // On ne resynchronise que si l'arme de la configuration change ou si la liste arrive.
  const listLoaded = p.weapons.length > 0;
  useEffect(() => {
    if (listLoaded) setText(current?.label ?? "");
  }, [c.weaponId, listLoaded, current?.label]); // eslint-disable-line react-hooks/exhaustive-deps
  const [saveName, setSaveName] = useState<string | null>(null);
  const plus = p.result && p.result.ok ? p.result.applied.some((m) => (m.effects.sharpness_plus ?? 0) >= 1) : false;
  const colors = p.weapon ? availableSharpness(p.weapon, plus) : [];
  const shown = p.result && p.result.ok ? p.result.sharpness : null;
  const options = p.weapon ? p.rules.options.filter((o) => optionApplies(o, p.weapon as WeaponStats)) : [];
  const listId = `weapons-${c.id}`;

  return (
    <section className="config-column" data-testid="config-column">
      <input className="config-name" data-testid="config-name" value={c.name} onChange={(e) => p.onChange({ ...c, name: e.target.value })} />
      <input
        data-testid="config-weapon"
        list={listId}
        placeholder="Arme…"
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          const w = p.weapons.find((x) => x.label === e.target.value);
          if (w) p.onChange({ ...c, weaponId: w.id, sharpness: null, optionId: null });
          else if (e.target.value === "" && c.weaponId) p.onChange({ ...c, weaponId: null, sharpness: null, optionId: null });
        }}
      />
      <datalist id={listId}>
        {p.weapons.map((w) => <option key={w.id} value={w.label} />)}
      </datalist>
      {p.weapon === null ? <p className="warn" data-testid="config-error">Arme introuvable.</p> : null}
      {p.weapon ? (
        <p className="meta">
          {WEAPON_TYPE_LABELS[p.weapon.type]} · attaque {p.weapon.displayAttack}
          {p.result && p.result.ok ? ` (réelle ${Math.round(p.result.attack)})` : ""}
          {p.weapon.affinity ? ` · affinité ${p.weapon.affinity} %` : ""}
          {p.weapon.elements.length ? ` · ${p.weapon.elements.map((e) => `${e.type} ${e.value}${e.awaken ? " (éveil)" : ""}`).join(", ")}` : ""}
        </p>
      ) : null}
      {colors.length ? (
        <div className="chips" role="group" aria-label="Tranchant">
          {colors.map((i) => (
            <button key={i} className={`chip sharp-${i}`} aria-pressed={shown === i} data-testid={`config-sharpness-${i}`}
              onClick={() => p.onChange({ ...c, sharpness: i })}>{COLORS[i]}</button>
          ))}
        </div>
      ) : null}
      {options.length ? (
        <select data-testid="config-option" value={c.optionId ?? ""} onChange={(e) => p.onChange({ ...c, optionId: e.target.value || null })}>
          <option value="">Sans mécanique</option>
          {options.map((o) => <option key={o.id} value={o.id}>{o.nameFr}</option>)}
        </select>
      ) : null}
      {p.weapon?.type === "switch_axe" && !c.optionId && options.some((o) => o.condition.phial !== undefined) ? (
        <p className="meta" data-testid="config-hint">Morpho-hache : la fiole s'applique en mode épée — choisir l'option de fiole.</p>
      ) : null}
      {KIND_ORDER.map((kind) => {
        const mods = p.rules.modifiers.filter((m) => m.kind === kind);
        if (mods.length === 0) return null;
        return (
          <details key={kind} open={kind === "skill"}>
            <summary>{KIND_LABELS[kind]}</summary>
            {mods.map((m) => (
              <label key={m.id} className="check">
                <input type="checkbox" data-testid={`config-modifier-${m.id}`} checked={c.modifierIds.includes(m.id)}
                  onChange={() => p.onChange(toggleModifier(c, m.id, p.rules.modifiers))} />
                {" "}{m.nameFr}{m.estimate ? <span className="badge">estimation</span> : null}
              </label>
            ))}
          </details>
        );
      })}
      {p.result && !p.result.ok ? <p className="warn" data-testid="config-error">{p.result.error}</p> : null}
      {p.result && p.result.ok ? p.result.warnings.map((w) => <p key={w} className="warn" data-testid="config-warning">{w}</p>) : null}
      {p.result && p.result.ok && p.result.estimate ? <span className="badge" data-testid="estimate-badge">estimation</span> : null}
      <div className="panel-actions">
        <button data-testid="config-duplicate" disabled={!p.canAdd} onClick={p.onDuplicate}>Dupliquer</button>
        <button data-testid="config-remove" disabled={!p.canRemove} onClick={p.onRemove}>Supprimer</button>
        <button data-testid="config-save" onClick={() => setSaveName(saveName === null ? c.name : null)}>Enregistrer sous…</button>
        <select data-testid="config-load" value="" onChange={(e) => {
          const n = p.named.find((x) => x.name === e.target.value);
          if (n) p.onLoad(n);
        }}>
          <option value="">Charger…</option>
          {p.named.map((n) => <option key={n.name} value={n.name}>{n.name}</option>)}
        </select>
      </div>
      {saveName !== null ? (
        <div className="panel-actions">
          <input data-testid="config-save-name" value={saveName} onChange={(e) => setSaveName(e.target.value)} />
          <button data-testid="config-save-confirm" disabled={!saveName.trim()} onClick={() => {
            p.onSave(saveName);
            setSaveName(null);
          }}>OK</button>
        </div>
      ) : null}
    </section>
  );
}
