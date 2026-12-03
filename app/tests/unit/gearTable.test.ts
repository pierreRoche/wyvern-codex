import { describe, expect, it, vi } from "vitest";
import {
  chooseSort, DEFAULT_ARMOR_TABLE, DEFAULT_WEAPON_TABLE, filterArmor, filterWeapons, parseArmorTable, parseWeaponTable,
  sortArmor, sortWeapons, weaponElementLabel, withSkillTree, type ArmorRow, type WeaponRow,
} from "../../src/domain/gearTable";
import { fr } from "../../src/i18n/fr";
import { en } from "../../src/i18n/en";

const w = (id: string, o: Partial<WeaponRow> = {}): WeaponRow => ({
  id, nameFr: id, type: "great_sword", rarity: 1, attack: 480, trueAttack: 100, affinity: 0, elements: [], slots: 0, isFinal: false, ...o,
});
const a = (id: string, o: Partial<ArmorRow> = {}): ArmorRow => ({
  id, nameFr: id, part: "Head", rarity: 1, defense: 10, maxDefense: 20,
  res: { fire: 0, water: 0, thunder: 0, ice: 0, dragon: 0 }, hunterType: "Blade", slots: 0, skills: [], ...o,
});
const ids = (rows: { id: string }[]) => rows.map((r) => r.id);
const none = new Map();

describe("tableau des armes : filtres", () => {
  const rows = [
    w("A", { type: "great_sword", rarity: 2, elements: [{ type: "fire", value: 200, awaken: false }] }),
    w("B", { type: "bow", rarity: 5, isFinal: true }),
    w("C", { type: "lance", rarity: 8, elements: [{ type: "water", value: 100, awaken: false }, { type: "ice", value: 300, awaken: true }] }),
  ];
  const f = (o: Partial<typeof DEFAULT_WEAPON_TABLE>, progress: Map<string, "forged" | "goal" | "done"> = none) =>
    ids(filterWeapons(rows, { ...DEFAULT_WEAPON_TABLE, ...o }, progress));
  it("type, rareté, texte", () => {
    expect(f({ types: ["bow", "lance"] })).toEqual(["B", "C"]);
    expect(f({ rarityMin: 3, rarityMax: 6 })).toEqual(["B"]);
    expect(f({ text: "c" })).toEqual(["C"]);
  });
  it("élément : aucun, ou l'un des éléments (y compris à éveiller)", () => {
    expect(f({ element: "none" })).toEqual(["B"]);
    expect(f({ element: "ice" })).toEqual(["C"]);
    expect(f({ element: "fire" })).toEqual(["A"]);
  });
  it("mes armes : forgées, objectifs, finales", () => {
    const p = new Map<string, "forged" | "goal" | "done">([["A", "forged"], ["C", "goal"]]);
    expect(f({ mine: "forged" }, p)).toEqual(["A"]);
    expect(f({ mine: "goal" }, p)).toEqual(["C"]);
    expect(f({ mine: "final" })).toEqual(["B"]);
  });
});

describe("tableau des armes : tri", () => {
  const s = (o: Partial<typeof DEFAULT_WEAPON_TABLE>) => ({ ...DEFAULT_WEAPON_TABLE, ...o });
  it("brut réel entre types, pas l'attaque affichée", () => {
    const rows = [w("Hache", { attack: 700, trueAttack: 130 }), w("Lames", { attack: 196, trueAttack: 140 })];
    expect(ids(sortWeapons(rows, s({ sort: "raw", desc: true }), "fr"))).toEqual(["Lames", "Hache"]);
  });
  it("élément : actif avant éveil à valeur égale, armes sans élément en bas dans les deux sens", () => {
    const rows = [
      w("Brut"),
      w("Eveil", { elements: [{ type: "fire", value: 300, awaken: true }] }),
      w("Actif", { elements: [{ type: "fire", value: 300, awaken: false }] }),
      w("Faible", { elements: [{ type: "water", value: 100, awaken: false }] }),
    ];
    expect(ids(sortWeapons(rows, s({ sort: "element", desc: true }), "fr"))).toEqual(["Actif", "Eveil", "Faible", "Brut"]);
    expect(ids(sortWeapons(rows, s({ sort: "element", desc: false }), "fr")).slice(-1)[0]).toBe("Brut");
  });
  it("élément filtré : la valeur de cet élément, pas la plus forte", () => {
    const rows = [
      w("Double", { elements: [{ type: "water", value: 100, awaken: false }, { type: "ice", value: 400, awaken: false }] }),
      w("Eau", { elements: [{ type: "water", value: 200, awaken: false }] }),
    ];
    expect(ids(sortWeapons(rows, s({ sort: "element", desc: true, element: "water" }), "fr"))).toEqual(["Eau", "Double"]);
    expect(ids(sortWeapons(rows, s({ sort: "element", desc: true }), "fr"))).toEqual(["Double", "Eau"]);
  });
  it("départage : rareté décroissante puis nom", () => {
    const rows = [w("B", { rarity: 1 }), w("A", { rarity: 1 }), w("C", { rarity: 4 })];
    expect(ids(sortWeapons(rows, s({ sort: "affinity", desc: true }), "fr"))).toEqual(["C", "A", "B"]);
    expect(ids(sortWeapons(rows, s({ sort: "name", desc: true }), "fr"))).toEqual(["C", "B", "A"]);
  });
  it("en-tête : même colonne inverse le sens, autre colonne prend le sens par défaut", () => {
    const st = chooseSort(DEFAULT_WEAPON_TABLE, "rarity", true);
    expect([st.sort, st.desc]).toEqual(["rarity", true]);
    expect(chooseSort(st, "rarity", true).desc).toBe(false);
    expect(chooseSort(st, "name", true).desc).toBe(false);
  });
});

