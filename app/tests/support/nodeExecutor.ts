import { DatabaseSync } from "node:sqlite";
import type { OpenDb, Row, SqlExecutor } from "../../src/data/executor";

export interface SpyExecutor extends SqlExecutor { writes: string[] }

export function openNodeDb(path: string, options: { readOnly?: boolean } = {}): SpyExecutor {
  const db = new DatabaseSync(path, { readOnly: options.readOnly ?? false });
  const writes: string[] = [];
  return {
    writes,
    async select<T extends Row = Row>(sql: string, params: unknown[] = []) {
      return db.prepare(sql).all(...(params as never[])) as T[];
    },
    async execute(sql: string, params: unknown[] = []) {
      writes.push(sql);
      db.prepare(sql).run(...(params as never[]));
    },
    async close() {
      db.close();
    },
  };
}

export const openNode: OpenDb = async (path) => openNodeDb(path);
