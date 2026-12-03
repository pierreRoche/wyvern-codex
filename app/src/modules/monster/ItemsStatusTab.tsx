import { formatValue } from "../../data/entities";
import type { MonsterPageData, WeaknessKey } from "../../data/queries/monster";
import { useI18n } from "../../i18n";
import { ratingText } from "./rating";

const ITEMS = ["pitfall_trap", "shock_trap", "flash_bomb", "sonic_bomb", "dung_bomb", "meat"] as const satisfies readonly WeaknessKey[];

export function ItemsStatusTab({ data, phase }: { data: MonsterPageData; phase: number }) {
  const { t } = useI18n();
  const m = t.encyclopedia.monster;
  const w = data.weaknesses[phase] ?? data.weaknesses[0] ?? null;
  return (
    <div>
      <h3>{m.itemsTitle}</h3>
      {w ? (
        <table className="grid">
          <tbody>
            {ITEMS.map((k) => (
              <tr key={k}>
                <td>{m.items[k]}</td>
                <td className="stars" data-testid={`item-${k}`}>{ratingText(w.values[k])}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="empty">{t.encyclopedia.unknown}</p>
      )}
      <h3>{m.statusesTitle}</h3>
      {data.statuses.length === 0 ? (
        <p className="empty">{t.encyclopedia.unknown}</p>
      ) : (
        <table className="grid">
          <thead>
            <tr>
              <th>{m.statusColumns.status}</th><th className="num">{m.statusColumns.initial}</th><th className="num">{m.statusColumns.increase}</th>
              <th className="num">{m.statusColumns.max}</th><th className="num">{m.statusColumns.duration}</th><th className="num">{m.statusColumns.damage}</th>
            </tr>
          </thead>
          <tbody>
            {data.statuses.map((s) => (
              <tr key={s.status}>
                <td>{s.statusFr}</td>
                <td className="num">{formatValue(s.initial)}</td>
                <td className="num">{formatValue(s.increase)}</td>
                <td className="num">{formatValue(s.max)}</td>
                <td className="num">{formatValue(s.duration)}</td>
                <td className="num">{formatValue(s.damage)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
