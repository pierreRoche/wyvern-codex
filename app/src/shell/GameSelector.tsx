export function GameSelector({ games, game, onSelect }: { games: string[]; game: string | null; onSelect: (g: string) => void }) {
  return (
    <select
      className="game-selector"
      data-testid="game-selector"
      aria-label="Jeu"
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
