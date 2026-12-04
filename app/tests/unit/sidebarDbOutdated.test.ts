import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { LangProvider, type Lang } from "../../src/i18n";
import { Sidebar } from "../../src/shell/Sidebar";

const noop = () => {};

function render(lang: Lang, dbSchemaVersion?: number): string {
  const sidebar = createElement(Sidebar, {
    active: null, onSelect: noop, onSettings: noop, onAbout: noop, onComparator: noop, comparatorActive: false,
    onCollection: noop, collectionActive: false, onFarm: noop, farmActive: false,
    onProgression: noop, progressionActive: false, onBuilds: noop, buildsActive: false,
    onCanteen: noop, canteenActive: false, dbSchemaVersion,
  });
  return renderToStaticMarkup(createElement(LangProvider, { lang, setLang: noop, children: sidebar }));
}

describe("note « base de jeu à mettre à jour » de la barre latérale", () => {
  it("s'affiche en anglais avec un schéma antérieur au 10", () => {
    const html = render("en", 9);
    expect(html).toContain('data-testid="db-outdated"');
    expect(html).toContain("Game database out of date");
  });

  it("est masquée en anglais avec le schéma 10 ou sans base ouverte", () => {
    expect(render("en", 10)).not.toContain("db-outdated");
    expect(render("en", undefined)).not.toContain("db-outdated");
  });

  it("est masquée en français, quel que soit le schéma", () => {
    expect(render("fr", 9)).not.toContain("db-outdated");
    expect(render("fr", 10)).not.toContain("db-outdated");
  });
});
