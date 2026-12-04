import { copyFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { listEntities, loadEntity } from "../../src/data/entities";
import { openGameDb, withLang, type GameDb } from "../../src/data/gameDb";
import { loadCanteenData } from "../../src/data/queries/canteen";
import { loadDamageRules } from "../../src/data/queries/damageRules";
import { loadWeaponRows } from "../../src/data/queries/gearTables";
import { loadMaterialSources } from "../../src/data/queries/materialSources";
import { loadMonsterPage } from "../../src/data/queries/monster";
import { loadMoves } from "../../src/data/queries/moves";
import { loadProgressionData } from "../../src/data/queries/progression";
import { loadQuestDefenses } from "../../src/data/queries/questDefense";
import { loadRangedRules } from "../../src/data/queries/rangedRules";
import { en } from "../../src/i18n/en";
import { fr } from "../../src/i18n/fr";
import { openNodeDb } from "../support/nodeExecutor";
import { nodeFileOps } from "../support/nodeFileOps";

const FIXTURE = join(import.meta.dirname, "..", "fixtures", "test.game.db");

describe("requêtes en anglais (base de test)", () => {
  let db: GameDb;
  beforeAll(async () => {
    db = await openGameDb(FIXTURE, nodeFileOps, async (p) => openNodeDb(p, { readOnly: true }));
  });
  afterAll(async () => {
    await db.close();
  });

  it("les listes donnent le nom anglais, triées en anglais", async () => {
    const enDb = withLang(db, "en");
    const expected = (await db.select<{ id: string; name_en: string }>("SELECT id, name_en FROM items WHERE type NOT IN ('Weapon', 'Armor', 'Decoration') AND jp_only = 0 ORDER BY name_en"))
      .map((r) => ({ id: r.id, nameFr: r.name_en }))
      .sort((a, b) => a.nameFr.localeCompare(b.nameFr, "en"));
    expect(await listEntities(enDb, "item", false)).toEqual(expected);
  });

  it("les sections d'une fiche donnent les noms anglais, le titre garde les deux noms", async () => {
    const [m] = await db.select<{ id: string }>("SELECT monster_id AS id FROM monster_drops LIMIT 1");
    const enView = (await loadEntity(withLang(db, "en"), m.id, en))!;
    const frView = (await loadEntity(db, m.id, fr))!;
    expect(enView.nameFr).toBe(frView.nameFr);
    expect(enView.nameEn).toBe(frView.nameEn);
    const enDrops = enView.sections[0].rows.map((r) => r.label);
    const names = await db.select<{ name_en: string }>(
      "SELECT i.name_en FROM monster_drops d JOIN items i ON i.id = d.item_id WHERE d.monster_id = ?1", [m.id]);
    expect(new Set(enDrops)).toEqual(new Set(names.map((n) => n.name_en)));
  });

  it("le tableau des armes donne les noms anglais", async () => {
    const rows = await loadWeaponRows(withLang(db, "en"), true);
    const names = new Map((await db.select<{ id: string; name_en: string }>("SELECT id, name_en FROM weapons")).map((r) => [r.id, r.name_en]));
    expect(rows.length).toBeGreaterThan(0);
    for (const r of rows) expect(r.nameFr).toBe(names.get(r.id));
  });

  it("en français rien ne change", async () => {
    const rows = await loadWeaponRows(db, true);
    const names = new Map((await db.select<{ id: string; name_fr: string }>("SELECT id, name_fr FROM weapons")).map((r) => [r.id, r.name_fr]));
    for (const r of rows) expect(r.nameFr).toBe(names.get(r.id));
  });
});

const MONSTER = "mh4u:monster:72";
const col = async (db: GameDb, sql: string): Promise<string[]> => (await db.select<{ v: string }>(sql)).map((r) => r.v);

describe("textes du schéma 10 (base de test)", () => {
  let db: GameDb;
  beforeAll(async () => {
    db = await openGameDb(FIXTURE, nodeFileOps, async (p) => openNodeDb(p, { readOnly: true }));
  });
  afterAll(async () => {
    await db.close();
  });

  it("fiche monstre : états, statuts et conditions de drop en anglais", async () => {
    const e = (await loadMonsterPage(withLang(db, "en"), MONSTER))!;
    const f = (await loadMonsterPage(db, MONSTER))!;
    expect(new Set(e.hitzones.map((h) => h.stateFr))).toContain("Enraged");
    expect(new Set(f.hitzones.map((h) => h.stateFr))).toContain("Enragé");
    expect(e.hitzones.map((h) => h.state)).toEqual(f.hitzones.map((h) => h.state));
    expect(new Set(e.weaknesses.map((w) => w.stateFr))).toEqual(new Set(await col(db, `SELECT DISTINCT COALESCE(state_en, state) AS v FROM monster_weakness WHERE monster_id = '${MONSTER}'`)));
    expect(e.statuses.map((s) => s.statusFr)).toEqual(await col(db, `SELECT status_en AS v FROM monster_status WHERE monster_id = '${MONSTER}' ORDER BY rowid`));
    expect(f.statuses.map((s) => s.statusFr)).toEqual(await col(db, `SELECT status_fr AS v FROM monster_status WHERE monster_id = '${MONSTER}' ORDER BY rowid`));
    const conds = (m: typeof e) => m.drops.flatMap((r) => r.groups.map((g) => g.conditionFr));
    expect(conds(e)).toEqual(expect.arrayContaining(["Carve", "Tail Carve", "Break Head"]));
    expect(conds(f)).toEqual(expect.arrayContaining(["Dépecer", "Dépecer queue", "Blesser tête"]));
    expect(e.breakableParts).toContain("Head");
    expect(f.breakableParts).toContain("Tête");
    // Les codes bruts ne changent pas avec la langue.
    expect(e.drops.flatMap((r) => r.groups.map((g) => g.condition))).toEqual(f.drops.flatMap((r) => r.groups.map((g) => g.condition)));
  });

  it("sections d'une fiche : état de hitzone et condition de drop", async () => {
    const view = (await loadEntity(withLang(db, "en"), MONSTER, en))!;
    const labels = view.sections.flatMap((s) => s.rows.map((r) => `${r.label} ${r.detail}`)).join("\n");
    expect(labels).toContain("(Enraged)");
    expect(labels).toMatch(/ · Carve · /);
    const frView = (await loadEntity(db, MONSTER, fr))!;
    const frLabels = frView.sections.flatMap((s) => s.rows.map((r) => `${r.label} ${r.detail}`)).join("\n");
    expect(frLabels).toContain("(Enragé)");
    expect(frLabels).toMatch(/ · Dépecer · /);
  });

  it("récolte et condition de drop d'un objet en anglais", async () => {
    const e = (await loadMaterialSources(withLang(db, "en"), "mh4u:item:1"))!;
    const f = (await loadMaterialSources(db, "mh4u:item:1"))!;
    const labels = (r: typeof e) => r.quests.flatMap((q) => q.sources.map((s) => s.label));
    const [kind] = await db.select<{ kind_fr: string; kind_en: string }>(
      "SELECT DISTINCT kind_fr, kind_en FROM gathering_points WHERE item_id = 'mh4u:item:1'");
    expect(kind).toEqual({ kind_fr: "Minage", kind_en: "Mine" });
    const gathering = (r: typeof e, k: string) => labels(r).filter((l) => l.endsWith(` · ${k}`));
    expect(gathering(e, kind.kind_en).length).toBeGreaterThan(0);
    expect(gathering(e, kind.kind_fr)).toEqual([]);
    expect(gathering(f, kind.kind_fr).length).toBe(gathering(e, kind.kind_en).length);
    expect(gathering(f, kind.kind_en)).toEqual([]);
  });

  it("mode d'un coup", async () => {
    const e = await loadMoves(withLang(db, "en"), "charge_blade");
    const f = await loadMoves(db, "charge_blade");
    expect(e.map((m) => m.modeFr)).toEqual(await col(db, "SELECT mode_en AS v FROM motion_values WHERE kind = 'move' AND weapon_type = 'charge_blade' ORDER BY sort_order, rowid"));
    expect(f.map((m) => m.modeFr)).toEqual(await col(db, "SELECT mode_fr AS v FROM motion_values WHERE kind = 'move' AND weapon_type = 'charge_blade' ORDER BY sort_order, rowid"));
    expect(e.map((m) => m.modeFr)).toContain("Sword mode");
    expect(f.map((m) => m.modeFr)).toContain("Mode épée");
  });

  it("modificateurs, options, tirs et enrobages en anglais", async () => {
    const e = (await loadDamageRules(withLang(db, "en")))!;
    const f = (await loadDamageRules(db))!;
    expect(e.modifiers.map((m) => m.nameFr)).toEqual(await col(db, "SELECT COALESCE(NULLIF(name_en, ''), name_fr) AS v FROM modifiers ORDER BY rowid"));
    expect(f.modifiers.map((m) => m.nameFr)).toEqual(await col(db, "SELECT name_fr AS v FROM modifiers ORDER BY rowid"));
    expect(e.modifiers.map((m) => m.nameFr)).toContain("Demondrug");
    expect(e.options.map((o) => o.nameFr)).toContain("Axe, Element Phial");
    expect(f.options.map((o) => o.nameFr)).toEqual(await col(db, "SELECT name_fr AS v FROM weapon_options ORDER BY rowid"));
    const re = (await loadRangedRules(withLang(db, "en")))!;
    const rf = (await loadRangedRules(db))!;
    expect(re.shots.map((s) => s.nameFr)).toEqual(await col(db, "SELECT name_en AS v FROM ranged_shots ORDER BY rowid"));
    expect(re.coatings.map((c) => c.nameFr)).toContain("Power Coating");
    expect(rf.shots.map((s) => s.nameFr)).toEqual(await col(db, "SELECT name_fr AS v FROM ranged_shots ORDER BY rowid"));
    expect(rf.coatings.map((c) => c.nameFr)).toContain("Fiole de force");
  });

  it("conditions d'ouverture en anglais, français inchangé", async () => {
    const e = (await loadProgressionData(withLang(db, "en")))!;
    const f = (await loadProgressionData(db))!;
    expect(e.conditions.map((c) => c.labelFr)).toContain("Complete “Steak Your Ground”");
    expect(e.conditions.map((c) => c.labelFr)).toContain("Caravan ★2 unlocked");
    expect(f.conditions.map((c) => c.labelFr)).toContain("Terminer « Quête du steak »");
    expect(f.conditions.map((c) => c.labelFr)).toEqual(await col(db, "SELECT label_fr AS v FROM quest_unlocks ORDER BY quest_id, kind, value, label_fr"));
  });

  it("règles de cantine : texte anglais lu dans la valeur", async () => {
    const data = (await loadCanteenData(withLang(db, "en")))!;
    const daily = data.rules.find((r) => r.key === "daily_skill")!;
    expect((daily.value as { text_en: string }).text_en).toBe("A random skill each day (test).");
    expect(daily.source).toBe("test (en)");
    const fdaily = (await loadCanteenData(db))!.rules.find((r) => r.key === "daily_skill")!;
    expect(fdaily.source).toBe(await col(db, "SELECT source AS v FROM food_rules WHERE key = 'daily_skill'").then((v) => v[0]));
  });

  describe("sources anglaises et base plus ancienne", () => {
    const copy = (version: string): string => {
      const path = join(mkdtempSync(join(tmpdir(), "mh-")), "g.game.db");
      copyFileSync(FIXTURE, path);
      const raw = new DatabaseSync(path);
      raw.exec(`UPDATE quest_unlocks SET source_en = 'EN ' || source WHERE source <> '';
        UPDATE star_unlocks SET source_en = 'EN ' || source;
        UPDATE quest_monster_mods SET source_en = 'EN ' || source;
        UPDATE food_rules SET source_en = 'EN ' || source WHERE source <> '';
        UPDATE meta SET value = '${version}' WHERE key = 'schema_version'`);
      raw.close();
      return path;
    };
    const open = (path: string) => openGameDb(path, nodeFileOps, async (p) => openNodeDb(p, { readOnly: true }));

    it("schéma 10 : sources anglaises", async () => {
      const d = withLang(await open(copy("10")), "en");
      const p = (await loadProgressionData(d))!;
      expect(p.conditions.find((c) => c.source === "EN test")).toBeDefined();
      expect(p.starRules.every((r) => r.source.startsWith("EN "))).toBe(true);
      const defs = await loadQuestDefenses(d, MONSTER, true);
      expect(defs.some((q) => q.source === "EN test")).toBe(true);
      expect((await loadCanteenData(d))!.rules.every((r) => r.source === "" || r.source.startsWith("EN "))).toBe(true);
      await d.close();
    });

    it("français : sources françaises", async () => {
      const d = await open(copy("10"));
      expect((await loadProgressionData(d))!.starRules.every((r) => r.source === "test")).toBe(true);
      expect((await loadQuestDefenses(d, MONSTER, true)).some((q) => q.source === "test")).toBe(true);
      await d.close();
    });

    it("schéma 9 en anglais : textes français (repli)", async () => {
      const path = copy("9");
      // Une vraie base 9 n'a aucune colonne _en : une requête qui en lirait une sans garde échouerait ici.
      const raw = new DatabaseSync(path);
      const NEW_EN = new Set(["state_en", "status_en", "condition_en", "source_en", "label_en", "kind_en", "mode_en"]);
      const NEW_NAME_EN = new Set(["modifiers", "weapon_options", "ranged_shots", "ranged_coatings"]);
      let dropped = 0;
      for (const t of raw.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'").all() as { name: string }[]) {
        for (const c of raw.prepare(`PRAGMA table_info("${t.name}")`).all() as { name: string }[]) {
          // Seules les colonnes ajoutées au schéma 10 : name_en, part_en… existent depuis les tables d'origine.
          if (c.name === "name_en" ? !NEW_NAME_EN.has(t.name) : !NEW_EN.has(c.name)) continue;
          try {
            raw.exec(`ALTER TABLE "${t.name}" DROP COLUMN "${c.name}"`);
            dropped += 1;
          } catch {
            // clé primaire ou indexée : on la laisse (rare, ex. noms de tables de liaison)
          }
        }
      }
      raw.close();
      expect(dropped).toBeGreaterThan(10);
      const d = await open(path);
      expect(d.schemaVersion).toBe(9);
      const e = withLang(d, "en");
      expect(e.schemaVersion).toBe(9);
      const m = (await loadMonsterPage(e, MONSTER))!;
      expect(m.hitzones.some((h) => h.stateFr === "Enragé")).toBe(true);
      expect((await loadProgressionData(e))!.starRules.every((r) => r.source === "test")).toBe(true);
      await d.close();
    });
  });
});
