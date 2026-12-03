import type { MaterialQuest } from "../data/queries/materialSources";
import { isRandomQuest, type RandomOverrides } from "./randomQuests";
import type { SourceKind } from "./dropChance";
import { HUB_ORDER, RANK_ORDER, type Hub, type Rank } from "./gameTerms";
import type { Messages } from "../i18n";

export type SourceGroup = "monsters" | "rewards" | "gathering";

export interface MaterialFilters {
  hubs: Hub[];
  ranks: Rank[];
  starsMin: number;
  starsMax: number;
  sources: SourceGroup[];
  singleMonster: boolean;
  showNotInFr: boolean;
  /** Seulement les quêtes faites ou débloquées d'après la Progression. */
  availableOnly: boolean;
  /** Masque les quêtes à apparition aléatoire. */
  hideRandom: boolean;
}

export const SOURCE_GROUPS: SourceGroup[] = ["monsters", "rewards", "gathering"];
/** Libellé d'une puce de source (monstres, récompenses, récolte). */
export const sourceLabel = (group: SourceGroup, t: Messages): string => t.encyclopedia.filters.sources[group];
export const STARS_MIN = 1;
export const STARS_MAX = 10;

export const DEFAULT_FILTERS: MaterialFilters = {
  hubs: [...HUB_ORDER],
  ranks: [...RANK_ORDER],
  starsMin: STARS_MIN,
  starsMax: STARS_MAX,
  sources: [...SOURCE_GROUPS],
  singleMonster: false,
  showNotInFr: false,
  availableOnly: false,
  hideRandom: false,
};

export function sourceGroupOf(kind: SourceKind): SourceGroup {
  if (kind === "reward") return "rewards";
  if (kind === "gathering") return "gathering";
  return "monsters";
}

function listOf<T extends string>(v: unknown, allowed: T[]): T[] | null {
  if (!Array.isArray(v) || !v.every((x) => typeof x === "string" && (allowed as string[]).includes(x))) return null;
  return allowed.filter((a) => v.includes(a)); // ordre canonique, sans doublon
}

const isStar = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= STARS_MIN && (v as number) <= STARS_MAX;

export function parseFilters(raw: string | null): { value: MaterialFilters; error: boolean } {
  const value: MaterialFilters = { ...DEFAULT_FILTERS, hubs: [...DEFAULT_FILTERS.hubs], ranks: [...DEFAULT_FILTERS.ranks], sources: [...DEFAULT_FILTERS.sources] };
  if (raw === null) return { value, error: false };
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { value, error: true };
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return { value, error: true };
  const o = parsed as Record<string, unknown>;
  let error = Object.keys(o).some((k) => !Object.prototype.hasOwnProperty.call(DEFAULT_FILTERS, k));
  const hubs = "hubs" in o ? listOf(o.hubs, HUB_ORDER) : value.hubs;
  const ranks = "ranks" in o ? listOf(o.ranks, RANK_ORDER) : value.ranks;
  const sources = "sources" in o ? listOf(o.sources, SOURCE_GROUPS) : value.sources;
  if (hubs) value.hubs = hubs; else error = true;
  if (ranks) value.ranks = ranks; else error = true;
  if (sources) value.sources = sources; else error = true;
  const min = "starsMin" in o ? o.starsMin : value.starsMin;
  const max = "starsMax" in o ? o.starsMax : value.starsMax;
  if (isStar(min) && isStar(max) && min <= max) {
    value.starsMin = min;
    value.starsMax = max;
  } else error = true;
  for (const k of ["singleMonster", "showNotInFr", "availableOnly", "hideRandom"] as const) {
    if (!(k in o)) continue;
    if (typeof o[k] === "boolean") value[k] = o[k] as boolean;
    else error = true;
  }
  return { value, error };
}

/** Gros monstres à chasser (hors intrus) ; un seul monstre listé compte autant de fois que l'objectif l'annonce. */
export function largeTargets(q: MaterialQuest): number {
  const n = q.monsters.filter((m) => m.large && !m.unstable).length;
  return n === 1 ? Math.max(1, q.goalCount) : n;
}

/** Quête jouable (faite ou débloquée) ; absent : pas de progression connue, toutes les quêtes passent. */
export type QuestAvailable = (questId: string) => boolean;
/** Contexte du joueur pour les filtres : quêtes jouables, corrections du marquage « apparition aléatoire ». */
export interface QuestContext { available?: QuestAvailable; randomOverrides?: RandomOverrides }

export function applyFilters(quests: MaterialQuest[], f: MaterialFilters, ctx: QuestContext = {}): MaterialQuest[] {
  const out: MaterialQuest[] = [];
  for (const q of quests) {
    if (!f.hubs.includes(q.hub) || !f.ranks.includes(q.rank)) continue;
    if (q.level < f.starsMin || q.level > f.starsMax) continue;
    if (q.notInFr && !f.showNotInFr) continue;
    if (f.singleMonster && largeTargets(q) > 1) continue;
    if (f.availableOnly && ctx.available && !ctx.available(q.id)) continue;
    if (f.hideRandom && isRandomQuest(q.id, q.randomDefault, ctx.randomOverrides)) continue;
    const sources = q.sources.filter((s) => f.sources.includes(sourceGroupOf(s.kind)));
    if (sources.length === 0) continue;
    out.push({ ...q, sources });
  }
  return out;
}
