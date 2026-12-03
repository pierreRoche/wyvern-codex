import type { ChanceSource, SourceResult } from "../../domain/dropChance";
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
  const { t, lang } = useI18n();
  const q9 = t.encyclopedia.quest;
  const { quest: q, result: r } = ranked;
  const names = new Map(q.monsters.map((m) => [m.id, m.name]));
  const several = q.monsters.length > 1;
  const labelOf = (s: ChanceSource): string =>
    s.kind === "reward" && s.box ? q9.box(s.box) : s.spot ? `${s.label} ${q9.spot(s.spot)}` : s.label;
  const describe = (s: SourceResult): string => {
    const who = several && s.source.monsterId ? `${names.get(s.source.monsterId) ?? ""} · ` : "";
    const how = s.source.guaranteed ? q9.guaranteed : `${formatPct(s.source.pct ?? 0, lang)} ×${s.draws}`;
    const sub = s.source.box === "sub" ? ` (${q9.subGoal})` : "";
    const label = labelOf(s.source);
    return `${who}${label} ${how}${sub}`;
  };

  return (
    <div className="quest-card" data-testid="quest-card">
      <div className="quest-card-head">
        <span className="chance" data-testid="quest-chance">{formatChance(r.chance, lang)}</span>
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
            {m.unstable ? ` (${t.common.entity.detail.intruder})` : ""}
          </span>
        ))}
      </div>
      {r.meanQuests !== null ? (
        <div className="meta" data-testid="quest-stats">
          {q9.stats(formatCount(r.meanQuests, lang), r.questsFor90 ?? 0, formatCount(r.expected, lang))}
        </div>
      ) : null}
      {r.sources.length > 0 ? <div className="sources">{r.sources.map(describe).join(" · ")}</div> : null}
      {r.tips.length > 0 ? (
        <div className="tips" data-testid="quest-tips">💡 {r.tips.map((tip) => tip.text).join(" · ")}</div>
      ) : null}
      {r.unknownSources.length > 0 ? (
        <div className="warn">{q9.incomplete(r.unknownSources.map(labelOf).join(", "))}</div>
      ) : null}
      {r.intruderSources.length > 0 ? (
        <div className="meta">{q9.intruderBonus(r.intruderSources.map(describe).join(" · "))}</div>
      ) : null}
    </div>
  );
}

export function RandomBadge() {
  const { t } = useI18n();
  return (
    <span className="quest-random" data-testid="quest-random" title={t.encyclopedia.quest.randomHint}>
      {" "}· 🎲 {t.encyclopedia.quest.random}
    </span>
  );
}
