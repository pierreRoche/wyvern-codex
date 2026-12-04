import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { backupFileName, parseUserData, serializeUserData } from "../../src/data/userData";
import { RestoreFailedError, openUserDb } from "../../src/data/userDb";
import type { OpenDb, SqlExecutor } from "../../src/data/executor";
import { openNode } from "../support/nodeExecutor";
import { nodeFileOps } from "../support/nodeFileOps";

const SETTINGS = [{ key: "mh4u:farm.margin", value: "safe" }];
const PROGRESS = [{ entity_id: "mh4u:armor:1", state: "goal", updated_at: "2026-12-04 10:00:00" }];

async function freshDb() {
  const dir = mkdtempSync(join(tmpdir(), "mh-userdata-"));
  return (await openUserDb(join(dir, "user.db"), nodeFileOps, openNode)).db;
}

describe("userData", () => {
  it("fait l'aller-retour sérialisation / lecture", () => {
    const text = serializeUserData(SETTINGS, PROGRESS, new Date(2026, 11, 4));
    expect(text).toContain("\n  ");
    const parsed = parseUserData(text);
    expect(parsed).not.toBeNull();
    expect(parsed?.app).toBe("wyvern-codex");
    expect(parsed?.format).toBe(1);
    expect(parsed?.settings).toEqual(SETTINGS);
    expect(parsed?.progress).toEqual(PROGRESS);
  });

  it("refuse les fichiers invalides", () => {
    const ok = JSON.parse(serializeUserData(SETTINGS, PROGRESS, new Date()));
    expect(parseUserData("pas du json")).toBeNull();
    expect(parseUserData(JSON.stringify({ ...ok, app: "autre" }))).toBeNull();
    expect(parseUserData(JSON.stringify({ ...ok, format: 2 }))).toBeNull();
    expect(parseUserData(JSON.stringify({ ...ok, settings: {} }))).toBeNull();
    expect(parseUserData(JSON.stringify({ ...ok, settings: [{ key: "k" }] }))).toBeNull();
    expect(parseUserData(JSON.stringify({ ...ok, progress: [{ entity_id: "a", state: 1, updated_at: "x" }] }))).toBeNull();
    expect(parseUserData("null")).toBeNull();
  });

  it("nomme la sauvegarde avec la date locale", () => {
    expect(backupFileName(new Date(2026, 11, 4))).toBe("wyvern-codex-sauvegarde-2026-12-04.json");
  });
});

describe("userDb dumpAll / replaceAll / resetGame", () => {
  it("exporte puis remplace tout le contenu", async () => {
    const db = await freshDb();
    await db.setSetting("last_game", "mh4u");
    await db.setProgress("mh4u:a", "goal");
    const dump = await db.dumpAll();
    expect(dump.settings).toEqual([{ key: "last_game", value: "mh4u" }]);
    expect(dump.progress.map((p) => [p.entity_id, p.state])).toEqual([["mh4u:a", "goal"]]);
    await db.replaceAll({
      settings: [{ key: "mh4u:x", value: "1" }],
      progress: [{ entity_id: "mh4u:b", state: "done", updated_at: "2026-01-01 00:00:00" }],
    });
    const after = await db.dumpAll();
    expect(after.settings).toEqual([{ key: "mh4u:x", value: "1" }]);
    expect(after.progress).toEqual([{ entity_id: "mh4u:b", state: "done", updated_at: "2026-01-01 00:00:00" }]);
    await db.close();
  });

  it("réinitialise un seul jeu et garde les réglages globaux", async () => {
    const db = await freshDb();
    for (const k of ["last_game", "always_on_top", "show_hidden_content", "app.language"]) await db.setSetting(k, "v");
    await db.setSetting("mh4u:farm.margin", "safe");
    await db.setSetting("mh3u:farm.margin", "safe");
    await db.setProgress("mh4u:a", "goal");
    await db.setProgress("mh3u:a", "done");
    await db.resetGame("mh4u");
    const dump = await db.dumpAll();
    expect(dump.settings.map((s) => s.key).sort()).toEqual(
      ["always_on_top", "app.language", "last_game", "mh3u:farm.margin", "show_hidden_content"],
    );
    expect(dump.progress.map((p) => p.entity_id)).toEqual(["mh3u:a"]);
    await db.close();
  });

  it("ne confond pas un jeu avec un préfixe de même début ni les jokers LIKE", async () => {
    const db = await freshDb();
    await db.setProgress("mh4u:a", "goal");
    await db.setProgress("mh4ux:a", "goal");
    await db.resetGame("mh4u");
    expect((await db.dumpAll()).progress.map((p) => p.entity_id)).toEqual(["mh4ux:a"]);
    await db.close();
  });
});

describe("resetGame avec jokers LIKE", () => {
  it("n'efface pas les autres clés quand le jeu contient _ ou %", async () => {
    const db = await freshDb();
    for (const game of ["a_b", "axb", "a%", "abc"]) {
      await db.setProgress(`${game}:x`, "goal");
      await db.setSetting(`${game}:s`, "1");
    }
    await db.resetGame("a_b");
    await db.resetGame("a%");
    const dump = await db.dumpAll();
    expect(dump.progress.map((p) => p.entity_id)).toEqual(["abc:x", "axb:x"]);
    expect(dump.settings.map((s) => s.key)).toEqual(["abc:s", "axb:s"]);
    await db.close();
  });
});

describe("replaceAll sûr en cas d'échec", () => {
  const INCOMING = {
    settings: [{ key: "n:1", value: "1" }, { key: "n:2", value: "2" }],
    progress: [{ entity_id: "n:a", state: "done", updated_at: "2026-01-01 00:00:00" }],
  };

  async function failingDb(failOn: (insertCount: number) => boolean, failRestore = false) {
    const dir = mkdtempSync(join(tmpdir(), "mh-userdata-fail-"));
    let inserts = 0;
    let armed = false;
    const open: OpenDb = async (path) => {
      const inner = await openNode(path);
      const ex: SqlExecutor = {
        select: (sql, params) => inner.select(sql, params),
        close: () => inner.close(),
        async execute(sql, params) {
          if (armed && /^INSERT OR REPLACE/.test(sql)) {
            inserts++;
            if (failOn(inserts)) throw new Error("disque plein");
          }
          if (armed && failRestore && /^DELETE FROM settings/.test(sql) && inserts > 0) throw new Error("base verrouillée");
          return inner.execute(sql, params);
        },
      };
      return ex;
    };
    const db = (await openUserDb(join(dir, "user.db"), nodeFileOps, open)).db;
    await db.setSetting("old:s", "v");
    await db.setProgress("old:p", "goal");
    const before = await db.dumpAll();
    armed = true;
    return { db, before };
  }

  it("restaure les données d'origine quand une insertion échoue en cours de route", async () => {
    const { db, before } = await failingDb((n) => n === 2);
    await expect(db.replaceAll(INCOMING)).rejects.toThrow("disque plein");
    expect(await db.dumpAll()).toEqual(before);
    await db.close();
  });

  it("restaure aussi quand la dernière insertion échoue", async () => {
    const { db, before } = await failingDb((n) => n === 3);
    await expect(db.replaceAll(INCOMING)).rejects.toThrow("disque plein");
    expect(await db.dumpAll()).toEqual(before);
    await db.close();
  });

  it("signale RestoreFailedError quand la restauration échoue elle aussi", async () => {
    const { db } = await failingDb((n) => n === 2, true);
    await expect(db.replaceAll(INCOMING)).rejects.toBeInstanceOf(RestoreFailedError);
    await db.close();
  });
});
