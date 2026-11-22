import { describe, expect, it } from "vitest";
import { filterStarsLabel, guildLevel, starsLabel } from "../../src/domain/gameTerms";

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
    expect(filterStarsLabel(8)).toBe("G★1");
    expect(filterStarsLabel(10)).toBe("G★3");
  });
});

describe("niveau Guilde équivalent", () => {
  it("Guilde et événements : les étoiles telles quelles", () => {
    expect(guildLevel("guild", 5, "HR", null)).toBe(5);
    expect(guildLevel("event", 9, "G", null)).toBe(9);
  });
  it("Caravane : correspondance du joueur", () => {
    expect([1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((s) => guildLevel("caravan", s, s >= 7 ? "HR" : "LR", null))).toEqual([1, 1, 1, 2, 3, 3, 4, 5, 6, 7]);
  });
  it("Caravane ★6 aux matériaux du rang supérieur → ★4 ; ★10 au rang G → niveau G★ qui la débloque", () => {
    expect(guildLevel("caravan", 6, "HR", null)).toBe(4);
    expect(guildLevel("caravan", 10, "G", 9)).toBe(9);
    expect(guildLevel("caravan", 10, "G", null)).toBe(8);
  });
});
