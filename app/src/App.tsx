import { useCallback, useEffect, useState } from "react";
import { EntityList } from "./modules/EntityList";
import { renderEntityPage } from "./modules/routes";
import { kindOfId } from "./data/entities";
import { ErrorScreen } from "./shell/ErrorScreen";
import { GameSelector } from "./shell/GameSelector";
import { back, current, forward, push, type History } from "./shell/history";
import { Notifications } from "./shell/Notifications";
import { SearchPalette } from "./shell/SearchPalette";
import { Sidebar } from "./shell/Sidebar";
import { useAppData } from "./state/useAppData";
import type { EntityKind } from "./data/search";
import "./styles.css";

function App() {
  const data = useAppData();
  const [history, setHistory] = useState<History>({ entries: [{ view: "home" }], index: 0 });
  const [paletteOpen, setPaletteOpen] = useState(false);
  const route = current(history);

  const openEntity = useCallback((id: string) => {
    setPaletteOpen(false);
    setHistory((h) => push(h, { view: "entity", id }));
  }, []);
  const openList = useCallback((kind: EntityKind) => setHistory((h) => push(h, { view: "list", kind })), []);

  const ready = data.status === "ready";
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.ctrlKey && !e.altKey && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (ready) setPaletteOpen(true);
      } else if (e.altKey && e.key === "ArrowLeft") {
        if (paletteOpen) return;
        e.preventDefault();
        setHistory(back);
      } else if (e.altKey && e.key === "ArrowRight") {
        if (paletteOpen) return;
        e.preventDefault();
        setHistory(forward);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [ready, paletteOpen]);

  const activeKind: EntityKind | null =
    route.view === "list" ? route.kind : route.view === "entity" ? kindOfId(route.id) : null;

  let content;
  if (data.status === "error" && data.error) content = <ErrorScreen error={data.error} />;
  else if (data.status === "loading" || !data.gameDb) content = <p>Chargement…</p>;
  else if (route.view === "entity") content = renderEntityPage({ db: data.gameDb, id: route.id, onOpen: openEntity });
  else if (route.view === "list")
    content = <EntityList db={data.gameDb} kind={route.kind} showHidden={data.settings.showHidden} onOpen={openEntity} />;
  else content = <p className="home">Choisir une catégorie à gauche, ou appuyer sur Ctrl+K pour rechercher.</p>;

  return (
    <div className="app">
      <header>
        <h1 data-testid="app-title">Monster Hunter Appli</h1>
        <GameSelector games={data.games} game={data.game} onSelect={(g) => void data.selectGame(g)} />
        <label>
          <input
            type="checkbox"
            data-testid="toggle-hidden"
            checked={data.settings.showHidden}
            onChange={(e) => void data.setSetting("showHidden", e.target.checked)}
          />{" "}
          Afficher le contenu masqué
        </label>
        <label>
          <input
            type="checkbox"
            data-testid="toggle-on-top"
            checked={data.settings.alwaysOnTop}
            onChange={(e) => void data.setSetting("alwaysOnTop", e.target.checked)}
          />{" "}
          Toujours au premier plan
        </label>
      </header>
      <div className="body">
        <Sidebar active={activeKind} onSelect={openList} />
        <main>{content}</main>
      </div>
      <Notifications items={data.notifications} onDismiss={data.dismiss} />
      {paletteOpen && ready ? (
        <SearchPalette
          index={data.index}
          showHidden={data.settings.showHidden}
          onOpen={openEntity}
          onClose={() => setPaletteOpen(false)}
        />
      ) : null}
    </div>
  );
}

export default App;
