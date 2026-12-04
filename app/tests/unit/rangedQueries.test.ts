import { copyFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { openGameDb, withLang, type GameDb } from "../../src/data/gameDb";
import { loadDamageRules } from "../../src/data/queries/damageRules";
import { hasRangedTables, loadRangedLoadout, loadRangedRules } from "../../src/data/queries/rangedRules";
import { listComparatorWeapons, RANGED_TYPES, weaponLabel } from "../../src/data/queries/weapon";
import { en } from "../../src/i18n/en";
import { fr } from "../../src/i18n/fr";
import { openNodeDb } from "../support/nodeExecutor";
import { nodeFileOps } from "../support/nodeFileOps";

const FIXTURE = join(import.meta.dirname, "..", "fixtures", "test.game.db");
const open = (path: string) => openGameDb(path, nodeFileOps, async (p) => openNodeDb(p, { readOnly: true }));

describe("requêtes des tirs", () => {
  let db: GameDb;
  beforeAll(async () => {
    db = await open(FIXTURE);
  });
  afterAll(async () => {
    await db.close();
  });

  it("règles de tir : constantes, tirs, enrobages", async () => {
    expect(await hasRangedTables(db)).toBe(true);
    const r = (await loadRangedRules(db))!;
    expect(r.constants).toEqual({
      criticalDistance: { inside: 1, outside: 0.8 },
      bowCharge: { raw: [0.4, 1, 1.5, 1.85], element: [0.7, 0.85, 1, 1.125] },
      rawCorrection: { bow: 1, light_bowgun: 1.3, heavy_bowgun: 1.48 },
      starNote: { bow: "Niveau de charge débloqué par un talent (test).", bowgun: "Munition chargeable avec un talent (test)." },
    });
    expect(r.constantsEstimate).toBe(true);
    expect(r.rawCorrectionEstimate).toBe(false);
    expect(r.shots).toHaveLength(12);
    expect(r.shots.find((s) => s.id === "mh4u:shot:slicing")).toEqual({
      id: "mh4u:shot:slicing", weaponClass: "bowgun", ghs: "Slicing", nameFr: "Munition tranchante", group: "slicing",
      hits: [{ count: 1, mv: 10, fixed: 0, element: null }, { count: 3, mv: 0, fixed: 10, element: null }],
      criticalDistance: false, estimate: false,
    });
    expect(r.shots.find((s) => s.id === "mh4u:shot:pellet_1")!.criticalDistance).toEqual({ inside: 1, outside: 0.5 });
    expect(r.shots.find((s) => s.id === "mh4u:shot:normal_2")!.criticalDistance).toBe(true);
    expect(r.shots.find((s) => s.id === "mh4u:shot:flaming")).toMatchObject({
      hits: [{ count: 1, mv: 5, fixed: 0, element: { type: "fire", mode: "fixed", value: 45 } }], estimate: true,
    });
    expect(r.shots.find((s) => s.id === "mh4u:shot:bow_rapid_2")!.hits[1]).toEqual(
      { count: 1, mv: 4, fixed: 0, element: { type: null, mode: "weapon", value: 0.5 } });
    expect(r.coatings.map((c) => c.id)).toEqual(
      ["mh4u:coating:power", "mh4u:coating:poison", "mh4u:coating:close_range", "mh4u:coating:paint"]);
    expect(r.coatings[0]).toEqual({ id: "mh4u:coating:power", ghs: "Power", nameFr: "Fiole de force", effects: { raw_mult: 1.5 }, estimate: false });
  });

  it("note des tirs étoilés : texte anglais en anglais, français sinon ou si l'anglais est vide", async () => {
    const en = (await loadRangedRules(withLang(db, "en")))!.constants.starNote;
    expect(en).toEqual({ bow: "Charge level unlocked by a skill (test).", bowgun: "Shot loadable with a skill (test)." });
    const path = join(mkdtempSync(join(tmpdir(), "mh-")), "g.game.db");
    copyFileSync(FIXTURE, path);
    const raw = new DatabaseSync(path);
    const row = raw.prepare("SELECT value FROM rules_constants WHERE key = 'ranged_star_note'").get() as { value: string };
    raw.prepare("UPDATE rules_constants SET value = ?1 WHERE key = 'ranged_star_note'").run(JSON.stringify({ ...JSON.parse(row.value), bow_en: "" }));
    raw.close();
    const d = await open(path);
    const mixed = (await loadRangedRules(withLang(d, "en")))!.constants.starNote;
    expect(mixed).toEqual({ bow: "Niveau de charge débloqué par un talent (test).", bowgun: "Shot loadable with a skill (test)." });
    await d.close();
  });

  it("munitions d'une fusarbalète (Dragon libellée « Blast » par GHS) ; niveaux et enrobages d'un arc", async () => {
    const lbg = await loadRangedLoadout(db, "mh4u:weapon:9004");
    expect(lbg.shots.map((s) => [s.position, s.shotId, s.capacity, s.starred])).toEqual([
      [1, "mh4u:shot:normal_2", 4, false], [2, "mh4u:shot:pierce_3", 3, true], [3, "mh4u:shot:pellet_1", 5, false],
      [4, "mh4u:shot:flaming", 3, false], [5, "mh4u:shot:dragon", 1, false], [6, "mh4u:shot:tranq", 2, false],
      [7, "mh4u:shot:slicing", 2, false], [8, "mh4u:shot:blast", 2, true],
    ]);
    expect(lbg.coatingIds).toEqual([]);
    const bow = await loadRangedLoadout(db, "mh4u:weapon:9005");
    expect(bow.shots).toEqual([
      { position: 1, shotId: "mh4u:shot:bow_rapid_2", capacity: null, starred: false },
      { position: 2, shotId: "mh4u:shot:bow_rapid_3", capacity: null, starred: false },
      { position: 3, shotId: "mh4u:shot:bow_spread_3", capacity: null, starred: false },
      { position: 4, shotId: "mh4u:shot:bow_pierce_4", capacity: null, starred: true },
    ]);
    expect(bow.coatingIds).toEqual(["mh4u:coating:power", "mh4u:coating:poison", "mh4u:coating:close_range", "mh4u:coating:paint"]);
    expect(await loadRangedLoadout(db, "mh4u:weapon:9001")).toEqual({ shots: [], coatingIds: [] });
  });

  it("règles du comparateur : portée des modificateurs, règles de tir jointes, estimation du corps à corps inchangée", async () => {
    const r = (await loadDamageRules(db))!;
    expect(r.modifiers.find((m) => m.id === "mh4u:modifier:normal_up")).toMatchObject({
      scope: "ranged", effects: { shot_mult: 1.1, shot_groups: ["normal"] },
    });
    expect(r.modifiers.find((m) => m.id === "mh4u:modifier:attack_up_s")!.scope).toBe("both");
    expect(r.constantsEstimate).toBe(false);
    expect(r.constants.displayMultiplier.light_bowgun).toBe(1.3);
    expect(r.ranged!.shots).toHaveLength(12);
  });

  it("liste du comparateur : corps à corps, arcs et fusarbalètes", async () => {
    expect(RANGED_TYPES).toEqual(["bow", "light_bowgun", "heavy_bowgun"]);
    const list = await listComparatorWeapons(db, false);
    expect(weaponLabel(list.find((w) => w.id === "mh4u:weapon:9004")!, fr)).toBe("Fusarbalète test · Fusarbalète léger");
    expect(weaponLabel(list.find((w) => w.id === "mh4u:weapon:9005")!, fr)).toBe("Arc test · Arc");
    expect(weaponLabel(list.find((w) => w.id === "mh4u:weapon:9006")!, fr)).toBe("Fusarbalète lourde test · Fusarbalète lourd");
    expect(weaponLabel(list.find((w) => w.id === "mh4u:weapon:9005")!, en)).toBe("Arc test · Bow");
    expect(list.some((w) => w.id === "mh4u:weapon:9001")).toBe(true);
  });

  it("marque « estimé » : seules critical_distance et bow_charge comptent ; correction du brut à part ; constante absente = null", async () => {
    const mutate = async (sql: string) => {
      const path = join(mkdtempSync(join(tmpdir(), "mh-")), "m.game.db");
      copyFileSync(FIXTURE, path);
      const raw = new DatabaseSync(path);
      raw.exec(sql);
      raw.close();
      return open(path);
    };
    const run = async (sql: string) => {
      const d = await mutate(sql);
      try {
        return await loadRangedRules(d);
      } finally {
        await d.close();
      }
    };
    const star = await run("UPDATE rules_constants SET estimate = 0 WHERE key = 'bow_charge'; UPDATE rules_constants SET estimate = 1 WHERE key = 'ranged_star_note'");
    expect(star!.constantsEstimate).toBe(false);
    const corr = await run("UPDATE rules_constants SET estimate = 1 WHERE key = 'ranged_raw_correction'");
    expect(corr!.rawCorrectionEstimate).toBe(true);
    expect(corr!.constantsEstimate).toBe(true);
    const charge = await run("UPDATE rules_constants SET estimate = 1 WHERE key = 'critical_distance'; UPDATE rules_constants SET estimate = 0 WHERE key = 'bow_charge'");
    expect(charge!.constantsEstimate).toBe(true);
    expect(await run("DELETE FROM rules_constants WHERE key = 'ranged_raw_correction'")).toBeNull();
  });

  it("base de schéma 7 : pas de règles de tir, modificateurs valables partout", async () => {
    const path = join(mkdtempSync(join(tmpdir(), "mh-")), "v7.game.db");
    copyFileSync(FIXTURE, path);
    const raw = new DatabaseSync(path);
    raw.exec("DROP TABLE weapon_shots; DROP TABLE weapon_coatings; DROP TABLE ranged_shots; DROP TABLE ranged_coatings; "
      + "ALTER TABLE modifiers DROP COLUMN scope; "
      + "DELETE FROM rules_constants WHERE key IN ('critical_distance', 'bow_charge', 'ranged_star_note', 'ranged_raw_correction'); "
      + "UPDATE meta SET value = '7' WHERE key = 'schema_version'");
    raw.close();
    const old = await open(path);
    try {
      expect(await hasRangedTables(old)).toBe(false);
      expect(await loadRangedRules(old)).toBeNull();
      const r = (await loadDamageRules(old))!;
      expect(r.ranged).toBeNull();
      expect(r.modifiers.every((m) => m.scope === "both")).toBe(true);
      expect(r.combos.length).toBeGreaterThan(0);
    } finally {
      await old.close();
    }
  });
});
