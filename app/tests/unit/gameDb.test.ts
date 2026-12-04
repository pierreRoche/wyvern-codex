import { copyFileSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import { IncompatibleGameDb, MissingGameDb, loc, locText, openGameDb, withLang, type GameDb } from "../../src/data/gameDb";
import { openNodeDb, type SpyExecutor } from "../support/nodeExecutor";
import { nodeFileOps } from "../support/nodeFileOps";

const FIXTURE = join(import.meta.dirname, "..", "fixtures", "test.game.db");

describe("openGameDb", () => {
  it("ouvre la base de test et lit le jeu", async () => {
    const db = await openGameDb(FIXTURE, nodeFileOps, async (p) => openNodeDb(p, { readOnly: true }));
    expect(db.game).toBe("mh4u");
    expect(db.lang).toBe("fr");
    const rows = await db.select<{ name_fr: string }>("SELECT name_fr FROM monsters WHERE id = ?1", ["mh4u:monster:72"]);
    expect(rows[0].name_fr).toBe("Rathalos");
    await db.close();
  });

  it("langue de la base", () => {
    const sample = (expr: string, frValue: string, enValue: string) =>
      (new DatabaseSync(":memory:").prepare(`SELECT ${expr} AS v FROM (SELECT ? AS name_fr, ? AS name_en)`).get(frValue, enValue) as { v: string }).v;

    expect(sample(loc({ lang: "en" }, "name"), "Grand Jaggi", "Great Jaggi")).toBe("Great Jaggi");
    expect(sample(loc({ lang: "fr" }, "name"), "Grand Jaggi", "Great Jaggi")).toBe("Grand Jaggi");
    expect(sample(loc({}, "name"), "Grand Jaggi", "Great Jaggi")).toBe("Grand Jaggi");
    expect(sample(loc({ lang: "en" }, "name"), "Nom", "")).toBe("Nom");
    expect(loc({ lang: "en" }, "i.name")).toBe("COALESCE(NULLIF(i.name_en, ''), i.name_fr)");
  });

  it("locText : français, anglais sur schéma 10, anglais sur schéma 9, repli brut", () => {
    const sample = (expr: string, row: { fr: string | null; en: string | null; raw: string | null }) =>
      (new DatabaseSync(":memory:").prepare(`SELECT ${expr} AS v FROM (SELECT ? AS state_fr, ? AS state_en, ? AS state)`).get(row.fr, row.en, row.raw) as { v: string | null }).v;
    const row = { fr: "Enragé", en: "Enraged", raw: "enraged" };
    expect(sample(locText({ lang: "fr", schemaVersion: 10 }, "state_fr", "state_en", "state"), row)).toBe("Enragé");
    expect(sample(locText({ lang: "en", schemaVersion: 10 }, "state_fr", "state_en", "state"), row)).toBe("Enraged");
    expect(sample(locText({ lang: "en", schemaVersion: 9 }, "state_fr", "state_en", "state"), row)).toBe("Enragé");
    expect(sample(locText({ lang: "en" }, "state_fr", "state_en", "state"), row)).toBe("Enragé");
    expect(sample(locText({ lang: "en", schemaVersion: 10 }, "state_fr", "state_en", "state"), { ...row, en: "" })).toBe("Enragé");
    expect(sample(locText({ lang: "en", schemaVersion: 10 }, "state_fr", "state_en", "state"), { fr: null, en: null, raw: "enraged" })).toBe("enraged");
    expect(sample(locText({ lang: "fr", schemaVersion: 10 }, "state_fr", "state_en", "state"), { fr: null, en: "Enraged", raw: "enraged" })).toBe("enraged");
    expect(locText({ lang: "en", schemaVersion: 10 }, "a_fr", "a_en")).toBe("COALESCE(NULLIF(a_en, ''), a_fr)");
    expect(locText({ lang: "fr", schemaVersion: 10 }, "a_fr", "a_en")).toBe("a_fr");
  });

  it("schemaVersion est lu dans meta et gardé par withLang", async () => {
    const db = await openGameDb(FIXTURE, nodeFileOps, async (p) => openNodeDb(p, { readOnly: true }));
    expect(db.schemaVersion).toBe(10);
    expect(withLang(db, "en").schemaVersion).toBe(10);
    await db.close();
  });

  it("withLang garde la connexion et change d'objet seulement si la langue change", async () => {
    const calls: string[] = [];
    const base: GameDb = {
      game: "mh4u",
      lang: "fr",
      schemaVersion: 10,
      select: async (sql) => { calls.push(sql); return []; },
      close: async () => { calls.push("close"); },
    };
    expect(withLang(base, "fr")).toBe(base);
    const enDb = withLang(base, "en");
    expect(enDb).not.toBe(base);
    expect(enDb.lang).toBe("en");
    expect(enDb.game).toBe("mh4u");
    await enDb.select("SELECT 1");
    await enDb.close();
    expect(calls).toEqual(["SELECT 1", "close"]);
  });

  it("refuse une base absente sans la créer", async () => {
    const path = join(mkdtempSync(join(tmpdir(), "mh-")), "absente.game.db");
    await expect(openGameDb(path, nodeFileOps, async (p) => openNodeDb(p))).rejects.toBeInstanceOf(MissingGameDb);
    expect(await nodeFileOps.exists(path)).toBe(false);
  });

  it("refuse une version de schéma différente", async () => {
    const path = join(mkdtempSync(join(tmpdir(), "mh-")), "v1.game.db");
    copyFileSync(FIXTURE, path);
    const raw = new DatabaseSync(path);
    raw.prepare("UPDATE meta SET value = '1' WHERE key = 'schema_version'").run();
    raw.close();
    const error = await openGameDb(path, nodeFileOps, async (p) => openNodeDb(p)).catch((e) => e);
    expect(error).toBeInstanceOf(IncompatibleGameDb);
    expect(error.found).toBe("1");
    expect(error.expected).toBe("10");
  });

  it("accepte encore une base de schéma 5 (sans tables de déblocage)", async () => {
    const path = join(mkdtempSync(join(tmpdir(), "mh-")), "v5.game.db");
    copyFileSync(FIXTURE, path);
    const raw = new DatabaseSync(path);
    raw.exec("DROP TABLE quest_unlocks; DROP TABLE star_unlocks; UPDATE meta SET value = '5' WHERE key = 'schema_version'");
    raw.close();
    const db = await openGameDb(path, nodeFileOps, async (p) => openNodeDb(p, { readOnly: true }));
    expect(db.game).toBe("mh4u");
    await db.close();
  });

  it("accepte encore une base de schéma 6 (sans tables de cantine)", async () => {
    const path = join(mkdtempSync(join(tmpdir(), "mh-")), "v6.game.db");
    copyFileSync(FIXTURE, path);
    const raw = new DatabaseSync(path);
    raw.exec("DROP TABLE food_combos; DROP TABLE food_rules; DROP TABLE food_labels; DROP TABLE food_ingredients; "
      + "DROP TABLE felyne_skills; UPDATE meta SET value = '6' WHERE key = 'schema_version'");
    raw.close();
    const db = await openGameDb(path, nodeFileOps, async (p) => openNodeDb(p, { readOnly: true }));
    expect(db.game).toBe("mh4u");
    await db.close();
  });

  it("accepte encore une base de schéma 7 (sans tables de tir)", async () => {
    const path = join(mkdtempSync(join(tmpdir(), "mh-")), "v7.game.db");
    copyFileSync(FIXTURE, path);
    const raw = new DatabaseSync(path);
    raw.exec("DROP TABLE weapon_shots; DROP TABLE weapon_coatings; DROP TABLE ranged_shots; DROP TABLE ranged_coatings; "
      + "ALTER TABLE modifiers DROP COLUMN scope; UPDATE meta SET value = '7' WHERE key = 'schema_version'");
    raw.close();
    const db = await openGameDb(path, nodeFileOps, async (p) => openNodeDb(p, { readOnly: true }));
    expect(db.game).toBe("mh4u");
    await db.close();
  });

  it("accepte encore une base de schéma 8 (sans coups exacts ni défense de quête)", async () => {
    const path = join(mkdtempSync(join(tmpdir(), "mh-")), "v8.game.db");
    copyFileSync(FIXTURE, path);
    const raw = new DatabaseSync(path);
    raw.exec("DELETE FROM motion_values WHERE kind = 'move'; ALTER TABLE motion_values DROP COLUMN kind; "
      + "ALTER TABLE motion_values DROP COLUMN mode_fr; ALTER TABLE motion_values DROP COLUMN sort_order; "
      + "ALTER TABLE motion_values DROP COLUMN name_to_confirm; DROP TABLE quest_monster_mods; "
      + "UPDATE meta SET value = '8' WHERE key = 'schema_version'");
    raw.close();
    const db = await openGameDb(path, nodeFileOps, async (p) => openNodeDb(p, { readOnly: true }));
    expect(db.game).toBe("mh4u");
    await db.close();
  });

  it("ferme la base quand le schéma est incompatible", async () => {
    const path = join(mkdtempSync(join(tmpdir(), "mh-")), "v1.game.db");
    copyFileSync(FIXTURE, path);
    const raw = new DatabaseSync(path);
    raw.prepare("UPDATE meta SET value = '1' WHERE key = 'schema_version'").run();
    raw.close();
    const opened: SpyExecutor[] = [];
    const closed: number[] = [];
    const open = async (p: string) => {
      const ex = openNodeDb(p);
      const close = ex.close;
      ex.close = async () => { closed.push(1); await close(); };
      opened.push(ex);
      return ex;
    };
    await expect(openGameDb(path, nodeFileOps, open)).rejects.toBeInstanceOf(IncompatibleGameDb);
    expect(opened).toHaveLength(1);
    expect(closed).toHaveLength(1);
  });

  it("ferme la base quand la lecture de meta échoue", async () => {
    const path = join(mkdtempSync(join(tmpdir(), "mh-")), "corrompue.game.db");
    writeFileSync(path, "pas une base sqlite");
    const closed: number[] = [];
    const open = async (p: string) => {
      const ex = openNodeDb(p);
      const close = ex.close;
      ex.close = async () => { closed.push(1); await close(); };
      return ex;
    };
    await expect(openGameDb(path, nodeFileOps, open)).rejects.toThrow();
    expect(closed).toHaveLength(1);
  });
});
