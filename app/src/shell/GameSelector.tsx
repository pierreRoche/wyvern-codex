import { useI18n } from "../i18n";

export function GameSelector({ games, game, onSelect }: { games: string[]; game: string | null; onSelect: (g: string) => void }) {
  const { t } = useI18n();
  return (
    <select
      className="game-selector"
      data-testid="game-selector"
      aria-label={t.common.game}
      value={game ?? ""}
      onChange={(e) => onSelect(e.target.value)}
    >
      {games.map((g) => (
        <option key={g} value={g}>
          {g.toUpperCase()}
        </option>
      ))}
    </select>
  );
}
