import type { OpenDb, SqlExecutor } from "./executor";
import type { FileOps } from "./fileOps";

export const SETTING_KEYS = {
  lastGame: "last_game",
  alwaysOnTop: "always_on_top",
  showHidden: "show_hidden_content",
} as const;

export type Migration = string[];

export const MIGRATIONS: Migration[] = [
  [
    "CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)",
    "CREATE TABLE progress (entity_id TEXT PRIMARY KEY, state TEXT NOT NULL, updated_at TEXT NOT NULL)",
  ],
];

export interface UserDb {
  getSetting(key: string): Promise<string | null>;
  setSetting(key: string, value: string): Promise<void>;
  close(): Promise<void>;
}

export interface OpenedUserDb {
  db: UserDb;
  recoveredFrom: string | null;
  version: number;
}

async function openChecked(path: string, open: OpenDb, check: boolean): Promise<SqlExecutor | null> {
  let ex: SqlExecutor | null = null;
  try {
    ex = await open(path);
    if (check) {
      const rows = await ex.select<Record<string, unknown>>("PRAGMA integrity_check");
      if (rows.length === 0 || Object.values(rows[0])[0] !== "ok") throw new Error("integrity_check");
    }
    return ex;
  } catch {
    if (ex) await ex.close().catch(() => {});
    return null;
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
  let ex = await openChecked(path, open, existed);
  if (!ex) {
    recoveredFrom = await ops.quarantine(path);
    existed = false;
    ex = await open(path);
  }
  const db = ex;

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
      close: () => db.close(),
    },
  };
}
