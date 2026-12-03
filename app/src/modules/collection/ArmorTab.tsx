import { formatPct } from "../../domain/format";
import { useI18n } from "../../i18n";
import { armorStats, pieceMatches, type ArmorProfile } from "../../domain/collectionStats";
import type { ArmorPiece, ArmorSet, ProgressMap, ProgressState } from "../../domain/forgeTypes";

const RANKS: ArmorSet["rank"][] = ["LR", "HR", "G"];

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

export function ArmorTab({ sets, orphans, progress, onProgress, profile, onProfile, showHidden, onTryInBuild }: {
  sets: ArmorSet[]; orphans: ArmorPiece[]; progress: ProgressMap; onProgress: (id: string, s: ProgressState | null) => void;
  profile: ArmorProfile; onProfile: (p: ArmorProfile) => void; showHidden: boolean; onTryInBuild: (piece: ArmorPiece) => void;
}) {
  const { t, lang } = useI18n();
  const { gear } = t;
  const stats = armorStats(sets, orphans, progress, profile, showHidden);
  const visible = (p: ArmorPiece) => (showHidden || !p.jpOnly) && pieceMatches(p, profile);
  const groups: { id: string; label: string; sets: ArmorSet[] }[] = RANKS.map((r) => ({ id: r, label: t.terms.rankNames[r], sets: sets.filter((s) => s.rank === r && s.pieces.some(visible)) }));
  const orphanVisible = orphans.filter(visible);
  if (orphanVisible.length) groups.push({ id: "none", label: gear.collection.noSet, sets: [{ id: "none", nameFr: gear.collection.noSet, rank: "LR", hunterType: "", rarity: null, pieces: orphanVisible }] });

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
      {groups.filter((g) => g.sets.length).map((g) => (
        <section key={g.id} data-testid={`armor-rank-${g.id}`}>
          <h3>{g.label}</h3>
          {g.sets.map((s) => (
            <div key={s.id} className="armor-set" data-testid="armor-set">
              <b>{s.nameFr}</b>{s.hunterType && s.hunterType !== "Both" ? <small> ({s.hunterType === "Blade" ? t.terms.hunterTypes.Blade : t.terms.hunterTypes.Gunner})</small> : null}
              {stats.bySet[s.id] ? <span className="meta" data-testid="armor-set-pct"> {formatPct(stats.bySet[s.id].pct, lang)}</span> : null}
              <div className="armor-pieces">{s.pieces.filter(visible).map((p) => <Piece key={p.id} piece={p} state={progress.get(p.id) ?? null} onProgress={onProgress} onTry={onTryInBuild} />)}</div>
            </div>
          ))}
        </section>
      ))}
    </div>
  );
}
