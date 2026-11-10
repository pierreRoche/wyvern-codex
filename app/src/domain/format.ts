const nf = (digits: number) => new Intl.NumberFormat("fr-FR", { maximumFractionDigits: digits, minimumFractionDigits: 0 });

/** Chance 0–1 → « 31 % », « 4,2 % », « > 99 % ». */
export function formatChance(chance: number): string {
  if (chance >= 1) return "100 %";
  const p = chance * 100;
  if (p >= 99.5) return "> 99 %";
  if (p > 0 && p < 0.1) return "< 0,1 %";
  return `${nf(p < 10 ? 1 : 0).format(p)} %`;
}

/** Pourcentage 0–100 → « 43 % », « 2,5 % ». */
export function formatPct(pct: number): string {
  return `${nf(1).format(pct)} %`;
}

export function formatCount(x: number): string {
  if (x > 0 && x < 0.05) return "< 0,1";
  return nf(1).format(x);
}
