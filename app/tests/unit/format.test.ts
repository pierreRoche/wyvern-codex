import { describe, expect, it } from "vitest";
import { formatChance, formatCount, formatPct } from "../../src/domain/format";

describe("formats", () => {
  it("chance", () => {
    expect(formatChance(0.31)).toBe("31 %");
    expect(formatChance(0.042)).toBe("4,2 %");
    expect(formatChance(1)).toBe("100 %");
    expect(formatChance(0.996)).toBe("> 99 %");
    expect(formatChance(0.0004)).toBe("< 0,1 %");
    expect(formatChance(0)).toBe("0 %");
  });
  it("pourcentage par tirage et nombres", () => {
    expect(formatPct(43)).toBe("43 %");
    expect(formatPct(2.5)).toBe("2,5 %");
    expect(formatCount(3.2258)).toBe("3,2");
    expect(formatCount(0.4)).toBe("0,4");
    expect(formatCount(7)).toBe("7");
    expect(formatCount(0.03)).toBe("< 0,1");
    expect(formatCount(0.05)).toBe("0,1");
    expect(formatCount(0)).toBe("0");
  });
  it("en anglais", () => {
    expect(formatChance(0.042, "en")).toBe("4.2%");
    expect(formatChance(1, "en")).toBe("100%");
    expect(formatChance(0.996, "en")).toBe("> 99%");
    expect(formatChance(0.0004, "en")).toBe("< 0.1%");
    expect(formatPct(2.5, "en")).toBe("2.5%");
    expect(formatCount(3.2258, "en")).toBe("3.2");
    expect(formatCount(0.03, "en")).toBe("< 0.1");
  });
});
