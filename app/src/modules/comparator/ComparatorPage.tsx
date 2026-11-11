// app/src/modules/comparator/ComparatorPage.tsx
import { useEffect, useMemo, useState } from "react";
import { error } from "@tauri-apps/plugin-log";
import { listEntities } from "../../data/entities";
import type { GameDb } from "../../data/gameDb";
import { loadDamageRules } from "../../data/queries/damageRules";
import { loadMonsterPage, type MonsterPageData } from "../../data/queries/monster";
import { listMeleeWeapons, loadWeapon, partHitzones, type WeaponListEntry } from "../../data/queries/weapon";
import {
  addConfig, duplicateConfig, fromNamed, MAX_CONFIGS, removeConfig, saveNamed, updateConfig,
  type ComparatorState, type NamedConfig,
} from "../../domain/comparatorState";
import { computeDamage } from "../../domain/damage";
import type { DamageRules, WeaponStats } from "../../domain/damageTypes";
import { ConfigColumn } from "./ConfigColumn";
import { ResultsTable } from "./ResultsTable";

export interface ComparatorPageProps {
  db: GameDb;
  showHidden: boolean;
  state: ComparatorState;
  onState: (s: ComparatorState) => void;
  named: NamedConfig[];
  onNamed: (n: NamedConfig[]) => void;
}

export function ComparatorPage(p: ComparatorPageProps) {
  const [rules, setRules] = useState<DamageRules | null | undefined>(undefined);
  const [monsters, setMonsters] = useState<{ id: string; nameFr: string }[]>([]);
  const [weapons, setWeapons] = useState<WeaponListEntry[]>([]);
  const [monster, setMonster] = useState<MonsterPageData | null>(null);
  const [weaponStats, setWeaponStats] = useState<Record<string, WeaponStats | null>>({});
  const [monsterText, setMonsterText] = useState("");
  const [loadFailed, setLoadFailed] = useState(false);
  const [monsterFailed, setMonsterFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    Promise.all([loadDamageRules(p.db), listEntities(p.db, "monster", p.showHidden), listMeleeWeapons(p.db, p.showHidden)])
      .then(([r, m, w]) => {
        if (cancelled) return;
        setRules(r);
        setMonsters(m);
        setWeapons(w);
      })
      .catch((e) => {
        void error(`Comparateur : chargement impossible : ${String(e)}`).catch(() => {});
        if (!cancelled) setLoadFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [p.db, p.showHidden]);

  useEffect(() => {
    const name = monsters.find((m) => m.id === p.state.monsterId)?.nameFr ?? "";
    setMonsterText(name);
  }, [monsters, p.state.monsterId]);

  useEffect(() => {
    let cancelled = false;
    setMonster(null);
    setMonsterFailed(false);
    if (!p.state.monsterId) return;
    loadMonsterPage(p.db, p.state.monsterId)
      .then((m) => {
        if (!cancelled) setMonster(m);
      })
      .catch((e) => {
        void error(`Comparateur : monstre illisible : ${String(e)}`).catch(() => {});
        if (!cancelled) setMonsterFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [p.db, p.state.monsterId]);

  const weaponIds = p.state.configs.map((c) => c.weaponId).filter((id): id is string => !!id);
  useEffect(() => {
    let cancelled = false;
    const missing = weaponIds.filter((id) => !(id in weaponStats));
    if (missing.length === 0) return;
    for (const id of missing) {
      loadWeapon(p.db, id)
        .then((w) => [id, w] as const)
        .catch((e) => {
          void error(`Comparateur : arme illisible : ${String(e)}`).catch(() => {});
          return [id, null] as const;
        })
        .then(([wid, w]) => {
          if (!cancelled) setWeaponStats((prev) => ({ ...prev, [wid]: w }));
        });
    }
    return () => {
      cancelled = true;
    };
  }, [p.db, weaponIds.join("|")]); // eslint-disable-line react-hooks/exhaustive-deps

  const states = useMemo(() => {
    const out: { state: string; stateFr: string }[] = [];
    for (const h of monster?.hitzones ?? []) if (!out.some((s) => s.state === h.state)) out.push({ state: h.state, stateFr: h.stateFr });
    return out;
  }, [monster]);
  const state = states.some((s) => s.state === p.state.state) ? p.state.state : (states[0]?.state ?? "normal");
  const parts = useMemo(() => (monster ? partHitzones(monster.hitzones, state) : []), [monster, state]);

  const results = p.state.configs.map((c) => {
    if (!rules || !c.weaponId || parts.length === 0) return null;
    const w = weaponStats[c.weaponId];
    if (!w) return null;
    return computeDamage(w, { sharpness: c.sharpness, optionId: c.optionId, modifierIds: c.modifierIds }, parts, rules);
  });

  if (loadFailed) return <p className="empty" data-testid="comparator-error">Chargement du comparateur impossible.</p>;
  if (rules === undefined) return <p>Chargement…</p>;
  if (rules === null) return <p className="empty">Règles de dégâts absentes de la base de jeu : reconstruire la base avec le pipeline.</p>;

  return (
    <article className="comparator-page" data-testid="comparator-page">
      <h2>Comparateur de dégâts</h2>
      <div className="filters-row">
        <label>
          Monstre{" "}
          <input data-testid="comparator-monster" list="comparator-monsters" value={monsterText}
            onChange={(e) => {
              setMonsterText(e.target.value);
              const m = monsters.find((x) => x.nameFr === e.target.value);
              if (m) p.onState({ ...p.state, monsterId: m.id, state: "normal" });
            }} />
          <datalist id="comparator-monsters">
            {monsters.map((m) => <option key={m.id} value={m.nameFr} />)}
          </datalist>
        </label>
        {states.length > 1 ? (
          <label>
            État{" "}
            <select data-testid="comparator-state" value={state} onChange={(e) => p.onState({ ...p.state, state: e.target.value })}>
              {states.map((s) => <option key={s.state} value={s.state}>{s.stateFr}</option>)}
            </select>
          </label>
        ) : null}
        <button data-testid="config-add" disabled={p.state.configs.length >= MAX_CONFIGS} onClick={() => p.onState(addConfig(p.state))}>
          Ajouter une configuration
        </button>
      </div>
      {monsterFailed ? <p className="warn" data-testid="comparator-error">Monstre illisible.</p> : null}
      {monster && parts.length === 0 ? <p className="empty">Hitzones inconnues pour ce monstre.</p> : null}
      <div className="config-columns">
        {p.state.configs.map((c, i) => (
          <ConfigColumn
            key={c.id}
            config={c}
            weapons={weapons}
            weapon={c.weaponId ? (c.weaponId in weaponStats ? weaponStats[c.weaponId] : undefined) : undefined}
            rules={rules}
            result={results[i]}
            named={p.named}
            canAdd={p.state.configs.length < MAX_CONFIGS}
            canRemove={p.state.configs.length > 1}
            onChange={(next) => p.onState(updateConfig(p.state, c.id, next))}
            onDuplicate={() => p.onState(duplicateConfig(p.state, c.id))}
            onRemove={() => p.onState(removeConfig(p.state, c.id))}
            onSave={(name) => p.onNamed(saveNamed(p.named, name, c))}
            onLoad={(n) => p.onState(updateConfig(p.state, c.id, { ...fromNamed(n, c.id) }))}
          />
        ))}
      </div>
      <ResultsTable configs={p.state.configs} results={results} />
      <p className="meta">
        Dégâts par coup moyen du combo de référence de chaque arme, hors défense de la quête, sans usure du tranchant.
      </p>
    </article>
  );
}
