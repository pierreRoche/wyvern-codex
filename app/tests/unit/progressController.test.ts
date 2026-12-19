import { describe, expect, it, vi } from "vitest";
import { createProgressController } from "../../src/state/progressController";
import type { ProgressStore } from "../../src/data/userDb";
import type { ProgressMap, ProgressState } from "../../src/domain/forgeTypes";

interface Deferred { resolve(): void; reject(e: unknown): void }

function fakeStore(initial: [string, ProgressState][] = []) {
  const calls: [string, ProgressState | null][] = [];
  const pending: Deferred[] = [];
  let loadResult: Promise<Map<string, ProgressState>> = Promise.resolve(new Map(initial));
  const store: ProgressStore = {
    getAllProgress: () => loadResult,
    setProgress: (id, st) => {
      calls.push([id, st]);
      return new Promise<void>((resolve, reject) => pending.push({ resolve, reject }));
    },
  };
  return { store, calls, pending, setLoad: (p: Promise<Map<string, ProgressState>>) => { loadResult = p; } };
}

const flush = () => new Promise((r) => setTimeout(r, 0));

function setup(f = fakeStore()) {
  let current: ProgressMap = new Map();
  const onChange = vi.fn((m: ProgressMap) => { current = m; });
  const notify = vi.fn();
  const c = createProgressController(f.store, onChange, notify);
  return { f, c, onChange, notify, get: () => current };
}

describe("createProgressController", () => {
  it("load remplit la carte", async () => {
    const s = setup(fakeStore([["a", "forged"]]));
    await s.c.load();
    expect(s.get().get("a")).toBe("forged");
  });

  it("set avant load est ignoré", async () => {
    const s = setup();
    s.c.set("a", "goal");
    expect(s.onChange).not.toHaveBeenCalled();
    expect(s.f.calls).toEqual([]);
  });

  it("set met à jour immédiatement et enregistre", async () => {
    const s = setup();
    await s.c.load();
    s.c.set("a", "goal");
    expect(s.get().get("a")).toBe("goal");
    await flush();
    expect(s.f.calls).toEqual([["a", "goal"]]);
    s.f.pending[0].resolve();
    await flush();
    expect(s.get().get("a")).toBe("goal");
    expect(s.notify).not.toHaveBeenCalled();
  });

  it("un échec seul rétablit la valeur confirmée et notifie une fois", async () => {
    const s = setup(fakeStore([["a", "forged"]]));
    await s.c.load();
    s.c.set("a", "goal");
    await flush();
    s.f.pending[0].reject(new Error("x"));
    await flush();
    expect(s.get().get("a")).toBe("forged");
    expect(s.notify).toHaveBeenCalledTimes(1);
    expect(s.notify).toHaveBeenCalledWith("Impossible d'enregistrer la progression.");
  });

  it("deux set rapides, le premier échoue : la valeur affichée reste la seconde", async () => {
    const s = setup();
    await s.c.load();
    s.c.set("a", "goal");
    s.c.set("a", "forged");
    await flush();
    s.f.pending[0].reject(new Error("x"));
    await flush();
    expect(s.get().get("a")).toBe("forged");
    expect(s.notify).not.toHaveBeenCalled();
    s.f.pending[1].resolve();
    await flush();
    expect(s.get().get("a")).toBe("forged");
  });

  it("les écritures d'un même élément sont exécutées dans l'ordre", async () => {
    const s = setup();
    await s.c.load();
    s.c.set("a", "goal");
    s.c.set("a", "forged");
    s.c.set("a", null);
    await flush();
    expect(s.f.calls).toEqual([["a", "goal"]]);
    s.f.pending[0].resolve();
    await flush();
    s.f.pending[1].resolve();
    await flush();
    expect(s.f.calls).toEqual([["a", "goal"], ["a", "forged"], ["a", null]]);
  });

  it("dispose arrête onChange et notify", async () => {
    const s = setup();
    await s.c.load();
    s.c.set("a", "goal");
    await flush();
    s.c.dispose();
    s.onChange.mockClear();
    s.f.pending[0].reject(new Error("x"));
    await flush();
    s.c.set("b", "goal");
    expect(s.onChange).not.toHaveBeenCalled();
    expect(s.notify).not.toHaveBeenCalled();
  });
});

describe("signal de chargement du contrôleur", () => {
  // useProgress ne se fie qu'à la carte émise : la première émission marque la progression comme chargée.
  it("émet une carte après le chargement, y compris vide quand la lecture échoue", async () => {
    const a = setup(fakeStore([["a", "forged"]]));
    expect(a.onChange).not.toHaveBeenCalled();
    await a.c.load();
    expect(a.onChange).toHaveBeenCalledTimes(1);
    expect(a.get().get("a")).toBe("forged");
    const f = fakeStore();
    f.setLoad(Promise.reject(new Error("boom")));
    const b = setup(f);
    await b.c.load();
    expect(b.notify).toHaveBeenCalled();
    expect(b.onChange).toHaveBeenCalledTimes(1);
    expect(b.get().size).toBe(0);
  });
  it("n'émet rien si dispose a lieu pendant le chargement", async () => {
    const a = setup();
    const p = a.c.load();
    a.c.dispose();
    await p;
    expect(a.onChange).not.toHaveBeenCalled();
  });
});
