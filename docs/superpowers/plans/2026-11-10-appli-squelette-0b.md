# Appli squelette (0b) — Plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Une appli Tauri (Windows) qui s'ouvre sur la base MH4U, avec barre latérale, sélecteur de jeu, recherche Ctrl+K, fiches minimales navigables, base de progression, écrans d'erreur, tests Vitest et tests de bout en bout Playwright.

**Architecture:** `app/` est un projet Tauri 2 + React + TypeScript + Vite. Le côté Rust ne contient que les plugins `sql` et `log` et quelques commandes de fichiers. Toute la logique vit dans `app/src/data/`, en TypeScript, derrière deux interfaces : `SqlExecutor` (le plugin SQL dans l'appli, `node:sqlite` dans les tests) et `FileOps` (les commandes Rust dans l'appli, `node:fs` dans les tests). Les tests de bout en bout pilotent l'exécutable de debug via le protocole de débogage de WebView2 (CDP).

**Tech Stack:** Tauri 2 (CLI 2.12.x), Rust 1.99 (MSVC), React 19, TypeScript 6, Vite 8, Vitest 5, Playwright 1.65, `@tauri-apps/plugin-sql` 2.6 (feature `sqlite`), `@tauri-apps/plugin-log` 2.x, Node 26 (`node:sqlite`).

**Spec :** [docs/superpowers/specs/2026-11-10-appli-squelette-design.md](../specs/2026-11-10-appli-squelette-design.md) ; contrat de données : [pipeline/schema/LIRE_LES_DONNEES.md](../../../pipeline/schema/LIRE_LES_DONNEES.md).

## Global Constraints

- Windows. Les commandes npm se lancent dans `app/`, et celles du pipeline à la racine avec `.venv/Scripts/python`. Si `cargo` n'est pas dans le PATH, ajouter `$HOME/.cargo/bin` (Git Bash : `export PATH="/c/Users/Pierre Roche/.cargo/bin:$PATH"`).
- Textes de l'interface, messages d'erreur et commentaires en français.
- **Requêtes SQL : paramètres numérotés `?1`, `?2`…** (et non `$1`). C'est le seul format accepté à la fois par le plugin SQL et par `node:sqlite` (vérifié le 2026-11-10).
- La base de jeu n'est **jamais** écrite par l'appli : l'interface `GameDb` n'expose que `select`.
- Identifiant Tauri : `com.mhapp.monsterhunterappli`. Nom affiché : « Monster Hunter Appli ». Fenêtre : largeur minimale 600, hauteur minimale 400, taille initiale 1100×750.
- `schema_version` supportée : `2`.
- Valeurs `NULL` ou vides affichées « — ». Entrées `jp_only = 1` et `not_in_fr = 1` masquées par défaut.
- Chaque message de commit se termine par `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Faits établis par l'essai du 2026-11-10

- `npm create tauri-app@latest <nom> -- --template react-ts --manager npm --identifier <id> -y` génère un projet fonctionnel. La première compilation de debug dure environ 1 min 15, les suivantes environ 10 s.
- `Database.load("sqlite:<chemin absolu>")` fonctionne avec un chemin Windows absolu à barres `/`. Le chemin renvoyé par `app.path().resource_dir()` commence par `\\?\`, qu'il **faut retirer** (sinon : « unknown query parameter »). **Le plugin crée le fichier s'il n'existe pas** : il faut toujours tester l'existence avant de l'ouvrir.
- `node:sqlite` (`DatabaseSync`) fonctionne sous Vitest, avec `?1` et l'option `{ readOnly: true }`. `$1` échoue (« column index out of range »).
- `tauri build --debug --no-bundle` produit `src-tauri/target/debug/<nom>.exe` avec l'interface embarquée. Lancé avec `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=<port>`, il est pilotable par `chromium.connectOverCDP("http://127.0.0.1:<port>")`, et `browser.contexts()[0].pages()[0]` est la fenêtre.
- Les ressources déclarées par `"bundle": {"resources": {"resources/data/": "data/"}}` sont copiées sous `resource_dir()/data`, aussi en debug.

---

### Task 1 : Projet Tauri, côté Rust et test de bout en bout minimal

**Files:**
- Create: `app/` (généré puis adapté), `app/src-tauri/src/lib.rs`, `app/src-tauri/capabilities/default.json`, `app/scripts/prepare-game-db.mjs`, `app/playwright.config.ts`, `app/tests/e2e/harness.ts`, `app/tests/e2e/smoke.spec.ts`
- Modify: `.gitignore` (racine)

**Interfaces:**
- Produces, côté Rust, des commandes Tauri. Elles renvoient des chemins à barres `/`, sans préfixe `\\?\`.
  - `app_paths() -> { dataDir: string, userDir: string }`, qui crée `userDir` s'il manque.
  - `file_exists(path: string) -> bool`.
  - `list_game_dbs(dir: string) -> string[]` : noms de fichiers `*.game.db`, triés.
  - `quarantine_file(path: string) -> string` : renomme en `<path>.corrupt-<AAAAMMJJ-HHMMSS>` et renvoie le nouveau chemin.
  - `backup_file(path: string, suffix: string) -> string` : copie vers `<path>.bak-<suffix>` et renvoie ce chemin.
- Produces, pour les tests : `launchApp(opts: { dataDir: string; userDir: string }) -> Promise<{ page: Page; close(): Promise<void> }>` dans `tests/e2e/harness.ts`.

- [ ] **Step 1 : Générer le projet**

À la racine du dépôt :

```bash
npm create tauri-app@latest app -- --template react-ts --manager npm --identifier com.mhapp.monsterhunterappli -y
cd app && npm install && npm install @tauri-apps/plugin-sql @tauri-apps/plugin-log && npm install -D @playwright/test vitest @types/node
cd src-tauri && cargo add tauri-plugin-sql --features sqlite && cargo add tauri-plugin-log && cargo add chrono
```

Supprimer `tauri-plugin-opener` (dépendance npm et Cargo, et son `.plugin(...)`) ainsi que les fichiers de démonstration (`src/assets`, `App.css`, contenu de `App.tsx`).

`tauri.conf.json` :
- `productName` vaut « Monster Hunter Appli » ;
- fenêtre `main` : `"title": "Monster Hunter Appli"`, `"width": 1100`, `"height": 750`, `"minWidth": 600`, `"minHeight": 400` ;
- `bundle.resources` vaut `{"resources/data/": "data/"}` ;
- `beforeDevCommand` vaut `"node scripts/prepare-game-db.mjs && npm run dev"` ;
- `beforeBuildCommand` vaut `"node scripts/prepare-game-db.mjs && npm run build"`.

À la racine, `.gitignore` gagne : `app/node_modules/`, `app/dist/`, `app/src-tauri/target/`, `app/src-tauri/gen/`, `app/src-tauri/resources/data/`, `app/test-results/`, `app/playwright-report/`.

- [ ] **Step 2 : Côté Rust**

`app/src-tauri/src/lib.rs` :

```rust
use std::path::{Path, PathBuf};
use tauri::Manager;

