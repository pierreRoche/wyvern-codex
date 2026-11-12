import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";
import type { OpenDb } from "../../src/data/executor";
import type { FileOps } from "../../src/data/fileOps";
import { MIGRATIONS, gameSettingsStore, openUserDb } from "../../src/data/userDb";
import { openNode } from "../support/nodeExecutor";
import { nodeFileOps } from "../support/nodeFileOps";

function tempDb() {
  const dir = mkdtempSync(join(tmpdir(), "mh-user-"));
  return { dir, path: join(dir, "user.db") };
}

describe("openUserDb", () => {
  it("crée une base neuve et stocke des réglages", async () => {
    const { path } = tempDb();
    const { db, version, recoveredFrom, recoveryCause } = await openUserDb(path, nodeFileOps, openNode);
    expect(version).toBe(MIGRATIONS.length);
    expect(recoveredFrom).toBeNull();
    expect(recoveryCause).toBeNull();
    expect(readdirSync(dirname(path)).filter((n) => n.includes(".bak-"))).toEqual([]);
    await db.setSetting("last_game", "mh4u");
    expect(await db.getSetting("last_game")).toBe("mh4u");
    expect(await db.getSetting("inconnue")).toBeNull();
    await db.setSetting("last_game", "mh3u");
    expect(await db.getSetting("last_game")).toBe("mh3u");
    await db.close();
  });

  it("conserve les valeurs à la réouverture sans sauvegarde", async () => {
    const { dir, path } = tempDb();
    const first = await openUserDb(path, nodeFileOps, openNode);
    await first.db.setSetting("last_game", "mh4u");
    await first.db.close();
    const second = await openUserDb(path, nodeFileOps, openNode);
    expect(await second.db.getSetting("last_game")).toBe("mh4u");
    await second.db.close();
    expect(readdirSync(dir).filter((n) => n.includes(".bak-"))).toEqual([]);
  });

  it("migre avec sauvegarde préalable", async () => {
    const { path } = tempDb();
    const first = await openUserDb(path, nodeFileOps, openNode, [MIGRATIONS[0]]);
    await first.db.setSetting("avant", "oui");
    await first.db.close();
    const migrations = [MIGRATIONS[0], ["CREATE TABLE extra (x INTEGER)"]];
    const second = await openUserDb(path, nodeFileOps, openNode, migrations);
    expect(second.version).toBe(2);
    expect(await nodeFileOps.exists(`${path}.bak-1`)).toBe(true);
    const bak = readFileSync(`${path}.bak-1`).toString("latin1");
    expect(bak).not.toContain("extra");
    expect(bak).toContain("avant");
    await second.db.close();
    const check = await openNode(path);
    const rows = await check.select("SELECT name FROM sqlite_master WHERE name = 'extra'");
    expect(rows).toHaveLength(1);
    await check.close();
  });

  it("met un fichier corrompu en quarantaine", async () => {
    const { path } = tempDb();
    writeFileSync(path, "pas une base sqlite");
    const { db, recoveredFrom, recoveryCause } = await openUserDb(path, nodeFileOps, openNode);
    expect(recoveredFrom).not.toBeNull();
    expect(recoveryCause).toMatch(/not a database|intégrité/i);
    expect(await nodeFileOps.exists(recoveredFrom as string)).toBe(true);
    await db.setSetting("last_game", "mh4u");
    expect(await db.getSetting("last_game")).toBe("mh4u");
    await db.close();
  });

  it("ne met pas en quarantaine sur une erreur non liée à la corruption (base verrouillée)", async () => {
    const { dir, path } = tempDb();
    const first = await openUserDb(path, nodeFileOps, openNode);
    await first.db.setSetting("last_game", "mh4u");
    await first.db.close();
    let quarantined = 0;
    const ops: FileOps = { ...nodeFileOps, quarantine: async (p) => (quarantined++, nodeFileOps.quarantine(p)) };
    const lockedOpen: OpenDb = async () => {
      throw new Error("database is locked");
    };
    await expect(openUserDb(path, ops, lockedOpen)).rejects.toThrow(/locked/);
    const lockedCheck: OpenDb = async (p) => {
      const ex = await openNode(p);
      return {
        ...ex,
        select: async () => {
          throw new Error("database is busy");
        },
      };
    };
    await expect(openUserDb(path, ops, lockedCheck)).rejects.toThrow(/busy/);
    expect(quarantined).toBe(0);
    expect(readdirSync(dir)).toEqual(["user.db"]);
    const again = await openUserDb(path, nodeFileOps, openNode);
    expect(await again.db.getSetting("last_game")).toBe("mh4u");
    await again.db.close();
  });

  it("met aussi de côté le fichier annexe -journal", async () => {
    const { dir, path } = tempDb();
    writeFileSync(path, "pas une base sqlite");
    // SQLite supprime lui-même un journal invalide à l'ouverture : on le dépose juste avant la quarantaine.
    const ops: FileOps = {
      ...nodeFileOps,
      quarantine: async (p) => {
        writeFileSync(`${p}-journal`, "journal");
        return nodeFileOps.quarantine(p);
      },
    };
    const { db, recoveredFrom } = await openUserDb(path, ops, openNode);
    expect(await nodeFileOps.exists(`${path}-journal`)).toBe(false);
    expect(await nodeFileOps.exists(`${recoveredFrom}-journal`)).toBe(true);
    expect(readdirSync(dir).filter((n) => n.endsWith("-journal"))).toHaveLength(1);
    await db.close();
  });

  it("ferme la connexion avant la mise en quarantaine", async () => {
    const { path } = tempDb();
    writeFileSync(path, "pas une base sqlite");
    const calls: string[] = [];
    const open: OpenDb = async (p) => {
      const ex = await openNode(p);
      return {
        ...ex,
        close: async () => {
          calls.push("close");
          await ex.close();
        },
      };
    };
    const ops: FileOps = {
      ...nodeFileOps,
      quarantine: async (p) => {
        calls.push("quarantine");
        return nodeFileOps.quarantine(p);
      },
    };
    const { db } = await openUserDb(path, ops, open);
    await db.close();
    expect(calls.slice(0, 2)).toEqual(["close", "quarantine"]);
  });

  it("rejoue les migrations après un échec partiel", async () => {
    const { path } = tempDb();
    const first = await openUserDb(path, nodeFileOps, openNode, [MIGRATIONS[0]]);
    await first.db.setSetting("last_game", "mh4u");
    await first.db.close();
    const bad = [MIGRATIONS[0], ["CREATE TABLE ok (x INTEGER)", "THIS IS NOT SQL"]];
    await expect(openUserDb(path, nodeFileOps, openNode, bad)).rejects.toThrow();
    const checkBackup = () => {
      const bak = readFileSync(`${path}.bak-1`).toString("latin1");
      expect(bak).not.toContain("ok2");
      expect(bak).not.toContain("TABLE ok");
      expect(bak).toContain("mh4u");
    };
    checkBackup();
    const fixed = [MIGRATIONS[0], ["CREATE TABLE IF NOT EXISTS ok (x INTEGER)", "CREATE TABLE IF NOT EXISTS ok2 (y INTEGER)"]];
    const second = await openUserDb(path, nodeFileOps, openNode, fixed);
    expect(second.version).toBe(2);
    expect(await second.db.getSetting("last_game")).toBe("mh4u");
    await second.db.close();
    checkBackup();
  });
});

