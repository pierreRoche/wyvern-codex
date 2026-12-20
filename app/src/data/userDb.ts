import type { OpenDb, SqlExecutor } from "./executor";
import type { ProgressState } from "../domain/forgeTypes";
import type { FileOps } from "./fileOps";

export const SETTING_KEYS = {
  lastGame: "last_game",
  alwaysOnTop: "always_on_top",
  showHidden: "show_hidden_content",
  language: "app.language",
} as const;

export type Migration = string[];

// Chaque instruction de migration doit être idempotente (rejouable après un échec partiel) :
// le pool de connexions du plugin SQL empêche d'avoir une transaction fiable sur plusieurs instructions.
export const MIGRATIONS: Migration[] = [
  [
    "CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)",
    "CREATE TABLE IF NOT EXISTS progress (entity_id TEXT PRIMARY KEY, state TEXT NOT NULL, updated_at TEXT NOT NULL)",
  ],
];

export interface ProgressStore {
  getAllProgress(): Promise<Map<string, ProgressState>>;
  setProgress(entityId: string, state: ProgressState | null): Promise<void>;
}

export interface UserDump {
  settings: { key: string; value: string }[];
  progress: { entity_id: string; state: string; updated_at: string }[];
}

export interface UserDb extends ProgressStore {
  dumpAll(): Promise<UserDump>;
  replaceAll(data: UserDump): Promise<void>;
  resetGame(game: string): Promise<void>;
  getSetting(key: string): Promise<string | null>;
  setSetting(key: string, value: string): Promise<void>;
  close(): Promise<void>;
}

export interface OpenedUserDb {
  db: UserDb;
  recoveredFrom: string | null;
  recoveryCause: string | null;
  version: number;
}

type Checked = { ex: SqlExecutor; cause: null } | { ex: null; cause: string };

class IntegrityError extends Error {}

/** Le remplacement des données a échoué et la restauration de l'instantané aussi. */
export class RestoreFailedError extends Error {
  constructor(public readonly cause: unknown, public readonly restoreCause: unknown) {
    super(`Restauration impossible : ${String(restoreCause)} (cause initiale : ${String(cause)})`);
  }
}

async function writeAll(db: SqlExecutor, data: UserDump): Promise<void> {
  await db.execute("DELETE FROM settings");
  await db.execute("DELETE FROM progress");
  for (const s of data.settings) {
    await db.execute("INSERT OR REPLACE INTO settings (key, value) VALUES (?1, ?2)", [s.key, s.value]);
  }
  for (const p of data.progress) {
    await db.execute(
      "INSERT OR REPLACE INTO progress (entity_id, state, updated_at) VALUES (?1, ?2, ?3)",
      [p.entity_id, p.state, p.updated_at],
    );
  }
}

// Seule une corruption avérée justifie la mise en quarantaine : une base verrouillée, un refus
// d'accès ou une erreur d'E/S ne doivent jamais écarter les données de progression.
const CORRUPTION = /not a database|malformed|SQLITE_CORRUPT|SQLITE_NOTADB|file is encrypted/i;

function isCorruption(e: unknown): boolean {
  return e instanceof IntegrityError || CORRUPTION.test(e instanceof Error ? e.message : String(e));
}

async function openChecked(path: string, open: OpenDb, check: boolean): Promise<Checked> {
  let ex: SqlExecutor | null = null;
  try {
    ex = await open(path);
    if (check) {
      const rows = await ex.select<Record<string, unknown>>("PRAGMA integrity_check");
      const result = rows.length === 0 ? "aucun résultat" : String(Object.values(rows[0])[0]);
      if (result !== "ok") throw new IntegrityError(`contrôle d'intégrité en échec : ${result}`);
    }
    return { ex, cause: null };
  } catch (e) {
    if (ex) await ex.close().catch(() => {});
    if (!isCorruption(e)) throw e;
    return { ex: null, cause: e instanceof Error ? e.message : String(e) };
  }
}

export async function openUserDb(
  path: string,
  ops: FileOps,
  open: OpenDb,
  migrations: Migration[] = MIGRATIONS,
): Promise<OpenedUserDb> {
  let existed = await ops.exists(path);
  let recoveredFrom: string | null = null;
  const checked = await openChecked(path, open, existed);
  let recoveryCause: string | null = null;
  let db: SqlExecutor;
  if (checked.ex) {
    db = checked.ex;
  } else {
    recoveryCause = checked.cause;
    recoveredFrom = await ops.quarantine(path);
    existed = false;
    db = await open(path);
  }

  try {
    return await migrate(db, path, ops, migrations, existed, recoveredFrom, recoveryCause);
  } catch (e) {
    await db.close().catch(() => {});
    throw e;
  }
}