/// Chemin sans le préfixe Windows `\\?\` (incompatible avec les URL sqlite:), séparateurs `/`.
fn plain(path: &Path) -> String {
    let s = path.to_string_lossy();
    s.strip_prefix(r"\\?\").unwrap_or(&s).replace('\\', "/")
}

fn user_dir() -> PathBuf {
    match std::env::var("MHAPP_USER_DIR") {
        Ok(dir) => PathBuf::from(dir),
        Err(_) => PathBuf::from(std::env::var("APPDATA").unwrap_or_default()).join("MonsterHunterAppli"),
    }
}

#[tauri::command]
fn app_paths(app: tauri::AppHandle) -> Result<serde_json::Value, String> {
    let resources = app.path().resource_dir().map_err(|e| e.to_string())?.join("data");
    let data_dir = std::env::var("MHAPP_DATA_DIR").map(PathBuf::from).unwrap_or(resources);
    let user = user_dir();
    std::fs::create_dir_all(&user).map_err(|e| e.to_string())?;
    Ok(serde_json::json!({ "dataDir": plain(&data_dir), "userDir": plain(&user) }))
}

#[tauri::command]
fn file_exists(path: String) -> bool {
    Path::new(&path).is_file()
}

#[tauri::command]
fn list_game_dbs(dir: String) -> Vec<String> {
    let mut names: Vec<String> = std::fs::read_dir(&dir)
        .map(|entries| {
            entries
                .filter_map(|e| e.ok())
                .map(|e| e.file_name().to_string_lossy().to_string())
                .filter(|n| n.ends_with(".game.db"))
                .collect()
        })
        .unwrap_or_default();
    names.sort();
    names
}

#[tauri::command]
fn quarantine_file(path: String) -> Result<String, String> {
    let stamp = chrono::Local::now().format("%Y%m%d-%H%M%S");
    let target = format!("{path}.corrupt-{stamp}");
    std::fs::rename(&path, &target).map_err(|e| e.to_string())?;
    Ok(target)
}

#[tauri::command]
fn backup_file(path: String, suffix: String) -> Result<String, String> {
    let target = format!("{path}.bak-{suffix}");
    std::fs::copy(&path, &target).map_err(|e| e.to_string())?;
    Ok(target)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let logs = user_dir().join("logs");
    tauri::Builder::default()
        .plugin(
            tauri_plugin_log::Builder::new()
                .target(tauri_plugin_log::Target::new(tauri_plugin_log::TargetKind::Folder {
                    path: logs,
                    file_name: None,
                }))
                .build(),
        )
        .plugin(tauri_plugin_sql::Builder::default().build())
        .invoke_handler(tauri::generate_handler![app_paths, file_exists, list_game_dbs, quarantine_file, backup_file])
        .run(tauri::generate_context!())
        .expect("erreur au lancement de l'application");
}
```

`app/src-tauri/capabilities/default.json` : `permissions` vaut `["core:default", "core:window:allow-set-always-on-top", "sql:default", "sql:allow-execute", "log:default"]`.

- [ ] **Step 3 : Copie de la base de jeu**

`app/scripts/prepare-game-db.mjs` :

```js
// Copie data/*.game.db (racine du dépôt) dans src-tauri/resources/data/ après contrôle de schema_version.
import { copyFileSync, existsSync, mkdirSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";

const SUPPORTED = "2";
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
```

- [ ] **Step 4 : Interface minimale (provisoire)**

`src/App.tsx` affiche un `<h1 data-testid="app-title">Monster Hunter Appli</h1>`. Cette version sera remplacée en Task 6.

- [ ] **Step 5 : Outillage des tests de bout en bout**

`app/playwright.config.ts` :

```ts
import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "tests/e2e",
  workers: 1,
  timeout: 60_000,
  globalSetup: "./tests/e2e/global-setup.ts",
});
```

`app/tests/e2e/global-setup.ts` lance `npm run tauri build -- --debug --no-bundle` avec `execSync` (sortie héritée), sauf si `E2E_SKIP_BUILD=1`.

`app/tests/e2e/harness.ts` :

```ts
import { spawn } from "node:child_process";
import { join } from "node:path";
import { chromium, type Page } from "@playwright/test";

const EXE = join(__dirname, "..", "..", "src-tauri", "target", "debug", "app.exe");
let nextPort = 9400;

async function waitForCdp(port: number): Promise<void> {
  for (let i = 0; i < 150; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json/version`);
      if (res.ok) return;
    } catch {
      // pas encore prêt
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`Port de débogage ${port} indisponible`);
}

export async function launchApp(opts: { dataDir: string; userDir: string }): Promise<{ page: Page; close(): Promise<void> }> {
  const port = nextPort++;
  const child = spawn(EXE, [], {
    env: {
      ...process.env,
      WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${port}`,
      MHAPP_DATA_DIR: opts.dataDir,
      MHAPP_USER_DIR: opts.userDir,
    },
    stdio: "ignore",
  });
  await waitForCdp(port);
  const browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`);
  const page = browser.contexts()[0].pages()[0];
  return {
    page,
    async close() {
      await browser.close().catch(() => {});
      child.kill();
    },
  };
}
```

