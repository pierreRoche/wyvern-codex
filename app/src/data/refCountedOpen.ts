import type { OpenDb, Row, SqlExecutor } from "./executor";

export interface RawConnection {
  select<T extends Row = Row>(sql: string, params?: unknown[]): Promise<T[]>;
  execute(sql: string, params?: unknown[]): Promise<void>;
  close(): Promise<void>;
}

/**
 * Connexions partagées par chemin, avec compteur de références.
 * Le plugin SQL identifie les connexions par chemin : fermer un handle périmé couperait la
 * connexion d'un ouvreur plus récent du même fichier. La connexion réelle n'est donc fermée
 * qu'à la dernière fermeture, et chaque handle ne compte qu'une fois (fermeture idempotente).
 */
export function createRefCountedOpen(load: (path: string) => Promise<RawConnection>): OpenDb {
  const entries = new Map<string, { conn: Promise<RawConnection>; refs: number }>();

  return async (path) => {
    let entry = entries.get(path);
    if (!entry) {
      const created = { conn: load(path), refs: 0 };
      entries.set(path, created);
      created.conn.catch(() => {
        if (entries.get(path) === created) entries.delete(path);
      });
      entry = created;
    }
    const mine = entry;
    mine.refs++;
    let raw: RawConnection;
    try {
      raw = await mine.conn;
    } catch (e) {
      mine.refs--;
      if (entries.get(path) === mine) entries.delete(path);
      throw e;
    }
    let closed = false;
    const handle: SqlExecutor = {
      select: (sql, params = []) => raw.select(sql, params),
      execute: (sql, params = []) => raw.execute(sql, params),
      close: async () => {
        if (closed) return;
        closed = true;
        mine.refs--;
        if (mine.refs === 0) {
          if (entries.get(path) === mine) entries.delete(path);
          await raw.close();
        }
      },
    };
    return handle;
  };
}
