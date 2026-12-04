// Copie data/*.game.db (racine du dépôt) dans src-tauri/resources/data/ après contrôle de schema_version.
import { copyFileSync, existsSync, mkdirSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";

const SUPPORTED = "10";
const here = dirname(fileURLToPath(import.meta.url));
const source = join(here, "..", "..", "data");
const target = join(here, "..", "src-tauri", "resources", "data");
const files = existsSync(source) ? readdirSync(source).filter((f) => f.endsWith(".game.db")) : [];
if (files.length === 0) {
  console.error(`Aucune base de jeu dans ${source} : lancer « .venv/Scripts/python -m pipeline build mh4u ».`);
  process.exit(1);
}
mkdirSync(target, { recursive: true });
for (const file of files) {
  const db = new DatabaseSync(join(source, file), { readOnly: true });
  const row = db.prepare("SELECT value FROM meta WHERE key = 'schema_version'").get();
  db.close();
  if (row?.value !== SUPPORTED) {
    console.error(`${file} : schema_version ${row?.value} (attendu ${SUPPORTED}). Régénérer la base.`);
    process.exit(1);
  }
  copyFileSync(join(source, file), join(target, file));
  console.log(`Base de jeu copiée : ${file}`);
}
