// Web Worker : reçoit les données et la demande, renvoie progression et résultats. L'annulation termine le worker (client).
import type { SearchInput } from "../domain/buildSearch";
import { runSearchJob, type SearchMessage } from "./buildSearchJob";

const ctx = self as unknown as { onmessage: ((e: MessageEvent<SearchInput>) => void) | null; postMessage(m: SearchMessage): void };
ctx.onmessage = (e) => runSearchJob(e.data, (m) => ctx.postMessage(m));
