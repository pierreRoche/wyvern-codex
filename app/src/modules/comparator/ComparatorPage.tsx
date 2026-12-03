// app/src/modules/comparator/ComparatorPage.tsx
import { useEffect, useMemo, useState } from "react";
import { error } from "@tauri-apps/plugin-log";
import { listEntities } from "../../data/entities";
import type { GameDb } from "../../data/gameDb";
import { loadDamageRules } from "../../data/queries/damageRules";
import { loadMonsterPage, type MonsterPageData } from "../../data/queries/monster";
import { loadMoves } from "../../data/queries/moves";
import { loadQuestDefenses } from "../../data/queries/questDefense";
import { loadRangedLoadout } from "../../data/queries/rangedRules";
import { listComparatorWeapons, loadWeapon, partHitzones, type WeaponListEntry } from "../../data/queries/weapon";
import {
  addConfig, changeMonster, changeQuest, duplicateConfig, fromNamed, MAX_CONFIGS, rangedOf, removeConfig, saveNamed, updateConfig,
  type ComparatorState, type NamedConfig,
} from "../../domain/comparatorState";
import { computeDamage } from "../../domain/damage";
import type { ComparatorResult, DamageRules, Move, QuestDefense, RangedLoadout, WeaponStats } from "../../domain/damageTypes";
import { defenseInputText, defenseStatus, effectiveDefense, parseDefense, questLabel } from "../../domain/questDefense";
import { computeRangedDamage, weaponClassOf } from "../../domain/rangedDamage";
import { ConfigColumn } from "./ConfigColumn";
import { ResultsTable } from "./ResultsTable";
import { useI18n } from "../../i18n";

export interface ComparatorPageProps {
  db: GameDb;
  showHidden: boolean;
  state: ComparatorState;
  onState: (s: ComparatorState) => void;
  named: NamedConfig[];
  onNamed: (n: NamedConfig[]) => void;
}

