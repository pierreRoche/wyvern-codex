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

export interface FieldInfo {
  label: string;
  help: string;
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
  bodyCarves: { label: "Découpes du corps", help: "Découpes sur un gros monstre tué (3 dans MH4U ; certains monstres ont leur propre nombre, les petits monstres 1).", min: 1, max: 10, estimate: false },
  tailCarves: { label: "Découpes de la queue", help: "Découpes sur une queue coupée.", min: 0, max: 10, estimate: false },
  otherCarves: { label: "Autres découpes", help: "Tête, bouche, « feint la mort », KO…", min: 0, max: 10, estimate: true },
  breaks: { label: "Tirages par partie cassée", help: "Objets obtenus pour chaque partie cassée.", min: 0, max: 10, estimate: true },
  captures: { label: "Objets de capture", help: "Objets reçus en récompense d'une capture.", min: 0, max: 10, estimate: true },
  shiny: { label: "Étoiles scintillantes", help: "Objets ramassés sur les étoiles laissées par le monstre.", min: 0, max: 10, estimate: true },
  other: { label: "Autres sources du monstre", help: "Virus, minage sur le dos…", min: 0, max: 10, estimate: true },
  boxLines: { label: "Lignes par boîte de récompense", help: "Tirages aléatoires dans chaque boîte (A, B, secondaire).", min: 0, max: 10, estimate: true },
  gathering: { label: "Récoltes par point", help: "Tirages sur chaque point de récolte de la zone de la quête.", min: 0, max: 10, estimate: true },
  carverRate: { label: "Taux Félyne dépeceur (%)", help: "Chance d'un dépeçage en plus (corps et queue). Aucun taux officiel connu.", min: 0, max: 100, estimate: true },
  carverPlusRate: { label: "Taux Félyne dépeceur+ (%)", help: "Chance d'un dépeçage en plus (corps et queue). Aucun taux officiel connu.", min: 0, max: 100, estimate: true },
};

export const MEAL_LABELS: Record<Meal, string> = {
  none: "Aucun",
  carver: "Félyne dépeceur",
  carver_plus: "Félyne dépeceur+",
};

const MEALS = Object.keys(MEAL_LABELS) as Meal[];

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
      if (typeof v === "string" && (MEALS as string[]).includes(v)) value.meal = v as Meal;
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
