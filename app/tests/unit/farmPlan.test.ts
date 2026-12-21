import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { openGameDb, type GameDb } from "../../src/data/gameDb";
import { loadMaterialSources } from "../../src/data/queries/materialSources";
import { DEFAULT_ASSUMPTIONS } from "../../src/domain/assumptions";
import { buildFarmOptions, classifyUnreachable, MAX_STEPS, planFarm, type FarmQuestOption } from "../../src/domain/farmPlan";
import type { MaterialQuest } from "../../src/data/queries/materialSources";
import { DEFAULT_FILTERS } from "../../src/domain/materialFilters";
import { openNodeDb } from "../support/nodeExecutor";
import { nodeFileOps } from "../support/nodeFileOps";

const meta = (id: string, stars = 1, monsters = 1) => ({ id, name: id, hub: "guild", rank: "LR", stars, location: null, random: false, monsters });
const opt = (id: string, expected: Record<string, number | [number, number]>, stars = 1, monsters = 1): FarmQuestOption => ({
  quest: meta(id, stars, monsters),
  expected: Object.fromEntries(Object.entries(expected).map(([k, v]) => [k, Array.isArray(v) ? { kill: v[0], capture: v[1] } : { kill: v, capture: null }])),
});
const t = (itemId: string, target: number) => ({ itemId, itemName: itemId, target });

describe("plan de farm", () => {
  it("une quête qui couvre deux matériaux passe devant deux quêtes à un seul", () => {
    const p = planFarm([t("A", 2), t("B", 2)], [opt("Q2", { A: 1.5 }), opt("Q1", { A: 1, B: 1 }), opt("Q3", { B: 1.5 })], "fr");
    expect(p.steps.map((s) => [s.quest.id, s.runs, s.completed])).toEqual([["Q1", 2, ["A", "B"]]]);
    expect(p.totalRuns).toBe(2);
    expect(p.unreachable).toEqual([]);
    expect(p.truncated).toBe(false);
  });
  it("nombre de passages : le plus petit qui complète un matériau ; gains attendus", () => {
    const p = planFarm([t("A", 5)], [opt("Q", { A: 2 })], "fr");
    expect(p.steps[0].runs).toBe(3);
    expect(p.steps[0].gains).toEqual([{ itemId: "A", itemName: "A", expected: 6 }]);
  });
  it("enchaîne les étapes jusqu'à tout couvrir", () => {
    const p = planFarm([t("A", 1), t("B", 3)], [opt("Q1", { A: 1, B: 1 }), opt("Q2", { B: 2 })], "fr");
    // Q1 : score 1 + 1/3 ; Q2 : 2/3 → Q1 ×1 (complète A), reste B 2 → Q2 (score 1) contre Q1 (0,5) → Q2 ×1.
    expect(p.steps.map((s) => [s.quest.id, s.runs])).toEqual([["Q1", 1], ["Q2", 1]]);
    expect(p.totalRuns).toBe(2);
  });
  it("capture retenue quand elle rapporte plus", () => {
    const p = planFarm([t("A", 1)], [opt("Q", { A: [0.5, 1] })], "fr");
    expect(p.steps[0]).toMatchObject({ scenario: "capture", runs: 1 });
  });
  it("à score égal, moins de gros monstres, avant les étoiles et le nom", () => {
    const p = planFarm([t("A", 2)], [opt("Avancé", { A: 1.16 }, 8, 2), opt("Pénurie", { A: 1.16 }, 8, 1), opt("Duo facile", { A: 1.16 }, 1, 2)], "fr");
    expect(p.steps[0].quest.id).toBe("Pénurie");
  });
  it("à score égal, moins d'étoiles puis nom", () => {
    const p = planFarm([t("A", 1)], [opt("Z", { A: 1 }, 3), opt("B", { A: 1 }, 1), opt("A", { A: 1 }, 1)], "fr");
    expect(p.steps[0].quest.id).toBe("A");
  });
  it("matériau introuvable ; tout complet ; garde-fou", () => {
    expect(planFarm([t("A", 1), t("C", 1)], [opt("Q", { A: 1 })], "fr").unreachable).toEqual(["C"]);
    expect(planFarm([], [opt("Q", { A: 1 })], "fr")).toEqual({ steps: [], totalRuns: 0, unreachable: [], truncated: false });
    const targets = Array.from({ length: MAX_STEPS + 2 }, (_, i) => t(`I${i}`, 1));
    const options = targets.map((x) => opt(`Q${x.itemId}`, { [x.itemId]: 1 }));
    const p = planFarm(targets, options, "fr");
    expect(p.steps).toHaveLength(MAX_STEPS);
    expect(p.truncated).toBe(true);
  });
  it("étapes consécutives sur la même quête et le même scénario fusionnées", () => {
    // Q seule : A complété en 1 passage, B en 3 → une seule étape de 3 passages.
    const p = planFarm([t("A", 1), t("B", 3)], [opt("Q", { A: 1, B: 1 })], "fr");
    expect(p.steps).toHaveLength(1);
    expect(p.steps[0]).toMatchObject({ runs: 3, completed: ["A", "B"] });
    expect(p.steps[0].gains).toEqual([{ itemId: "A", itemName: "A", expected: 1 }, { itemId: "B", itemName: "B", expected: 3 }]);
    expect(p.totalRuns).toBe(3);
  });
  it("une quête déjà au plan n'est pas répétée plus loin : ses passages rejoignent sa première étape", () => {
    // Glouton : Q1 ×1 (complète A, B 1,5 restant), puis Q2 ×1 (C), puis Q1 ×3 pour finir B → fusionné dans la 1re étape.
    const p = planFarm([t("A", 1), t("B", 2), t("C", 2)], [opt("Q1", { A: 1, B: 0.5 }), opt("Q2", { C: 2 })], "fr");
    expect(p.steps.map((s) => [s.quest.id, s.runs])).toEqual([["Q1", 4], ["Q2", 1]]);
    expect(p.steps[0].gains).toEqual([{ itemId: "A", itemName: "A", expected: 1 }, { itemId: "B", itemName: "B", expected: 2 }]);
    expect(p.totalRuns).toBe(5);
    expect(p.steps[0].completed.sort()).toEqual(["A", "B"]);
    expect(new Set(p.steps.map((s) => s.quest.id)).size).toBe(p.steps.length);
  });
  it("la fusion ne compte pas comme une nouvelle étape pour le garde-fou", () => {
    const targets = Array.from({ length: MAX_STEPS + 5 }, (_, i) => t(`I${i}`, i + 1));
    const p = planFarm(targets, [opt("Q", Object.fromEntries(targets.map((x) => [x.itemId, 1])))], "fr");
    expect(p.steps).toHaveLength(1);
    expect(p.steps[0].runs).toBe(MAX_STEPS + 5);
    expect(p.truncated).toBe(false);
  });
  it("plan tronqué : les introuvables sont quand même listés", () => {
    const targets = Array.from({ length: MAX_STEPS + 2 }, (_, i) => t(`I${i}`, 1));
    const options = targets.map((x) => opt(`Q${x.itemId}`, { [x.itemId]: 1 }));
    const p = planFarm([...targets, t("Z", 1)], options, "fr");
    expect(p.truncated).toBe(true);
    expect(p.unreachable).toEqual(["Z"]);
  });
});

