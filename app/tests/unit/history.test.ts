import { describe, expect, it } from "vitest";
import {
  back, canBack, canForward, current, currentEntry, forward, initialHistory, isTypingTarget, push, resetOnGameChange, setTab, type History, type Route,
} from "../../src/shell/history";

const home: Route = { view: "home" };
const a: Route = { view: "entity", id: "mh4u:monster:1" };
const b: Route = { view: "entity", id: "mh4u:item:2" };
const c: Route = { view: "list", kind: "quest" };

function start(): History {
  return initialHistory(home);
}

describe("history", () => {
  it("push ×3, back ×2, forward ×1", () => {
    let h = push(push(push(start(), a, 0), b, 0), c, 0);
    expect(current(h)).toEqual(c);
    h = back(back(h, 0), 0);
    expect(current(h)).toEqual(a);
    h = forward(h, 0);
    expect(current(h)).toEqual(b);
  });

  it("un push après un back coupe l'avenir", () => {
    let h = push(push(start(), a, 0), b, 0);
    h = back(h, 0);
    h = push(h, c, 0);
    expect(h.entries.map((e) => e.route)).toEqual([home, a, c]);
    expect(forward(h, 0)).toEqual(h);
  });

  it("back au début et forward à la fin ne bougent pas", () => {
    const h = start();
    expect(back(h, 0).index).toBe(0);
    const e = push(h, a, 0);
    expect(forward(e, 0).index).toBe(1);
  });

  it("push range la position de l'entrée quittée et ouvre la nouvelle en haut", () => {
    const h = push(start(), a, 340);
    expect(h.entries[0].scrollTop).toBe(340);
    expect(currentEntry(h)).toEqual({ route: a, scrollTop: 0 });
  });

  it("back puis forward rendent les positions rangées", () => {
    let h = push(push(start(), a, 100), b, 250);
    h = back(h, 30);
    expect(currentEntry(h).scrollTop).toBe(250);
    expect(h.entries[2].scrollTop).toBe(30);
    h = back(h, 250);
    expect(currentEntry(h).scrollTop).toBe(100);
    h = forward(h, 100);
    expect(currentEntry(h).scrollTop).toBe(250);
    h = forward(h, 250);
    expect(currentEntry(h).scrollTop).toBe(30);
  });

  it("le compteur ne bouge que pour une navigation réelle", () => {
    const h = push(start(), a, 0);
    const s0 = start();
    expect(back(s0, 0)).toBe(s0);
    expect(forward(h, 0).nav).toBe(h.nav);
    const b1 = back(h, 0);
    expect(b1.nav).toBe(h.nav + 1);
    expect(b1.restoring).toBe(true);
    expect(push(b1, c, 0).restoring).toBe(false);
  });

  it("setTab fixe l'onglet de l'entrée courante seulement", () => {
    let h = push(start(), a, 0);
    h = setTab(h, "hitzones");
    expect(currentEntry(h).tab).toBe("hitzones");
    expect(h.entries[0].tab).toBeUndefined();
    h = back(h, 0);
    expect(currentEntry(h).tab).toBeUndefined();
    h = forward(h, 0);
    expect(currentEntry(h).tab).toBe("hitzones");
  });

  it("canBack et canForward aux bornes", () => {
    let h = start();
    expect(canBack(h)).toBe(false);
    expect(canForward(h)).toBe(false);
    h = push(h, a, 0);
    expect(canBack(h)).toBe(true);
    expect(canForward(h)).toBe(false);
    h = back(h, 0);
    expect(canBack(h)).toBe(false);
    expect(canForward(h)).toBe(true);
  });
});

describe("isTypingTarget", () => {
  // Pas de DOM dans l'environnement de test : de simples objets portant les propriétés lues.
  const make = (tagName: string, isContentEditable = false) => ({ tagName, isContentEditable }) as unknown as Element;
  it("vrai pour input, textarea, select et contenteditable", () => {
    expect(isTypingTarget(make("INPUT"))).toBe(true);
    expect(isTypingTarget(make("TEXTAREA"))).toBe(true);
    expect(isTypingTarget(make("SELECT"))).toBe(true);
    expect(isTypingTarget(make("DIV", true))).toBe(true);
  });
  it("faux pour un bouton, le corps et null", () => {
    expect(isTypingTarget(make("BUTTON"))).toBe(false);
    expect(isTypingTarget(make("BODY"))).toBe(false);
    expect(isTypingTarget(null)).toBe(false);
  });

  it("repart de l'accueil au changement de jeu, mais pas au premier chargement", () => {
    const h = push(push(start(), a, 0), b, 0);
    expect(resetOnGameChange(h, null, "mh4u")).toBe(h);
    expect(resetOnGameChange(h, "mh4u", "mh4u")).toBe(h);
    expect(resetOnGameChange(h, "mh4u", null)).toBe(h);
    const r = resetOnGameChange(h, "mh4u", "mhgen");
    expect(r.entries).toEqual([{ route: home, scrollTop: 0 }]);
    expect(r.index).toBe(0);
    expect(canBack(r)).toBe(false);
    expect(canForward(r)).toBe(false);
    expect(r.nav).toBe(h.nav + 1);
  });
});
