// app/tests/unit/dropChance.test.ts
import { describe, expect, it } from "vitest";
import { DEFAULT_ASSUMPTIONS as A } from "../../src/domain/assumptions";
import { en } from "../../src/i18n/en";
import { fr } from "../../src/i18n/fr";
import {
  atLeastOne, chanceSourceLabel, combine, computeQuestChance, drawsFor, expectedByScenario, questsFor,
  type ChanceMonster, type ChanceSource,
} from "../../src/domain/dropChance";

const ratha: ChanceMonster = { id: "m:72", name: "Rathalos", capturable: true, bodyCarves: null, unstable: false };
const fatalis: ChanceMonster = { id: "m:104", name: "Fatalis", capturable: false, bodyCarves: 4, unstable: false };

function src(kind: ChanceSource["kind"], pct: number | null, extra: Partial<ChanceSource> = {}): ChanceSource {
  return { kind, label: kind, monsterId: "m:72", pct, quantity: 1, guaranteed: false, box: null, ...extra };
}

describe("bornes", () => {
  it("un % > 100 ne donne jamais une chance > 1", () => {
    const r = computeQuestChance({ monsters: [ratha], sources: [src("break", 150)], hasSubGoal: false }, A, fr);
    expect(r.chance).toBe(1);
    expect(r.sources[0].chance).toBe(1);
  });
  it("un taux de Félyne > 100 % compte pour 1", () => {
    const input = { monsters: [ratha], sources: [src("body_carve", 10)], hasSubGoal: false };
    const a150 = computeQuestChance(input, { ...A, meal: "carver", carverRate: 150 }, fr);
    const a100 = computeQuestChance(input, { ...A, meal: "carver", carverRate: 100 }, fr);
    expect(a150.chance).toBeCloseTo(a100.chance, 12);
    expect(a150.chance).toBeLessThanOrEqual(1);
  });
});

describe("formules de base", () => {
  it("au moins un succès en n tirages", () => {
    expect(atLeastOne(0.38, 3)).toBeCloseTo(0.761672, 6);
    expect(atLeastOne(0.5, 0)).toBe(0);
  });
  it("combinaison de sources indépendantes", () => {
    expect(combine([0.5, 0.5])).toBeCloseTo(0.75);
    expect(combine([])).toBe(0);
  });
  it("tirages par type, découpes du monstre prioritaires", () => {
    expect(drawsFor(src("body_carve", 10), ratha, A)).toBe(3);
    expect(drawsFor(src("body_carve", 10, { monsterId: "m:104" }), fatalis, A)).toBe(4);
    expect(drawsFor(src("tail_carve", 10), ratha, A)).toBe(1);
    expect(drawsFor(src("capture", 10), ratha, A)).toBe(2);
    expect(drawsFor(src("reward", 10, { monsterId: null, box: "A" }), undefined, A)).toBe(3);
    expect(drawsFor(src("gathering", 10, { monsterId: null }), undefined, A)).toBe(1);
  });
  it("nombre de quêtes pour 90 %", () => {
    expect(questsFor(0.31, 0.9)).toBe(7);
    expect(questsFor(0.9, 0.9)).toBe(1);
    expect(questsFor(1, 0.9)).toBe(1);
    expect(questsFor(0, 0.9)).toBeNull();
  });
});

