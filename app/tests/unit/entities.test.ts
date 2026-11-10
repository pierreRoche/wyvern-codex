import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ENTITY_TABLES, formatValue, kindOfId, listEntities, loadEntity } from "../../src/data/entities";
import { openGameDb, type GameDb } from "../../src/data/gameDb";
import { openNodeDb } from "../support/nodeExecutor";
import { nodeFileOps } from "../support/nodeFileOps";

const FIXTURE = join(import.meta.dirname, "..", "fixtures", "test.game.db");

describe("kindOfId", () => {
  it("reconnaît les types navigables", () => {
    expect(kindOfId("mh4u:monster:72")).toBe("monster");
    expect(kindOfId("mh4u:armor:1914")).toBeNull();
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
    const view = await loadEntity(db, "mh4u:monster:72");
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

  it("charge une arme avec parente et matériaux", async () => {
    const view = await loadEntity(db, "mh4u:weapon:6635");
    const parent = view!.sections.find((s) => s.title === "Arme parente")!;
    expect(parent.rows.map((r) => r.id)).toContain("mh4u:weapon:6634");
    const mats = view!.sections.find((s) => s.title === "Matériaux")!;
    expect(mats.rows.map((r) => r.id)).toContain("mh4u:item:1");
  });

  it("garde les sections vides et formate les NULL", async () => {
    const view = await loadEntity(db, "mh4u:weapon:6634");
    expect(view!.sections.find((s) => s.title === "Arme parente")!.rows).toEqual([]);
    expect(view!.fields.some(([k, v]) => k === "parent_id" && v === "—")).toBe(true);
  });

  it("renvoie null pour un id inconnu ou non navigable", async () => {
    expect(await loadEntity(db, "mh4u:monster:999")).toBeNull();
    expect(await loadEntity(db, "mh4u:armor:1914")).toBeNull();
  });

  it("liste par type, triée, avec ou sans contenu masqué", async () => {
    const visible = await listEntities(db, "weapon", false);
    const all = await listEntities(db, "weapon", true);
    expect(visible.map((e) => e.id)).not.toContain("mh4u:weapon:7000");
    expect(all.map((e) => e.id)).toContain("mh4u:weapon:7000");
    const names = all.map((e) => e.nameFr);
    expect(names).toEqual([...names].sort());
    const items = await listEntities(db, "item", true);
    expect(items.length).toBeGreaterThan(0);
    expect((await listEntities(db, "monster", false)).map((e) => e.nameFr)).toContain("Rathalos");
  });
});
