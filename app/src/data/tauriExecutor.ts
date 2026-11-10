import Database from "@tauri-apps/plugin-sql";
import { createRefCountedOpen } from "./refCountedOpen";

const connect = (url: (path: string) => string) =>
  createRefCountedOpen(async (path) => {
    const db = await Database.load(url(path));
    return {
      select: (sql, params = []) => db.select(sql, params),
      execute: async (sql, params = []) => {
        await db.execute(sql, params);
      },
      close: async () => {
        await db.close();
      },
    };
  });

/** Bases lues et écrites (progression de l'utilisateur). */
export const openTauri = connect((path) => `sqlite:${path}`);

/**
 * Bases de jeu : ouverture en lecture seule (`?mode=ro`, transmis par le plugin SQL à sqlx),
 * en plus de l'engagement de la spec §6 (l'appli n'écrit jamais dans la base de jeu).
 * Un même chemin ne doit jamais être ouvert par `openTauri` ET `openTauriReadOnly` : le plugin
 * identifie les connexions par l'URL complète, et les compteurs de références sont distincts.
 */
export const openTauriReadOnly = connect((path) => `sqlite:${path}?mode=ro`);
