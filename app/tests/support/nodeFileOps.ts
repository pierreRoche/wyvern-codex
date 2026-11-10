import { copyFileSync, existsSync, readdirSync, renameSync } from "node:fs";
import type { FileOps } from "../../src/data/fileOps";

export const nodeFileOps: FileOps = {
  async exists(path) {
    return existsSync(path);
  },
  async listGameDbs(dir) {
    if (!existsSync(dir)) return [];
    return readdirSync(dir).filter((n) => n.endsWith(".game.db")).sort();
  },
  async quarantine(path) {
    const target = `${path}.corrupt-test`;
    renameSync(path, target);
    for (const suffix of ["-journal", "-wal", "-shm"]) {
      if (existsSync(`${path}${suffix}`)) renameSync(`${path}${suffix}`, `${target}${suffix}`);
    }
    return target;
  },
  async backup(path, suffix) {
    const target = `${path}.bak-${suffix}`;
    copyFileSync(path, target);
    return target;
  },
};
