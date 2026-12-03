export type Meal = "none" | "carver" | "carver_plus";

export interface Assumptions {
  bodyCarves: number;
  tailCarves: number;
  otherCarves: number;
  breaks: number;
  captures: number;
  shiny: number;
  other: number;
  boxLines: number;
  gathering: number;
  meal: Meal;
  carverRate: number;
  carverPlusRate: number;
}

export type NumericKey = Exclude<keyof Assumptions, "meal">;

/** Bornes et statut d'un champ ; son libellé et son aide sont dans le dictionnaire (`common.assumptions.fields`). */
export interface FieldInfo {
  min: number;
  max: number;
  /** Valeur non confirmée (affichée avec un badge « estimation »). */
  estimate: boolean;
}

export const DEFAULT_ASSUMPTIONS: Assumptions = {
  bodyCarves: 3,
  tailCarves: 1,
  otherCarves: 1,
  breaks: 1,
  captures: 2,
  shiny: 1,
  other: 1,
  boxLines: 3,
  gathering: 1,
  meal: "none",
  carverRate: 25,
  carverPlusRate: 50,
};

export const FIELDS: Record<NumericKey, FieldInfo> = {
  bodyCarves: { min: 1, max: 10, estimate: false },
  tailCarves: { min: 0, max: 10, estimate: false },
  otherCarves: { min: 0, max: 10, estimate: true },
  breaks: { min: 0, max: 10, estimate: true },
  captures: { min: 0, max: 10, estimate: true },
  shiny: { min: 0, max: 10, estimate: true },
  other: { min: 0, max: 10, estimate: true },
  boxLines: { min: 0, max: 10, estimate: true },
  gathering: { min: 0, max: 10, estimate: true },
  carverRate: { min: 0, max: 100, estimate: true },
  carverPlusRate: { min: 0, max: 100, estimate: true },
};

export const MEALS: readonly Meal[] = ["none", "carver", "carver_plus"];

/** Entier dans les bornes du champ, sinon null. */
export function checkField(key: NumericKey, raw: string): number | null {
  const text = raw.trim();
  if (!/^\d+$/.test(text)) return null;
  const n = Number(text);
  const f = FIELDS[key];
  return n >= f.min && n <= f.max ? n : null;
}

/** Lit le JSON enregistré. Toute valeur illisible est remplacée par son défaut et signalée par `error`. */
export function parseAssumptions(raw: string | null): { value: Assumptions; error: boolean } {
  const value: Assumptions = { ...DEFAULT_ASSUMPTIONS };
  if (raw === null) return { value, error: false };
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { value, error: true };
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return { value, error: true };
  let error = false;
  for (const [k, v] of Object.entries(parsed)) {
    if (k === "meal") {
      if (typeof v === "string" && (MEALS as readonly string[]).includes(v)) value.meal = v as Meal;
      else error = true;
      continue;
    }
    if (!Object.prototype.hasOwnProperty.call(FIELDS, k)) {
      error = true;
      continue;
    }
    const key = k as NumericKey;
    const n = typeof v === "number" ? checkField(key, String(v)) : null;
    if (n === null) error = true;
    else value[key] = n;
  }
  return { value, error };
}
