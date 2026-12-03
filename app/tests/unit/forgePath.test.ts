import { describe, expect, it, vi } from "vitest";
import type { ArmorPiece, ForgeWeapon, ProgressMap, Recipes } from "../../src/domain/forgeTypes";
import { armorPath, certainAncestors, parsePathChoices, weaponPath, weaponPathOptions } from "../../src/domain/forgePath";
import { goalShopping, parseExcludedGoals } from "../../src/domain/goalShopping";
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
    const list = shoppingList([weaponPath("B", WEAPONS, RECIPES, none), weaponPath("D", WEAPONS, RECIPES, none)], "fr");
    // B : créer A (ore 5, 1000) + améliorer B (shard 2, 2000) ; D : créer A (déjà compté) + améliorer D (ore 2, 500).
    expect(list.items).toEqual([line("ore", 7), line("shard", 2)]);
    expect(list.zenny).toBe(3500);
    expect(list.incomplete).toEqual([]);
  });
  it("trie les objets par nom dans la langue demandée", () => {
    const named = (itemName: string) => ({ itemId: itemName, itemName, quantity: 1 });
    const path = { goalId: "X", startFrom: null, steps: [{ entityId: "X", kind: "create" as const, items: [named("Scale"), named("Ore"), named("Hide")], zenny: 0 }], complete: true };
    // Ce moteur ICU classe pareil en « fr » et en « en » : on vérifie que la langue est bien transmise à localeCompare.
    for (const lang of ["fr", "en"] as const) {
      const spy = vi.spyOn(String.prototype, "localeCompare");
      try {
        expect(shoppingList([path], lang).items.map((i) => i.itemName)).toEqual(["Hide", "Ore", "Scale"]);
        expect(spy).toHaveBeenCalled();
        expect(spy.mock.calls.every((c) => c[1] === lang)).toBe(true);
      } finally {
        spy.mockRestore();
      }
    }
  });
  it("signale les objectifs incomplets", () => {
    const list = shoppingList([{ goalId: "X", startFrom: null, steps: [], complete: false }], "fr");
    expect(list.incomplete).toEqual(["X"]);
  });
});

describe("armes précédentes certaines", () => {
  it("remonte tant que l'arme ne se forge pas directement, jusqu'à la première forgeable", () => {
    expect(certainAncestors("B", WEAPONS, RECIPES)).toEqual(["A"]);
    expect(certainAncestors("D", WEAPONS, RECIPES)).toEqual(["A"]);
  });
  it("une arme forgeable directement ne prouve rien ; la racine n'a pas de précédente", () => {
    expect(certainAncestors("C", WEAPONS, RECIPES)).toEqual([]);
    expect(certainAncestors("A", WEAPONS, RECIPES)).toEqual([]);
  });
  it("remonte plusieurs niveaux et s'arrête sur un cycle de données", () => {
    const chain = new Map([w("R", null, 100, null), w("S", "R", null, 1), w("T", "S", null, 1)].map((x) => [x.id, x]));
    expect(certainAncestors("T", chain, new Map())).toEqual(["S", "R"]);
    const loop = new Map([w("X", "Y", null, 1), w("Y", "X", null, 1)].map((x) => [x.id, x]));
    expect(certainAncestors("X", loop, new Map())).toEqual(["Y"]);
  });
});

