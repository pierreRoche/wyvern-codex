import type { Lang } from "../i18n/lang";

const LOCALES: Record<Lang, string> = { fr: "fr-FR", en: "en-US" };
const nf = (digits: number, lang: Lang) =>
  new Intl.NumberFormat(LOCALES[lang], { maximumFractionDigits: digits, minimumFractionDigits: 0 });
/** Signe pour cent : espace avant en français (« 31 % »), collé en anglais (« 31% »). */
const pct = (text: string, lang: Lang) => (lang === "fr" ? `${text} %` : `${text}%`);

/** Chance 0–1 → « 31 % », « 4,2 % », « > 99 % » (anglais : « 4.2% »). */
export function formatChance(chance: number, lang: Lang = "fr"): string {
  if (chance >= 1) return pct("100", lang);
  const p = chance * 100;
  if (p >= 99.5) return pct("> 99", lang);
  if (p > 0 && p < 0.1) return pct(`< ${nf(1, lang).format(0.1)}`, lang);
  return pct(nf(p < 10 ? 1 : 0, lang).format(p), lang);
}

/** Pourcentage 0–100 → « 43 % », « 2,5 % ». */
export function formatPct(value: number, lang: Lang = "fr"): string {
  return pct(nf(1, lang).format(value), lang);
}

export function formatCount(x: number, lang: Lang = "fr"): string {
  if (x > 0 && x < 0.05) return `< ${nf(1, lang).format(0.1)}`;
  return nf(1, lang).format(x);
}
