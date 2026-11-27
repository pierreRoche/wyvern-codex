import { existsSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { openGameDb, type GameDb } from "../../src/data/gameDb";
import { loadMaterialSources } from "../../src/data/queries/materialSources";
import { extraRandom, isRandomQuest, parseRandomOverrides, setRandomOverride } from "../../src/domain/randomQuests";
import { openNodeDb } from "../support/nodeExecutor";
import { nodeFileOps } from "../support/nodeFileOps";

describe("quêtes à apparition aléatoire", () => {
  it("défaut de la base, corrigé par le joueur", () => {
    expect(isRandomQuest("q", true, {})).toBe(true);
    expect(isRandomQuest("q", true, { q: false })).toBe(false);
    expect(isRandomQuest("q", false, { q: true })).toBe(true);
    expect(isRandomQuest("q", false, undefined)).toBe(false);
  });
  it("revenir au défaut efface la correction", () => {
    const o = setRandomOverride({}, "q", false, true);
    expect(o).toEqual({ q: false });
    expect(setRandomOverride(o, "q", true, true)).toEqual({});
    expect(setRandomOverride({}, "r", true, false)).toEqual({ r: true });
  });
  it("lecture de extra et du réglage", () => {
    expect(extraRandom('{"random_appearance": true}')).toBe(true);
    expect(extraRandom("{}")).toBe(false);
    expect(extraRandom("oops")).toBe(false);
    expect(extraRandom(null)).toBe(false);
    expect(parseRandomOverrides(null)).toEqual({ value: {}, error: false });
    expect(parseRandomOverrides('{"a": true, "b": 1}')).toEqual({ value: { a: true }, error: true });
    expect(parseRandomOverrides("[]")).toEqual({ value: {}, error: true });
  });
});

const REAL = join(import.meta.dirname, "..", "..", "..", "data", "mh4u.game.db");

describe.skipIf(!existsSync(REAL))("quêtes à apparition aléatoire (vraie base)", () => {
  let db: GameDb;
  beforeAll(async () => {
    db = await openGameDb(REAL, nodeFileOps, async (p) => openNodeDb(p, { readOnly: true }));
  });
  afterAll(async () => {
    await db.close();
  });
  it("les quêtes de dragons anciens sont marquées par défaut, pas les autres", async () => {
    const rows = await db.select<{ id: string; extra: string }>("SELECT id, extra FROM quests");
    const marked = rows.filter((r) => extraRandom(r.extra)).map((r) => r.id);
    expect(marked).toContain("mh4u:quest:333"); // Avancé : Tempête glacée (Kushala Daora)
    expect(marked).not.toContain("mh4u:quest:79"); // Pêche au lancethon
    expect(marked.length).toBeGreaterThan(20);
    // Une source de matériau garde l'information : écaille de Kushala dans Tempête glacée.
    const scale = (await db.select<{ id: string }>(
      "SELECT d.item_id AS id FROM monster_drops d WHERE d.monster_id = 'mh4u:monster:97' AND d.rank = 'HR' LIMIT 1"))[0].id;
    const sources = (await loadMaterialSources(db, scale))!;
    expect(sources.quests.find((q) => q.id === "mh4u:quest:333")?.randomDefault).toBe(true);
  });
});