describe("chemins possibles d'un objectif", () => {
  it("améliorer depuis l'arme forgée ou forger l'objectif directement ; le défaut reste l'amélioration", () => {
    const p = progress([["A", "forged"], ["C", "goal"]]);
    const options = weaponPathOptions("C", WEAPONS, RECIPES, p);
    expect(options.map((o) => o.key)).toEqual(["upgrade:A", "create:C"]);
    expect(options[1].path.steps.map((s) => [s.entityId, s.kind, s.zenny])).toEqual([["C", "create", 9000]]);
    expect(weaponPath("C", WEAPONS, RECIPES, p)).toEqual(options[0].path);
  });
  it("sans arme forgée : forges de la lignée, de la plus proche à la plus lointaine", () => {
    const options = weaponPathOptions("C", WEAPONS, RECIPES, progress([]));
    expect(options.map((o) => o.key)).toEqual(["create:C", "create:A"]);
    expect(options[1].path.steps.map((s) => [s.entityId, s.kind])).toEqual([["A", "create"], ["B", "upgrade"], ["C", "upgrade"]]);
  });
  it("les forges plus lointaines que l'arme forgée sont exclues", () => {
    expect(weaponPathOptions("C", WEAPONS, RECIPES, progress([["B", "forged"]])).map((o) => o.key)).toEqual(["upgrade:B", "create:C"]);
    expect(weaponPathOptions("D", WEAPONS, RECIPES, progress([["A", "forged"]])).map((o) => o.key)).toEqual(["upgrade:A"]);
  });
  it("un choix possible est appliqué, un choix impossible retombe sur le défaut", () => {
    const p = progress([["A", "forged"]]);
    expect(weaponPath("C", WEAPONS, RECIPES, p, "create:C").steps.map((s) => s.kind)).toEqual(["create"]);
    expect(weaponPath("C", WEAPONS, RECIPES, progress([]), "upgrade:A").steps.map((s) => s.entityId)).toEqual(["C"]);
  });
  it("la liste de courses suit le chemin choisi", () => {
    const data = { weapons: [...WEAPONS.values()], weaponRecipes: RECIPES, armorRecipes: new Map() };
    const p = progress([["A", "forged"], ["C", "goal"]]);
    const armor = { sets: [], orphans: [] };
    expect(goalShopping(data, armor, p, {}, new Set(), "fr").list.zenny).toBe(5000);
    expect(goalShopping(data, armor, p, { C: "create:C" }, new Set(), "fr").list).toMatchObject({ zenny: 9000, items: [line("gem", 1)] });
  });
  it("lecture des choix enregistrés", () => {
    expect(parsePathChoices(null)).toEqual({ value: {}, error: false });
    expect(parsePathChoices(JSON.stringify({ C: "create:C" }))).toEqual({ value: { C: "create:C" }, error: false });
    expect(parsePathChoices("pas du json")).toEqual({ value: {}, error: true });
    expect(parsePathChoices(JSON.stringify({ C: "n'importe", D: 3, E: "upgrade:A" }))).toEqual({ value: { E: "upgrade:A" }, error: true });
    expect(parsePathChoices("[]").error).toBe(true);
  });
});

describe("objectifs écartés du farm", () => {
  const data = { weapons: [...WEAPONS.values()], weaponRecipes: RECIPES, armorRecipes: new Map() };
  const armor = { sets: [], orphans: [] };
  it("un objectif écarté reste listé mais sort de la liste de courses", () => {
    const p = progress([["B", "goal"], ["D", "goal"], ["Z", "goal"]]);
    const all = goalShopping(data, armor, p, {}, new Set(), "fr");
    expect(all.goals.map((g) => [g.id, g.included])).toEqual([["B", true], ["D", true]]); // Z inconnu : ignoré
    const without = goalShopping(data, armor, p, {}, new Set(["D"]), "fr");
    expect(without.goalCount).toBe(1);
    expect(without.goals.map((g) => [g.id, g.kind, g.included])).toEqual([["B", "weapon", true], ["D", "weapon", false]]);
    expect(without.list.items).toEqual([line("ore", 5), line("shard", 2)]); // plus l'amélioration en D (ore ×2)
  });
  it("lecture du réglage", () => {
    expect(parseExcludedGoals(null)).toEqual({ value: [], error: false });
    expect(parseExcludedGoals(JSON.stringify(["B"]))).toEqual({ value: ["B"], error: false });
    expect(parseExcludedGoals(JSON.stringify(["B", 3]))).toEqual({ value: ["B"], error: true });
    expect(parseExcludedGoals("{")).toEqual({ value: [], error: true });
  });
});
