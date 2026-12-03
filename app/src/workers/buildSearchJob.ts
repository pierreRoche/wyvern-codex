// Protocole entre l'écran et le worker de recherche ; `runSearchJob` est pur (testable sans worker).
import { searchBuilds, type SearchInput, type SearchOptions, type SearchOutcome, type SearchProgress, type SearchResult } from "../domain/buildSearch";
import { MESSAGES } from "../i18n/messages";

export type SearchMessage =
  | { type: "progress"; progress: SearchProgress; results: SearchResult[] }
  | { type: "done"; outcome: SearchOutcome }
  | { type: "error"; message: string };

/**
 * Exécute une recherche et envoie progression (résultats partiels compris), résultat final ou erreur.
 * Le dictionnaire est lu ici d'après `input.lang` (un dictionnaire contient des fonctions : il ne traverse pas le worker).
 */
export function runSearchJob(input: SearchInput, post: (m: SearchMessage) => void, opts: SearchOptions = {}): void {
  try {
    const outcome = searchBuilds(input, MESSAGES[input.lang], { ...opts, onProgress: (progress, results) => post({ type: "progress", progress, results: [...results] }) });
    post({ type: "done", outcome });
  } catch (e) {
    post({ type: "error", message: e instanceof Error ? e.message : String(e) });
  }
}