Vérifier le nom réel de l'exécutable produit (`app.exe`, ou le nom du paquet Cargo) et ajuster `EXE` en conséquence.

`app/tests/e2e/smoke.spec.ts` :

```ts
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { launchApp } from "./harness";

test("l'appli s'ouvre", async () => {
  const userDir = mkdtempSync(join(tmpdir(), "mhapp-user-"));
  const app = await launchApp({ dataDir: join(__dirname, "..", "..", "..", "data"), userDir });
  try {
    await expect(app.page.getByTestId("app-title")).toHaveText("Monster Hunter Appli");
  } finally {
    await app.close();
  }
});
```

Scripts dans `app/package.json` : `"test": "vitest run"`, `"test:e2e": "playwright test"`.

- [ ] **Step 6 : Vérifier puis commit**

Run (dans `app/`) : `npm run test:e2e`. Expected : `1 passed` (la première compilation prend environ 1 à 2 minutes).

```bash
git add .gitignore app
git commit -m "feat(app): projet Tauri, commandes de fichiers et test de bout en bout minimal" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2 : Base de test, exécuteurs SQL et ouverture de la base de jeu

**Files:**
- Create: `pipeline/tests/fixture_data.py`, `pipeline/fixture_db.py`, `pipeline/tests/test_fixture_db.py`, `app/src/data/executor.ts`, `app/src/data/tauriExecutor.ts`, `app/src/data/fileOps.ts`, `app/src/data/gameDb.ts`, `app/tests/support/nodeExecutor.ts`, `app/tests/support/nodeFileOps.ts`, `app/tests/unit/gameDb.test.ts`, `app/tests/fixtures/test.game.db` (générée), `app/vitest.config.ts`
- Modify: `pipeline/tests/conftest.py`, `pipeline/__main__.py`

**Interfaces:**
- Produces (Python) : `build_fixture_db(out: Path) -> None`, et la commande `python -m pipeline build-fixture <chemin>`.
- Produces (TS) :

```ts
// executor.ts
export type Row = Record<string, unknown>;
export interface SqlExecutor {
  select<T extends Row = Row>(sql: string, params?: unknown[]): Promise<T[]>;
  execute(sql: string, params?: unknown[]): Promise<void>;
  close(): Promise<void>;
}
export type OpenDb = (path: string) => Promise<SqlExecutor>;

// fileOps.ts
export interface FileOps {
  exists(path: string): Promise<boolean>;
  listGameDbs(dir: string): Promise<string[]>;
  quarantine(path: string): Promise<string>;
  backup(path: string, suffix: string): Promise<string>;
}
export interface AppPaths { dataDir: string; userDir: string }
export const tauriFileOps: FileOps;            // invoke("file_exists" | "list_game_dbs" | "quarantine_file" | "backup_file")
export function getAppPaths(): Promise<AppPaths>; // invoke("app_paths")

// gameDb.ts
export const SUPPORTED_SCHEMA_VERSION = "2";
export class MissingGameDb extends Error { readonly path: string }
export class IncompatibleGameDb extends Error { readonly found: string | null; readonly expected: string }
export interface GameDb {
  readonly game: string;
  select<T extends Row = Row>(sql: string, params?: unknown[]): Promise<T[]>;
  close(): Promise<void>;
}
export function openGameDb(path: string, ops: FileOps, open: OpenDb): Promise<GameDb>;
```

- [ ] **Step 1 : Base de test (Python)**

- Déplacer les données des fixtures `fr_names`, `kiranico_monsters` et `kiranico_quests` de `conftest.py` vers des fonctions sans argument dans `pipeline/tests/fixture_data.py` : `make_fr_names()`, `make_kiranico_monsters()`, `make_kiranico_quests()`, avec les helpers `_k` et `_r`. Les fixtures de `conftest.py` les appellent ; leur comportement reste identique.
- `pipeline/fixture_db.py` :

```python
"""Petite base de jeu de test (schéma réel) pour les tests de l'appli : python -m pipeline build-fixture <chemin>."""
import sqlite3
from pathlib import Path

from pipeline.build import write_atomic, write_meta
from pipeline.importers.mh4u.drops import compute_drop_ranks, load_kiranico_drops
from pipeline.importers.mh4u.ghs import load_ghs
from pipeline.importers.mh4u.mappings import Mh4uMappings
from pipeline.importers.mh4u.rewards import load_quest_rewards
from pipeline.report import Report
from pipeline.schema import create_schema
from pipeline.tests.fixture_data import make_fr_names, make_kiranico_monsters, make_kiranico_quests

PIPELINE_DIR = Path(__file__).resolve().parent


def build_fixture_db(out: Path) -> None:
    ghs = sqlite3.connect(":memory:")
    ghs.executescript((PIPELINE_DIR / "tests" / "fixtures" / "ghs_mini.sql").read_text(encoding="utf-8"))
    maps = Mh4uMappings.load(PIPELINE_DIR / "mappings" / "mh4u.yaml")
    conn = sqlite3.connect(":memory:")
    create_schema(conn)
    report = Report()
    load_ghs(ghs, conn, make_fr_names(), maps, report)
    load_quest_rewards(conn, make_kiranico_quests(), ghs, maps, report)
    load_kiranico_drops(conn, make_kiranico_monsters(), maps, report)
    compute_drop_ranks(conn, report)
    if report.errors:
        raise ValueError(f"Base de test invalide : {report.errors}")
    write_meta(conn, "mh4u", {"fixture": "ghs_mini"})
    write_atomic(conn, Path(out))