describe("computeQuestChance", () => {
  it("une découpe : chance, espérance, quêtes", () => {
    const r = computeQuestChance({ monsters: [ratha], sources: [src("body_carve", 38)], hasSubGoal: false }, A, fr);
    expect(r.scenario).toBe("kill");
    expect(r.chance).toBeCloseTo(0.761672, 6);
    expect(r.expected).toBeCloseTo(1.14);
    expect(r.meanQuests).toBeCloseTo(1 / 0.761672, 4);
    expect(r.questsFor90).toBe(2);
    expect(r.sources[0].draws).toBe(3);
  });

  it("garanti → 100 %", () => {
    const r = computeQuestChance({ monsters: [], sources: [src("reward", 100, { monsterId: null, guaranteed: true, box: "A", quantity: 2 })], hasSubGoal: false }, A, fr);
    expect(r.chance).toBe(1);
    expect(r.expected).toBe(2);
    expect(r.questsFor90).toBe(1);
  });

  it("monstre à 4 découpes", () => {
    const r = computeQuestChance({ monsters: [fatalis], sources: [src("body_carve", 10, { monsterId: "m:104" })], hasSubGoal: false }, A, fr);
    expect(r.chance).toBeCloseTo(0.3439, 4);
    expect(r.otherChance).toBeNull();
  });

  it("repas dépeceur : un dépeçage en plus avec la probabilité du taux", () => {
    const a = { ...A, bodyCarves: 1, meal: "carver_plus" as const, carverPlusRate: 50 };
    const r = computeQuestChance({ monsters: [ratha], sources: [src("body_carve", 50)], hasSubGoal: false }, a, fr);
    expect(r.chance).toBeCloseTo(0.625);
    expect(r.expected).toBeCloseTo(0.75);
  });

  it("le repas ne touche pas les casses", () => {
    const a = { ...A, meal: "carver_plus" as const };
    const r = computeQuestChance({ monsters: [ratha], sources: [src("break", 50)], hasSubGoal: false }, a, fr);
    expect(r.chance).toBeCloseTo(0.5);
  });

  it("capturer bat tuer : scénario, autre chance et conseil", () => {
    const r = computeQuestChance({ monsters: [ratha], sources: [src("body_carve", 10), src("capture", 20)], hasSubGoal: false }, A, fr);
    expect(r.scenario).toBe("capture");
    expect(r.chance).toBeCloseTo(0.36);
    expect(r.otherChance).toBeCloseTo(0.271);
    expect(r.tips).toContainEqual({ kind: "capture", text: "Capture plutôt que de tuer (+9 pts)", gainPts: 9 });
    const english = computeQuestChance({ monsters: [ratha], sources: [src("body_carve", 10), src("capture", 20)], hasSubGoal: false }, A, en);
    expect(english.tips).toContainEqual({ kind: "capture", text: "Capture rather than kill (+9 pts)", gainPts: 9 });
    expect(r.sources.map((s) => s.source.kind)).toEqual(["capture"]);
  });

  it("tuer bat capturer : conseil inverse", () => {
    const r = computeQuestChance({ monsters: [ratha], sources: [src("body_carve", 30), src("capture", 5)], hasSubGoal: false }, A, fr);
    expect(r.scenario).toBe("kill");
    expect(r.tips[0].kind).toBe("kill");
    expect(r.tips[0].text).toMatch(/^Tue plutôt que de capturer \(\+\d+ pts\)$/);
  });

  it("la queue compte dans les deux scénarios", () => {
    const r = computeQuestChance({ monsters: [ratha], sources: [src("tail_carve", 50), src("capture", 1)], hasSubGoal: false }, A, fr);
    expect(r.scenario).toBe("capture");
    expect(r.chance).toBeCloseTo(combine([0.5, atLeastOne(0.01, 2)]));
  });

  it("monstre non capturable : pas de scénario capture", () => {
    const r = computeQuestChance({ monsters: [fatalis], sources: [src("capture", 50, { monsterId: "m:104" })], hasSubGoal: false }, A, fr);
    expect(r.scenario).toBe("kill");
    expect(r.otherChance).toBeNull();
    expect(r.chance).toBe(0);
  });

  it("deux monstres : le capturable est capturé, l'autre est tué", () => {
    const r = computeQuestChance({
      monsters: [ratha, fatalis],
      sources: [src("capture", 20), src("body_carve", 10, { monsterId: "m:104" })],
      hasSubGoal: false,
    }, A, fr);
    expect(r.scenario).toBe("capture");
    expect(r.chance).toBeCloseTo(combine([0.36, 0.3439]));
  });

  it("intrus : exclu de la chance, listé à part", () => {
    const intrus = { ...ratha, unstable: true };
    const r = computeQuestChance({ monsters: [intrus], sources: [src("body_carve", 38)], hasSubGoal: false }, A, fr);
    expect(r.chance).toBe(0);
    expect(r.intruderSources).toHaveLength(1);
    expect(r.intruderSources[0].chance).toBeCloseTo(0.761672, 6);
    expect(r.meanQuests).toBeNull();
  });

  it("boîte secondaire : ignorée sans sous-objectif, comptée et conseillée sinon", () => {
    const sub = src("reward", 100, { monsterId: null, guaranteed: true, box: "sub" });
    expect(computeQuestChance({ monsters: [], sources: [sub], hasSubGoal: false }, A, fr).sources).toEqual([]);
    const r = computeQuestChance({ monsters: [], sources: [sub], hasSubGoal: true }, A, fr);
    expect(r.chance).toBe(1);
    expect(r.tips).toContainEqual({ kind: "sub", text: "Objectif secondaire : garanti", gainPts: 0 });
  });

  it("% inconnu : signalé, ignoré du calcul", () => {
    const r = computeQuestChance({ monsters: [], sources: [src("gathering", null, { monsterId: null })], hasSubGoal: false }, A, fr);
    expect(r.unknownSources).toHaveLength(1);
    expect(r.sources).toEqual([]);
    expect(r.chance).toBe(0);
  });

  it("conseil de casse quand la casse apporte au moins 1 point", () => {
    const r = computeQuestChance({
      monsters: [{ ...ratha, capturable: false }],
      sources: [src("body_carve", 10), src("break", 50, { label: "Blesser tête" })],
      hasSubGoal: false,
    }, A, fr);
    expect(r.chance).toBeCloseTo(0.6355, 4);
    expect(r.tips).toContainEqual({ kind: "break", text: "Blesser tête (+36 pts)", gainPts: 36 });
  });

  it("conseil repas quand aucun repas n'est choisi et qu'il y a des découpes", () => {
    const r = computeQuestChance({ monsters: [{ ...ratha, capturable: false }], sources: [src("body_carve", 10)], hasSubGoal: false }, A, fr);
    const meal = r.tips.find((t) => t.kind === "meal");
    expect(meal).toBeDefined();
    expect(meal!.text).toMatch(/^Félyne dépeceur\+ : \+\d+ pts$/);
    const withMeal = computeQuestChance({ monsters: [{ ...ratha, capturable: false }], sources: [src("body_carve", 10)], hasSubGoal: false }, { ...A, meal: "carver" }, fr);
    expect(withMeal.tips.some((t) => t.kind === "meal")).toBe(false);
  });

  it("plusieurs sources : combinées et espérances additionnées", () => {
    const r = computeQuestChance({
      monsters: [{ ...ratha, capturable: false }],
      sources: [src("body_carve", 10), src("reward", 20, { monsterId: null, box: "A", quantity: 2 })],
      hasSubGoal: false,
    }, A, fr);
    expect(r.chance).toBeCloseTo(combine([0.271, atLeastOne(0.2, 3)]));
    expect(r.expected).toBeCloseTo(0.3 + 1.2);
  });
});

