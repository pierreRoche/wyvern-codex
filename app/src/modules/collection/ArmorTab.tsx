import { armorStats, pieceMatches, type ArmorProfile } from "../../domain/collectionStats";
import type { ArmorPiece, ArmorSet, ProgressMap, ProgressState } from "../../domain/forgeTypes";

const RANKS: { id: ArmorSet["rank"]; label: string }[] = [{ id: "LR", label: "Rang inférieur" }, { id: "HR", label: "Rang supérieur" }, { id: "G", label: "Rang G" }];

function Piece({ piece: p, state, onProgress, onTry }: {
  piece: ArmorPiece; state: ProgressState | null; onProgress: (id: string, s: ProgressState | null) => void; onTry: (p: ArmorPiece) => void;
}) {
  return (
    <span className={`armor-piece ${state ?? ""}`} data-testid="armor-piece" data-id={p.id}>
      {p.nameFr}
      <button data-testid={`armor-forged-${p.id}`} aria-pressed={state === "forged"} title="Forgée" onClick={() => onProgress(p.id, state === "forged" ? null : "forged")}>✓</button>
      <button data-testid={`armor-goal-${p.id}`} aria-pressed={state === "goal"} title="Objectif" onClick={() => onProgress(p.id, state === "goal" ? null : "goal")}>★</button>
      <button data-testid={`armor-try-${p.id}`} title="Essayer dans un build" onClick={() => onTry(p)}>⚒</button>
    </span>
  );
}

export function ArmorTab({ sets, orphans, progress, onProgress, profile, onProfile, showHidden, onTryInBuild }: {
  sets: ArmorSet[]; orphans: ArmorPiece[]; progress: ProgressMap; onProgress: (id: string, s: ProgressState | null) => void;
  profile: ArmorProfile; onProfile: (p: ArmorProfile) => void; showHidden: boolean; onTryInBuild: (piece: ArmorPiece) => void;
}) {
  const stats = armorStats(sets, orphans, progress, profile, showHidden);
  const visible = (p: ArmorPiece) => (showHidden || !p.jpOnly) && pieceMatches(p, profile);
  const groups: { id: string; label: string; sets: ArmorSet[] }[] = RANKS.map((r) => ({ id: r.id, label: r.label, sets: sets.filter((s) => s.rank === r.id && s.pieces.some(visible)) }));
  const orphanVisible = orphans.filter(visible);
  if (orphanVisible.length) groups.push({ id: "none", label: "Sans set", sets: [{ id: "none", nameFr: "Sans set", rank: "LR", hunterType: "", rarity: null, pieces: orphanVisible }] });

  return (
    <div className="armor-tab">
      <div className="filters-row">
        <label>Je joue{" "}
          <select data-testid="armor-hunter" value={profile.hunter} onChange={(e) => onProfile({ ...profile, hunter: e.target.value as ArmorProfile["hunter"] })}>
            <option value="Both">Lame et Artilleur</option><option value="Blade">Lame</option><option value="Gunner">Artilleur</option>
          </select>
        </label>
        <label>Personnage{" "}
          <select data-testid="armor-gender" value={profile.gender} onChange={(e) => onProfile({ ...profile, gender: e.target.value as ArmorProfile["gender"] })}>
            <option value="Male">Homme</option><option value="Female">Femme</option>
          </select>
        </label>
        <span data-testid="armor-total">{stats.all.done} / {stats.all.total} pièces forgées ({stats.all.pct} %)</span>
      </div>
      {groups.filter((g) => g.sets.length).map((g) => (
        <section key={g.id} data-testid={`armor-rank-${g.id}`}>
          <h3>{g.label}</h3>
          {g.sets.map((s) => (
            <div key={s.id} className="armor-set" data-testid="armor-set">
              <b>{s.nameFr}</b>{s.hunterType && s.hunterType !== "Both" ? <small> ({s.hunterType === "Blade" ? "Lame" : "Artilleur"})</small> : null}
              {stats.bySet[s.id] ? <span className="meta" data-testid="armor-set-pct"> {stats.bySet[s.id].pct} %</span> : null}
              <div className="armor-pieces">{s.pieces.filter(visible).map((p) => <Piece key={p.id} piece={p} state={progress.get(p.id) ?? null} onProgress={onProgress} onTry={onTryInBuild} />)}</div>
            </div>
          ))}
        </section>
      ))}
    </div>
  );
}
