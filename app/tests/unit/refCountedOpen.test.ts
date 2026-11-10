import { describe, expect, it } from "vitest";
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
      select: async () => [{ path }],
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
});
