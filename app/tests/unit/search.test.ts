import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { openGameDb } from "../../src/data/gameDb";
import { buildSearchIndex, editDistance, normalize, search, type SearchEntry } from "../../src/data/search";
import { openNodeDb } from "../support/nodeExecutor";
import { nodeFileOps } from "../support/nodeFileOps";

const FIXTURE = join(import.meta.dirname, "..", "fixtures", "test.game.db");

describe("normalize", () => {
  it("retire accents, ponctuation et casse", () => {
    expect(normalize("Éclat Rathalos")).toBe("eclat rathalos");
    expect(normalize("  Lame garde d'élite +")).toBe("lame garde d elite");
  });
});

describe("normalize (ligatures)", () => {
  it("déplie œ et æ", () => {
    expect(normalize("Opération Cœur de lion")).toBe("operation coeur de lion");
    expect(normalize("ŒUF Æther")).toBe("oeuf aether");
  });
});

describe("normalize (écritures non latines)", () => {
  it("conserve le japonais", () => {
    expect(normalize("ホウマノツルギ")).toBe("ホウマノツルギ");
  });
});

describe("editDistance", () => {
  it("calcule Levenshtein avec plafond", () => {
    expect(editDistance("rathlos", "rathalos", 2)).toBe(1);
    expect(editDistance("abcdef", "uvwxyz", 2)).toBe(3);
  });
});

describe("recherche sur la base de test", () => {
  let index: SearchEntry[];
  beforeAll(async () => {
    const db = await openGameDb(FIXTURE, nodeFileOps, async (p) => openNodeDb(p, { readOnly: true }));
    index = await buildSearchIndex(db);
    await db.close();
  });

  it("indexe les clés normalisées des deux langues", () => {
    expect(index.every((e) => e.keyEn === normalize(e.nameEn))).toBe(true);
    expect(index.every((e) => e.keyFr === normalize(e.nameFr))).toBe(true);
  });

  it("indexe monstres, objets, quêtes, armes et talents, sans armes/armures/joyaux parmi les objets", () => {
    const has = (kind: string, name: string) => index.some((e) => e.kind === kind && e.nameFr === name);
    expect(has("monster", "Rathalos")).toBe(true);
    expect(has("item", "Éclat Rathalos")).toBe(true);
    expect(has("quest", "Quête du steak")).toBe(true);
    expect(has("weapon", "Lame garde d'élite")).toBe(true);
    expect(has("skill", "Attaque + (P)")).toBe(true);
    expect(has("skilltree", "Attaque")).toBe(true);
    expect(index.some((e) => e.kind === "item" && ["mh4u:item:6634", "mh4u:item:1914", "mh4u:item:1572"].includes(e.id))).toBe(false);
  });

  it("classe exact avant contient", () => {
    const hits = search(index, "rathalos");
    expect(hits[0].entry.nameFr).toBe("Rathalos");
    expect(hits[0].score).toBe(0);
    const eclat = hits.find((h) => h.entry.nameFr === "Éclat Rathalos");
    expect(eclat?.score).toBe(1); // « Rathalos Shard » (nom anglais) commence par la requête
    expect(hits.indexOf(eclat!)).toBeGreaterThan(0);
  });

  it("préfixe insensible à la casse", () => {
    const hits = search(index, "RATHA");
    expect(hits[0].entry.nameFr).toBe("Rathalos");
    expect(hits[0].score).toBe(1);
  });

  it("tolère une faute de frappe (score 3)", () => {
    const hit = search(index, "rathlos").find((h) => h.entry.nameFr === "Rathalos");
    expect(hit?.score).toBe(3);
  });

  it("pas d'approché sous 5 caractères", () => {
    expect(search(index, "rath").some((h) => h.score === 3)).toBe(false);
  });

  it("masque la quête not_in_fr sauf showHidden", () => {
    expect(search(index, "bonus").some((h) => h.entry.id === "mh4u:quest:3")).toBe(false);
    expect(search(index, "bonus", { showHidden: true }).some((h) => h.entry.id === "mh4u:quest:3")).toBe(true);
  });

  it("marque l'arme jp_only comme masquée et l'ignore sauf showHidden", () => {
    const jp = index.find((e) => e.id === "mh4u:weapon:7000");
    expect(jp?.hidden).toBe(true);
    const synthetic: SearchEntry = { id: "x:weapon:1", kind: "weapon", nameFr: "Épée cachée", nameEn: "Hidden", hidden: true, keyFr: normalize("Épée cachée"), keyEn: normalize("Hidden") };
    expect(search([synthetic], "epee")).toEqual([]);
    expect(search([synthetic], "epee", { showHidden: true })).toHaveLength(1);
  });

  it("trouve l'arme japonaise seulement avec showHidden", () => {
    expect(search(index, "ホウマノツルギ").some((h) => h.entry.id === "mh4u:weapon:7000")).toBe(false);
    expect(search(index, "ホウマノツルギ", { showHidden: true }).some((h) => h.entry.id === "mh4u:weapon:7000")).toBe(true);
  });

  it("respecte limit et requête vide", () => {
    expect(search(index, "a", { limit: 2 }).length).toBeLessThanOrEqual(2);
    expect(search(index, "   ")).toEqual([]);
  });
});

describe("recherche bilingue", () => {
  const entry = (id: string, nameFr: string, nameEn: string): SearchEntry =>
    ({ id, kind: "monster", nameFr, nameEn, hidden: false, keyFr: normalize(nameFr), keyEn: normalize(nameEn) });
  const index = [entry("a", "Grand Jaggi", "Great Jaggi"), entry("b", "Seltas du désert", "Desert Seltas")];

  it("trouve un nom français ou anglais, quelle que soit la langue", () => {
    expect(search(index, "great jaggi", { lang: "fr" }).map((h) => h.entry.id)).toEqual(["a"]);
    expect(search(index, "grand jaggi", { lang: "en" }).map((h) => h.entry.id)).toEqual(["a"]);
    expect(search(index, "desert", { lang: "fr" }).map((h) => h.entry.id)).toEqual(["b"]);
  });
  it("garde le meilleur score des deux noms", () => {
    expect(search(index, "desert seltas", { lang: "fr" })[0].score).toBe(0);
  });
});
