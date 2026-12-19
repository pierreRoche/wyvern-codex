import { copyFileSync, mkdtempSync, rmSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ENTITY_TABLES, formatValue, kindOfId, listEntities, loadEntity } from "../../src/data/entities";
import { openGameDb, withLang, type GameDb } from "../../src/data/gameDb";
import { en } from "../../src/i18n/en";
import { fr } from "../../src/i18n/fr";
import { openNodeDb } from "../support/nodeExecutor";
import { nodeFileOps } from "../support/nodeFileOps";

const FIXTURE = join(import.meta.dirname, "..", "fixtures", "test.game.db");

describe("kindOfId", () => {
  it("reconnaît les types navigables", () => {
    expect(kindOfId("mh4u:monster:72")).toBe("monster");
    expect(kindOfId("mh4u:armor:1914")).toBe("armor");
    expect(kindOfId("mh4u:location:4")).toBeNull();
    expect(kindOfId("n'importe quoi")).toBeNull();
  });
  it("a une table par type", () => {
    expect(ENTITY_TABLES.weapon).toBe("weapons");
  });
});

describe("formatValue", () => {
  it("remplace le vide par un tiret long", () => {
    expect(formatValue(null)).toBe("—");
    expect(formatValue("")).toBe("—");
    expect(formatValue(undefined)).toBe("—");
    expect(formatValue(0)).toBe("0");
  });
});

