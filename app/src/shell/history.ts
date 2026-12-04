import type { EntityKind } from "../data/search";

export type Route =
  | { view: "list"; kind: EntityKind }
  | { view: "entity"; id: string }
  | { view: "comparator" }
  | { view: "collection"; tab: "weapons" | "armor"; focus: string | null }
  | { view: "farm" }
  | { view: "progression" }
  | { view: "builds" }
  | { view: "canteen" }
  | { view: "home" };

export interface Entry {
  route: Route;
  /** Position de défilement de `main`, rangée quand on quitte l'entrée. */
  scrollTop: number;
  /** Onglet affiché par la page, quand elle en a. */
  tab?: string;
}

export interface History {
  entries: Entry[];
  index: number;
  /** Compteur de navigations réelles (ouverture, retour, suivant) : il ne change jamais pour une navigation sans effet. */
  nav: number;
  /** Vrai quand la dernière navigation réelle est un retour / suivant : la position rangée est alors rendue. */
  restoring: boolean;
}

export function initialHistory(route: Route): History {
  return { entries: [{ route, scrollTop: 0 }], index: 0, nav: 0, restoring: false };
}

function keepScroll(h: History, scrollTop: number): Entry[] {
  return h.entries.map((e, i) => (i === h.index ? { ...e, scrollTop } : e));
}

/** Range la position de l'entrée quittée, coupe l'avenir et ouvre `r` en haut de page. */
export function push(h: History, r: Route, scrollTop: number): History {
  return { entries: [...keepScroll(h, scrollTop).slice(0, h.index + 1), { route: r, scrollTop: 0 }], index: h.index + 1, nav: h.nav + 1, restoring: false };
}

export function back(h: History, scrollTop: number): History {
  return h.index > 0 ? { entries: keepScroll(h, scrollTop), index: h.index - 1, nav: h.nav + 1, restoring: true } : h;
}

export function forward(h: History, scrollTop: number): History {
  return h.index < h.entries.length - 1 ? { entries: keepScroll(h, scrollTop), index: h.index + 1, nav: h.nav + 1, restoring: true } : h;
}

export function setTab(h: History, tab: string): History {
  if (h.entries[h.index].tab === tab) return h;
  return { ...h, entries: h.entries.map((e, i) => (i === h.index ? { ...e, tab } : e)) };
}

export function currentEntry(h: History): Entry {
  return h.entries[h.index];
}

export function current(h: History): Route {
  return currentEntry(h).route;
}

export function canBack(h: History): boolean {
  return h.index > 0;
}

export function canForward(h: History): boolean {
  return h.index < h.entries.length - 1;
}

/** Vrai si le focus est dans un champ de saisie : les raccourcis de navigation ne doivent alors rien faire. */
export function isTypingTarget(el: Element | null): boolean {
  if (!el) return false;
  const tag = el.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
  return (el as HTMLElement).isContentEditable === true;
}

/** Au changement de jeu, l'historique repart de l'accueil (une fiche d'un autre jeu n'existerait plus). Le premier chargement n'est pas un changement. */
export function resetOnGameChange(h: History, previous: string | null, game: string | null): History {
  if (previous === null || game === null || previous === game) return h;
  return { ...initialHistory({ view: "home" }), nav: h.nav + 1 };
}