```

- `pipeline/__main__.py` : ajouter la commande `build-fixture`. Comme `build-fixture` n'a pas d'argument `game`, utiliser des sous-commandes ou un `nargs` adapté sans casser `fetch` et `build`. `main(["build-fixture", "<chemin>"])` appelle `build_fixture_db` et renvoie 0.
- `pipeline/tests/test_fixture_db.py` : `build_fixture_db(tmp_path / "t.db")` produit une base avec `meta.schema_version = "2"`, le monstre `mh4u:monster:72` « Rathalos », l'arme `mh4u:weapon:7000` (`jp_only = 1`) et la quête `mh4u:quest:3` (`not_in_fr = 1`).
- Générer la base de test : `.venv/Scripts/python -m pipeline build-fixture app/tests/fixtures/test.game.db`.

- [ ] **Step 2 : Exécuteurs et outils de test (TS)**

`app/tests/support/nodeExecutor.ts` :

```ts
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
```

`app/tests/support/nodeFileOps.ts` implémente `FileOps` avec `node:fs` (`existsSync`, `readdirSync` filtré et trié, `renameSync` vers `<path>.corrupt-test`, `copyFileSync` vers `<path>.bak-<suffix>`).

`app/vitest.config.ts` : `test: { include: ["tests/unit/**/*.test.ts"], environment: "node" }`.

`src/data/tauriExecutor.ts` :

```ts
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
```

- [ ] **Step 3 : Tests de la base de jeu (`gameDb.test.ts`)**

```ts
import { copyFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import { IncompatibleGameDb, MissingGameDb, openGameDb } from "../../src/data/gameDb";
import { openNodeDb } from "../support/nodeExecutor";
import { nodeFileOps } from "../support/nodeFileOps";

const FIXTURE = join(__dirname, "..", "fixtures", "test.game.db");

describe("openGameDb", () => {
  it("ouvre la base de test et lit le jeu", async () => {
    const db = await openGameDb(FIXTURE, nodeFileOps, async (p) => openNodeDb(p, { readOnly: true }));
    expect(db.game).toBe("mh4u");
    const rows = await db.select<{ name_fr: string }>("SELECT name_fr FROM monsters WHERE id = ?1", ["mh4u:monster:72"]);
    expect(rows[0].name_fr).toBe("Rathalos");
    await db.close();
  });

  it("refuse une base absente sans la créer", async () => {
    const path = join(mkdtempSync(join(tmpdir(), "mh-")), "absente.game.db");
    await expect(openGameDb(path, nodeFileOps, async (p) => openNodeDb(p))).rejects.toBeInstanceOf(MissingGameDb);
    expect(await nodeFileOps.exists(path)).toBe(false);
  });

  it("refuse une version de schéma différente", async () => {
    const path = join(mkdtempSync(join(tmpdir(), "mh-")), "v1.game.db");
    copyFileSync(FIXTURE, path);
    const raw = new DatabaseSync(path);
    raw.prepare("UPDATE meta SET value = '1' WHERE key = 'schema_version'").run();
    raw.close();
    const error = await openGameDb(path, nodeFileOps, async (p) => openNodeDb(p)).catch((e) => e);
    expect(error).toBeInstanceOf(IncompatibleGameDb);
    expect(error.found).toBe("1");
    expect(error.expected).toBe("2");
  });
});
```

Run : `npm test`. Expected : FAIL (module absent).

- [ ] **Step 4 : Implémenter `gameDb.ts`, `fileOps.ts` et `executor.ts`** selon les interfaces ci-dessus. `openGameDb` :
  1. vérifie l'existence du fichier, sinon lève `MissingGameDb` ;
  2. ouvre la base ;
  3. lit `meta`. Si `schema_version` ≠ `"2"`, ferme la base et lève `IncompatibleGameDb(found, "2")` ;
  4. renvoie un objet qui ne contient que `game`, `select` et `close`.

  Les messages d'erreur sont en français : `Base de jeu introuvable : <chemin>` et `Base de jeu incompatible : schéma <trouvé> (attendu <attendu>)`.

Run : `npm test` et `.venv/Scripts/python -m pytest -q` (racine). Expected : tous les tests passent.

- [ ] **Step 5 : Commit**

```bash
git add pipeline app
git commit -m "feat(app): base de test, exécuteurs SQL et ouverture de la base de jeu" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3 : Base de progression

**Files:**
- Create: `app/src/data/userDb.ts`, `app/tests/unit/userDb.test.ts`

**Interfaces:**

```ts
export const SETTING_KEYS = { lastGame: "last_game", alwaysOnTop: "always_on_top", showHidden: "show_hidden_content" } as const;
export type Migration = string[];               // instructions SQL d'une version
export const MIGRATIONS: Migration[];           // [v1]
export interface UserDb {
  getSetting(key: string): Promise<string | null>;
  setSetting(key: string, value: string): Promise<void>;
  close(): Promise<void>;
}
export interface OpenedUserDb { db: UserDb; recoveredFrom: string | null; version: number }
export function openUserDb(path: string, ops: FileOps, open: OpenDb, migrations?: Migration[]): Promise<OpenedUserDb>;
```

- [ ] **Step 1 : Tests**

`userDb.test.ts` (fichiers dans un dossier temporaire, exécuteur `openNode`) :
- **base neuve** : `version === MIGRATIONS.length`, `recoveredFrom === null`. `setSetting("last_game", "mh4u")` puis `getSetting` renvoie `"mh4u"`. Une clé inconnue renvoie `null`.
- **réouverture** : la valeur persiste et aucune sauvegarde `.bak-*` n'est créée.
- **migration** : on ouvre avec `[v1]`, on ferme, puis on rouvre avec `[v1, ["CREATE TABLE extra (x INTEGER)"]]`. Alors `version === 2`, le fichier `<path>.bak-1` existe et la table `extra` existe.
- **fichier corrompu** : on écrit `"pas une base sqlite"` dans `user.db`. `recoveredFrom` vaut le chemin de quarantaine (qui existe), et la nouvelle base est utilisable (`setSetting` / `getSetting`).

Run : FAIL attendu.

- [ ] **Step 2 : Implémenter**

```ts
export const MIGRATIONS: Migration[] = [
  [
    "CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)",
    "CREATE TABLE progress (entity_id TEXT PRIMARY KEY, state TEXT NOT NULL, updated_at TEXT NOT NULL)",
  ],
];
```

`openUserDb` :
1. `existed = await ops.exists(path)`.
2. Ouvre la base. Si elle existait, vérifie `PRAGMA integrity_check` (première valeur `ok`). En cas d'échec, ou d'exception à l'ouverture ou à la vérification : ferme la base si possible, `recoveredFrom = await ops.quarantine(path)`, rouvre une base neuve et considère `existed = false`.
3. `CREATE TABLE IF NOT EXISTS schema_migrations (version INTEGER PRIMARY KEY, applied_at TEXT NOT NULL)`, puis `current = MAX(version)` (0 si vide).
4. Pour chaque version `v` de `current + 1` à `migrations.length` : si `existed && v > 1`, appelle `ops.backup(path, String(v - 1))` ; exécute les instructions ; insère `(v, datetime('now'))`.
5. `getSetting` : `SELECT value FROM settings WHERE key = ?1`. `setSetting` : `INSERT INTO settings (key, value) VALUES (?1, ?2) ON CONFLICT(key) DO UPDATE SET value = excluded.value`.

Run : `npm test`. Expected : tous les tests passent.

- [ ] **Step 3 : Commit**

```bash
git add app
git commit -m "feat(app): base de progression (migrations, sauvegarde, quarantaine)" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4 : Recherche globale

**Files:**
- Create: `app/src/data/search.ts`, `app/tests/unit/search.test.ts`

**Interfaces:**

```ts
export type EntityKind = "monster" | "item" | "quest" | "weapon" | "skill";
export interface SearchEntry { id: string; kind: EntityKind; nameFr: string; nameEn: string; hidden: boolean; key: string }
export interface SearchHit { entry: SearchEntry; score: number }   // 0 exact, 1 début, 2 contient, 3 approché
export const SEARCH_LIMIT = 50;
export function normalize(text: string): string;
export function editDistance(a: string, b: string, max: number): number;   // > max ⇒ renvoie max + 1
export function buildSearchIndex(db: Pick<GameDb, "select">): Promise<SearchEntry[]>;
export function search(index: SearchEntry[], query: string, options?: { showHidden?: boolean; limit?: number }): SearchHit[];
```

- [ ] **Step 1 : Tests (`search.test.ts`, sur la base de test)**

- `normalize("Éclat Rathalos")` vaut `"eclat rathalos"`, et `normalize("  Lame garde d'élite +")` vaut `"lame garde d elite"`.
- `editDistance("rathlos", "rathalos", 2)` vaut `1`, et `editDistance("abcdef", "uvwxyz", 2)` vaut `3`.
- l'index contient Rathalos (monstre), Éclat Rathalos (objet), « Quête du steak » (quête), « Lame garde d'élite » (arme) et le talent « Attaque + (P) ». Il ne contient **aucun** objet de type `Weapon`, `Armor` ou `Decoration`.
- `search(index, "rathalos")[0]` est Rathalos avec `score 0`, avant « Éclat Rathalos » (`score 2`).
- `search(index, "RATHA")[0].entry.nameFr` vaut `"Rathalos"` (`score 1`).
- `search(index, "rathlos")` contient Rathalos avec `score 3`.
- `search(index, "rath")` ne renvoie pas d'approché : pas de `score 3`, car la requête fait moins de 5 caractères.
- l'arme `mh4u:weapon:7000` (`jp_only`) et la quête `mh4u:quest:3` (`not_in_fr`) sont absentes par défaut et présentes avec `{ showHidden: true }`.
- avec `limit: 2`, au plus 2 résultats.
- `search(index, "   ")` renvoie `[]`.

Run : FAIL attendu.

- [ ] **Step 2 : Implémenter**

- `normalize` : `NFD`, suppression des diacritiques (`\p{M}`), minuscules, `[^a-z0-9]+` remplacé par une espace, puis `trim`.
- `buildSearchIndex` lance 5 requêtes :
  - `SELECT id, name_fr, name_en, 0 AS hidden FROM monsters` ;
  - `SELECT id, name_fr, name_en, jp_only AS hidden FROM items WHERE type NOT IN ('Weapon', 'Armor', 'Decoration')` ;
  - `SELECT id, name_fr, name_en, not_in_fr AS hidden FROM quests` ;
  - `SELECT id, name_fr, name_en, jp_only AS hidden FROM weapons` ;
  - `SELECT id, name_fr, name_en, 0 AS hidden FROM skills`.

  `key` vaut `normalize(nameFr)`.
- `search` : la requête normalisée vide renvoie `[]`.
  - score 0 si `key === q` ;
  - score 1 si `key` commence par `q` ;
  - score 2 si `key` contient `q` ;
  - sinon, si `q.length >= 5` et que `min(editDistance(q, key), editDistance(q, mot))` sur chaque mot de `key` est ≤ 2, score 3.

  Les entrées masquées sont ignorées sauf avec `showHidden`. Tri par score, puis longueur de `nameFr`, puis ordre alphabétique (`localeCompare("fr")`). On tronque à `limit` (50 par défaut).
- `editDistance` : Levenshtein avec arrêt anticipé dès que le minimum de la ligne dépasse `max`.

Run : `npm test`. Expected : tous les tests passent.

- [ ] **Step 3 : Commit**

```bash
git add app
git commit -m "feat(app): recherche globale (accents, fautes de frappe, contenu masqué)" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 5 : Fiches et listes

**Files:**
- Create: `app/src/data/entities.ts`, `app/tests/unit/entities.test.ts`

**Interfaces:**

```ts
export interface LinkRow { id: string | null; label: string; detail: string | null }
export interface LinkSection { title: string; rows: LinkRow[] }
export interface EntityView { id: string; kind: EntityKind; nameFr: string; nameEn: string; fields: [string, string][]; sections: LinkSection[] }
export const ENTITY_TABLES: Record<EntityKind, string>;   // monster → monsters, item → items, quest → quests, weapon → weapons, skill → skills
export function kindOfId(id: string): EntityKind | null;  // "mh4u:monster:72" → "monster" ; type non navigable (armor, location…) → null
export function formatValue(value: unknown): string;       // null, undefined, "" → "—" ; sinon String(value)
export function loadEntity(db: Pick<GameDb, "select">, id: string): Promise<EntityView | null>;
export function listEntities(db: Pick<GameDb, "select">, kind: EntityKind, showHidden: boolean): Promise<{ id: string; nameFr: string }[]>;
```

- [ ] **Step 1 : Sections (dans `entities.ts`)**

Chaque section est `{ title, sql }`. La requête prend `?1` = id de l'entité et renvoie les colonnes `id`, `label`, `detail` :

```ts
const SECTIONS: Record<EntityKind, { title: string; sql: string }[]> = {
  monster: [
    { title: "Drops", sql: `SELECT d.item_id AS id, i.name_fr AS label,
        d.rank || ' · ' || d.condition_fr || ' · ' || d.percentage || ' % ×' || d.quantity AS detail
        FROM monster_drops d JOIN items i ON i.id = d.item_id WHERE d.monster_id = ?1
        ORDER BY d.rank, d.condition, d.percentage DESC` },
    { title: "Quêtes", sql: `SELECT q.id AS id, q.name_fr AS label, 'rang de drop ' || COALESCE(qm.drop_rank, '—') AS detail
        FROM quest_monsters qm JOIN quests q ON q.id = qm.quest_id WHERE qm.monster_id = ?1 ORDER BY q.hub, q.stars` },
    { title: "Hitzones", sql: `SELECT NULL AS id, COALESCE(part_fr, part_en) || ' (' || COALESCE(state_fr, state) || ')' AS label,
        'tranchant ' || COALESCE(cut, '—') || ' · contondant ' || COALESCE(impact, '—') || ' · tir ' || COALESCE(shot, '—')
        || ' · feu ' || COALESCE(fire, '—') || ' · eau ' || COALESCE(water, '—') || ' · foudre ' || COALESCE(thunder, '—')
        || ' · glace ' || COALESCE(ice, '—') || ' · dragon ' || COALESCE(dragon, '—') AS detail
        FROM monster_hitzones WHERE monster_id = ?1 ORDER BY id` },
  ],
  item: [
    { title: "Monstres", sql: `SELECT d.monster_id AS id, m.name_fr AS label,
        d.rank || ' · ' || d.condition_fr || ' · ' || d.percentage || ' %' AS detail
        FROM monster_drops d JOIN monsters m ON m.id = d.monster_id WHERE d.item_id = ?1 ORDER BY d.percentage DESC` },
    { title: "Récompenses de quête", sql: `SELECT r.quest_id AS id, q.name_fr AS label,
        'boîte ' || r.slot || ' · ' || r.percentage || ' % ×' || r.quantity AS detail
        FROM quest_rewards r JOIN quests q ON q.id = r.quest_id WHERE r.item_id = ?1 ORDER BY r.percentage DESC` },
    { title: "Utilisé dans", sql: `SELECT w.id AS id, w.name_fr AS label, r.kind || ' ×' || r.quantity AS detail
        FROM weapon_recipes r JOIN weapons w ON w.id = r.weapon_id WHERE r.item_id = ?1 ORDER BY w.name_fr` },
  ],
  quest: [
    { title: "Monstres", sql: `SELECT m.id AS id, m.name_fr AS label, 'rang de drop ' || COALESCE(qm.drop_rank, '—')
        || CASE WHEN qm.unstable = 1 THEN ' · intrus' ELSE '' END AS detail
        FROM quest_monsters qm JOIN monsters m ON m.id = qm.monster_id WHERE qm.quest_id = ?1` },
    { title: "Récompenses", sql: `SELECT r.item_id AS id, i.name_fr AS label,
        'boîte ' || r.slot || ' · ' || r.percentage || ' % ×' || r.quantity AS detail
        FROM quest_rewards r JOIN items i ON i.id = r.item_id WHERE r.quest_id = ?1 ORDER BY r.slot, r.percentage DESC` },
  ],
  weapon: [
    { title: "Arme parente", sql: `SELECT p.id AS id, p.name_fr AS label, NULL AS detail
        FROM weapons w JOIN weapons p ON p.id = w.parent_id WHERE w.id = ?1` },
    { title: "Améliorations", sql: `SELECT id, name_fr AS label, NULL AS detail FROM weapons WHERE parent_id = ?1 ORDER BY name_fr` },
    { title: "Matériaux", sql: `SELECT r.item_id AS id, i.name_fr AS label, r.kind || ' ×' || r.quantity AS detail
        FROM weapon_recipes r JOIN items i ON i.id = r.item_id WHERE r.weapon_id = ?1 ORDER BY r.kind, i.name_fr` },
  ],
  skill: [
    { title: "Arbre de talent", sql: `SELECT NULL AS id, t.name_fr AS label, s.points || ' points' AS detail
        FROM skills s JOIN skill_trees t ON t.id = s.skill_tree_id WHERE s.id = ?1` },
  ],
};
```

- [ ] **Step 2 : Tests (`entities.test.ts`, sur la base de test)**

- `kindOfId("mh4u:monster:72")` vaut `"monster"`, et `kindOfId("mh4u:armor:1914")` vaut `null`.
- `formatValue(null)`, `formatValue("")` et `formatValue(undefined)` valent `"—"`, et `formatValue(0)` vaut `"0"`.
- `loadEntity(db, "mh4u:monster:72")` :
  - `nameFr` vaut `"Rathalos"` ;
  - la section « Drops » contient une ligne `id = "mh4u:item:2"` dont le `detail` contient `"G"` et `"48 %"` ;
  - la section « Hitzones » contient une ligne dont le libellé contient `"Tête"`.
- `loadEntity(db, "mh4u:weapon:6635")` : « Arme parente » a une ligne `id = "mh4u:weapon:6634"`, et « Matériaux » contient `mh4u:item:1`.
- `loadEntity(db, "mh4u:monster:999")` vaut `null`.
- `fields` contient `["name_fr", "Rathalos"]`, et toute valeur `NULL` y vaut `"—"`.
- `listEntities(db, "weapon", false)` n'inclut pas `mh4u:weapon:7000`, alors que `listEntities(db, "weapon", true)` l'inclut. La liste est triée par `nameFr`.

Run : FAIL attendu.

- [ ] **Step 3 : Implémenter**

- `loadEntity` :
  - lit `SELECT * FROM <table> WHERE id = ?1` et renvoie `null` si la ligne est absente ;
  - `fields` contient toutes les colonnes, chaque valeur passée par `formatValue` ;
  - `sections` exécute `SECTIONS[kind]` et garde les sections vides, que l'interface affichera « Aucun ».
- `listEntities` lance `SELECT id, name_fr FROM <table>`, avec `WHERE` sur `jp_only = 0` (objets et armes) ou `not_in_fr = 0` (quêtes) quand `showHidden` est faux, et `type NOT IN ('Weapon', 'Armor', 'Decoration')` pour les objets. Tri `ORDER BY name_fr`.

Run : `npm test`. Expected : tous les tests passent.

- [ ] **Step 4 : Commit**

```bash
git add app
git commit -m "feat(app): fiches minimales et listes par type" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 6 : Interface (barre latérale, palette Ctrl+K, fiches, historique, réglages, erreurs)

**Files:**
- Create: `app/src/state/useAppData.ts`, `app/src/shell/history.ts`, `app/src/shell/Sidebar.tsx`, `app/src/shell/GameSelector.tsx`, `app/src/shell/SearchPalette.tsx`, `app/src/shell/ErrorScreen.tsx`, `app/src/shell/Notifications.tsx`, `app/src/modules/EntityPage.tsx`, `app/src/modules/EntityList.tsx`, `app/src/styles.css`, `app/tests/unit/history.test.ts`, `app/tests/e2e/navigation.spec.ts`
- Modify: `app/src/App.tsx`, `app/src/main.tsx`

**Interfaces:**
- `history.ts` est un module pur, testé :
  - `type Route = { view: "list"; kind: EntityKind } | { view: "entity"; id: string } | { view: "home" }` ;
  - `interface History { entries: Route[]; index: number }` ;
  - `push(h, r)` coupe l'avenir puis ajoute ;
  - `back(h)` et `forward(h)` sont bornés ;
  - `current(h)`.
- Attributs `data-testid` utilisés par les tests de bout en bout :
  - `app-title` ;
  - `sidebar-<kind>` ;
  - `search-input` (palette) et `search-result` (chaque résultat) ;
  - `entity-name` (titre de la fiche) et `entity-link` (chaque lien) ;
  - `error-screen`, `error-message` ;
  - `notification` ;
  - `toggle-hidden`, `toggle-on-top`.

- [ ] **Step 1 : Tests de l'historique (`history.test.ts`)**

`push` ×3, `back` ×2, `forward` ×1 ; un `push` après un `back` coupe l'avenir ; `back` au début et `forward` à la fin ne bougent pas.

- [ ] **Step 2 : Démarrage (`useAppData.ts`)**

Hook React qui :
1. récupère `getAppPaths()` ;
2. ouvre la base de progression `<userDir>/user.db` avec `openUserDb(…, tauriFileOps, openTauri)`. Si `recoveredFrom` n'est pas nul, il ajoute la notification : `Fichier de progression illisible, mis de côté : <chemin>. Une nouvelle progression a été créée.` ;
3. liste les bases de jeu. Le jeu choisi est `last_game` s'il est présent, sinon le premier. Si aucune base n'existe, `MissingGameDb(<dataDir>/mh4u.game.db)` ;
4. ouvre la base de jeu, construit l'index de recherche et mémorise `last_game` ;
5. lit `show_hidden_content` et `always_on_top`, et applique ce dernier avec `getCurrentWindow().setAlwaysOnTop(...)`.

Le hook expose `{ status: "loading" | "ready" | "error", error, gameDb, games, game, index, settings, setSetting, notifications, dismiss }`. Toute erreur inattendue est journalisée avec `error()` de `@tauri-apps/plugin-log`.

- [ ] **Step 3 : Composants**

- `App.tsx` :
  - en-tête avec le titre (`app-title`), le `GameSelector` et les cases à cocher `toggle-hidden` (« Afficher le contenu masqué ») et `toggle-on-top` (« Toujours au premier plan ») ;
  - `Sidebar` à gauche, contenu au centre, `Notifications` en bas ;
  - écoute globale du clavier : Ctrl+K ouvre la palette, Alt+← et Alt+→ naviguent dans l'historique ;
  - en cas d'erreur, affiche `ErrorScreen`.
- `ErrorScreen` :
  - `MissingGameDb` : titre « Base de jeu absente » et message contenant le chemin et la commande `.venv/Scripts/python -m pipeline build mh4u` ;
  - `IncompatibleGameDb` : titre « Base de jeu incompatible » et message `Schéma <trouvé>, attendu <attendu>. Régénérer la base avec le pipeline.` ;
  - autre erreur : « Erreur inattendue » avec le message.
- `Sidebar` : 5 boutons (Monstres, Quêtes, Objets, Armes, Talents) qui ouvrent `EntityList`, avec un champ de filtre local et une liste cliquable.
- `SearchPalette` :
  - fenêtre modale qui prend le focus sur `search-input` ;
  - résultats groupés par type, avec en-têtes « Monstres », « Objets », « Quêtes », « Armes », « Talents » ;
  - ↑ ↓ pour sélectionner, Entrée pour ouvrir la fiche, Échap pour fermer ;
  - respecte `show_hidden_content`.
- `EntityPage` :
  - `entity-name` pour le nom FR, puis le nom EN en sous-titre ;
  - un tableau des champs ;
  - chaque section avec ses lignes. Une ligne dont l'`id` est navigable (`kindOfId` non nul) devient un bouton `entity-link` ; sinon c'est du texte. Une section vide affiche « Aucun ».
- `styles.css` : thème sombre (fond `#16181d`, texte `#e6e6e6`, accent `#d4a24c`), barre latérale de 180 px, contenu défilant, mise en page utilisable à 600 px de large (barre latérale réduite à des icônes ou des libellés courts sous 760 px).

- [ ] **Step 4 : Tests de bout en bout (`navigation.spec.ts`)**

On utilise `launchApp` avec `dataDir = <racine>/data` (base réelle) et un `userDir` temporaire neuf.

```ts
test("Ctrl+K → rathalos → Entrée ouvre la fiche Rathalos", async () => {
  // ... launchApp
  await page.keyboard.press("Control+K");
  await page.getByTestId("search-input").fill("rathalos");
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("entity-name")).toHaveText("Rathalos");
});

test("matériau → fiche objet → Alt+← revient au monstre", async () => {
  // ... ouvrir Rathalos comme ci-dessus
  await page.getByTestId("entity-link").filter({ hasText: "Rathalos" }).first().click();
  await expect(page.getByTestId("entity-name")).not.toHaveText("Rathalos");
  await page.keyboard.press("Alt+ArrowLeft");
  await expect(page.getByTestId("entity-name")).toHaveText("Rathalos");
});
```

Dans le second test, le premier lien de la section « Drops » est un matériau de Rathalos, dont le nom contient « Rathalos ». Si ce n'est pas le cas, cliquer sur le premier `entity-link` de la section « Drops » : la contrainte est de quitter la fiche du monstre vers une fiche objet.

Run (dans `app/`) : `npm test` puis `npm run test:e2e`. Expected : tous les tests passent.

- [ ] **Step 5 : Commit**

```bash
git add app
git commit -m "feat(app): barre latérale, recherche Ctrl+K, fiches navigables, réglages et écrans d'erreur" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 7 : Scénarios d'erreur de bout en bout, README et installateur

**Files:**
- Create: `app/tests/e2e/errors.spec.ts`, `README.md` (racine)

- [ ] **Step 1 : Tests (`errors.spec.ts`)**

```ts
test("sans base de jeu → écran « base absente »", async () => {
  const dataDir = mkdtempSync(join(tmpdir(), "mhapp-data-"));          // dossier vide
  // launchApp({ dataDir, userDir: dossier temporaire })
  await expect(page.getByTestId("error-screen")).toContainText("Base de jeu absente");
  await expect(page.getByTestId("error-message")).toContainText("pipeline build mh4u");
});

test("base d'une autre version → écran d'incompatibilité", async () => {
  // copier app/tests/fixtures/test.game.db en <dataDir>/mh4u.game.db, puis node:sqlite :
  // UPDATE meta SET value = '1' WHERE key = 'schema_version'
  await expect(page.getByTestId("error-screen")).toContainText("Base de jeu incompatible");
  await expect(page.getByTestId("error-message")).toContainText("attendu 2");
});

test("user.db corrompu → mis de côté, message, appli utilisable", async () => {
  // userDir temporaire contenant user.db = "pas une base sqlite" ; dataDir = base réelle
  await expect(page.getByTestId("notification")).toContainText("mis de côté");
  await page.keyboard.press("Control+K");
  await page.getByTestId("search-input").fill("rathalos");
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("entity-name")).toHaveText("Rathalos");
  expect(readdirSync(userDir).some((f) => f.startsWith("user.db.corrupt-"))).toBe(true);
});
```

Compléter les imports (`node:fs`, `node:os`, `node:path`, `node:sqlite`, `@playwright/test`, `./harness`) et fermer l'appli dans un `finally`.

Run : `npm run test:e2e`. Expected : tous les tests passent (1 + 2 + 3 = 6).

- [ ] **Step 2 : README (racine, en français)**

Sections :
1. Présentation (une phrase, lien vers la roadmap).
2. Prérequis : Python 3.12+, Node 22+ (26 recommandé), Rust (rustup, chaîne MSVC) et outils de compilation C++ Visual Studio, WebView2.
3. Générer la base de jeu : `python -m venv .venv`, `.venv/Scripts/python -m pip install -e ".[dev]"`, `.venv/Scripts/python -m pipeline fetch mh4u`, puis `.venv/Scripts/python -m pipeline build mh4u --offline`.
4. Lancer l'appli : `cd app && npm install && npm run tauri dev` (première compilation : quelques minutes).
5. Tests : `.venv/Scripts/python -m pytest -q` ; `cd app && npm test` ; `npm run test:e2e`.
6. Installateur : `npm run tauri build`, avec le chemin de sortie (`app/src-tauri/target/release/bundle/`).
7. Où sont les fichiers : progression et journaux dans `%APPDATA%\MonsterHunterAppli` ; lecture des données dans `pipeline/schema/LIRE_LES_DONNEES.md`.

- [ ] **Step 3 : Installateur**

Run (dans `app/`) : `npm run tauri build`. Expected : un installateur `.msi` ou `.exe` sous `src-tauri/target/release/bundle/` (plusieurs minutes la première fois). Vérifier que le dossier `release` contient `data/mh4u.game.db`. Ne pas committer d'artefact.

- [ ] **Step 4 : Suite complète et commit**

Run : `.venv/Scripts/python -m pytest -q` (racine), puis `npm test` et `npm run test:e2e` (dans `app/`). Expected : tout passe.

```bash
git add app README.md
git commit -m "test(app): scénarios d'erreur de bout en bout ; README et installateur" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

## Couverture de la spec (auto-relecture)

| Exigence (spec 0b) | Tâche |
|---|---|
| Rust minimal (sql, log, commandes de fichiers), chemins et variables d'environnement | 1 |
| Base embarquée et contrôle de version avant build | 1 |
| `SqlExecutor`, `node:sqlite`, base de test générée par le pipeline | 2 |
| Base de jeu en lecture seule, absente ou incompatible | 2 |
| Base de progression : migrations, sauvegarde, quarantaine, réglages | 3 |
| Recherche : accents, casse, fautes de frappe, classement, limite de 50, contenu masqué | 4 |
| Fiches, sections de liens, « — », listes | 5 |
| Barre latérale, sélecteur, Ctrl+K, historique, toujours au premier plan, thème sombre, 600 px | 6 |
| 5 scénarios de bout en bout | 6, 7 |
| README, installateur | 7 |

Écart assumé : la spec liste 4 commandes Rust ; le plan en ajoute une 5ᵉ, `file_exists`. Elle est nécessaire parce que le plugin SQL crée silencieusement les fichiers absents.
