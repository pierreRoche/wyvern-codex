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
 * Une réouverture attend la fin d'une fermeture en cours du même chemin : le plugin ferme « le pool
 * actuellement associé au chemin », ce qui couperait la nouvelle connexion si les deux se chevauchaient.
 * Si la fermeture sous-jacente échoue, l'erreur remonte au dernier fermeur ; le chemin reste rouvrable.
 */
export function createRefCountedOpen(load: (path: string) => Promise<RawConnection>): OpenDb {
  const entries = new Map<string, { conn: Promise<RawConnection>; refs: number }>();
  const closing = new Map<string, Promise<void>>();

  return async (path) => {
    for (let pending = closing.get(path); pending; pending = closing.get(path)) {
      await pending.catch(() => {});
    }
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
      select: async (sql, params = []) => {
        if (closed) throw new Error("connexion fermée");
        return raw.select(sql, params);
      },
      execute: async (sql, params = []) => {
        if (closed) throw new Error("connexion fermée");
        await raw.execute(sql, params);
      },
      close: async () => {
        if (closed) return;
        closed = true;
        mine.refs--;
        if (mine.refs === 0) {
          if (entries.get(path) === mine) entries.delete(path);
          const done = raw.close();
          const tracked = done.then(
            () => {},
            () => {},
          );
          closing.set(path, tracked);
          void tracked.then(() => {
            if (closing.get(path) === tracked) closing.delete(path);
          });
          await done;
        }
      },
    };
    return handle;
  };
}