export function ComparatorPage(p: ComparatorPageProps) {
  const { t } = useI18n();
  const [rules, setRules] = useState<DamageRules | null | undefined>(undefined);
  const [monsters, setMonsters] = useState<{ id: string; nameFr: string }[]>([]);
  const [weapons, setWeapons] = useState<WeaponListEntry[]>([]);
  const [monster, setMonster] = useState<MonsterPageData | null>(null);
  const [weaponStats, setWeaponStats] = useState<Record<string, WeaponStats | null>>({});
  const [loadouts, setLoadouts] = useState<Record<string, RangedLoadout | null>>({});
  const [moves, setMoves] = useState<Record<string, Move[] | null>>({}); // par type d'arme de corps à corps
  const [quests, setQuests] = useState<QuestDefense[] | null>(null); // quêtes du monstre (null = en chargement)
  const [defenseText, setDefenseText] = useState("");
  const [monsterText, setMonsterText] = useState("");
  const [loadFailed, setLoadFailed] = useState(false);
  const [monsterFailed, setMonsterFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    Promise.all([loadDamageRules(p.db), listEntities(p.db, "monster", p.showHidden), listComparatorWeapons(p.db, p.showHidden)])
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

  // Munitions et enrobages des armes à distance (base de schéma 8 seulement).
  const rangedIds = weaponIds.filter((id) => {
    const w = weaponStats[id];
    return !!w && weaponClassOf(w.type) !== null;
  });
  useEffect(() => {
    let cancelled = false;
    if (!rules?.ranged) return;
    const missing = rangedIds.filter((id) => !(id in loadouts));
    for (const id of missing) {
      loadRangedLoadout(p.db, id)
        .then((l) => [id, l] as const)
        .catch((e) => {
          void error(`Comparateur : munitions illisibles : ${String(e)}`).catch(() => {});
          return [id, null] as const;
        })
        .then(([wid, l]) => {
          if (!cancelled) setLoadouts((prev) => ({ ...prev, [wid]: l }));
        });
    }
    return () => {
      cancelled = true;
    };
  }, [p.db, rules, rangedIds.join("|")]); // eslint-disable-line react-hooks/exhaustive-deps

  // Coups des types d'armes de corps à corps choisis (liste vide sur une base de schéma 8 ou plus ancienne).
  const meleeTypes = [...new Set(weaponIds.map((id) => weaponStats[id])
    .filter((w): w is WeaponStats => !!w && weaponClassOf(w.type) === null).map((w) => w.type))];
  useEffect(() => {
    let cancelled = false;
    for (const t of meleeTypes.filter((x) => !(x in moves))) {
      loadMoves(p.db, t)
        .then((l) => [t, l] as const)
        .catch((e) => {
          void error(`Comparateur : coups illisibles : ${String(e)}`).catch(() => {});
          return [t, null] as const;
        })
        .then(([wt, l]) => {
          if (!cancelled) setMoves((prev) => ({ ...prev, [wt]: l }));
        });
    }
    return () => {
      cancelled = true;
    };
  }, [p.db, meleeTypes.join("|")]); // eslint-disable-line react-hooks/exhaustive-deps

  // Quêtes du monstre et leur défense (sans donnée sur une base de schéma 8 ou plus ancienne).
  useEffect(() => {
    let cancelled = false;
    setQuests(null);
    if (!p.state.monsterId) return;
    loadQuestDefenses(p.db, p.state.monsterId, p.showHidden)
      .then((q) => {
        if (!cancelled) setQuests(q);
      })
      .catch((e) => {
        void error(`Comparateur : quêtes illisibles : ${String(e)}`).catch(() => {});
        if (!cancelled) setQuests([]);
      });
    return () => {
      cancelled = true;
    };
  }, [p.db, p.state.monsterId, p.showHidden]);
  const questId = p.state.questId ?? null;
  const defense = effectiveDefense(questId, p.state.manualDefense ?? null, quests ?? []);
  // Le champ suit la quête choisie ; une saisie invalide reste affichée (en rouge) sans changer la valeur appliquée.
  useEffect(() => {
    setDefenseText(defenseInputText(defense));
  }, [p.state.monsterId, questId, quests]); // eslint-disable-line react-hooks/exhaustive-deps
  const defenseInvalid = parseDefense(defenseText) === null && !(defenseText.trim() === "" && defense.origin === "unknown");

  const states = useMemo(() => {
    const out: { state: string; stateFr: string }[] = [];
    for (const h of monster?.hitzones ?? []) if (!out.some((s) => s.state === h.state)) out.push({ state: h.state, stateFr: h.stateFr });
    return out;
  }, [monster]);
  const state = states.some((s) => s.state === p.state.state) ? p.state.state : (states[0]?.state ?? "normal");
  const parts = useMemo(() => (monster ? partHitzones(monster.hitzones, state) : []), [monster, state]);

  const results: (ComparatorResult | null)[] = p.state.configs.map((c) => {
    if (!rules || !c.weaponId || parts.length === 0) return null;
    const w = weaponStats[c.weaponId];
    if (!w) return null;
    if (weaponClassOf(w.type) !== null) {
      const loadout = loadouts[c.weaponId];
      if (!rules.ranged || !loadout) return null;
      return computeRangedDamage(w, loadout, { ...rangedOf(c), modifierIds: c.modifierIds }, parts, rules, rules.ranged, defense.factor);
    }
    const typeMoves = moves[w.type];
    if (c.moveId && typeMoves === undefined) return null; // coups en chargement
    return computeDamage(w, { sharpness: c.sharpness, optionId: c.optionId, modifierIds: c.modifierIds, moveId: c.moveId ?? null },
      parts, rules, typeMoves ?? [], defense.factor);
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
              if (m) p.onState(changeMonster(p.state, m.id));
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
        <label>
          Quête{" "}
          <select data-testid="comparator-quest" value={defense.quest ? defense.quest.questId : ""} disabled={!p.state.monsterId}
            onChange={(e) => p.onState(changeQuest(p.state, e.target.value || null))}>
            <option value="">Aucune quête</option>
            {(quests ?? []).map((q) => <option key={q.questId} value={q.questId}>{questLabel(q, t)}</option>)}
          </select>
        </label>
        <label>
          Défense ×{" "}
          <input data-testid="comparator-defense" inputMode="decimal" size={5} value={defenseText} aria-invalid={defenseInvalid}
            title="Multiplicateur de défense du monstre dans la quête, de 0,1 à 2"
            onChange={(e) => {
              setDefenseText(e.target.value);
              const v = parseDefense(e.target.value);
              if (v !== null) p.onState({ ...p.state, manualDefense: v });
            }} />
        </label>
        {defenseStatus(defense, t) ? <span className="meta" data-testid="comparator-defense-status">{defenseStatus(defense, t)}</span> : null}
        {defense.origin === "manual" ? (
          <button data-testid="comparator-defense-reset" onClick={() => {
            p.onState({ ...p.state, manualDefense: null });
            setDefenseText(defenseInputText(effectiveDefense(questId, null, quests ?? [])));
          }}>{defense.quest?.defense != null ? "Valeur de la quête" : "Effacer la valeur"}</button>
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
            loadout={c.weaponId && c.weaponId in loadouts ? loadouts[c.weaponId] : undefined}
            moves={c.weaponId && weaponStats[c.weaponId] ? moves[weaponStats[c.weaponId]!.type] : undefined}
            rules={rules}
            result={results[i]}
            named={p.named}
            canAdd={p.state.configs.length < MAX_CONFIGS}
            canRemove={p.state.configs.length > 1}
            onChange={(next) => p.onState(updateConfig(p.state, c.id, next))}
            onDuplicate={() => p.onState(duplicateConfig(p.state, c.id))}
            onRemove={() => p.onState(removeConfig(p.state, c.id))}
            onSave={(name) => p.onNamed(saveNamed(p.named, name, c))}
            onLoad={(n) => p.onState(updateConfig(p.state, c.id, { ranged: undefined, moveId: undefined, ...fromNamed(n, c.id) }))}
          />
        ))}
      </div>
      <ResultsTable configs={p.state.configs} results={results} defense={defense} />
      <p className="meta">
        Corps à corps : dégâts par coup moyen de la combinaison de référence, ou du coup choisi en entier (tous ses impacts),
        sans usure du tranchant. Arcs et fusarbalètes : dégâts d'un tir complet, distance critique atteinte sauf case cochée.
        Défense de quête : celle de la quête choisie ou la valeur saisie, sinon aucune.
      </p>
    </article>
  );
}
