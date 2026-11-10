import { describe, expect, it } from "vitest";
import type { Row } from "../../src/data/executor";
import { createRefCountedOpen, type RawConnection } from "../../src/data/refCountedOpen";

function fakeLoader(failFirst = false) {
  const log: string[] = [];
  let fail = failFirst;
  const load = async (path: string): Promise<RawConnection> => {
    log.push(`load ${path}`);
    if (fail) {
      fail = false;
      throw new Error("échec");
    }
    return {
      select: async <T extends Row = Row>() => [{ path }] as unknown as T[],
      execute: async () => {},
      close: async () => void log.push(`close ${path}`),
    };
  };
  return { load, log };
}

describe("createRefCountedOpen", () => {
  it("deux ouvertures du même chemin partagent une seule connexion", async () => {
    const { load, log } = fakeLoader();
    const open = createRefCountedOpen(load);
    await open("a");
    await open("a");
    expect(log).toEqual(["load a"]);
  });

  it("fermer le premier garde le second utilisable ; fermer les deux ferme une fois", async () => {
    const { load, log } = fakeLoader();
    const open = createRefCountedOpen(load);
    const h1 = await open("a");
    const h2 = await open("a");
    await h1.close();
    expect(log).toEqual(["load a"]);
    expect(await h2.select("x")).toEqual([{ path: "a" }]);
    await h2.close();
    expect(log).toEqual(["load a", "close a"]);
  });

  it("une double fermeture du même handle est sans effet", async () => {
    const { load, log } = fakeLoader();
    const open = createRefCountedOpen(load);
    const h1 = await open("a");
    const h2 = await open("a");
    await h1.close();
    await h1.close();
    expect(log).toEqual(["load a"]);
    await h2.close();
    expect(log).toEqual(["load a", "close a"]);
  });

  it("rouvrir après fermeture totale recharge", async () => {
    const { load, log } = fakeLoader();
    const open = createRefCountedOpen(load);
    await (await open("a")).close();
    await open("a");
    expect(log).toEqual(["load a", "close a", "load a"]);
  });

  it("des chemins différents sont indépendants", async () => {
    const { load, log } = fakeLoader();
    const open = createRefCountedOpen(load);
    const a = await open("a");
    await open("b");
    await a.close();
    expect(log).toEqual(["load a", "load b", "close a"]);
  });

  it("un chargement en échec peut être retenté", async () => {
    const { load, log } = fakeLoader(true);
    const open = createRefCountedOpen(load);
    await expect(open("a")).rejects.toThrow("échec");
    const h = await open("a");
    expect(await h.select("x")).toEqual([{ path: "a" }]);
    expect(log).toEqual(["load a", "load a"]);
  });

  it("deux ouvertures concurrentes pendant le chargement ne chargent qu'une fois", async () => {
    let release!: () => void;
    const log: string[] = [];
    const gate = new Promise<void>((r) => (release = r));
    const open = createRefCountedOpen(async (path) => {
      log.push(`load ${path}`);
      await gate;
      return { select: async <T extends Row = Row>() => [{ path }] as unknown as T[], execute: async () => {}, close: async () => void log.push("close") };
    });
    const p1 = open("a");
    const p2 = open("a");
    release();
    const [h1, h2] = await Promise.all([p1, p2]);
    expect(log).toEqual(["load a"]);
    expect(await h1.select("x")).toEqual([{ path: "a" }]);
    expect(await h2.select("x")).toEqual([{ path: "a" }]);
  });

  it("deux ouvertures concurrentes en échec rejettent toutes deux, nettoient l'entrée, puis on peut réessayer", async () => {
    let rejectLoad!: (e: Error) => void;
    let calls = 0;
    const open = createRefCountedOpen(async (path) => {
      calls++;
      if (calls === 1) await new Promise<void>((_, rej) => (rejectLoad = rej));
      return { select: async <T extends Row = Row>() => [{ path }] as unknown as T[], execute: async () => {}, close: async () => {} };
    });
    const p1 = open("a");
    const p2 = open("a");
    const r1 = expect(p1).rejects.toThrow("échec");
    const r2 = expect(p2).rejects.toThrow("échec");
    rejectLoad(new Error("échec"));
    await r1;
    await r2;
    expect(calls).toBe(1);
    const h = await open("a");
    expect(await h.select("x")).toEqual([{ path: "a" }]);
    expect(calls).toBe(2);
  });

  it("rouvrir pendant une fermeture en cours attend la fin de la fermeture avant de charger", async () => {
    let finishClose!: () => void;
    const log: string[] = [];
    const open = createRefCountedOpen(async (path) => {
      log.push(`load ${path}`);
      return {
        select: async () => [],
        execute: async () => {},
        close: () =>
          new Promise<void>((r) => {
            log.push("close start");
            finishClose = () => {
              log.push("close end");
              r();
            };
          }),
      };
    });
    const h = await open("a");
    const closing = h.close();
    const reopening = open("a");
    await new Promise((r) => setTimeout(r, 0));
    expect(log).toEqual(["load a", "close start"]);
    finishClose();
    await closing;
    await reopening;
    expect(log).toEqual(["load a", "close start", "close end", "load a"]);
  });

  it("un handle utilisé après sa fermeture lève « connexion fermée »", async () => {
    const { load } = fakeLoader();
    const open = createRefCountedOpen(load);
    const h1 = await open("a");
    await open("a");
    await h1.close();
    await expect(h1.select("x")).rejects.toThrow("connexion fermée");
    await expect(h1.execute("x")).rejects.toThrow("connexion fermée");
  });

  it("si la fermeture sous-jacente échoue, l'erreur remonte au dernier fermeur et une réouverture fonctionne", async () => {
    let calls = 0;
    const open = createRefCountedOpen(async (path) => {
      calls++;
      return {
        select: async <T extends Row = Row>() => [{ path }] as unknown as T[],
        execute: async () => {},
        close: async () => {
          if (calls === 1) throw new Error("fermeture impossible");
        },
      };
    });
    const h1 = await open("a");
    const h2 = await open("a");
    await h1.close();
    await expect(h2.close()).rejects.toThrow("fermeture impossible");
    const h3 = await open("a");
    expect(await h3.select("x")).toEqual([{ path: "a" }]);
    expect(calls).toBe(2);
  });
});
