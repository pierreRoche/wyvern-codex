// app/tests/unit/collectionStats.test.ts
import { describe, expect, it } from "vitest";
import { GAME_SETTING_KEYS } from "../../src/data/userDb";
import { armorStats, DEFAULT_PROFILE, parseProfile, pieceMatches, ratio, weaponStats } from "../../src/domain/collectionStats";
import type { ArmorPiece, ArmorSet, ForgeWeapon } from "../../src/domain/forgeTypes";

const w = (id: string, type: string, jpOnly = false): ForgeWeapon => ({ id, nameFr: id, type, parentId: null, rarity: 1, attack: 1, jpOnly, creationCost: null, upgradeCost: null });
const p = (id: string, hunterType: string, gender = "Both", jpOnly = false): ArmorPiece => ({ id, nameFr: id, slot: "Head", hunterType, gender, rarity: 1, jpOnly, setId: "S", creationCost: null });

describe("progression de la collection", () => {
  it("ratio", () => {
    expect(ratio(1, 3)).toEqual({ done: 1, total: 3, pct: 33 });
    expect(ratio(0, 0)).toEqual({ done: 0, total: 0, pct: 0 });
  });
  it("armes par type, contenu masqué exclu, objectifs non comptés comme forgés, identifiants inconnus ignorés", () => {
    const progress = new Map<string, "forged" | "goal">([["a", "forged"], ["b", "goal"], ["jp", "forged"], ["disparu", "forged"]]);
    const s = weaponStats([w("a", "hammer"), w("b", "hammer"), w("c", "lance"), w("jp", "lance", true)], progress, false);
    expect(s.byType).toEqual({ hammer: ratio(1, 2), lance: ratio(0, 1) });
    expect(s.all).toEqual(ratio(1, 3));
    expect(weaponStats([w("jp", "lance", true)], progress, true).all).toEqual(ratio(1, 1));
  });
  it("profil d'armure", () => {
    expect(DEFAULT_PROFILE).toEqual({ hunter: "Both", gender: "Male" });
    expect(pieceMatches(p("x", "Blade"), { hunter: "Gunner", gender: "Male" })).toBe(false);
    expect(pieceMatches(p("x", "Both"), { hunter: "Gunner", gender: "Male" })).toBe(true);
    expect(pieceMatches(p("x", ""), { hunter: "Gunner", gender: "Male" })).toBe(true);
    expect(pieceMatches(p("x", "Blade", "Female"), { hunter: "Both", gender: "Male" })).toBe(false);
    expect(pieceMatches(p("x", "Blade", "Female"), { hunter: "Blade", gender: "Female" })).toBe(true);
    expect(parseProfile(null)).toEqual({ value: DEFAULT_PROFILE, error: false });
    expect(parseProfile(JSON.stringify({ hunter: "Gunner", gender: "Female" }))).toEqual({ value: { hunter: "Gunner", gender: "Female" }, error: false });
    expect(parseProfile("{oups")).toEqual({ value: DEFAULT_PROFILE, error: true });
    expect(parseProfile(JSON.stringify({ hunter: "X", gender: "Female" }))).toEqual({ value: { ...DEFAULT_PROFILE, gender: "Female" }, error: true });
    expect(GAME_SETTING_KEYS.armorProfile).toBe("collection.armorProfile");
  });
  it("armures par set selon le profil", () => {
    const set: ArmorSet = { id: "S", nameFr: "S", rank: "HR", hunterType: "Blade", rarity: 5, pieces: [p("h", "Blade"), p("b", "Blade", "Female")] };
    const gunner: ArmorSet = { id: "G", nameFr: "G", rank: "HR", hunterType: "Gunner", rarity: 5, pieces: [p("g", "Gunner")] };
    const progress = new Map<string, "forged" | "goal">([["h", "forged"], ["g", "forged"]]);
    const s = armorStats([set, gunner], [p("o", "Both")], progress, { hunter: "Blade", gender: "Male" }, false);
    expect(s.bySet).toEqual({ S: ratio(1, 1) });
    expect(s.all).toEqual(ratio(1, 2));
  });
});
