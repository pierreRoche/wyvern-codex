import type { ProgressStore } from "../data/userDb";
import type { ProgressMap, ProgressState } from "../domain/forgeTypes";

export interface ProgressController {
  load(): Promise<void>;
  /** Vrai une fois la progression lue, ou la lecture échouée (état vide signalé) ; jamais après `dispose`. */
  isLoaded(): boolean;
  set(entityId: string, state: ProgressState | null): void;
  dispose(): void;
}

/**
 * Progression sans dépendance au framework : état affiché mis à jour de façon optimiste,
 * écritures sérialisées par élément, retour arrière sur la dernière valeur confirmée.
 */
export function createProgressController(
  store: ProgressStore,
  onChange: (m: ProgressMap) => void,
  notify: (t: string) => void,
  log?: (msg: string) => void,
): ProgressController {
  let disposed = false;
  let loaded = false;
  let confirmed = new Map<string, ProgressState>();
  let displayed = new Map<string, ProgressState>();
  const chains = new Map<string, Promise<void>>();
  const seqs = new Map<string, number>();

  const apply = (map: Map<string, ProgressState>, id: string, value: ProgressState | null) => {
    if (value === null) map.delete(id);
    else map.set(id, value);
  };
  const emit = () => onChange(new Map(displayed));

  async function load(): Promise<void> {
    try {
      const m = await store.getAllProgress();
      if (disposed) return;
      confirmed = new Map(m);
      displayed = new Map(m);
    } catch (e) {
      if (disposed) return;
      log?.(`Lecture de la progression impossible : ${String(e)}`);
      notify("Impossible de lire la progression.");
      confirmed = new Map();
      displayed = new Map();
    }
    loaded = true;
    emit();
  }

  function set(entityId: string, state: ProgressState | null): void {
    if (disposed || !loaded) return;
    const seq = (seqs.get(entityId) ?? 0) + 1;
    seqs.set(entityId, seq);
    apply(displayed, entityId, state);
    emit();
    const run = async () => {
      try {
        await store.setProgress(entityId, state);
        apply(confirmed, entityId, state);
      } catch (e) {
        if (disposed) return;
        log?.(`Progression non enregistrée (${entityId}) : ${String(e)}`);
        if (seqs.get(entityId) === seq) {
          apply(displayed, entityId, confirmed.get(entityId) ?? null);
          emit();
          notify("Impossible d'enregistrer la progression.");
        }
      }
    };
    chains.set(entityId, (chains.get(entityId) ?? Promise.resolve()).then(run));
  }

  function dispose(): void {
    disposed = true;
  }

  return { load, set, dispose, isLoaded: () => loaded && !disposed };
}
