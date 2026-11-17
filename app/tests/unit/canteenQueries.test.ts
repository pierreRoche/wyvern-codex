import { copyFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { openGameDb, type GameDb } from "../../src/data/gameDb";
import { entityNumber, loadCanteenData } from "../../src/data/queries/canteen";
import { openNodeDb } from "../support/nodeExecutor";
import { nodeFileOps } from "../support/nodeFileOps";

const FIXTURE = join(import.meta.dirname, "..", "fixtures", "test.game.db");

describe("données de la cantine", () => {
  let db: GameDb;
  beforeAll(async () => {
    db = await openGameDb(FIXTURE, nodeFileOps, async (p) => openNodeDb(p, { readOnly: true }));
  });
  afterAll(async () => {
    await db.close();
  });

  it("talents, ingrédients, combinaisons, règles et libellés", async () => {
    const data = (await loadCanteenData(db))!;
    expect(data.skills.map((s) => s.id)).toEqual([
      "mh4u:felyne_skill:1", "mh4u:felyne_skill:10", "mh4u:felyne_skill:11", "mh4u:felyne_skill:45",
    ]);
    expect(data.skills[2]).toEqual({
      id: "mh4u:felyne_skill:11", nameFr: "Félyne dépeceur+", nameFrUnverified: false, nameEn: "Felyne Carver (Hi)",
      descriptionFr: "Dépeçage supplémentaire souvent (test).",
      descriptionEn: "Grants a 50% chance to increase the number of times you can carve.",
    });
    expect(data.skills[3]).toMatchObject({ nameFr: "Felyne Polisher", nameFrUnverified: true, descriptionFr: null });
    expect(data.ingredients.map((i) => entityNumber(i.id))).toEqual([1, 2, 5, 6]);
    expect(data.ingredients[1]).toEqual({
      id: "mh4u:food_ingredient:2", category: "Meat", nameFr: "Langue de Popo", nameFrUnverified: false, nameEn: "Popo Tongue", level: 1,
      unlockQuestId: "mh4u:quest:2", unlockQuestNameFr: "Seigneur du ciel",
    });
    expect(data.ingredients[0]).toMatchObject({ unlockQuestId: null, unlockQuestNameFr: null });
    expect(data.combos.map((c) => c.number)).toEqual([1, 5, 8, 25]);
    expect(data.combos[3]).toEqual({
      id: "mh4u:food_combo:25", number: 25, category1: "Fish", category2: "Fish", cooking: "Saute", bonus: "Fire Res Up",
      skills: ["mh4u:felyne_skill:11", null, null],
    });
    expect(data.rules.map((r) => r.key)).toEqual(["bonus_size", "daily_skill", "note:nombre", "skill_chance", "tipsy"]);
    expect(data.rules[4]).toEqual({ key: "tipsy", value: { text_fr: "Effet à vérifier (test)." }, source: "", verified: false });
    expect(data.rules[3].value).toEqual({ basis: "none", thresholds: [{ min: 0, by_slot: [1, 0.5, null] }] });
    expect(data.labels).toHaveLength(6);
    expect(data.labels).toContainEqual({ kind: "category", nameEn: "Meat", nameFr: "Viande", nameFrUnverified: false });
    expect(entityNumber("mh4u:food_combo:84")).toBe(84);
  });

  it("noms français de repli : ingrédients et libellés marqués fallback_en", async () => {
    const path = join(mkdtempSync(join(tmpdir(), "mh-")), "fb.game.db");
    copyFileSync(FIXTURE, path);
    const raw = new DatabaseSync(path);
    raw.exec("INSERT INTO sources (table_name, row_id, source, ref) VALUES "
      + "('food_ingredients', 'mh4u:food_ingredient:6', 'fallback_en', 'name_fr'), "
      + "('food_labels', 'bonus:Attack Up', 'fallback_en', 'name_fr'), "
      + "('food_labels', 'category:Meat', 'unverified', 'name_fr')");
    raw.close();
    const fb = await openGameDb(path, nodeFileOps, async (p) => openNodeDb(p, { readOnly: true }));
    const data = (await loadCanteenData(fb))!;
    expect(data.ingredients.map((i) => i.nameFrUnverified)).toEqual([false, false, false, true]);
    expect(data.labels.filter((l) => l.nameFrUnverified)).toEqual([
      { kind: "bonus", nameEn: "Attack Up", nameFr: "Attaque +", nameFrUnverified: true },
      { kind: "category", nameEn: "Meat", nameFr: "Viande", nameFrUnverified: true },
    ]);
    expect(data.skills.map((s) => s.nameFrUnverified)).toEqual([false, false, false, true]);
    await fb.close();
  });

  it("ancienne base sans tables de cantine : null", async () => {
    const path = join(mkdtempSync(join(tmpdir(), "mh-")), "v6.game.db");
    copyFileSync(FIXTURE, path);
    const raw = new DatabaseSync(path);
    raw.exec("DROP TABLE food_combos; DROP TABLE food_rules; DROP TABLE food_labels; DROP TABLE food_ingredients; "
      + "DROP TABLE felyne_skills; UPDATE meta SET value = '6' WHERE key = 'schema_version'");
    raw.close();
    const old = await openGameDb(path, nodeFileOps, async (p) => openNodeDb(p, { readOnly: true }));
    expect(await loadCanteenData(old)).toBeNull();
    await old.close();
  });
});
