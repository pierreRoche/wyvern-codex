import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { listEntities, loadEntity } from "../../src/data/entities";
import { openGameDb, withLang, type GameDb } from "../../src/data/gameDb";
import { loadWeaponRows } from "../../src/data/queries/gearTables";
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
