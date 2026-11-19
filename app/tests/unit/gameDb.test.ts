import { copyFileSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import { IncompatibleGameDb, MissingGameDb, openGameDb } from "../../src/data/gameDb";
import { openNodeDb, type SpyExecutor } from "../support/nodeExecutor";
import { nodeFileOps } from "../support/nodeFileOps";

const FIXTURE = join(import.meta.dirname, "..", "fixtures", "test.game.db");

describe("openGameDb", () => {
  it("ouvre la base de test et lit le jeu", async () => {
    const db = await openGameDb(FIXTURE, nodeFileOps, async (p) => openNodeDb(p, { readOnly: true }));
    expect(db.game).toBe("mh4u");
    const rows = await db.select<{ name_fr: string }>("SELECT name_fr FROM monsters WHERE id = ?1", ["mh4u:monster:72"]);
    expect(rows[0].name_fr).toBe("Rathalos");
    await db.close();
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
    expect(error.expected).toBe("9");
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
