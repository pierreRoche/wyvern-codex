import { formatValue } from "../../data/entities";
import type { MonsterPageData, WeaknessKey } from "../../data/queries/monster";
import { ratingText } from "./rating";

const ITEMS: [WeaknessKey, string][] = [
  ["pitfall_trap", "Piège à fosse"], ["shock_trap", "Piège électrique"], ["flash_bomb", "Bombe flash"],
  ["sonic_bomb", "Bombe sonique"], ["dung_bomb", "Bombe de fumier"], ["meat", "Viande"],
];

export function ItemsStatusTab({ data, phase }: { data: MonsterPageData; phase: number }) {
  const w = data.weaknesses[phase] ?? data.weaknesses[0] ?? null;
  return (
    <div>
      <h3>Objets</h3>
      {w ? (
        <table className="grid">
          <tbody>
            {ITEMS.map(([k, label]) => (
              <tr key={k}>
                <td>{label}</td>
                <td className="stars" data-testid={`item-${k}`}>{ratingText(w.values[k])}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="empty">Inconnu.</p>
      )}
      <h3>Statuts</h3>
      {data.statuses.length === 0 ? (
        <p className="empty">Inconnu.</p>
      ) : (
        <table className="grid">
          <thead>
            <tr>
              <th>Statut</th><th className="num">Seuil initial</th><th className="num">Augmentation</th>
              <th className="num">Maximum</th><th className="num">Durée</th><th className="num">Dégâts</th>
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
