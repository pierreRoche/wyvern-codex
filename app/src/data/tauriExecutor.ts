import Database from "@tauri-apps/plugin-sql";
import type { OpenDb } from "./executor";

export const openTauri: OpenDb = async (path) => {
  const db = await Database.load(`sqlite:${path}`);
  return {
    select: (sql, params = []) => db.select(sql, params),
    execute: async (sql, params = []) => {
      await db.execute(sql, params);
    },
    close: async () => {
      await db.close();
    },
  };
};
