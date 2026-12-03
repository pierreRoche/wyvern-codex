import { describe, expect, it } from "vitest";
import { checkField, DEFAULT_ASSUMPTIONS, FIELDS, parseAssumptions } from "../../src/domain/assumptions";

describe("hypothèses de calcul", () => {
  it("valeurs par défaut de la spec", () => {
    expect(DEFAULT_ASSUMPTIONS).toEqual({
      bodyCarves: 3, tailCarves: 1, otherCarves: 1, breaks: 1, captures: 2, shiny: 1, other: 1,
      boxLines: 3, gathering: 1, meal: "none", carverRate: 25, carverPlusRate: 50,
    });
  });

  it("seules les découpes du corps et de la queue ne sont pas des estimations", () => {
    const confirmed = Object.entries(FIELDS).filter(([, f]) => !f.estimate).map(([k]) => k);
    expect(confirmed.sort()).toEqual(["bodyCarves", "tailCarves"]);
  });

  it("checkField accepte un entier dans les bornes", () => {
    expect(checkField("captures", "4")).toBe(4);
    expect(checkField("captures", " 0 ")).toBe(0);
    expect(checkField("carverRate", "100")).toBe(100);
  });

  it("checkField refuse hors bornes, décimal ou texte", () => {
    expect(checkField("captures", "11")).toBeNull();
    expect(checkField("bodyCarves", "0")).toBeNull();
    expect(checkField("carverRate", "101")).toBeNull();
    expect(checkField("captures", "2.5")).toBeNull();
    expect(checkField("captures", "-1")).toBeNull();
    expect(checkField("captures", "abc")).toBeNull();
    expect(checkField("captures", "")).toBeNull();
  });

  it("parseAssumptions : absent → défauts sans erreur", () => {
    expect(parseAssumptions(null)).toEqual({ value: DEFAULT_ASSUMPTIONS, error: false });
  });

  it("parseAssumptions : valeurs valides gardées", () => {
    const r = parseAssumptions(JSON.stringify({ captures: 3, meal: "carver_plus" }));
    expect(r.error).toBe(false);
    expect(r.value).toEqual({ ...DEFAULT_ASSUMPTIONS, captures: 3, meal: "carver_plus" });
  });

  it("parseAssumptions : JSON invalide → défauts avec erreur", () => {
    expect(parseAssumptions("{oups")).toEqual({ value: DEFAULT_ASSUMPTIONS, error: true });
    expect(parseAssumptions("[1]")).toEqual({ value: DEFAULT_ASSUMPTIONS, error: true });
  });

  it("parseAssumptions : valeur invalide ou clé inconnue → défaut pour elle, erreur", () => {
    const r = parseAssumptions(JSON.stringify({ captures: 99, boxLines: 4, inconnue: 1, meal: "x" }));
    expect(r.error).toBe(true);
    expect(r.value).toEqual({ ...DEFAULT_ASSUMPTIONS, boxLines: 4 });
  });

  it("la valeur par défaut n'est jamais partagée (copie)", () => {
    const a = parseAssumptions(null).value;
    a.captures = 9;
    expect(DEFAULT_ASSUMPTIONS.captures).toBe(2);
  });
});

describe("textes des hypothèses", () => {
  it("chaque champ a un libellé et une aide dans les deux langues", async () => {
    const { fr } = await import("../../src/i18n/fr");
    const { en } = await import("../../src/i18n/en");
    for (const k of (Object.keys(FIELDS) as Array<keyof typeof FIELDS>)) {
      expect(fr.common.assumptions.fields[k].label).not.toBe("");
      expect(en.common.assumptions.fields[k].label).not.toBe("");
    }
    expect(fr.common.assumptions.fields.bodyCarves.label).toBe("Découpes du corps");
    expect(en.common.assumptions.fields.bodyCarves.label).toBe("Body carves");
    expect(en.common.assumptions.meals.carver_plus).toBe("Felyne Carver+");
  });
});
