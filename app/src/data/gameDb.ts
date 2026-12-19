import type { Lang } from "../i18n/lang";
import type { OpenDb, Row } from "./executor";
import type { FileOps } from "./fileOps";
import { loadMeta } from "./queries/meta";

/** Versions lisibles : la 5 n'a pas les tables de déblocage, la 6 pas celles de la cantine, la 7 pas celles des tirs
 * (écrans ou armes concernés : « base à mettre à jour »), la 8 ni les coups exacts ni la défense de quête
 * (comparateur : combinaison de référence seulement, défense saisie à la main), la 9 pas les textes anglais des états et conditions
 * (colonnes `_en` du schéma 10), la 10 ni les recettes de joyaux (variantes) ni `items.combinable` (filtres de fabrication :
 * joyaux non filtrés), la 11 pas les échanges du Camelot wyvérien (`trades`), la 12 est la version courante. */
export const SUPPORTED_SCHEMA_VERSIONS: readonly string[] = ["5", "6", "7", "8", "9", "10", "11", "12"];
/** Version attendue, affichée quand la base est incompatible. */
export const SUPPORTED_SCHEMA_VERSION = "12";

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
  /** Langue des textes lus par les requêtes (`loc`). */
  readonly lang: Lang;
  /** Version du schéma de la base (`meta.schema_version`) : les colonnes anglaises du schéma 10 n'existent pas avant. */
  readonly schemaVersion: number;
  select<T extends Row = Row>(sql: string, params?: unknown[]): Promise<T[]>;
  close(): Promise<void>;
}

/** Ce dont une requête a besoin : la lecture, et la langue (français si absente, pour les tests et les bases factices). */
export type QueryDb = Pick<GameDb, "select"> & { readonly lang?: Lang; readonly schemaVersion?: number };

/** La même base dans une autre langue : nouvel objet (les écrans qui dépendent de `db` se rechargent), même connexion. */
export function withLang(db: GameDb, lang: Lang): GameDb {
  if (db.lang === lang) return db;
  return { game: db.game, lang, schemaVersion: db.schemaVersion, select: (sql, params) => db.select(sql, params), close: () => db.close() };
}

/** Expression SQL du texte `col` (« i.name » → colonnes i.name_fr / i.name_en) dans la langue de `db`, avec repli sur l'autre langue si vide. */
export function loc(db: { readonly lang?: Lang }, col: string): string {
  const [a, b] = db.lang === "en" ? ["en", "fr"] : ["fr", "en"];
  return `COALESCE(NULLIF(${col}_${a}, ''), ${col}_${b})`;
}

/**
 * Texte qui n'existait qu'en français avant le schéma 10.
 * fr : expression SQL française (ex. "h.state_fr") ; en : colonne anglaise du schéma 10 (ex. "h.state_en") ;
 * raw : repli final facultatif (ex. "h.state", code brut).
 * Français, ou base < 10 : COALESCE(fr, raw) (fr seul sans raw : COALESCE exige deux arguments en SQLite).
 * Anglais et base ≥ 10 : COALESCE(NULLIF(en, ''), fr, raw).
 */
export function locText(db: { readonly lang?: Lang; readonly schemaVersion?: number }, fr: string, en: string, raw?: string): string {
  const tail = raw ? `, ${raw}` : "";
  if (db.lang !== "en" || (db.schemaVersion ?? 0) < 10) return raw ? `COALESCE(${fr}, ${raw})` : fr;
  return `COALESCE(NULLIF(${en}, ''), ${fr}${tail})`;
}

export async function openGameDb(path: string, ops: FileOps, open: OpenDb): Promise<GameDb> {
  if (!(await ops.exists(path))) throw new MissingGameDb(path);
  const db = await open(path);
  let meta: Map<string, string>;
  try {
    meta = await loadMeta(db);
  } catch (e) {
    await db.close().catch(() => {});
    throw e;
  }
  const found = meta.get("schema_version") ?? null;
  if (found === null || !SUPPORTED_SCHEMA_VERSIONS.includes(found)) {
    await db.close();
    throw new IncompatibleGameDb(found, SUPPORTED_SCHEMA_VERSION);
  }
  const game = meta.get("game") ?? "";
  return {
    game,
    lang: "fr",
    schemaVersion: Number(found),
    select: (sql, params) => db.select(sql, params),
    close: () => db.close(),
  };
}
