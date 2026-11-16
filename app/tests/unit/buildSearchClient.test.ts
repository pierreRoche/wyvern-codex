import { describe, expect, it } from "vitest";
import type { BuildArmor, BuildData, SkillTree } from "../../src/domain/build";
import type { SearchInput, SearchOutcome } from "../../src/domain/buildSearch";
import { DEFAULT_SEARCH } from "../../src/domain/buildSearchRequest";
import { runSearchJob, type SearchMessage } from "../../src/workers/buildSearchJob";
import { inlineWorker, startSearch, type WorkerLike } from "../../src/workers/buildSearchClient";

const TREES: SkillTree[] = [{ id: "t:atk", nameFr: "Attaque", thresholds: [{ skillId: "s:atk1", points: 10, nameFr: "Attaque +1" }] }];
const piece = (slot: BuildArmor["slot"]): BuildArmor => ({
  id: slot, nameFr: slot, slot, rank: "G", defense: 1, maxDefense: 2, res: { fire: 0, water: 0, thunder: 0, ice: 0, dragon: 0 },
  gender: "Both", hunterType: "Both", slots: 0, jpOnly: false, skills: [{ treeId: "t:atk", points: 2 }],
});
const DATA: BuildData = {
  armor: new Map((["Head", "Body", "Arms", "Waist", "Legs"] as const).map((s) => [s, piece(s)])),
  weapons: new Map(), decorations: new Map(), trees: new Map(TREES.map((t) => [t.id, t])), torsoUpTreeId: null,
};
const INPUT: SearchInput = { data: DATA, talismans: [], progress: new Map(), showHidden: false, request: { ...DEFAULT_SEARCH, wanted: ["s:atk1"] } };

/** Faux worker : la recherche tourne au tour suivant, comme dans un vrai worker ; `terminate` coupe les messages. */
function fakeWorker(script?: (post: (m: SearchMessage) => void) => void): WorkerLike {
  let alive = true;
  const w: WorkerLike = {
    onmessage: null,
    onerror: null,
    postMessage(input) {
      setTimeout(() => {
        const post = (m: SearchMessage) => {
          if (alive) w.onmessage?.({ data: m });
        };
        if (script) script(post);
        else runSearchJob(input, post);
      }, 0);
    },
    terminate() {
      alive = false;
    },
  };
  return w;
}

function run(factory: () => WorkerLike) {
  return new Promise<{ outcome: SearchOutcome | null; error: string | null; progress: number }>((resolve) => {
    let progress = 0;
    startSearch(INPUT, {
      progress: () => progress++,
      done: (outcome) => resolve({ outcome, error: null, progress }),
      error: (error) => resolve({ outcome: null, error, progress }),
    }, factory);
  });
}

describe("recherche dans un worker", () => {
  it("message de fin : 1 résultat (Attaque 10 : un seul build possible)", async () => {
    const r = await run(() => fakeWorker());
    expect(r.outcome!.status).toBe("complete");
    expect(r.outcome!.results.map((x) => x.key)).toEqual(["Head|Body|Arms|Waist|Legs"]);
    expect(r.progress).toBeGreaterThan(0);
  });

  it("repli sans Web Worker", async () => {
    const r = await run(inlineWorker);
    expect(r.outcome!.results).toHaveLength(1);
  });

  it("échec du worker : erreur", async () => {
    expect((await run(() => fakeWorker((post) => post({ type: "error", message: "boum" })))).error).toBe("boum");
    const crashing = fakeWorker(() => {});
    crashing.postMessage = () => {
      setTimeout(() => crashing.onerror?.({ message: "script introuvable" }), 0);
    };
    expect((await run(() => crashing)).error).toBe("script introuvable");
    expect((await run(() => {
      throw new Error("Worker indisponible");
    })).error).toBe("Worker indisponible");
  });

  it("annulation : le worker est terminé, les derniers résultats reçus sont gardés", async () => {
    let terminated = false;
    const outcome = await new Promise<SearchOutcome>((resolve) => {
      const w = fakeWorker((post) => post({ type: "progress", progress: { ratio: 0.5, found: 0, elapsedMs: 10 }, results: [] }));
      const terminate = w.terminate.bind(w);
      w.terminate = () => {
        terminated = true;
        terminate();
      };
      const handle = startSearch(INPUT, { progress: () => handle.cancel(), done: resolve, error: () => {} }, () => w);
    });
    expect(terminated).toBe(true);
    expect(outcome).toMatchObject({ status: "cancelled", results: [], elapsedMs: 10, diagnosis: null });
  });
});
