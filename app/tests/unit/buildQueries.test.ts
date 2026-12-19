// app/tests/unit/buildQueries.test.ts
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { openGameDb, type GameDb } from "../../src/data/gameDb";
import { loadBuildData, loadRecipe } from "../../src/data/queries/builds";
import { GAME_SETTING_KEYS } from "../../src/data/userDb";
import { addJewel, computeBuild, newBuild, type Talisman } from "../../src/domain/build";
import { fr } from "../../src/i18n/fr";
import { openNodeDb } from "../support/nodeExecutor";
import { nodeFileOps } from "../support/nodeFileOps";

const FIXTURE = join(import.meta.dirname, "..", "fixtures", "test.game.db");

describe("requêtes du constructeur de build", () => {
  let db: GameDb;
  beforeAll(async () => {
    db = await openGameDb(FIXTURE, nodeFileOps, async (p) => openNodeDb(p, { readOnly: true }));
  });
  afterAll(async () => {
    await db.close();
  });

  it("clés de réglages", () => {
    expect(GAME_SETTING_KEYS.savedBuilds).toBe("build.saved");
    expect(GAME_SETTING_KEYS.talismans).toBe("build.talismans");
  });

  it("pièces d'armure : talents, emplacements, défenses, résistances, profil, sexe, rang", async () => {
    const d = await loadBuildData(db);
    expect(d.armor.size).toBe(11);
    expect(d.armor.get("mh4u:armor:1914")).toEqual({
      id: "mh4u:armor:1914", nameFr: "Casque Rathalos", slot: "Head", rank: "HR", defense: 40, maxDefense: 80,
      res: { fire: 3, water: 1, thunder: 0, ice: 0, dragon: -2 }, gender: "Both", hunterType: "Both", slots: 1, jpOnly: false,
      skills: [{ treeId: "mh4u:skilltree:1", points: 2 }],
    });
    expect(d.armor.get("mh4u:armor:9109")).toEqual({
      id: "mh4u:armor:9109", nameFr: "Pièce test 9", slot: "Legs", rank: "HR", defense: null, maxDefense: null,
      res: { fire: null, water: null, thunder: null, ice: null, dragon: null }, gender: "Female", hunterType: "Gunner", slots: 0,
      jpOnly: false, skills: [],
    });
  });

  it("armes, joyaux, arbres et paliers ; pas d'arbre Torse + dans la base de test", async () => {
    const d = await loadBuildData(db);
    expect(d.weapons.size).toBe(10);
    expect(d.weapons.get("mh4u:weapon:6635")).toEqual({
      id: "mh4u:weapon:6635", nameFr: "Lame garde d'élite +", type: "charge_blade", rank: "LR", slots: 1, jpOnly: false,
    });
    expect(d.weapons.get("mh4u:weapon:9000")!.rank).toBeNull();
    expect(d.weapons.get("mh4u:weapon:7000")!.jpOnly).toBe(true);
    expect([...d.decorations.values()]).toEqual([
      { id: "mh4u:decoration:1572", nameFr: "Joyau attaque 1", slots: 1, jpOnly: false, skills: [{ treeId: "mh4u:skilltree:1", points: 1 }] },
      { id: "mh4u:decoration:9200", nameFr: "Joyau test sans recette", slots: 1, jpOnly: false, skills: [] },
    ]);
    expect([...d.trees.values()]).toEqual([
      { id: "mh4u:skilltree:1", nameFr: "Attaque", thresholds: [{ skillId: "mh4u:skill:1", points: 10, nameFr: "Attaque + (P)" }] },
    ]);
    expect(d.torsoUpTreeId).toBeNull();
  });

  it("recettes d'une pièce et d'une arme", async () => {
    expect(await loadRecipe(db, "mh4u:armor:1914")).toEqual({
      create: [{ itemId: "mh4u:item:1", itemName: "Éclat Rathalos", quantity: 3 }], upgrade: [],
    });
    expect(await loadRecipe(db, "mh4u:weapon:9003")).toEqual({
      create: [{ itemId: "mh4u:item:3", itemName: "Minerai de fer (K)", quantity: 10 }],
      upgrade: [{ itemId: "mh4u:item:1", itemName: "Éclat Rathalos", quantity: 1 }, { itemId: "mh4u:item:2", itemName: "Fouet Rathalos", quantity: 1 }],
    });
    expect(await loadRecipe(db, "mh4u:armor:inconnue")).toEqual({ create: [], upgrade: [] });
  });

  it("un build de la base de test active « Attaque + (P) »", async () => {
    const d = await loadBuildData(db);
    const tal: Talisman = { id: "t", name: "", skill1: { treeId: "mh4u:skilltree:1", points: 7 }, skill2: null, slots: 0 };
    const base = newBuild("Test", "Blade", "Male", "b");
    const b = addJewel({ ...base, talismanId: "t", armor: { ...base.armor, Head: "mh4u:armor:1914" } }, "Head", "mh4u:decoration:1572", d, [tal])!;
    const r = computeBuild(b, d, [tal], fr, "fr");
    // Casque 2 + joyau 1 + talisman 7 = 10 : palier « Attaque + (P) » atteint, pas de palier suivant.
    expect(r.trees.map((t) => [t.treeId, t.total, t.next])).toEqual([["mh4u:skilltree:1", 10, null]]);
    expect(r.active.map((s) => [s.skillId, s.nameFr])).toEqual([["mh4u:skill:1", "Attaque + (P)"]]);
    expect(r.defense).toEqual({ base: 40, max: 80 });
    expect(r.res).toEqual({ fire: 3, water: 1, thunder: 0, ice: 0, dragon: -2 });
  });
});
