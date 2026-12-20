import { useMemo } from "react";
import { ARMOR_RANKS, DEFAULT_ARMOR_FILTERS, filterCollection, type ArmorFilters } from "../../domain/collectionFilters";
import { formatPct } from "../../domain/format";
import { useI18n } from "../../i18n";
import { armorStats, type ArmorProfile } from "../../domain/collectionStats";
import type { ArmorPiece, ArmorSet, ProgressMap, ProgressState } from "../../domain/forgeTypes";
import { ARMOR_PARTS, type ArmorSkill } from "../../domain/gearTable";
import { RarityRange, SkillFilter, toggle } from "../gear/GearTable";

function Piece({ piece: p, state, onProgress, onTry }: {
  piece: ArmorPiece; state: ProgressState | null; onProgress: (id: string, s: ProgressState | null) => void; onTry: (p: ArmorPiece) => void;
}) {
  const { gear } = useI18n().t;
  return (
    <span className={`armor-piece ${state ?? ""}`} data-testid="armor-piece" data-id={p.id}>
      {p.nameFr}
      <button data-testid={`armor-forged-${p.id}`} aria-pressed={state === "forged"} title={gear.crafted} onClick={() => onProgress(p.id, state === "forged" ? null : "forged")}>✓</button>
      <button data-testid={`armor-goal-${p.id}`} aria-pressed={state === "goal"} title={gear.goal} onClick={() => onProgress(p.id, state === "goal" ? null : "goal")}>★</button>
      <button data-testid={`armor-try-${p.id}`} title={gear.collection.tryInBuild} onClick={() => onTry(p)}>⚒</button>
    </span>
  );
}

export function ArmorTab({ sets, orphans, progress, onProgress, profile, onProfile, showHidden, filters: f, onFilters, skills, skillTrees, onTryInBuild }: {
  sets: ArmorSet[]; orphans: ArmorPiece[]; progress: ProgressMap; onProgress: (id: string, s: ProgressState | null) => void;
  profile: ArmorProfile; onProfile: (p: ArmorProfile) => void; showHidden: boolean;
  filters: ArmorFilters; onFilters: (f: ArmorFilters) => void; skills: ReadonlyMap<string, ArmorSkill[]>; skillTrees: { id: string; name: string }[]; onTryInBuild: (piece: ArmorPiece) => void;
}) {
  const { t, lang } = useI18n();
  const { gear } = t;
  // Les pourcentages portent sur toute la collection du profil, pas sur les pièces filtrées.
  const stats = useMemo(() => armorStats(sets, orphans, progress, profile, showHidden), [sets, orphans, progress, profile, showHidden]);
  const shown = useMemo(() => filterCollection(sets, orphans, f, { profile, showHidden, progress, skills }), [sets, orphans, f, profile, showHidden, progress, skills]);
  const set = (o: Partial<ArmorFilters>) => onFilters({ ...f, ...o });
  const groups: { id: string; label: string; sets: ArmorSet[] }[] = ARMOR_RANKS.map((r) => ({ id: r, label: t.terms.rankNames[r], sets: shown.sets.filter((s) => s.rank === r) }));
  if (shown.orphans.length) groups.push({ id: "none", label: gear.collection.noSet, sets: [{ id: "none", nameFr: gear.collection.noSet, rank: "LR", hunterType: "", rarity: null, pieces: shown.orphans }] });

  return (
    <div className="armor-tab">
      <div className="filters-row">
        <label>{gear.collection.iPlay}{" "}
          <select data-testid="armor-hunter" value={profile.hunter} onChange={(e) => onProfile({ ...profile, hunter: e.target.value as ArmorProfile["hunter"] })}>
            <option value="Both">{gear.collection.bothHunters}</option><option value="Blade">{t.terms.hunterTypes.Blade}</option><option value="Gunner">{t.terms.hunterTypes.Gunner}</option>
          </select>
        </label>
        <label>{gear.collection.character}{" "}
          <select data-testid="armor-gender" value={profile.gender} onChange={(e) => onProfile({ ...profile, gender: e.target.value as ArmorProfile["gender"] })}>
            <option value="Male">{t.terms.genders.Male}</option><option value="Female">{t.terms.genders.Female}</option>
          </select>
        </label>
        <span data-testid="armor-total">{gear.collection.armorTotal(stats.all.done, stats.all.total, formatPct(stats.all.pct, lang))}</span>
      </div>
      <div className="filters">
        <div className="filters-row">
          <input data-testid="armor-search" type="search" placeholder={gear.collection.searchArmor} value={f.text} onChange={(e) => set({ text: e.target.value })} />
          <RarityRange min={f.rarityMin} max={f.rarityMax} onChange={(rarityMin, rarityMax) => set({ rarityMin, rarityMax })} />
          <SkillFilter trees={skillTrees} value={f.skillTree} onChange={(skillTree) => set({ skillTree })} />
          <label>
            {gear.state}{" "}
            <select data-testid="armor-mine" value={f.mine} onChange={(e) => set({ mine: e.target.value as ArmorFilters["mine"] })}>
              <option value="all">{gear.allFem}</option>
              <option value="forged">{gear.craftedPlural}</option>
              <option value="goal">{gear.goalsPlural}</option>
              <option value="todo">{gear.collection.notCrafted}</option>
            </select>
          </label>
          <span data-testid="armor-count">{gear.header.results(shown.count)}</span>
          <button className="chip" data-testid="armor-reset" onClick={() => onFilters(DEFAULT_ARMOR_FILTERS)}>{gear.header.reset}</button>
        </div>
        <div className="chips">
          {ARMOR_RANKS.map((r) => (
            <button key={r} className="chip" data-testid={`armor-filter-rank-${r}`} aria-pressed={f.ranks.includes(r)} onClick={() => set({ ranks: toggle(f.ranks, r) })}>{t.terms.rankNames[r]}</button>
          ))}
          <span aria-hidden="true">·</span>
          {ARMOR_PARTS.map((p) => (
            <button key={p} className="chip" data-testid={`armor-filter-part-${p}`} aria-pressed={f.parts.includes(p)} onClick={() => set({ parts: toggle(f.parts, p) })}>{t.terms.armorParts[p]}</button>
          ))}
        </div>
      </div>
      {shown.count === 0 ? <p className="empty" data-testid="armor-empty">{gear.collection.noArmor}</p> : null}
      {groups.filter((g) => g.sets.length).map((g) => (
        <section key={g.id} data-testid={`armor-rank-${g.id}`}>
          <h3>{g.label}</h3>
          {g.sets.map((s) => (
            <div key={s.id} className="armor-set" data-testid="armor-set">
              <b>{s.nameFr}</b>{s.hunterType && s.hunterType !== "Both" ? <small> ({s.hunterType === "Blade" ? t.terms.hunterTypes.Blade : t.terms.hunterTypes.Gunner})</small> : null}
              {stats.bySet[s.id] ? <span className="meta" data-testid="armor-set-pct"> {formatPct(stats.bySet[s.id].pct, lang)}</span> : null}
              <div className="armor-pieces">{s.pieces.map((p) => <Piece key={p.id} piece={p} state={progress.get(p.id) ?? null} onProgress={onProgress} onTry={onTryInBuild} />)}</div>
            </div>
          ))}
        </section>
      ))}
    </div>
  );
}
