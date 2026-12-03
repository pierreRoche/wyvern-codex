import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { openGameDb, type GameDb } from "../../src/data/gameDb";
import { loadMaterialSources } from "../../src/data/queries/materialSources";
import { DEFAULT_ASSUMPTIONS } from "../../src/domain/assumptions";
import { DEFAULT_FILTERS } from "../../src/domain/materialFilters";
import { countAllQuests, rankQuests } from "../../src/domain/materialRanking";
import { fr } from "../../src/i18n/fr";
import { openNodeDb } from "../support/nodeExecutor";
import { nodeFileOps } from "../support/nodeFileOps";

const FIXTURE = join(import.meta.dirname, "..", "fixtures", "test.game.db");

describe("classement des quêtes", () => {
  let db: GameDb;
  beforeAll(async () => {
    db = await openGameDb(FIXTURE, nodeFileOps, async (p) => openNodeDb(p, { readOnly: true }));
  });
  afterAll(async () => {
    await db.close();
  });

  it("Éclat Rathalos : quêtes classées, quête 1 (seule une boîte secondaire sans objet secondaire) retirée", async () => {
    const s = (await loadMaterialSources(db, "mh4u:item:1"))!;
    const ranked = rankQuests(s.quests, DEFAULT_FILTERS, DEFAULT_ASSUMPTIONS, {}, fr, "fr");
    expect(ranked.map((r) => r.quest.id)).toEqual(["mh4u:quest:2", "mh4u:quest:5"]);
    expect(ranked[0].result.chance).toBe(1); // boîte A garantie
    expect(ranked[1].result.intruderSources).toHaveLength(2);
  });

  it("une quête qui ne donne l'objet que par un intrus est écartée, même avec le contenu non FR", async () => {
    // Quête 3 : seul le monstre 72, intrus, donne l'objet. Quête 5 : intrus 72 + monstre principal 900 → gardée, intrus en bonus.
    const s = (await loadMaterialSources(db, "mh4u:item:1"))!;
    const ranked = rankQuests(s.quests, { ...DEFAULT_FILTERS, showNotInFr: true }, DEFAULT_ASSUMPTIONS, {}, fr, "fr");
    expect(ranked.map((r) => r.quest.id)).not.toContain("mh4u:quest:3");
    expect(ranked.find((r) => r.quest.id === "mh4u:quest:5")!.result.intruderSources.length).toBeGreaterThan(0);
  });

  it("tri : chance décroissante puis étoiles croissantes", async () => {
    const s = (await loadMaterialSources(db, "mh4u:item:3"))!;
    const ranked = rankQuests(s.quests, DEFAULT_FILTERS, DEFAULT_ASSUMPTIONS, {}, fr, "fr");
    const chances = ranked.map((r) => r.result.chance);
    expect(chances).toEqual([...chances].sort((a, b) => b - a));
  });

  it("récolte : chance bornée à 1 et égale à la formule produit", async () => {
    const s = (await loadMaterialSources(db, "mh4u:item:3"))!;
    const r = rankQuests(s.quests, DEFAULT_FILTERS, DEFAULT_ASSUMPTIONS, {}, fr, "fr").find((x) => x.quest.id === "mh4u:quest:1")!;
    expect(r.result.chance).toBeLessThanOrEqual(1);
    const g = DEFAULT_ASSUMPTIONS.gathering;
    const per = [0.36, 0.6, 0.7].map((p) => 1 - Math.pow(1 - p, g));
    const carve = 1 - Math.pow(1 - 0.3, 1);
    const expected = 1 - [carve, ...per].reduce((acc, c) => acc * (1 - c), 1);
    expect(r.result.chance).toBeCloseTo(expected, 10);
  });

  it("une hypothèse modifiée change la chance", async () => {
    const s = (await loadMaterialSources(db, "mh4u:item:3"))!;
    const base = rankQuests(s.quests, DEFAULT_FILTERS, DEFAULT_ASSUMPTIONS, {}, fr, "fr").find((r) => r.quest.id === "mh4u:quest:1")!;
    const more = rankQuests(s.quests, DEFAULT_FILTERS, { ...DEFAULT_ASSUMPTIONS, gathering: 5 }, {}, fr, "fr").find((r) => r.quest.id === "mh4u:quest:1")!;
    expect(more.result.chance).toBeGreaterThan(base.result.chance);
  });
  it("compte toutes les quêtes possibles, filtres ouverts et contenu non FR compris, sans les quêtes « intrus seul »", async () => {
    const s = (await loadMaterialSources(db, "mh4u:item:1"))!;
    expect(rankQuests(s.quests, DEFAULT_FILTERS, DEFAULT_ASSUMPTIONS, {}, fr, "fr")).toHaveLength(2);
    expect(countAllQuests(s.quests, DEFAULT_ASSUMPTIONS, fr, "fr")).toBe(2);
  });
});
