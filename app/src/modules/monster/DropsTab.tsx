import { useState } from "react";
import type { MonsterPageData } from "../../data/queries/monster";
import { formatPct } from "../../domain/format";
import { type Rank } from "../../domain/gameTerms";
import { useI18n } from "../../i18n";

// Rang gardé pendant la session.
let lastRank: Rank | null = null;

export function DropsTab({ data, onOpen }: { data: MonsterPageData; onOpen: (id: string) => void }) {
  const { t, lang } = useI18n();
  const ranks = data.drops.map((d) => d.rank);
  const [rank, setRank] = useState<Rank | null>(lastRank && ranks.includes(lastRank) ? lastRank : (ranks[ranks.length - 1] ?? null));
  if (data.drops.length === 0) return <p className="empty">{t.encyclopedia.monster.noDrops}</p>;
  const current = data.drops.find((d) => d.rank === rank) ?? data.drops[data.drops.length - 1];

  return (
    <div>
      <div className="tabs sub" role="tablist">
        {data.drops.map((d) => (
          <button
            key={d.rank}
            role="tab"
            aria-selected={d.rank === current.rank}
            data-testid={`rank-${d.rank}`}
            onClick={() => {
              lastRank = d.rank;
              setRank(d.rank);
            }}
          >
            {t.terms.ranks[d.rank]}
          </button>
        ))}
      </div>
      {current.groups.map((g) => (
        <section key={g.condition} className="drop-group" data-testid="drop-group">
          <h3>
            {g.conditionFr}
            {g.kind === "body_carve" ? ` (×${data.bodyCarves ?? (data.large ? 3 : 1)})` : ""}
          </h3>
          <table className="grid">
            <tbody>
              {g.lines.map((l) => (
                <tr key={l.itemId}>
                  <td>
                    <button data-testid="entity-link" onClick={() => onOpen(l.itemId)}>
                      {l.itemName}
                    </button>
                    {l.minQuantity !== l.quantity ? ` ×${l.minQuantity}–${l.quantity}` : l.quantity > 1 ? ` ×${l.quantity}` : ""}
                  </td>
                  <td className="num">{l.pct === null ? "—" : formatPct(l.pct, lang)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ))}
    </div>
  );
}
