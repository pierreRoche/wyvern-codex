import type { OpenDb, Row } from "./executor";
import type { FileOps } from "./fileOps";

/** Versions lisibles : la 5 n'a pas les tables de déblocage, la 6 pas celles de la cantine, la 7 pas celles des tirs
 * (écrans ou armes concernés : « base à mettre à jour »), la 8 ni les coups exacts ni la défense de quête
 * (comparateur : combinaison de référence seulement, défense saisie à la main). */
export const SUPPORTED_SCHEMA_VERSIONS: readonly string[] = ["5", "6", "7", "8", "9"];
/** Version attendue, affichée quand la base est incompatible. */
export const SUPPORTED_SCHEMA_VERSION = "9";

export class MissingGameDb extends Error {
  readonly path: string;
  constructor(path: string) {
    super(`Base de jeu introuvable : ${path}`);
    this.name = "MissingGameDb";
    this.path = path;
  }
}

export class IncompatibleGameDb extends Error {
  readonly found: string | null;
  readonly expected: string;
  constructor(found: string | null, expected: string) {
    super(`Base de jeu incompatible : schéma ${found ?? "inconnu"} (attendu ${expected})`);
    this.name = "IncompatibleGameDb";
    this.found = found;
    this.expected = expected;
  }
}

export interface GameDb {
  readonly game: string;
  select<T extends Row = Row>(sql: string, params?: unknown[]): Promise<T[]>;
  close(): Promise<void>;
}

export async function openGameDb(path: string, ops: FileOps, open: OpenDb): Promise<GameDb> {
  if (!(await ops.exists(path))) throw new MissingGameDb(path);
  const db = await open(path);
  let rows: { key: string; value: string }[];
  try {
    rows = await db.select<{ key: string; value: string }>("SELECT key, value FROM meta");
  } catch (e) {
    await db.close().catch(() => {});
    throw e;
  }
  const meta = new Map(rows.map((r) => [r.key, r.value]));
  const found = meta.get("schema_version") ?? null;
  if (found === null || !SUPPORTED_SCHEMA_VERSIONS.includes(found)) {
    await db.close();
    throw new IncompatibleGameDb(found, SUPPORTED_SCHEMA_VERSION);
  }
  const game = meta.get("game") ?? "";
  return {
    game,
    select: (sql, params) => db.select(sql, params),
    close: () => db.close(),
  };
}