describe("introuvables : en quête ou exclus par les filtres", () => {
  const quest = (id: string, notInFr = false, hub: "guild" | "caravan" = "guild"): MaterialQuest => ({
    id, name: id, hub, rank: "LR", stars: 1, location: null, notInFr, hasSubGoal: false, captureOnly: false, goalCount: 1, level: 1, randomDefault: false, monsters: [],
    sources: [{ kind: "reward", label: "Boîte A", monsterId: null, pct: 100, quantity: 1, guaranteed: true, box: "A" }],
  });
  it("sépare ce que les filtres par défaut rendraient trouvable du reste", () => {
    const sources = new Map<string, MaterialQuest[]>([
      ["F", [quest("q1", false, "caravan")]], // exclu par un filtre « guilde seulement »
      ["N", []], // aucune quête
      ["J", [quest("q2", true)]], // seulement du contenu hors version FR
    ]);
    expect(classifyUnreachable(["F", "N", "J"], sources, DEFAULT_ASSUMPTIONS)).toEqual({
      filtered: ["F"], notInQuest: ["N", "J"], notInFrOnly: ["J"],
    });
  });
});

describe("options de quêtes depuis la base de test", () => {
  let db: GameDb;
  beforeAll(async () => {
    db = await openGameDb(join(import.meta.dirname, "..", "fixtures", "test.game.db"), nodeFileOps, async (p) => openNodeDb(p, { readOnly: true }));
  });
  afterAll(async () => {
    await db.close();
  });

  it("regroupe par quête les espérances de plusieurs matériaux, filtres appliqués", async () => {
    const sources = new Map([
      ["mh4u:item:1", (await loadMaterialSources(db, "mh4u:item:1"))!.quests],
      ["mh4u:item:3", (await loadMaterialSources(db, "mh4u:item:3"))!.quests],
    ]);
    const options = buildFarmOptions(sources, DEFAULT_FILTERS, DEFAULT_ASSUMPTIONS);
    const q2 = options.find((o) => o.quest.id === "mh4u:quest:2")!;
    expect(Object.keys(q2.expected).sort()).toEqual(["mh4u:item:1", "mh4u:item:3"]);
    expect(q2.expected["mh4u:item:1"].kill).toBeGreaterThan(0);
    expect(q2.expected["mh4u:item:1"].capture).not.toBeNull();
    expect(options.map((o) => o.quest.id)).not.toContain("mh4u:quest:3"); // contenu non FR masqué par défaut
    const onlyCaravan = buildFarmOptions(sources, { ...DEFAULT_FILTERS, hubs: ["caravan"] }, DEFAULT_ASSUMPTIONS);
    expect(onlyCaravan.every((o) => o.quest.hub === "caravan")).toBe(true);
  });
});
