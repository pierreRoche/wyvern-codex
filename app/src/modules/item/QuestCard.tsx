import type { SourceResult } from "../../domain/dropChance";
import { formatChance, formatCount, formatPct } from "../../domain/format";
import { starsLabel } from "../../domain/gameTerms";
import type { RankedQuest } from "../../domain/materialRanking";
import type { Progression } from "../../domain/progression";
import { QuestAccess } from "../progression/QuestAccess";
import { isRandomQuest, type RandomOverrides } from "../../domain/randomQuests";
import { useI18n } from "../../i18n";

export function QuestCard({ ranked, onOpen, progression = null, randomOverrides }: {
  ranked: RankedQuest; onOpen: (id: string) => void; progression?: Progression | null; randomOverrides?: RandomOverrides;
}) {
  const { t } = useI18n();
  const { quest: q, result: r } = ranked;
  const names = new Map(q.monsters.map((m) => [m.id, m.name]));
  const several = q.monsters.length > 1;
  const describe = (s: SourceResult): string => {
    const who = several && s.source.monsterId ? `${names.get(s.source.monsterId) ?? ""} · ` : "";
    const how = s.source.guaranteed ? "Garanti" : `${formatPct(s.source.pct ?? 0)} ×${s.draws}`;
    const sub = s.source.box === "sub" ? " (si objectif secondaire)" : "";
    return `${who}${s.source.label} ${how}${sub}`;
  };

  return (
    <div className="quest-card" data-testid="quest-card">
      <div className="quest-card-head">
        <span className="chance" data-testid="quest-chance">{formatChance(r.chance)}</span>
        <button data-testid="entity-link" onClick={() => onOpen(q.id)}>{q.name}</button>
        <span className="meta">
          {" "}· {t.terms.hubs[q.hub]} {starsLabel(q.hub, q.stars)} ·{t.terms.ranks[q.rank]}
          {q.location ? ` · ${q.location}` : ""}
        </span>
        <QuestAccess progression={progression} questId={q.id} onOpen={onOpen} />
        {isRandomQuest(q.id, q.randomDefault, randomOverrides) ? <RandomBadge /> : null}
      </div>
      <div className="meta">
        {q.monsters.map((m, i) => (
          <span key={m.id}>
            {i > 0 ? ", " : ""}
            <button data-testid="entity-link" onClick={() => onOpen(m.id)}>{m.name}</button>
            {m.unstable ? " (intrus)" : ""}
          </span>
        ))}
      </div>
      {r.meanQuests !== null ? (
        <div className="meta" data-testid="quest-stats">
          ≈ {formatCount(r.meanQuests)} quêtes en moyenne · {r.questsFor90} pour 90 % · ≈ {formatCount(r.expected)} par quête
        </div>
      ) : null}
      {r.sources.length > 0 ? <div className="sources">{r.sources.map(describe).join(" · ")}</div> : null}
      {r.tips.length > 0 ? (
        <div className="tips" data-testid="quest-tips">💡 {r.tips.map((t) => t.text).join(" · ")}</div>
      ) : null}
      {r.unknownSources.length > 0 ? (
        <div className="warn">Donnée incomplète : {r.unknownSources.map((s) => s.label).join(", ")} (% inconnu)</div>
      ) : null}
      {r.intruderSources.length > 0 ? (
        <div className="meta">Bonus possible si l'intrus apparaît : {r.intruderSources.map(describe).join(" · ")}</div>
      ) : null}
    </div>
  );
}

export function RandomBadge() {
  return (
    <span className="quest-random" data-testid="quest-random" title="Pas toujours affichée en jeu : finir une autre quête ou relancer le jeu la fait apparaître">
      {" "}· 🎲 apparition aléatoire
    </span>
  );
}