describe("nodeFileOps.listGameDbs", () => {
  it("renvoie [] pour un dossier absent", async () => {
    expect(await nodeFileOps.listGameDbs(join(tmpdir(), "mh-dossier-inexistant-xyz"))).toEqual([]);
  });
});

describe("réglages par jeu", () => {
  it("préfixe les clés par le jeu", async () => {
    const data = new Map<string, string>();
    const fake = {
      getSetting: async (k: string) => data.get(k) ?? null,
      setSetting: async (k: string, v: string) => void data.set(k, v),
    };
    const mh4u = gameSettingsStore(fake, "mh4u");
    const mhgu = gameSettingsStore(fake, "mhgu");
    await mh4u.set("materialSearch.filters", "{}");
    expect(data.get("mh4u:materialSearch.filters")).toBe("{}");
    expect(await mh4u.get("materialSearch.filters")).toBe("{}");
    expect(await mhgu.get("materialSearch.filters")).toBeNull();
  });
});

describe("progression", () => {
  it("lit, écrit, remplace et efface les états", async () => {
    const dir = mkdtempSync(join(tmpdir(), "mh-progress-"));
    const opened = await openUserDb(join(dir, "user.db"), nodeFileOps, openNode);
    try {
      await opened.db.setProgress("mh4u:weapon:1", "goal");
      await opened.db.setProgress("mh4u:weapon:1", "forged");
      await opened.db.setProgress("mh4u:armor:2", "goal");
      expect(await opened.db.getAllProgress()).toEqual(new Map([["mh4u:weapon:1", "forged"], ["mh4u:armor:2", "goal"]]));
      await opened.db.setProgress("mh4u:armor:2", null);
      expect(await opened.db.getAllProgress()).toEqual(new Map([["mh4u:weapon:1", "forged"]]));
    } finally {
      await opened.db.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("progression des quêtes", () => {
  it("conserve l'état « faite » à côté des états de la collection", async () => {
    const { path } = tempDb();
    const { db } = await openUserDb(path, nodeFileOps, openNode);
    await db.setProgress("mh4u:quest:1", "done");
    await db.setProgress("mh4u:weapon:1", "forged");
    const all = await db.getAllProgress();
    expect(all.get("mh4u:quest:1")).toBe("done");
    expect(all.get("mh4u:weapon:1")).toBe("forged");
    await db.close();
  });
});