describe("fiches et listes sur la base de test", () => {
  let db: GameDb;
  beforeAll(async () => {
    db = await openGameDb(FIXTURE, nodeFileOps, async (p) => openNodeDb(p, { readOnly: true }));
  });
  afterAll(async () => {
    await db.close();
  });

  it("charge la fiche d'un monstre", async () => {
    const view = await loadEntity(db, "mh4u:monster:72", fr);
    expect(view).not.toBeNull();
    expect(view!.kind).toBe("monster");
    expect(view!.nameFr).toBe("Rathalos");
    expect(view!.fields).toContainEqual(["name_fr", "Rathalos"]);
    const drops = view!.sections.find((s) => s.title === "Drops")!;
    const row = drops.rows.find((r) => r.id === "mh4u:item:2" && r.detail?.includes("48 %"));
    expect(row).toBeDefined();
    expect(row!.detail).toContain("G");
    const hit = view!.sections.find((s) => s.title === "Hitzones")!;
    expect(hit.rows.some((r) => r.label.includes("Tête"))).toBe(true);
  });

  it("mentions des lignes dans la langue demandée (clé de section stable)", async () => {
    const view = await loadEntity(db, "mh4u:monster:72", en);
    expect(view!.sections.map((s) => s.key)).toEqual(["drops", "quests", "hitzones"]);
    expect(view!.sections.find((s) => s.key === "quests")!.rows[0].detail).toMatch(/^drop rank /);
    expect(view!.sections.find((s) => s.key === "hitzones")!.rows[0].detail).toMatch(/^cut .* · impact .* · shot /);
  });

  it("pourcentages : « 12 % » en français, « 12% » en anglais", async () => {
    const drops = (view: Awaited<ReturnType<typeof loadEntity>>) => view!.sections.find((s) => s.key === "drops")!.rows.map((r) => r.detail ?? "");
    const frDrops = drops(await loadEntity(db, "mh4u:monster:72", fr));
    const enDrops = drops(await loadEntity(withLang(db, "en"), "mh4u:monster:72", en));
    expect(frDrops.length).toBeGreaterThan(0);
    expect(frDrops.every((d) => / % ×/.test(d))).toBe(true);
    expect(enDrops.every((d) => /\d% ×/.test(d) && !/ %/.test(d))).toBe(true);
  });

  it("charge une arme avec parente et matériaux", async () => {
    const view = await loadEntity(db, "mh4u:weapon:6635", fr);
    const parent = view!.sections.find((s) => s.title === "Arme parente")!;
    expect(parent.rows.map((r) => r.id)).toContain("mh4u:weapon:6634");
    const mats = view!.sections.find((s) => s.title === "Matériaux")!;
    expect(mats.rows.map((r) => r.id)).toContain("mh4u:item:1");
  });

  it("garde les sections vides et formate les NULL", async () => {
    const view = await loadEntity(db, "mh4u:weapon:6634", fr);
    expect(view!.sections.find((s) => s.title === "Arme parente")!.rows).toEqual([]);
    expect(view!.fields.some(([k, v]) => k === "parent_id" && v === "—")).toBe(true);
  });

  it("renvoie null pour un id inconnu ou non navigable", async () => {
    expect(await loadEntity(db, "mh4u:monster:999", fr)).toBeNull();
    expect(await loadEntity(db, "mh4u:location:4", fr)).toBeNull();
  });

  it("fiche d'une pièce d'armure : set, talents, matériaux ; listée parmi les armures", async () => {
    const e = (await loadEntity(db, "mh4u:armor:9100", fr))!;
    expect(e.kind).toBe("armor");
    expect(e.sections.map((s) => s.title)).toEqual(["Set", "Talents", "Matériaux"]);
    expect(e.sections[2].rows.map((r) => [r.id, r.detail])).toEqual([["mh4u:item:2", "×2"]]);
    expect((await listEntities(db, "armor", false)).map((a) => a.id)).toContain("mh4u:armor:9100");
  });

  it("liste par type, triée, avec ou sans contenu masqué", async () => {
    const visible = await listEntities(db, "weapon", false);
    const all = await listEntities(db, "weapon", true);
    expect(visible.map((e) => e.id)).not.toContain("mh4u:weapon:7000");
    expect(all.map((e) => e.id)).toContain("mh4u:weapon:7000");
    const names = all.map((e) => e.nameFr);
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b, "fr")));
    expect((await listEntities(db, "monster", false)).map((e) => e.nameFr)).toContain("Rathalos");
  });

  it("trie en français : É près de E, pas après Z", async () => {
    const items = (await listEntities(db, "item", true)).map((e) => e.nameFr);
    expect(items).toEqual([...items].sort((a, b) => a.localeCompare(b, "fr")));
    expect(items).toContain("Éclat Rathalos");
    // "Éclat" se place avant "Fouet" (E < F), alors qu'un tri binaire le mettrait en dernier.
    expect(items.indexOf("Éclat Rathalos")).toBeLessThan(items.indexOf("Fouet Rathalos"));
  });

  it("filtre les quêtes masquées", async () => {
    expect((await listEntities(db, "quest", false)).map((e) => e.id)).not.toContain("mh4u:quest:3");
    expect((await listEntities(db, "quest", true)).map((e) => e.id)).toContain("mh4u:quest:3");
  });

  it("filtre les objets masqués et exclut armes, armures et décorations", async () => {
    const def = (await listEntities(db, "item", false)).map((e) => e.id);
    expect(def).not.toContain("mh4u:item:7000");
    for (const showHidden of [false, true]) {
      const ids = (await listEntities(db, "item", showHidden)).map((e) => e.id);
      for (const bad of ["mh4u:item:6634", "mh4u:item:1914", "mh4u:item:1572", "mh4u:item:7000"]) expect(ids).not.toContain(bad);
      expect(ids).toContain("mh4u:item:1");
    }
  });

  it("charge une quête, un talent et un objet", async () => {
    expect((await loadEntity(db, "mh4u:quest:2", fr))!.kind).toBe("quest");
    expect((await loadEntity(db, "mh4u:skill:1", fr))!.kind).toBe("skill");
    const item = await loadEntity(db, "mh4u:item:1", fr);
    expect(item!.kind).toBe("item");
    expect(item!.nameFr).toBe("Éclat Rathalos");
  });

  it("fiche d'arbre de talent : talents activés, pièces d'armure et joyaux, avec leurs liens", async () => {
    expect(kindOfId("mh4u:skilltree:1")).toBe("skilltree");
    const view = (await loadEntity(db, "mh4u:skilltree:1", fr))!;
    expect(view.kind).toBe("skilltree");
    expect(view.nameFr).toBe("Attaque");
    const rows = (title: string) => view.sections.find((s) => s.title === title)!.rows;
    expect(rows("Talents activés")).toEqual([{ id: "mh4u:skill:1", label: "Attaque + (P)", detail: "+10 points" }]);
    expect(rows("Pièces d'armure")[0]).toMatchObject({ id: "mh4u:armor:1914", detail: "+2" });
    expect(rows("Joyaux")[0]).toMatchObject({ id: "mh4u:item:1572", label: "Joyau attaque 1", detail: "+1" });
  });

  it("les talents d'une armure et l'arbre d'un talent mènent à la fiche d'arbre", async () => {
    const armor = (await loadEntity(db, "mh4u:armor:1914", fr))!;
    expect(armor.sections.find((s) => s.title === "Talents")!.rows[0].id).toBe("mh4u:skilltree:1");
    const skill = (await loadEntity(db, "mh4u:skill:1", fr))!;
    expect(skill.sections.find((s) => s.title === "Arbre de talent")!.rows[0].id).toBe("mh4u:skilltree:1");
  });

  it("liste des talents : nom de l'arbre entre parenthèses, en français et en anglais", async () => {
    expect(await listEntities(db, "skill", false)).toContainEqual({ id: "mh4u:skill:1", nameFr: "Attaque + (P) (Attaque)" });
    expect(await listEntities(withLang(db, "en"), "skill", false)).toContainEqual({ id: "mh4u:skill:1", nameFr: "Attack Up (S) (Attack)" });
  });

  it("objectif FR absent : repli sur l'objectif anglais", async () => {
    const view = await loadEntity(db, "mh4u:quest:3", fr);
    const en = view!.fields.find(([k]) => k === "goal_en")![1];
    expect(en).not.toBe("—");
    expect(view!.fields).toContainEqual(["goal_fr", en]);
  });
});

