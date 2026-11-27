/**
 * Quêtes à apparition aléatoire : pas toujours affichées en jeu (il faut parfois finir une autre quête ou relancer).
 * Marquage par défaut venu de la base (quests.extra.random_appearance, règle du pipeline), corrigé par le joueur
 * quête par quête (réglage quests.randomOverrides : seules les valeurs différentes du défaut sont gardées).
 */
export type RandomOverrides = Readonly<Record<string, boolean>>;
export const NO_RANDOM_OVERRIDES: RandomOverrides = {};

export function isRandomQuest(questId: string, byDefault: boolean, overrides: RandomOverrides | undefined): boolean {
  const o = overrides?.[questId];
  return typeof o === "boolean" ? o : byDefault;
}

/** Nouveau marquage d'une quête ; revenir au défaut efface la correction. */
export function setRandomOverride(overrides: RandomOverrides, questId: string, random: boolean, byDefault: boolean): RandomOverrides {
  const next = { ...overrides };
  if (random === byDefault) delete next[questId];
  else next[questId] = random;
  return next;
}

/** Marquage par défaut lu dans la colonne `extra` (JSON) d'une quête. */
export function extraRandom(extra: unknown): boolean {
  if (typeof extra !== "string" || !extra) return false;
  try {
    const v: unknown = JSON.parse(extra);
    return typeof v === "object" && v !== null && (v as Record<string, unknown>).random_appearance === true;
  } catch {
    return false;
  }
}

export function parseRandomOverrides(raw: string | null): { value: RandomOverrides; error: boolean } {
  if (raw === null) return { value: NO_RANDOM_OVERRIDES, error: false };
  try {
    const v: unknown = JSON.parse(raw);
    if (typeof v === "object" && v !== null && !Array.isArray(v)) {
      const entries = Object.entries(v as Record<string, unknown>);
      const value = Object.fromEntries(entries.filter(([, b]) => typeof b === "boolean")) as Record<string, boolean>;
      return { value, error: Object.keys(value).length !== entries.length };
    }
  } catch {
    // illisible
  }
  return { value: NO_RANDOM_OVERRIDES, error: true };
}
