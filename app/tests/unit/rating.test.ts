import { describe, expect, it } from "vitest";
import { ratingText } from "../../src/modules/monster/rating";

describe("ratingText", () => {
  it("étoiles, croix ou tiret", () => {
    expect(ratingText(null)).toBe("—");
    expect(ratingText(0)).toBe("✗");
    expect(ratingText(3)).toBe("★★★");
  });
});
