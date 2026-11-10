import Database from "@tauri-apps/plugin-sql";
import { createRefCountedOpen } from "./refCountedOpen";

export const openTauri = createRefCountedOpen(async (path) => {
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
});
