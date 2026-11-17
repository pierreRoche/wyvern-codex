// Lance une recherche dans un Web Worker (repli synchrone sans Worker) ; l'annulation termine le worker et garde les derniers résultats reçus.
import type { SearchInput, SearchOutcome, SearchProgress, SearchResult } from "../domain/buildSearch";
import { runSearchJob, type SearchMessage } from "./buildSearchJob";

export interface WorkerLike {
  postMessage(m: SearchInput): void;
  terminate(): void;
  onmessage: ((e: { data: SearchMessage }) => void) | null;
  onerror: ((e: { message?: string }) => void) | null;
  /** Message du worker impossible à désérialiser. */
  onmessageerror?: ((e: unknown) => void) | null;
}
export type WorkerFactory = () => WorkerLike;

export interface SearchHandlers {
  progress(p: SearchProgress, results: SearchResult[]): void;
  /** Fin de la recherche : complète, interrompue au bout du temps imparti, ou annulée (résultats partiels). */
  done(outcome: SearchOutcome): void;
  error(message: string): void;
}
export interface SearchHandle { cancel(): void }

export const browserWorker: WorkerFactory = () =>
  new Worker(new URL("./buildSearch.worker.ts", import.meta.url), { type: "module" }) as unknown as WorkerLike;

/** Repli sans Web Worker : la recherche s'exécute au prochain tour de boucle, sur le fil principal. */
export const inlineWorker: WorkerFactory = () => {
  let stopped = false;
  const w: WorkerLike = {
    onmessage: null,
    onerror: null,
    postMessage(input) {
      setTimeout(() => {
        if (!stopped) runSearchJob(input, (m) => w.onmessage?.({ data: m }), { shouldStop: () => stopped });
      }, 0);
    },
    terminate() {
      stopped = true;
    },
  };
  return w;
};

/** Message d'une erreur du worker ; vide ou absent : « erreur du worker ». */
function messageOf(e: unknown): string {
  const message = e instanceof Error ? e.message : e == null ? "" : String(e);
  return message.trim() || "erreur du worker";
}

export function startSearch(input: SearchInput, on: SearchHandlers, factory?: WorkerFactory): SearchHandle {
  const make = factory ?? (typeof Worker === "undefined" ? inlineWorker : browserWorker);
  let finished = false;
  let last: SearchResult[] = [];
  let lastProgress: SearchProgress = { ratio: 0, found: 0, elapsedMs: 0 };
  let worker: WorkerLike;
  const finish = () => {
    finished = true;
    worker.terminate();
  };
  try {
    worker = make();
  } catch (e) {
    const message = messageOf(e);
    queueMicrotask(() => on.error(message));
    return { cancel() {} };
  }
  worker.onmessage = (e) => {
    if (finished) return;
    const m = e.data;
    if (m.type === "progress") {
      last = m.results;
      lastProgress = m.progress;
      on.progress(m.progress, m.results);
    } else if (m.type === "done") {
      finish();
      on.done(m.outcome);
    } else {
      finish();
      on.error(messageOf(m.message));
    }
  };
  const fail = (message: string | undefined) => {
    if (finished) return;
    finish();
    on.error(messageOf(message));
  };
  worker.onerror = (e) => fail(e.message);
  worker.onmessageerror = () => fail(undefined);
  try {
    worker.postMessage(input);
  } catch (e) {
    // Envoi impossible (données non clonables…) : le worker est terminé, l'erreur signalée au tour suivant.
    finish();
    const message = messageOf(e);
    queueMicrotask(() => on.error(message));
    return { cancel() {} };
  }
  return {
    cancel() {
      if (finished) return;
      finish();
      on.done({ status: "cancelled", results: last, rejected: 0, diagnosis: null, elapsedMs: lastProgress.elapsedMs, stats: { nodes: 0, leaves: 0 } });
    },
  };
}
