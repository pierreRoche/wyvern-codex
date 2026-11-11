import type { ArmorPiece, ArmorSet, ForgeWeapon, ProgressMap } from "./forgeTypes";

export interface Ratio { done: number; total: number; pct: number }
export interface ArmorProfile { hunter: "Blade" | "Gunner" | "Both"; gender: "Male" | "Female" }

export const DEFAULT_PROFILE: ArmorProfile = { hunter: "Both", gender: "Male" };
const HUNTERS = ["Blade", "Gunner", "Both"];
const GENDERS = ["Male", "Female"];

export function ratio(done: number, total: number): Ratio {
  return { done, total, pct: total > 0 ? Math.floor((done * 100) / total) : 0 };
}

export function parseProfile(raw: string | null): { value: ArmorProfile; error: boolean } {
  const value = { ...DEFAULT_PROFILE };
  if (raw === null) return { value, error: false };
  let o: unknown;
  try {
    o = JSON.parse(raw);
  } catch {
    return { value, error: true };
  }
  if (typeof o !== "object" || o === null) return { value, error: true };
  const r = o as Record<string, unknown>;
  let error = false;
  if (typeof r.hunter === "string" && HUNTERS.includes(r.hunter)) value.hunter = r.hunter as ArmorProfile["hunter"];
  else error = true;
  if (typeof r.gender === "string" && GENDERS.includes(r.gender)) value.gender = r.gender as ArmorProfile["gender"];
  else error = true;
  return { value, error };
}

export function pieceMatches(p: ArmorPiece, profile: ArmorProfile): boolean {
  const hunterOk = profile.hunter === "Both" || p.hunterType === "Both" || p.hunterType === "" || p.hunterType === profile.hunter;
  const genderOk = p.gender === "Both" || p.gender === "" || p.gender === profile.gender;
  return hunterOk && genderOk;
}

export function weaponStats(weapons: ForgeWeapon[], progress: ProgressMap, showHidden: boolean): { byType: Record<string, Ratio>; all: Ratio } {
  const counts: Record<string, [number, number]> = {};
  let done = 0;
  let total = 0;
  for (const w of weapons) {
    if (w.jpOnly && !showHidden) continue;
    const forged = progress.get(w.id) === "forged" ? 1 : 0;
    const c = (counts[w.type] ??= [0, 0]);
    c[0] += forged;
    c[1] += 1;
    done += forged;
    total += 1;
  }
  return { byType: Object.fromEntries(Object.entries(counts).map(([t, [d, n]]) => [t, ratio(d, n)])), all: ratio(done, total) };
}

export function armorStats(sets: ArmorSet[], orphans: ArmorPiece[], progress: ProgressMap, profile: ArmorProfile, showHidden: boolean): { bySet: Record<string, Ratio>; all: Ratio } {
  const visible = (p: ArmorPiece) => (showHidden || !p.jpOnly) && pieceMatches(p, profile);
  const forged = (p: ArmorPiece) => (progress.get(p.id) === "forged" ? 1 : 0);
  const bySet: Record<string, Ratio> = {};
  let done = 0;
  let total = 0;
  for (const s of sets) {
    const pieces = s.pieces.filter(visible);
    if (pieces.length === 0) continue;
    const d = pieces.reduce((a, p) => a + forged(p), 0);
    bySet[s.id] = ratio(d, pieces.length);
    done += d;
    total += pieces.length;
  }
  for (const p of orphans.filter(visible)) {
    done += forged(p);
    total += 1;
  }
  return { bySet, all: ratio(done, total) };
}
