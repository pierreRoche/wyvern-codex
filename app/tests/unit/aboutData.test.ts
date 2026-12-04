import { describe, expect, it } from "vitest";
import { cachedPages, formatBuiltAt } from "../../src/modules/settings/aboutData";

const SOURCES = '{"ghs_mh4u_db_sha1": "abc123", "kiranico_cached_pages": "669"}';

describe("cachedPages", () => {
  it("lit le nombre de pages Kiranico du vrai format de meta.source_versions", () => {
    expect(cachedPages(SOURCES)).toBe("669");
  });
  it("accepte un nombre JSON", () => {
    expect(cachedPages('{"kiranico_cached_pages": 12}')).toBe("12");
  });
  it("renvoie null si la clé, la valeur ou le JSON manque ou est mauvais", () => {
    expect(cachedPages(undefined)).toBeNull();
    expect(cachedPages("")).toBeNull();
    expect(cachedPages('{"ghs_mh4u_db_sha1": "abc"}')).toBeNull();
    expect(cachedPages('{"kiranico_cached_pages": null}')).toBeNull();
    expect(cachedPages("pas du json")).toBeNull();
  });
});

describe("formatBuiltAt", () => {
  const iso = "2026-11-19T10:30:00Z";
  it("formate la date selon la langue", () => {
    expect(formatBuiltAt(iso, "fr")).toBe(new Date(iso).toLocaleString("fr-FR"));
    expect(formatBuiltAt(iso, "en")).toBe(new Date(iso).toLocaleString("en-US"));
    expect(formatBuiltAt(iso, "fr")).not.toBe(formatBuiltAt(iso, "en"));
  });
  it("renvoie null si la date est absente ou invalide", () => {
    expect(formatBuiltAt(undefined, "fr")).toBeNull();
    expect(formatBuiltAt("", "fr")).toBeNull();
    expect(formatBuiltAt("hier", "en")).toBeNull();
  });
});
