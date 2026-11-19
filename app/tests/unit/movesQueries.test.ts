// app/tests/unit/movesQueries.test.ts — coups exacts et défense de quête lus dans la base de test.
import { copyFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { openGameDb, type GameDb } from "../../src/data/gameDb";
import { loadDamageRules } from "../../src/data/queries/damageRules";
import { hasMoveColumns, loadMoves } from "../../src/data/queries/moves";
import { hasQuestMods, loadQuestDefenses } from "../../src/data/queries/questDefense";
import { openNodeDb } from "../support/nodeExecutor";
import { nodeFileOps } from "../support/nodeFileOps";

const FIXTURE = join(import.meta.dirname, "..", "fixtures", "test.game.db");
const open = (path: string) => openGameDb(path, nodeFileOps, async (p) => openNodeDb(p, { readOnly: true }));

describe("coups exacts et défense de quête", () => {
  let db: GameDb;
  beforeAll(async () => {
    db = await open(FIXTURE);
  });
  afterAll(async () => {
    await db.close();
  });

  it("coups d'un type d'arme, dans l'ordre d'affichage ; type sans coup → liste vide", async () => {
    expect(await hasMoveColumns(db)).toBe(true);
    const cb = await loadMoves(db, "charge_blade");
    expect(cb.map((m) => m.id)).toEqual(["mh4u:move:cb_sword_forward_slash", "mh4u:move:cb_sword_double", "mh4u:move:cb_axe_amped"]);
    expect(cb[0]).toEqual({
      id: "mh4u:move:cb_sword_forward_slash", weaponType: "charge_blade", nameFr: "Coup avant", hits: [{ mv: 22, type: "cut" }],
      elementMult: 1, isReference: false, estimate: false, modeFr: "Mode épée", sortOrder: 1, nameToConfirm: false,
    });
    expect(cb[2]).toMatchObject({ modeFr: "Mode hache", sortOrder: 3, nameToConfirm: true, estimate: true, elementMult: 1.5 });
    expect((await loadMoves(db, "dual_blades")).map((m) => m.hits.length)).toEqual([3]);
    expect(await loadMoves(db, "hammer")).toEqual([]);
  });

  it("règles du comparateur : les coups ne sont pas des combos", async () => {
    const r = (await loadDamageRules(db))!;
    expect(r.combos.map((c) => c.id)).toEqual(["mh4u:combo:charge_blade_sword", "mh4u:combo:charge_blade_axe", "mh4u:combo:dual_blades_combo"]);
  });

  it("quêtes d'un monstre avec leur défense ; quête masquée ; monstre sans quête", async () => {
    expect(await hasQuestMods(db)).toBe(true);
    expect(await loadQuestDefenses(db, "mh4u:monster:72", false)).toEqual([
      { questId: "mh4u:quest:2", nameFr: "Seigneur du ciel", hub: "guild", stars: 8, rank: "G", unstable: false,
        defense: 0.7, hp: 5000, attack: 1.5, estimate: false, source: "test" },
      { questId: "mh4u:quest:5", nameFr: "Le dragon noir", hub: "caravan", stars: 10, rank: "HR", unstable: true,
        defense: null, hp: null, attack: null, estimate: false, source: null },
    ]);
    expect((await loadQuestDefenses(db, "mh4u:monster:72", true)).map((q) => q.questId)).toEqual(["mh4u:quest:2", "mh4u:quest:5", "mh4u:quest:3"]);
    expect(await loadQuestDefenses(db, "mh4u:monster:900", false)).toMatchObject([{ questId: "mh4u:quest:5", defense: 0.5, estimate: true }]);
    expect(await loadQuestDefenses(db, "mh4u:monster:999", true)).toEqual([]);
  });

  it("base de schéma 8 : aucun coup, combos lus, quêtes listées sans défense", async () => {
    const path = join(mkdtempSync(join(tmpdir(), "mh-")), "v8.game.db");
    copyFileSync(FIXTURE, path);
    const raw = new DatabaseSync(path);
    raw.exec("DELETE FROM motion_values WHERE kind = 'move'; ALTER TABLE motion_values DROP COLUMN kind; "
      + "ALTER TABLE motion_values DROP COLUMN mode_fr; ALTER TABLE motion_values DROP COLUMN sort_order; "
      + "ALTER TABLE motion_values DROP COLUMN name_to_confirm; DROP TABLE quest_monster_mods; "
      + "UPDATE meta SET value = '8' WHERE key = 'schema_version'");
    raw.close();
    const old = await open(path);
    try {
      expect(await hasMoveColumns(old)).toBe(false);
      expect(await hasQuestMods(old)).toBe(false);
      expect(await loadMoves(old, "charge_blade")).toEqual([]);
      expect((await loadDamageRules(old))!.combos).toHaveLength(3);
      const quests = await loadQuestDefenses(old, "mh4u:monster:72", false);
      expect(quests.map((q) => [q.questId, q.defense])).toEqual([["mh4u:quest:2", null], ["mh4u:quest:5", null]]);
    } finally {
      await old.close();
    }
  });
});
