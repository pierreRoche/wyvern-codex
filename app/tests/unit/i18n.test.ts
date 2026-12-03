import { describe, expect, it } from "vitest";
import { en } from "../../src/i18n/en";
import { fr } from "../../src/i18n/fr";
import { detectLang, parseLang, pickName, systemLang } from "../../src/i18n/lang";

/** Chemins des feuilles d'un dictionnaire, avec leur type (« string » ou « function »). */
function leaves(o: unknown, prefix = ""): string[] {
  if (typeof o === "string" || typeof o === "function") return [`${prefix}:${typeof o}`];
  return Object.entries(o as Record<string, unknown>).flatMap(([k, v]) => leaves(v, prefix ? `${prefix}.${k}` : k));
}

describe("dictionnaires", () => {
  it("fr et en ont les mêmes clés et les mêmes types", () => {
    expect(leaves(en).sort()).toEqual(leaves(fr).sort());
  });
  it("aucune valeur anglaise vide", () => {
    const empty = leaves(en).filter((l) => l.endsWith(":string"))
      .map((l) => l.split(":")[0])
      .filter((path) => (path.split(".").reduce<unknown>((o, k) => (o as Record<string, unknown>)[k], en) as string).trim() === "");
    expect(empty).toEqual([]);
  });
});

describe("choix de la langue", () => {
  it("langue système", () => {
    expect(systemLang("fr-FR")).toBe("fr");
    expect(systemLang("fr")).toBe("fr");
    expect(systemLang("FR-ca")).toBe("fr");
    expect(systemLang("en-US")).toBe("en");
    expect(systemLang("de-DE")).toBe("en");
    expect(systemLang(undefined)).toBe("en");
  });
  it("réglage enregistré prioritaire, sinon langue système", () => {
    expect(parseLang("en")).toBe("en");
    expect(parseLang("de")).toBeNull();
    expect(parseLang(null)).toBeNull();
    expect(detectLang("en", "fr-FR")).toBe("en");
    expect(detectLang("fr", "en-US")).toBe("fr");
    expect(detectLang(null, "fr-FR")).toBe("fr");
    expect(detectLang("n'importe quoi", "de-DE")).toBe("en");
  });
  it("nom principal et nom secondaire", () => {
    expect(pickName("fr", "Grand Jaggi", "Great Jaggi")).toEqual({ main: "Grand Jaggi", other: "Great Jaggi" });
    expect(pickName("en", "Grand Jaggi", "Great Jaggi")).toEqual({ main: "Great Jaggi", other: "Grand Jaggi" });
    expect(pickName("en", "Nom", "")).toEqual({ main: "Nom", other: "" });
    expect(pickName("fr", "Rathalos", "Rathalos")).toEqual({ main: "Rathalos", other: "" });
  });
});
