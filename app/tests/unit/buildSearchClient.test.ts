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
const INPUT: SearchInput = { data: DATA, talismans: [], progress: new Map(), showHidden: false, request: { ...DEFAULT_SEARCH, wanted: ["s:atk1"] }, lang: "fr" };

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

describe("runSearchJob en anglais", () => {
  it("le diagnostic d'une recherche impossible sort en anglais", () => {
    const weak: BuildData = {
      ...DATA, armor: new Map([...DATA.armor].map(([k, v]) => [k, { ...v, skills: [{ treeId: "t:atk", points: 1 }] }])),
    };
    const msgs: SearchMessage[] = [];
    runSearchJob({ ...INPUT, data: weak, lang: "en" }, (m) => msgs.push(m));
    const done = msgs.find((m) => m.type === "done");
    const lines = done && done.type === "done" ? done.outcome.diagnosis : null;
    expect(lines?.length).toBeGreaterThan(0);
    expect(JSON.stringify(lines)).toMatch(/impossible with these filters/);
  });
});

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
    expect((await run(() => fakeWorker((post) => post({ type: "error", message: "  " })))).error).toBe("erreur du worker");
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

describe("worker : cas limites", () => {
  it("postMessage qui lève : worker terminé, erreur signalée, annulation sans effet", async () => {
    let terminated = 0;
    const w = fakeWorker();
    w.postMessage = () => {
      throw new Error("DataCloneError");
    };
    w.terminate = () => {
      terminated++;
    };
    const errors: string[] = [];
    let handle: { cancel(): void } | null = null;
    const error = await new Promise<string>((resolve) => {
      handle = startSearch(INPUT, { progress: () => {}, done: () => resolve("done"), error: (m) => { errors.push(m); resolve(m); } }, () => w);
    });
    expect(error).toBe("DataCloneError");
    expect(terminated).toBe(1);
    handle!.cancel();
    await new Promise((r) => setTimeout(r, 0));
    expect(errors).toEqual(["DataCloneError"]);
  });

  it("erreur du worker sans message ou message vide ; erreur de désérialisation", async () => {
    for (const message of [undefined, "", "   "]) {
      const w = fakeWorker(() => {});
      w.postMessage = () => {
        setTimeout(() => w.onerror?.({ message }), 0);
      };
      expect((await run(() => w)).error).toBe("erreur du worker");
    }
    const w = fakeWorker(() => {});
    w.postMessage = () => {
      setTimeout(() => w.onmessageerror?.({}), 0);
    };
    expect((await run(() => w)).error).toBe("erreur du worker");
    // Même règle sur tous les chemins : création du worker et envoi de la demande qui lèvent un message vide.
    for (const thrown of [new Error(""), new Error("  "), ""]) {
      expect((await run(() => {
        throw thrown;
      })).error).toBe("erreur du worker");
      const sending = fakeWorker();
      sending.postMessage = () => {
        throw thrown;
      };
      expect((await run(() => sending)).error).toBe("erreur du worker");
    }
  });

  it("worker qui ignore terminate : plus aucun rappel après l'annulation ; terminate appelé à la fin et en cas d'erreur", async () => {
    // Faux worker « sourd » : terminate est compté mais n'arrête rien.
    const deaf = (script: (post: (m: SearchMessage) => void) => void) => {
      const w = { terminated: 0 } as WorkerLike & { terminated: number };
      w.onmessage = null;
      w.onerror = null;
      w.postMessage = () => {
        setTimeout(() => script((m) => w.onmessage?.({ data: m })), 0);
      };
      w.terminate = () => {
        w.terminated++;
      };
      return w;
    };
    const outcome: SearchOutcome = { status: "complete", results: [], rejected: 0, diagnosis: null, elapsedMs: 1, stats: { nodes: 0, leaves: 0 } };
    const progress = { ratio: 0.5, found: 0, elapsedMs: 10 };
    const after = deaf((post) => {
      post({ type: "progress", progress, results: [] });
      setTimeout(() => {
        post({ type: "progress", progress, results: [] });
        post({ type: "done", outcome });
        post({ type: "error", message: "trop tard" });
      }, 0);
    });
    const calls: string[] = [];
    await new Promise<void>((resolve) => {
      const h = startSearch(INPUT, {
        progress: () => {
          calls.push("progress");
          h.cancel();
          setTimeout(() => setTimeout(resolve, 0), 0);
        },
        done: (o) => calls.push(`done:${o.status}`),
        error: (m) => calls.push(`error:${m}`),
      }, () => after);
    });
    expect(calls).toEqual(["progress", "done:cancelled"]);
    expect(after.terminated).toBe(1);

    const finished = deaf((post) => post({ type: "done", outcome }));
    expect((await run(() => finished)).outcome!.status).toBe("complete");
    expect(finished.terminated).toBe(1);
    const failed = deaf((post) => post({ type: "error", message: "boum" }));
    expect((await run(() => failed)).error).toBe("boum");
    expect(failed.terminated).toBe(1);
  });
});
