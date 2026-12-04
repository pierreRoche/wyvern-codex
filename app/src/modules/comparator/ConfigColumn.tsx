// app/src/modules/comparator/ConfigColumn.tsx
import { useEffect, useState } from "react";
import { weaponLabel, type WeaponListEntry } from "../../data/queries/weapon";
import { availableSharpness } from "../../domain/damage";
import type { ComparatorResult, DamageRules, ModifierKind, Move, RangedLoadout, WeaponStats } from "../../domain/damageTypes";
import { modifierOffered, optionApplies } from "../../domain/modifierStack";
import { groupMoves, moveLabel } from "../../domain/moves";
import { pickShot, weaponClassOf } from "../../domain/rangedDamage";
import { weaponElementLabel } from "../../domain/gearTable";
import { changeShot, changeWeapon, rangedOf, toggleModifier, updateRanged, type DamageConfig, type NamedConfig } from "../../domain/comparatorState";
import { useI18n } from "../../i18n";

const KIND_ORDER: ModifierKind[] = ["skill", "item", "food", "felyne", "other"];

export interface ConfigColumnProps {
  config: DamageConfig;
  weapons: WeaponListEntry[];
  weapon: WeaponStats | null | undefined; // undefined = pas d'arme choisie ; null = arme introuvable
  loadout: RangedLoadout | null | undefined; // arme à distance : undefined = en chargement ; null = illisible
  moves: Move[] | null | undefined; // coups du type d'arme (corps à corps) : undefined = en chargement ; null = illisibles
  rules: DamageRules;
  result: ComparatorResult | null;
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
  const { t } = useI18n();
  const tc = t.comparator;
  const tcc = tc.column;
  const c = p.config;
  const current = p.weapons.find((w) => w.id === c.weaponId);
  const [text, setText] = useState(current ? weaponLabel(current, t) : "");
  // La liste des armes arrive après le premier rendu : afficher le nom dès qu'elle est là.
  // On ne resynchronise que si l'arme de la configuration change ou si la liste arrive.
  const listLoaded = p.weapons.length > 0;
  useEffect(() => {
    if (listLoaded) setText(current ? weaponLabel(current, t) : "");
  }, [c.weaponId, listLoaded, current?.nameFr, t]); // eslint-disable-line react-hooks/exhaustive-deps
  const [saveName, setSaveName] = useState<string | null>(null);
  const cls = p.weapon ? weaponClassOf(p.weapon.type) : null;
  const ranged = p.rules.ranged ?? null;
  const melee = p.result && p.result.ok && p.result.kind === "melee" ? p.result : null;
  const plus = melee ? melee.applied.some((m) => (m.effects.sharpness_plus ?? 0) >= 1) : false;
  const colors = p.weapon && !cls ? availableSharpness(p.weapon, plus) : [];
  const shown = melee ? melee.sharpness : null;
  const options = p.weapon && !cls ? p.rules.options.filter((o) => optionApplies(o, p.weapon as WeaponStats)) : [];
  const listId = `weapons-${c.id}`;
  const choice = rangedOf(c);
  const shotName = (id: string) => ranged?.shots.find((s) => s.id === id)?.nameFr ?? id;
  const loadout = cls && ranged && p.loadout ? p.loadout : null;
  const picked = cls && loadout ? pickShot(cls, loadout, choice, shotName, t).shot : null;
  const pickedShot = picked ? (ranged?.shots.find((s) => s.id === picked.shotId) ?? null) : null;

  const moves = p.moves ?? [];
  const moveValue = c.moveId && moves.some((m) => m.id === c.moveId) ? c.moveId : "";

