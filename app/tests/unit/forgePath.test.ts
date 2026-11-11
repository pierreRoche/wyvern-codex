import { describe, expect, it } from "vitest";
import type { ArmorPiece, ForgeWeapon, ProgressMap, Recipes } from "../../src/domain/forgeTypes";
import { armorPath, weaponPath } from "../../src/domain/forgePath";
import { shoppingList } from "../../src/domain/shoppingList";

const w = (id: string, parentId: string | null, creationCost: number | null, upgradeCost: number | null): ForgeWeapon =>
  ({ id, nameFr: id, type: "charge_blade", parentId, rarity: 1, attack: 100, jpOnly: false, creationCost, upgradeCost });
// A (créable) → B → C ; C est aussi créable directement ; A → D.
const WEAPONS = new Map([w("A", null, 1000, null), w("B", "A", null, 2000), w("C", "B", 9000, 3000), w("D", "A", null, 500)].map((x) => [x.id, x]));
const line = (itemId: string, quantity: number) => ({ itemId, itemName: itemId, quantity });
const RECIPES = new Map<string, Recipes>([
  ["A", { create: [line("ore", 5)], upgrade: [] }],
  ["B", { create: [], upgrade: [line("shard", 2)] }],
  ["C", { create: [line("gem", 1)], upgrade: [line("shard", 1), line("scale", 3)] }],
  ["D", { create: [], upgrade: [line("ore", 2)] }],
]);
const progress = (entries: [string, "forged" | "goal"][]): ProgressMap => new Map(entries);

describe("chemin d'un objectif", () => {
  it("depuis la dernière arme forgée de la lignée", () => {
    const p = weaponPath("C", WEAPONS, RECIPES, progress([["A", "forged"], ["C", "goal"]]));
    expect(p.startFrom).toBe("A");
    expect(p.steps.map((s) => [s.entityId, s.kind, s.zenny])).toEqual([["B", "upgrade", 2000], ["C", "upgrade", 3000]]);
    expect(p.complete).toBe(true);
  });
  it("sans arme forgée : création directe la plus proche de l'objectif", () => {
    const p = weaponPath("C", WEAPONS, RECIPES, progress([]));
    expect(p.startFrom).toBeNull();
    expect(p.steps.map((s) => [s.entityId, s.kind])).toEqual([["C", "create"]]);
    const d = weaponPath("D", WEAPONS, RECIPES, progress([]));
    expect(d.steps.map((s) => [s.entityId, s.kind])).toEqual([["A", "create"], ["D", "upgrade"]]);
  });
  it("objectif déjà forgé : aucun pas", () => {
    expect(weaponPath("B", WEAPONS, RECIPES, progress([["B", "forged"]])).steps).toEqual([]);
  });
  it("zenny inconnu : chemin incomplet", () => {
    const unknown = new Map([w("A", null, 1000, null), w("B", "A", null, null)].map((x) => [x.id, x]));
    expect(weaponPath("B", unknown, RECIPES, progress([["A", "forged"]])).complete).toBe(false);
  });
  it("objectif inconnu marqué forgé : jamais complet", () => {
    expect(weaponPath("Z", WEAPONS, RECIPES, progress([["Z", "forged"]])).complete).toBe(false);
  });
  it("recette manquante : chemin incomplet", () => {
    const noRecipe = new Map(RECIPES);
    noRecipe.delete("B");
    expect(weaponPath("B", WEAPONS, noRecipe, progress([["A", "forged"]])).complete).toBe(false);
  });
  it("armure : une étape de création", () => {
    const piece: ArmorPiece = { id: "P", nameFr: "P", slot: "Head", hunterType: "Blade", gender: "Both", rarity: 1, jpOnly: false, setId: "S", creationCost: 400 };
    const p = armorPath(piece, new Map([["P", { create: [line("hide", 2)], upgrade: [] }]]));
    expect(p.steps).toEqual([{ entityId: "P", kind: "create", items: [line("hide", 2)], zenny: 400 }]);
    expect(armorPath({ ...piece, id: "Q" }, new Map()).complete).toBe(false);
  });
});

describe("liste de courses", () => {
  it("additionne les objectifs sans compter deux fois une étape commune", () => {
    const none = progress([]);
    const list = shoppingList([weaponPath("B", WEAPONS, RECIPES, none), weaponPath("D", WEAPONS, RECIPES, none)]);
    // B : créer A (ore 5, 1000) + améliorer B (shard 2, 2000) ; D : créer A (déjà compté) + améliorer D (ore 2, 500).
    expect(list.items).toEqual([line("ore", 7), line("shard", 2)]);
    expect(list.zenny).toBe(3500);
    expect(list.incomplete).toEqual([]);
  });
  it("signale les objectifs incomplets", () => {
    const list = shoppingList([{ goalId: "X", startFrom: null, steps: [], complete: false }]);
    expect(list.incomplete).toEqual(["X"]);
  });
});
