// app/tests/unit/gameTerms.test.ts
import { describe, expect, it } from "vitest";
import { conditionOrder, partName, sourceKindOf } from "../../src/domain/gameTerms";

describe("termes du jeu", () => {
  it("type de source d'une condition", () => {
    expect(sourceKindOf("body_carve", "carve")).toBe("body_carve");
    expect(sourceKindOf("upper_body_carve", "carve")).toBe("body_carve");
    expect(sourceKindOf("lower_body_carve", "carve")).toBe("body_carve");
    expect(sourceKindOf("tail_carve", "carve")).toBe("tail_carve");
    expect(sourceKindOf("mouth_carve", "carve")).toBe("other_carve");
    expect(sourceKindOf("body_carve_apparent_death", "carve")).toBe("other_carve");
    expect(sourceKindOf("break_head", "break")).toBe("break");
    expect(sourceKindOf("capture", "capture")).toBe("capture");
    expect(sourceKindOf("shiny_drop", "shiny")).toBe("shiny");
    expect(sourceKindOf("virus_reward", "other")).toBe("other");
    expect(sourceKindOf("x", "reward")).toBe("other");
  });
  it("ordre d'affichage des conditions", () => {
    const kinds = ["capture", "break", "body_carve", "other", "tail_carve", "shiny", "other_carve"] as const;
    expect([...kinds].sort((a, b) => conditionOrder(a) - conditionOrder(b)))
      .toEqual(["body_carve", "tail_carve", "other_carve", "break", "capture", "shiny", "other"]);
  });
  it("nom de partie d'une condition de casse", () => {
    expect(partName("Blesser tête")).toBe("Tête");
    expect(partName("Casser cornes")).toBe("Cornes");
    expect(partName("Dos")).toBe("Dos");
    expect(partName("Break Tail")).toBe("Tail");
    expect(partName("Break Head")).toBe("Head");
    expect(partName("break wings", "en")).toBe("Wings");
  });
});