  const multi = (pickedShot?.hits.length ?? 0) > 1; // Fragmentation, Grappe, Tranchante… : saisie des impacts désactivée
  return (
    <section className="config-column" data-testid="config-column">
      <input className="config-name" data-testid="config-name" value={c.name} onChange={(e) => p.onChange({ ...c, name: e.target.value })} />
      <input
        data-testid="config-weapon"
        list={listId}
        placeholder={tcc.weaponPlaceholder}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          const w = p.weapons.find((x) => weaponLabel(x, t) === e.target.value);
          const shots = ranged?.shots ?? [];
          if (w) p.onChange(changeWeapon(c, w.id, weaponClassOf(w.type), p.rules.modifiers, shots));
          else if (e.target.value === "" && c.weaponId) p.onChange(changeWeapon(c, null, null, p.rules.modifiers, shots));
        }}
      />
      <datalist id={listId}>
        {p.weapons.map((w) => <option key={w.id} value={weaponLabel(w, t)} />)}
      </datalist>
      {p.weapon === null ? <p className="warn" data-testid="config-error">{tcc.weaponNotFound}</p> : null}
      {p.weapon ? (
        <p className="meta">
          {t.terms.weaponTypes[p.weapon.type]} · {tcc.attack(p.weapon.displayAttack)}
          {p.result && p.result.ok ? tcc.real(Math.round(p.result.attack)) : ""}
          {p.weapon.affinity ? tcc.affinity(p.weapon.affinity) : ""}
          {p.weapon.elements.length ? ` · ${p.weapon.elements.map((e) => `${weaponElementLabel(e.type, t)} ${e.value}${e.awaken ? tcc.awaken : ""}`).join(", ")}` : ""}
        </p>
      ) : null}
      {cls && !ranged ? (
        <p className="warn" data-testid="config-outdated">{tcc.outdated}</p>
      ) : null}
      {cls && ranged && p.loadout === null ? <p className="warn" data-testid="config-error">{tcc.shotsUnreadable}</p> : null}
      {cls === "bowgun" && loadout ? (
        <div className="filters-row">
          <label>
            {tcc.ammo}{" "}
            <select data-testid="config-shot" value={picked?.shotId ?? ""} onChange={(e) => p.onChange(changeShot(c, e.target.value))}>
              {loadout.shots.map((s) => (
                <option key={s.position} value={s.shotId}>{shotName(s.shotId)} ({s.capacity ?? "?"}){s.starred ? " *" : ""}</option>
              ))}
            </select>
          </label>
          <label>
            {tcc.hits}{" "}
            <input type="number" min={1} max={99} data-testid="config-hits" value={multi ? "" : (choice.hits ?? "")}
              disabled={multi}
              title={multi ? tcc.hitsFixed : undefined}
              placeholder={pickedShot && pickedShot.hits.length ? String(multi ? pickedShot.hits.reduce((t, h) => t + h.count, 0) : pickedShot.hits[0].count) : ""}
              onChange={(e) => {
                const n = Number(e.target.value);
                p.onChange(updateRanged(c, { hits: e.target.value !== "" && Number.isInteger(n) && n >= 1 && n <= 99 ? n : null }));
              }} />
          </label>
        </div>
      ) : null}
      {cls === "bow" && loadout && ranged ? (
        <div className="filters-row">
          <label>
            {tcc.chargeLevel}{" "}
            <select data-testid="config-charge" value={picked ? String(picked.position) : ""} onChange={(e) => p.onChange(updateRanged(c, { charge: Number(e.target.value) }))}>
              {loadout.shots.map((s) => (
                <option key={s.position} value={String(s.position)}>{tcc.level(s.position)} : {shotName(s.shotId)}{s.starred ? " *" : ""}</option>
              ))}
            </select>
          </label>
          <label>
            {tcc.coating}{" "}
            <select data-testid="config-coating" value={choice.coatingId ?? ""} onChange={(e) => p.onChange(updateRanged(c, { coatingId: e.target.value || null }))}>
              <option value="">{tcc.noCoating}</option>
              {loadout.coatingIds.map((id) => <option key={id} value={id}>{ranged.coatings.find((x) => x.id === id)?.nameFr ?? id}</option>)}
            </select>
          </label>
        </div>
      ) : null}
      {cls && ranged && picked?.starred ? <p className="meta" data-testid="config-star-note">* {ranged.constants.starNote[cls]}</p> : null}
      {cls && loadout ? (
        <label className="check">
          <input type="checkbox" data-testid="config-out-of-range" checked={choice.outOfRange}
            onChange={(e) => p.onChange(updateRanged(c, { outOfRange: e.target.checked }))} />
          {" "}{tcc.outOfRange}
        </label>
      ) : null}
      {p.weapon && !cls ? (
        <label>
          {tcc.move}{" "}
          <select data-testid="config-move" value={moveValue} onChange={(e) => p.onChange({ ...c, moveId: e.target.value || null })}>
            <option value="">{tcc.referenceCombo}</option>
            {groupMoves(moves).map((g) => (
              <optgroup key={g.modeFr} label={g.modeFr}>
                {g.moves.map((m) => <option key={m.id} value={m.id}>{moveLabel(m, t)}</option>)}
              </optgroup>
            ))}
          </select>
        </label>
      ) : null}
      {p.weapon && !cls && p.moves === null ? (
        <p className="warn" data-testid="config-error">{tcc.movesUnreadable}</p>
      ) : null}
      {colors.length ? (
        <div className="chips" role="group" aria-label={tcc.sharpness}>
          {colors.map((i) => (
            <button key={i} className={`chip sharp-${i}`} aria-pressed={shown === i} data-testid={`config-sharpness-${i}`}
              onClick={() => p.onChange({ ...c, sharpness: i })}>{tcc.colors[i]}</button>
          ))}
        </div>
      ) : null}
      {options.length ? (
        <select data-testid="config-option" value={c.optionId ?? ""} onChange={(e) => p.onChange({ ...c, optionId: e.target.value || null })}>
          <option value="">{tcc.noMechanic}</option>
          {options.map((o) => <option key={o.id} value={o.id}>{o.nameFr}</option>)}
        </select>
      ) : null}
      {p.weapon?.type === "switch_axe" && !c.optionId && options.some((o) => o.condition.phial !== undefined) ? (
        <p className="meta" data-testid="config-hint">{tcc.switchAxeHint}</p>
      ) : null}
      {KIND_ORDER.map((kind) => {
        // Avec une arme : seulement les talents et objets qui s'appliquent à elle (corps à corps ou tir).
        const mods = p.rules.modifiers.filter((m) => m.kind === kind && (!p.weapon || modifierOffered(m, cls, ranged?.shots ?? [])));
        if (mods.length === 0) return null;
        return (
          <details key={kind}>
            <summary>{tcc.kinds[kind]}</summary>
            <div className="multi-col">
            {mods.map((m) => (
              <label key={m.id} className="check">
                <input type="checkbox" data-testid={`config-modifier-${m.id}`} checked={c.modifierIds.includes(m.id)}
                  onChange={() => p.onChange(toggleModifier(c, m.id, p.rules.modifiers))} />
                {" "}{m.nameFr}{m.estimate ? <span className="badge">{tcc.estimate}</span> : null}
              </label>
            ))}
            </div>
          </details>
        );
      })}
      {p.result && !p.result.ok ? <p className="warn" data-testid="config-error">{p.result.error}</p> : null}
      {p.result && p.result.ok ? p.result.warnings.map((w) => <p key={w} className="warn" data-testid="config-warning">{w}</p>) : null}
      {p.result && p.result.ok && p.result.estimate ? <span className="badge" data-testid="estimate-badge">{tcc.estimate}</span> : null}
      <div className="panel-actions">
        <button data-testid="config-duplicate" disabled={!p.canAdd} onClick={p.onDuplicate}>{tcc.duplicate}</button>
        <button data-testid="config-remove" disabled={!p.canRemove} onClick={p.onRemove}>{tcc.remove}</button>
        <button data-testid="config-save" onClick={() => setSaveName(saveName === null ? c.name : null)}>{tcc.saveAs}</button>
        <select data-testid="config-load" value="" onChange={(e) => {
          const n = p.named.find((x) => x.name === e.target.value);
          if (n) p.onLoad(n);
        }}>
          <option value="">{tcc.load}</option>
          {p.named.map((n) => <option key={n.name} value={n.name}>{n.name}</option>)}
        </select>
      </div>
      {saveName !== null ? (
        <div className="panel-actions">
          <input data-testid="config-save-name" value={saveName} onChange={(e) => setSaveName(e.target.value)} />
          <button data-testid="config-save-confirm" disabled={!saveName.trim()} onClick={() => {
            p.onSave(saveName);
            setSaveName(null);
          }}>{tcc.ok}</button>
        </div>
      ) : null}
    </section>
  );
}
