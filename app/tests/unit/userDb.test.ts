import { mkdtempSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { MIGRATIONS, openUserDb } from "../../src/data/userDb";
import { openNode } from "../support/nodeExecutor";
import { nodeFileOps } from "../support/nodeFileOps";

function tempDb() {
  const dir = mkdtempSync(join(tmpdir(), "mh-user-"));
  return { dir, path: join(dir, "user.db") };
}

describe("openUserDb", () => {
  it("crée une base neuve et stocke des réglages", async () => {
    const { path } = tempDb();
    const { db, version, recoveredFrom } = await openUserDb(path, nodeFileOps, openNode);
    expect(version).toBe(MIGRATIONS.length);
    expect(recoveredFrom).toBeNull();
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
    await first.db.close();
    const migrations = [MIGRATIONS[0], ["CREATE TABLE extra (x INTEGER)"]];
    const second = await openUserDb(path, nodeFileOps, openNode, migrations);
    expect(second.version).toBe(2);
    expect(await nodeFileOps.exists(`${path}.bak-1`)).toBe(true);
    await second.db.close();
    const check = await openNode(path);
    const rows = await check.select("SELECT name FROM sqlite_master WHERE name = 'extra'");
    expect(rows).toHaveLength(1);
    await check.close();
  });

  it("met un fichier corrompu en quarantaine", async () => {
    const { path } = tempDb();
    writeFileSync(path, "pas une base sqlite");
    const { db, recoveredFrom } = await openUserDb(path, nodeFileOps, openNode);
    expect(recoveredFrom).not.toBeNull();
    expect(await nodeFileOps.exists(recoveredFrom as string)).toBe(true);
    await db.setSetting("last_game", "mh4u");
    expect(await db.getSetting("last_game")).toBe("mh4u");
    await db.close();
  });
});
