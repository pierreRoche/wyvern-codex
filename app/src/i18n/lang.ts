export type Lang = "fr" | "en";
export const LANGS: Lang[] = ["fr", "en"];

export function parseLang(v: string | null | undefined): Lang | null {
  return v === "fr" || v === "en" ? v : null;
}

/** Langue de Windows (« fr-FR », « en-US »…) : français si elle commence par « fr », anglais sinon. */
export function systemLang(tag: string | null | undefined): Lang {
  return (tag ?? "").toLowerCase().startsWith("fr") ? "fr" : "en";
}

/** Réglage enregistré s'il est valide, sinon langue système. */
export function detectLang(stored: string | null, system: string | null | undefined): Lang {
  return parseLang(stored) ?? systemLang(system);
}

/** Nom affiché en titre (langue active, repli sur l'autre) et nom secondaire (vide s'il est identique ou absent). */
export function pickName(lang: Lang, fr: string, en: string): { main: string; other: string } {
  const [a, b] = lang === "en" ? [en, fr] : [fr, en];
  const main = a || b;
  const other = a && b && b !== main ? b : "";
  return { main, other };
}
