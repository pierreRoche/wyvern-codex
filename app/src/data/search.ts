import type { GameDb } from "./gameDb";

export type EntityKind = "monster" | "item" | "quest" | "weapon" | "armor" | "skill";
export interface SearchEntry { id: string; kind: EntityKind; nameFr: string; nameEn: string; hidden: boolean; key: string }
export interface SearchHit { entry: SearchEntry; score: number } // 0 exact, 1 début, 2 contient, 3 approché
export const SEARCH_LIMIT = 50;

/** Minuscules, sans accents latins ni ponctuation, ligatures œ/æ dépliées, espaces simples ; garde les lettres et chiffres de toute écriture (les marques dakuten/handakuten japonaises sont recomposées avec leur kana et ne sont pas retirées). */
export function normalize(text: string): string {
  return text
    .replace(/œ/g, "oe")
    .replace(/Œ/g, "OE")
    .replace(/æ/g, "ae")
    .replace(/Æ/g, "AE")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]+/g, "")
    .normalize("NFC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

/** Distance de Levenshtein ; renvoie max + 1 dès qu'elle dépasse max. */
export function editDistance(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let rowMin = i;
    for (let j = 1; j <= b.length; j++) {
      const v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      cur.push(v);
      if (v < rowMin) rowMin = v;
    }
    if (rowMin > max) return max + 1;
    prev = cur;
  }
  return Math.min(prev[b.length], max + 1);
}

interface NameRow { id: string; name_fr: string; name_en: string; hidden: number }

const QUERIES: [EntityKind, string][] = [
  ["monster", "SELECT id, name_fr, name_en, 0 AS hidden FROM monsters"],
  ["item", "SELECT id, name_fr, name_en, jp_only AS hidden FROM items WHERE type NOT IN ('Weapon', 'Armor', 'Decoration')"],
  ["quest", "SELECT id, name_fr, name_en, not_in_fr AS hidden FROM quests"],
  ["weapon", "SELECT id, name_fr, name_en, jp_only AS hidden FROM weapons"],
  ["armor", "SELECT id, name_fr, name_en, jp_only AS hidden FROM armor"],
  ["skill", "SELECT id, name_fr, name_en, 0 AS hidden FROM skills"],
];

export async function buildSearchIndex(db: Pick<GameDb, "select">): Promise<SearchEntry[]> {
  const entries: SearchEntry[] = [];
  for (const [kind, sql] of QUERIES) {
    for (const r of await db.select<NameRow & Record<string, unknown>>(sql)) {
      entries.push({
        id: r.id,
        kind,
        nameFr: r.name_fr,
        nameEn: r.name_en,
        hidden: Boolean(r.hidden),
        key: normalize(r.name_fr),
      });
    }
  }
  return entries;
}

export function search(
  index: SearchEntry[],
  query: string,
  options: { showHidden?: boolean; limit?: number } = {},
): SearchHit[] {
  const q = normalize(query);
  if (!q) return [];
  const hits: SearchHit[] = [];
  for (const entry of index) {
    if (entry.hidden && !options.showHidden) continue;
    const { key } = entry;
    let score: number | null = null;
    if (key === q) score = 0;
    else if (key.startsWith(q)) score = 1;
    else if (key.includes(q)) score = 2;
    else if (q.length >= 5) {
      let best = editDistance(q, key, 2);
      for (const word of key.split(" ")) best = Math.min(best, editDistance(q, word, 2));
      if (best <= 2) score = 3;
    }
    if (score !== null) hits.push({ entry, score });
  }
  hits.sort(
    (x, y) =>
      x.score - y.score ||
      x.entry.nameFr.length - y.entry.nameFr.length ||
      x.entry.nameFr.localeCompare(y.entry.nameFr, "fr"),
  );
  return hits.slice(0, options.limit ?? SEARCH_LIMIT);
}