async function migrate(
  db: SqlExecutor,
  path: string,
  ops: FileOps,
  migrations: Migration[],
  existed: boolean,
  recoveredFrom: string | null,
  recoveryCause: string | null,
): Promise<OpenedUserDb> {
  await db.execute(
    "CREATE TABLE IF NOT EXISTS schema_migrations (version INTEGER PRIMARY KEY, applied_at TEXT NOT NULL)",
  );
  const rows = await db.select<{ v: number | null }>("SELECT MAX(version) AS v FROM schema_migrations");
  const current = Number(rows[0]?.v ?? 0);

  for (let v = current + 1; v <= migrations.length; v++) {
    if (existed && v > 1) await ops.backup(path, String(v - 1));
    for (const statement of migrations[v - 1]) await db.execute(statement);
    await db.execute("INSERT INTO schema_migrations (version, applied_at) VALUES (?1, datetime('now'))", [v]);
  }

  return {
    recoveredFrom,
    recoveryCause,
    version: Math.max(current, migrations.length),
    db: {
      async getSetting(key) {
        const r = await db.select<{ value: string }>("SELECT value FROM settings WHERE key = ?1", [key]);
        return r.length > 0 ? r[0].value : null;
      },
      async setSetting(key, value) {
        await db.execute(
          "INSERT INTO settings (key, value) VALUES (?1, ?2) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
          [key, value],
        );
      },
      async getAllProgress() {
        const rows = await db.select<{ entity_id: string; state: string }>("SELECT entity_id, state FROM progress");
        return new Map(rows.filter((r) => r.state === "forged" || r.state === "goal" || r.state === "done").map((r) => [r.entity_id, r.state as ProgressState]));
      },
      async setProgress(entityId, state) {
        if (state === null) {
          await db.execute("DELETE FROM progress WHERE entity_id = ?1", [entityId]);
          return;
        }
        await db.execute(
          "INSERT INTO progress (entity_id, state, updated_at) VALUES (?1, ?2, datetime('now')) " +
            "ON CONFLICT(entity_id) DO UPDATE SET state = excluded.state, updated_at = excluded.updated_at",
          [entityId, state],
        );
      },
      async dumpAll() {
        const settings = await db.select<{ key: string; value: string }>("SELECT key, value FROM settings ORDER BY key");
        const progress = await db.select<{ entity_id: string; state: string; updated_at: string }>(
          "SELECT entity_id, state, updated_at FROM progress ORDER BY entity_id",
        );
        return { settings, progress };
      },
      // Pas de transaction fiable sur plusieurs instructions (cf. MIGRATIONS) : on prend un instantané
      // et, si une instruction échoue, on vide puis on réinsère l'instantané avant de relancer l'erreur.
      async replaceAll(data) {
        const snapshot = await this.dumpAll();
        try {
          await writeAll(db, data);
        } catch (e) {
          try {
            await writeAll(db, snapshot);
          } catch (restoreError) {
            throw new RestoreFailedError(e, restoreError);
          }
          throw e;
        }
      },
      async resetGame(game) {
        const pattern = `${game.replace(/[\\%_]/g, "\\$&")}:%`;
        await db.execute("DELETE FROM progress WHERE entity_id LIKE ?1 ESCAPE '\\'", [pattern]);
        await db.execute("DELETE FROM settings WHERE key LIKE ?1 ESCAPE '\\'", [pattern]);
      },
      close: () => db.close(),
    },
  };
}

/** Clés des réglages propres à un jeu (préfixées par le jeu dans la table settings). */
export const GAME_SETTING_KEYS = {
  assumptions: "dropChance.assumptions",
  hunterRank: "progression.hunterRank",
  hub: "progression.hub",
  filters: "materialSearch.filters",
  comparison: "damage.comparison",
  namedConfigs: "damage.namedConfigs",
  armorProfile: "collection.armorProfile",
  armorFilters: "collection.armorFilters",
  pathChoices: "forge.pathChoices",
  inventory: "farm.inventory",
  margin: "farm.margin",
  excludedGoals: "farm.excludedGoals",
  savedBuilds: "build.saved",
  talismans: "build.talismans",
  search: "build.search",
  weaponTable: "lists.weaponTable",
  armorTable: "lists.armorTable",
  randomOverrides: "quests.randomOverrides",
} as const;

export interface GameSettingsStore {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
}

export function gameSettingsStore(db: Pick<UserDb, "getSetting" | "setSetting">, game: string): GameSettingsStore {
  return {
    get: (key) => db.getSetting(`${game}:${key}`),
    set: (key, value) => db.setSetting(`${game}:${key}`, value),
  };
}
