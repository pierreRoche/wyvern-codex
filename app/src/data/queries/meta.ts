import type { QueryDb } from "../gameDb";

/** Table `meta` de la base de jeu (clé → valeur) : date de construction, versions des sources… */
export async function loadMeta(db: QueryDb): Promise<Map<string, string>> {
  const rows = await db.select<{ key: string; value: string }>("SELECT key, value FROM meta");
  return new Map(rows.map((r) => [r.key, r.value]));
}
