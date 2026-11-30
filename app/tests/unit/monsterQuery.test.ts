// app/tests/unit/monsterQuery.test.ts
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { openGameDb, type GameDb } from "../../src/data/gameDb";
import { bestDamageTypes, columnMaxima, loadMonsterPage, type HitzoneRow } from "../../src/data/queries/monster";
import { openNodeDb } from "../support/nodeExecutor";
import { nodeFileOps } from "../support/nodeFileOps";

const FIXTURE = join(import.meta.dirname, "..", "fixtures", "test.game.db");

describe("fiche monstre", () => {
  let db: GameDb;
  beforeAll(async () => {
    db = await openGameDb(FIXTURE, nodeFileOps, async (p) => openNodeDb(p, { readOnly: true }));
  });
  afterAll(async () => {
    await db.close();
  });

  it("monstre inconnu → null", async () => {
    expect(await loadMonsterPage(db, "mh4u:monster:999")).toBeNull();
  });

  it("taille : petit monstre ou grand monstre", async () => {
    expect((await loadMonsterPage(db, "mh4u:monster:1"))!.large).toBe(false);
    expect((await loadMonsterPage(db, "mh4u:monster:72"))!.large).toBe(true);
  });

  it("identité, faiblesses par phase (normale d'abord)", async () => {
    const m = (await loadMonsterPage(db, "mh4u:monster:72"))!;
    expect(m.nameFr).toBe("Rathalos");
    expect(m.bodyCarves).toBeNull();
    expect(m.weaknesses.map((w) => w.state)).toEqual(["normal", "enraged"]);
    expect(m.weaknesses[0].values.dragon).toBe(3);
    expect(m.weaknesses[1].values.water).toBe(3);
    expect(m.weaknesses[1].stateFr).toBe("Enragé");
  });

  it("drops : rangs dans l'ordre, groupes ordonnés, doublons additionnés", async () => {
    const m = (await loadMonsterPage(db, "mh4u:monster:72"))!;
    expect(m.drops.map((d) => d.rank)).toEqual(["HR", "G"]);
    const g = m.drops.find((d) => d.rank === "G")!;
    expect(g.groups.map((x) => x.kind)).toEqual(["body_carve", "tail_carve", "break", "capture"]);
    const carve = g.groups[0];
    expect(carve.lines.map((l) => [l.itemId, l.pct])).toEqual([["mh4u:item:2", 62], ["mh4u:item:1", 43]]);
    expect(g.groups[2].lines[0]).toEqual({ itemId: "mh4u:item:3", itemName: "Minerai de fer (K)", pct: 60, quantity: 2, minQuantity: 2 });
  });

  it("doublons de quantités différentes : une ligne, % additionné, fourchette de quantités", async () => {
    const m = (await loadMonsterPage(db, "mh4u:monster:72"))!;
    const hr = m.drops.find((d) => d.rank === "HR")!;
    expect(hr.groups[0].lines).toEqual([{ itemId: "mh4u:item:2", itemName: "Fouet Rathalos", pct: 40, quantity: 2, minQuantity: 1 }]);
  });

  it("parties cassables, queue coupable, capturable", async () => {
    const m = (await loadMonsterPage(db, "mh4u:monster:72"))!;
    expect(m.breakableParts).toEqual(["Tête"]);
    expect(m.tailCuttable).toBe(true);
    expect(m.capturable).toBe(true);
    const f = (await loadMonsterPage(db, "mh4u:monster:900"))!;
    expect(f.capturable).toBe(false);
    expect(f.bodyCarves).toBe(4);
    expect(f.weaknesses).toEqual([]);
  });

  it("hitzones et statuts", async () => {
    const m = (await loadMonsterPage(db, "mh4u:monster:72"))!;
    expect(m.hitzones).toHaveLength(4);
    const head = m.hitzones.find((h) => h.part === "Tête" && h.state === "normal")!;
    expect(head.values.cut).toBe(65);
    expect(m.statuses.map((s) => s.statusFr)).toEqual(["Paralysie", "KO"]);
    expect(m.statuses[1].damage).toBeNull();
  });

  it("meilleur type de dégâts et maxima par colonne", async () => {
    const m = (await loadMonsterPage(db, "mh4u:monster:72"))!;
    const normal = m.hitzones.filter((h) => h.state === "normal");
    const head = normal.find((h) => h.part === "Tête")!;
    const wing = normal.find((h) => h.part === "Aile")!;
    expect(bestDamageTypes(head)).toEqual(["cut", "impact"]);
    expect(bestDamageTypes(wing)).toEqual(["cut"]);
    const max = columnMaxima(normal);
    expect(max.cut).toBe(65);
    expect(max.shot).toBe(55);
    expect(max.ko).toBe(100);
  });

  it("colonne uniforme (toutes les parties à la même valeur) : rien à surligner ; une seule valeur connue : surlignée", () => {
    const row = (part: string, dragon: number | null, ko: number | null, fire: number): HitzoneRow => ({
      part, state: "normal",
      values: { cut: 30, impact: 30, shot: 30, fire, water: 0, thunder: 0, ice: 0, dragon, ko },
    } as unknown as HitzoneRow);
    const max = columnMaxima([row("Tête", 5, 100, 15), row("Dos", 5, null, 0)]);
    expect(max.dragon).toBeNull();
    expect(max.cut).toBeNull();
    expect(max.fire).toBe(15);
    expect(max.ko).toBe(100);
    expect(columnMaxima([row("Tête", 5, null, 0)]).dragon).toBe(5);
  });
});
