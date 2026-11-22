import { describe, expect, it } from "vitest";
import { filterStarsLabel, starsLabel } from "../../src/domain/gameTerms";

describe("starsLabel", () => {
  it("affiche le Rang G de la Guilde en G★1 à G★3", () => {
    expect(starsLabel("guild", 8)).toBe("G★1");
    expect(starsLabel("guild", 9)).toBe("G★2");
    expect(starsLabel("guild", 10)).toBe("G★3");
  });
  it("affiche aussi les événements de Rang G en G★", () => {
    expect(starsLabel("event", 8)).toBe("G★1");
  });
  it("garde ★1 à ★7 pour la Guilde et ★1 à ★10 pour la Caravane", () => {
    expect(starsLabel("guild", 1)).toBe("★1");
    expect(starsLabel("guild", 7)).toBe("★7");
    expect(starsLabel("caravan", 8)).toBe("★8");
    expect(starsLabel("caravan", 10)).toBe("★10");
  });
  it("tolère un lieu inconnu", () => {
    expect(starsLabel("autre", 9)).toBe("★9");
  });
});

describe("filterStarsLabel", () => {
  it("montre l'équivalence Rang G à partir de ★8", () => {
    expect(filterStarsLabel(1)).toBe("★1");
    expect(filterStarsLabel(7)).toBe("★7");
    expect(filterStarsLabel(8)).toBe("★8 (Guilde G★1)");
    expect(filterStarsLabel(10)).toBe("★10 (Guilde G★3)");
  });
});
