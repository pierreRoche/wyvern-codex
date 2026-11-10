export interface Closable {
  close(): Promise<void>;
}

/**
 * Chargement de base de jeu ordonné : seul le dernier appel de `load` aboutit ;
 * une base obsolète est refermée, et une base ouverte puis en échec d'indexation aussi.
 */
export function createGameLoader<D extends Closable, I>(
  open: (name: string) => Promise<D>,
  buildIndex: (db: D) => Promise<I>,
): { load(name: string): Promise<{ db: D; index: I } | null> } {
  let seq = 0;
  return {
    async load(name) {
      const token = ++seq;
      let db: D;
      try {
        db = await open(name);
      } catch (e) {
        if (token !== seq) return null; // requête dépassée : pas d'erreur à signaler
        throw e;
      }
      let index: I;
      try {
        index = await buildIndex(db);
      } catch (e) {
        await db.close().catch(() => {});
        if (token !== seq) return null; // requête dépassée : pas d'erreur à signaler
        throw e;
      }
      if (token !== seq) {
        await db.close().catch(() => {});
        return null;
      }
      return { db, index };
    },
  };
}
