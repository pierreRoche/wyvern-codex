import { describe, expect, it } from "vitest";
import { createGameLoader } from "../../src/state/gameLoader";

function fakeDb(name: string, log: string[]) {
  return { name, close: async () => void log.push(`close ${name}`) };
}

describe("createGameLoader", () => {
  it("ferme la base si l'indexation échoue", async () => {
    const log: string[] = [];
    const loader = createGameLoader(
      async (n) => fakeDb(n, log),
      async () => {
        throw new Error("boom");
      },
    );
    await expect(loader.load("a")).rejects.toThrow("boom");
    expect(log).toEqual(["close a"]);
  });

  it("une base obsolète est refermée et le dernier appel gagne", async () => {
    const log: string[] = [];
    const gates: Record<string, () => void> = {};
    const loader = createGameLoader(
      async (n) => fakeDb(n, log),
      (db) =>
        new Promise<string>((res) => {
          gates[db.name] = () => res(db.name);
        }),
    );
    const first = loader.load("a");
    const second = loader.load("b");
    await new Promise((r) => setTimeout(r, 0));
    gates.b();
    gates.a();
    expect((await second)?.index).toBe("b");
    expect(await first).toBeNull();
    expect(log).toEqual(["close a"]);
  });

  it("une indexation en échec sur une requête déjà dépassée renvoie null sans rejeter", async () => {
    const log: string[] = [];
    const rejects: Record<string, (e: Error) => void> = {};
    const loader = createGameLoader(
      async (n) => fakeDb(n, log),
      (db) =>
        new Promise<string>((res, rej) => {
          rejects[db.name] = db.name === "a" ? rej : () => res("ok");
        }),
    );
    const first = loader.load("a");
    const second = loader.load("b");
    await new Promise((r) => setTimeout(r, 0));
    rejects.a(new Error("boom"));
    expect(await first).toBeNull();
    rejects.b(new Error("inutilisé"));
    expect((await second)?.index).toBe("ok");
    expect(log).toEqual(["close a"]);
  });

  it("un open() en échec sur une requête déjà dépassée renvoie null sans rejeter", async () => {
    const log: string[] = [];
    const fails: Record<string, (e: Error) => void> = {};
    const loader = createGameLoader(
      (n) =>
        n === "a"
          ? new Promise<ReturnType<typeof fakeDb>>((_, rej) => {
              fails.a = rej;
            })
          : Promise.resolve(fakeDb(n, log)),
      async (db) => db.name,
    );
    const first = loader.load("a");
    const second = loader.load("b");
    fails.a(new Error("ouverture impossible"));
    expect(await first).toBeNull();
    expect((await second)?.index).toBe("b");
  });

  it("un open() en échec sur la requête courante rejette", async () => {
    const loader = createGameLoader(
      async () => {
        throw new Error("ouverture impossible");
      },
      async () => "x",
    );
    await expect(loader.load("a")).rejects.toThrow("ouverture impossible");
  });
});
