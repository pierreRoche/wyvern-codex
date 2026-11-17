// Protocole entre l'écran et le worker de recherche ; `runSearchJob` est pur (testable sans worker).
import { searchBuilds, type SearchInput, type SearchOptions, type SearchOutcome, type SearchProgress, type SearchResult } from "../domain/buildSearch";

export type SearchMessage =
  | { type: "progress"; progress: SearchProgress; results: SearchResult[] }
  | { type: "done"; outcome: SearchOutcome }
  | { type: "error"; message: string };

/** Exécute une recherche et envoie progression (résultats partiels compris), résultat final ou erreur. */
export function runSearchJob(input: SearchInput, post: (m: SearchMessage) => void, opts: SearchOptions = {}): void {
  try {
    const outcome = searchBuilds(input, { ...opts, onProgress: (progress, results) => post({ type: "progress", progress, results: [...results] }) });
    post({ type: "done", outcome });
  } catch (e) {
    post({ type: "error", message: e instanceof Error ? e.message : String(e) });
  }
}
