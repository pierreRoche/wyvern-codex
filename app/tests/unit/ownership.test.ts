import { describe, expect, it } from "vitest";
import { shouldCloseLoaded } from "../../src/state/ownership";

describe("shouldCloseLoaded", () => {
  const a = { name: "a" };
  const b = { name: "b" };
  it("ferme une base dont on est propriétaire", () => expect(shouldCloseLoaded(a, a)).toBe(true));
  it("ne ferme pas une base que la référence courante ne désigne plus", () => {
    expect(shouldCloseLoaded(a, b)).toBe(false);
    expect(shouldCloseLoaded(a, null)).toBe(false);
  });
  it("ne fait rien sans base chargée", () => expect(shouldCloseLoaded(null, null)).toBe(false));
});
