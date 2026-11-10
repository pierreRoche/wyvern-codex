/** Note 0–3 de faiblesse ou d'efficacité : ✗ pour 0, une étoile par point, « — » si inconnue. */
export function ratingText(v: number | null): string {
  if (v === null) return "—";
  if (v <= 0) return "✗";
  return "★".repeat(v);
}