describe("espérance par scénario", () => {
  it("tuer et capturer ; monstre non capturable : capture null ; intrus et sub sans objectif exclus", () => {
    const r = expectedByScenario({ monsters: [ratha], sources: [src("body_carve", 10), src("capture", 20)], hasSubGoal: false }, A);
    expect(r.kill).toBeCloseTo(0.3);
    expect(r.capture).toBeCloseTo(0.4);
    expect(expectedByScenario({ monsters: [fatalis], sources: [src("body_carve", 10, { monsterId: "m:104" })], hasSubGoal: false }, A))
      .toEqual({ kill: expect.closeTo(0.4) as unknown as number, capture: null });
    const intrus = { ...ratha, unstable: true };
    expect(expectedByScenario({ monsters: [intrus], sources: [src("body_carve", 10)], hasSubGoal: false }, A).kill).toBe(0);
    const sub = src("reward", 100, { monsterId: null, guaranteed: true, box: "sub" });
    expect(expectedByScenario({ monsters: [], sources: [sub], hasSubGoal: false }, A).kill).toBe(0);
  });
});

describe("quête de capture (tuer la cible fait échouer la quête)", () => {
  const input = { monsters: [ratha], sources: [src("body_carve", 38), src("capture", 20)], hasSubGoal: false, captureOnly: true };

  it("seul le scénario « capturer » compte : pas de découpe, pas de conseil « tuer »", () => {
    const r = computeQuestChance(input, A, fr);
    expect(r.scenario).toBe("capture");
    expect(r.otherChance).toBeNull();
    expect(r.sources.map((s) => s.source.kind)).toEqual(["capture"]);
    expect(r.tips.some((t) => t.kind === "kill" || t.kind === "capture")).toBe(false);
  });

  it("une quête de capture qui ne donne l'objet qu'en découpe n'a plus aucune source", () => {
    const r = computeQuestChance({ ...input, sources: [src("body_carve", 38)] }, A, fr);
    expect(r.sources).toHaveLength(0);
    expect(r.chance).toBe(0);
  });

  it("plan de farm : espérance « tuer » nulle, « capturer » inchangée", () => {
    const r = expectedByScenario(input, A);
    expect(r.kill).toBe(0);
    expect(r.capture).toBeCloseTo(expectedByScenario({ ...input, captureOnly: false }, A).capture!);
  });
});

describe("plusieurs exemplaires du même monstre", () => {
  it("chaque exemplaire donne ses tirages : chance combinée, espérance multipliée", () => {
    const m = { id: "z", name: "Z", capturable: true, bodyCarves: 3, unstable: false };
    const src = { kind: "body_carve" as const, label: "Dépecer", monsterId: "z", pct: 10, quantity: 1, guaranteed: false, box: null };
    const a = { ...A, meal: "none" as const };
    const one = computeQuestChance({ monsters: [m], sources: [src], hasSubGoal: false }, a, fr);
    const two = computeQuestChance({ monsters: [{ ...m, count: 2 }], sources: [src], hasSubGoal: false }, a, fr);
    expect(two.chance).toBeCloseTo(1 - (1 - one.chance) ** 2, 10);
    expect(two.expected).toBeCloseTo(one.expected * 2, 10);
    expect(two.sources[0].draws).toBe(6);
    expect(expectedByScenario({ monsters: [{ ...m, count: 2 }], sources: [src], hasSubGoal: false }, a).kill).toBeCloseTo(0.6, 10);
  });
});

describe("libellé d'une source (labelOf de QuestCard)", () => {
  it("boîte et point de récolte dans la langue demandée", () => {
    const box = src("reward", 50, { box: "sub" });
    expect(chanceSourceLabel(box, fr)).toBe("Boîte secondaire");
    expect(chanceSourceLabel(box, en)).toBe("Sub-quest box");
    const spot = src("gathering", 50, { label: "Zone 3", spot: 2 });
    expect(chanceSourceLabel(spot, fr)).toBe("Zone 3 (point 2)");
    expect(chanceSourceLabel(spot, en)).toBe("Zone 3 (spot 2)");
  });
});
