import { describe, expect, it } from "vitest";
import { buildsEn, buildsFr } from "../../src/i18n/areas/builds";

describe("textes des filtres de fabrication : accords", () => {
  it("français : singulier pour 0 et 1, pluriel au-delà", () => {
    const s = buildsFr.search;
    expect(s.excluded(1, 1)).toBe("1 pièce et 1 joyau écartés");
    expect(s.excluded(0, 0)).toBe("0 pièce et 0 joyau écartés");
    expect(s.excluded(2, 5)).toBe("2 pièces et 5 joyaux écartés");
    expect(s.diagCraft(1, 0)).toBe("Filtres de fabrication actifs : 1 pièce et 0 joyau écartés.");
    expect(s.diagCraft(3, 2)).toBe("Filtres de fabrication actifs : 3 pièces et 2 joyaux écartés.");
  });
  it("anglais : singulier pour 1 seulement", () => {
    const s = buildsEn.search;
    expect(s.excluded(1, 1)).toBe("1 piece and 1 decoration excluded");
    expect(s.excluded(0, 2)).toBe("0 pieces and 2 decorations excluded");
    expect(s.diagCraft(1, 1)).toBe("Crafting filters on: 1 piece and 1 decoration excluded.");
  });
});