describe("tableau des armures", () => {
  const rows = [
    a("Casque", { part: "Head", hunterType: "Blade", res: { fire: 3, water: -2, thunder: 0, ice: 0, dragon: 0 },
      skills: [{ treeId: "t1", name: "Expert", points: 2 }] }),
    a("Cotte", { part: "Body", hunterType: "Gunner", rarity: 4, maxDefense: 50, res: { fire: 1, water: 4, thunder: 0, ice: 0, dragon: 0 },
      skills: [{ treeId: "t1", name: "Expert", points: 5 }] }),
    a("Bottes", { part: "Legs", hunterType: "Both", res: { fire: 0, water: 0, thunder: 2, ice: 0, dragon: 0 },
      skills: [{ treeId: "t1", name: "Expert", points: -1 }] }),
  ];
  const f = (o: Partial<typeof DEFAULT_ARMOR_TABLE>) => ids(filterArmor(rows, { ...DEFAULT_ARMOR_TABLE, ...o }, none));
  const s = (o: Partial<typeof DEFAULT_ARMOR_TABLE>) => ids(sortArmor(rows, { ...DEFAULT_ARMOR_TABLE, ...o }, "fr"));
  it("partie, lame/artilleur (les deux toujours visibles), résistance minimale", () => {
    expect(f({ parts: ["Head", "Legs"] })).toEqual(["Casque", "Bottes"]);
    expect(f({ hunter: "Gunner" })).toEqual(["Cotte", "Bottes"]);
    expect(f({ resElement: "fire", resMin: 1 })).toEqual(["Casque", "Cotte"]);
    expect(f({ resElement: "water", resMin: 3 })).toEqual(["Cotte"]);
  });
  it("talent : seulement les points positifs, tri par points", () => {
    const st = withSkillTree(DEFAULT_ARMOR_TABLE, "t1");
    expect([st.sort, st.desc]).toEqual(["skill", true]);
    expect(ids(sortArmor(filterArmor(rows, st, none), st, "fr"))).toEqual(["Cotte", "Casque"]);
    expect(withSkillTree(st, null).sort).toBe("name");
  });
  it("défense élémentaire : somme des éléments cochés", () => {
    expect(s({ sort: "res", desc: true, resSort: ["fire"] })).toEqual(["Casque", "Cotte", "Bottes"]);
    expect(s({ sort: "res", desc: true, resSort: ["water"] })).toEqual(["Cotte", "Bottes", "Casque"]);
    expect(s({ sort: "res", desc: true, resSort: ["fire", "water"] })).toEqual(["Cotte", "Casque", "Bottes"]);
    expect(s({ sort: "defense", desc: true })[0]).toBe("Cotte");
  });
});

describe("réglages des tableaux", () => {
  it("valeurs absentes ou illisibles → défauts", () => {
    expect(parseWeaponTable(null)).toEqual({ value: DEFAULT_WEAPON_TABLE, error: false });
    expect(parseWeaponTable("{oops")).toEqual({ value: DEFAULT_WEAPON_TABLE, error: true });
    expect(parseArmorTable("[1]")).toEqual({ value: DEFAULT_ARMOR_TABLE, error: true });
  });
  it("champs invalides remplacés un par un", () => {
    const v = parseWeaponTable(JSON.stringify({ rarityMin: 4, element: "laser", sort: "raw", desc: true, types: ["bow", 3] })).value;
    expect(v).toEqual({ ...DEFAULT_WEAPON_TABLE, rarityMin: 4, sort: "raw", desc: true, types: ["bow"] });
    const ar = parseArmorTable(JSON.stringify({ parts: ["Head", "Tail"], resElement: "ice", resSort: ["fire", "x"], skillTree: "t1" })).value;
    expect(ar).toEqual({ ...DEFAULT_ARMOR_TABLE, parts: ["Head"], resElement: "ice", resSort: ["fire"], skillTree: "t1" });
  });
});

describe("libellés d'éléments et tri par nom selon la langue", () => {
  it("nom d'élément ou de statut d'arme : français et anglais, type inconnu tel quel", () => {
    expect(weaponElementLabel("fire", fr)).toBe("Feu");
    expect(weaponElementLabel("blastblight", fr)).toBe("Explosion");
    expect(weaponElementLabel("paralysis", en)).toBe("Paralysis");
    expect(weaponElementLabel("blastblight", en)).toBe("Blast");
    expect(weaponElementLabel("inconnu", en)).toBe("inconnu");
  });
  it("tri par nom : la langue choisit l'ordre alphabétique", () => {
    const rows = [w("Zèbre"), w("Zebu"), w("Abc")];
    // Ce moteur ICU classe pareil en « fr » et en « en » : on vérifie que la langue est bien transmise à localeCompare.
    for (const lang of ["fr", "en"] as const) {
      const spy = vi.spyOn(String.prototype, "localeCompare");
      try {
        expect(sortWeapons(rows, DEFAULT_WEAPON_TABLE, lang).map((r) => r.id)).toEqual(["Abc", "Zèbre", "Zebu"]);
        expect(spy).toHaveBeenCalled();
        expect(spy.mock.calls.every((c) => c[1] === lang)).toBe(true);
      } finally {
        spy.mockRestore();
      }
    }
  });
});