describe("boîte sub des récompenses", () => {
  let dir: string;
  let db: GameDb;
  beforeAll(async () => {
    dir = mkdtempSync(join(tmpdir(), "mh-sub-"));
    const path = join(dir, "copy.game.db");
    copyFileSync(FIXTURE, path);
    const raw = new DatabaseSync(path);
    raw.prepare(
      "INSERT INTO quest_rewards (id, quest_id, slot, item_id, percentage, quantity) VALUES ('mh4u:qreward:1:sub:1:1:100', 'mh4u:quest:1', 'sub', 'mh4u:item:1', 100, 1)",
    ).run();
    raw.close();
    db = await openGameDb(path, nodeFileOps, async (p) => openNodeDb(p, { readOnly: true }));
  });
  afterAll(async () => {
    await db.close();
    rmSync(dir, { recursive: true, force: true });
  });

  it("n'affiche la boîte sub que si la quête a un sous-objectif (fiche quête)", async () => {
    const noSub = await loadEntity(db, "mh4u:quest:1", fr);
    expect(noSub!.sections.find((s) => s.title === "Récompenses")!.rows).toEqual([]);
    const withSub = await loadEntity(db, "mh4u:quest:2", fr);
    expect(withSub!.sections.find((s) => s.title === "Récompenses")!.rows.some((r) => r.detail?.startsWith("boîte sub"))).toBe(true);
  });

  it("idem depuis la fiche objet", async () => {
    const item = await loadEntity(db, "mh4u:item:1", fr);
    const ids = item!.sections.find((s) => s.title === "Récompenses de quête")!.rows.map((r) => r.id);
    expect(ids).not.toContain("mh4u:quest:1");
    expect(ids).toContain("mh4u:quest:2");
  });
});
