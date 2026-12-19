# Recherche de builds : pièces fabricables et exclusivités d'événement — plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**But :** la recherche de builds n'utilise que les pièces d'armure et les joyaux que le joueur peut fabriquer d'après sa Progression, et peut écarter ceux dont un matériau ne vient que des quêtes d'événement. L'assembleur manuel les signale.

**Architecture :**
- **Pipeline (schéma 11) :**
  - la table `recipes` gagne une colonne `variant` ;
  - les recettes des joyaux sont importées depuis la liste Kiranico des joyaux (une variante par entrée), avec repli sur GHS.
- **Appli :**
  - une requête charge recettes et quêtes sources ;
  - une fonction pure (`domain/craftability.ts`) calcule l'état `ok | locked | event` de chaque pièce et de chaque joyau ;
  - BuildsPage en tire deux ensembles d'identifiants écartés, passés au Web Worker de recherche.

**Stack :** Python 3.12 (pipeline, pytest), Tauri 2, React 19, TypeScript, Vitest, Playwright.

**Spec :** `docs/superpowers/specs/2026-12-19-builds-fabricables-design.md`.

## Contraintes globales

- **Textes et code :** tous les textes affichés passent par les dictionnaires `app/src/i18n` (français et anglais, `xxxEn: typeof xxxFr`), et les commentaires du code sont en français.
- **Libellés exacts des deux cases :**
  - « Seulement ce que je peux fabriquer (selon Progression) » / « Only what I can craft (from Progress) » ;
  - « Exclure les pièces d'événement » / « Exclude event pieces ».
- **Mentions de l'assembleur :** « pas encore accessible » / « not yet available » et « événement » / « event ».
- **Ligne d'écartés :**
  - « N pièces et M joyaux écartés » / « N pieces and M decorations excluded » ;
  - suffixe si la base est ancienne : « (joyaux non filtrés : base à mettre à jour) » / « (decorations not filtered: game database out of date) ».
- **Rappel Progression** (moins de 5 quêtes « faites », premier filtre actif) : « Coche tes quêtes faites dans Progression pour que ce filtre suive ta partie. » / « Tick your completed quests in Progress so this filter follows your game. »
- **Défauts :** `craftableOnly` et `noEvent` valent vrai par défaut, y compris pour une demande enregistrée qui ne les contient pas.
- **Règle des états :**
  - un matériau sans quête source est obtenable ;
  - les quêtes d'événement (`hub = 'event'`) ne sont jamais disponibles pour ce filtre ;
  - « disponible » = `isQuestAvailable(progression, questId, t)`, avec une Progression `null` qui rend tout disponible ;
  - pour une pièce, l'état événement l'emporte sur pas encore accessible ;
  - un joyau prend le meilleur état de ses variantes (`ok`, puis `locked`, puis `event`) ;
  - un élément sans recette est `ok`.
- **Schéma :** `SCHEMA_VERSION = 11`. L'appli accepte encore 5 à 10. Avec une base de schéma 10 ou moins, les joyaux ne sont pas filtrés.
- **Commits :**
  - chaque message se termine par la ligne `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` ;
  - ne jamais committer `.superpowers/`, `data/` ni `pipeline/sources/`.
- **Commandes** (à lancer depuis la racine du dépôt, sauf mention contraire) :
  - pipeline : `.venv/Scripts/python -m pytest -q pipeline/tests` ;
  - appli, dans `app/` :
    - `npx tsc --noEmit -p .` ;
    - `npx vitest run` ;
    - `npx playwright test <fichier>`.

---

### Tâche 1 : pipeline, schéma 11 et recettes des joyaux

**Fichiers :**
- Modifier : `pipeline/schema/game_schema.sql` (table `recipes`), `pipeline/schema/__init__.py` (`SCHEMA_VERSION = 11`)
- Créer : `pipeline/importers/mh4u/jewel_recipes.py`
- Modifier : `pipeline/importers/mh4u/pages.py` (`PAGES["jewels_fr"]`), `pipeline/importers/mh4u/importer.py` (`fetch` et `load`)
- Modifier : `pipeline/tests/fixture_data.py` (`make_kiranico_jewels`), `pipeline/fixture_db.py` (appel du chargement), `pipeline/report.py` (`warnings_in`)
- Tests : `pipeline/tests/test_jewel_recipes.py` (nouveau), `pipeline/tests/test_schema.py`

**Interfaces :**
- Produit, dans `pipeline/importers/mh4u/jewel_recipes.py` :
  - `parse_jewel_recipes(js_vars: dict) -> dict[int, list[list[tuple[int, int]]]]` : identifiant d'objet du joyau → variantes, chacune une liste de couples (identifiant d'objet du matériau, quantité), dans l'ordre de la page ;
  - `load_jewel_recipes(out: sqlite3.Connection, ghs: sqlite3.Connection, recipes: dict[int, list[list[tuple[int, int]]]] | None, report: Report) -> None`.
- Produit : les lignes `recipes` avec `entity_id = 'mh4u:decoration:<id>'`, `kind = 'create'` et `variant` = 1, 2…

- [ ] **Étape 1 : tests qui échouent**

`pipeline/tests/test_schema.py` : remplacer `test_schema_version_is_10` par :

```python
def test_schema_version_is_11():
    assert SCHEMA_VERSION == 11


def test_recipes_ont_une_variante():
    conn = sqlite3.connect(":memory:")
    create_schema(conn)
    cols = {r[1]: r for r in conn.execute("PRAGMA table_info(recipes)")}
    assert "variant" in cols
    assert cols["variant"][4] == "1"  # valeur par défaut
```

(Ajouter `import sqlite3` en tête du fichier s'il n'y est pas.)

`pipeline/tests/test_jewel_recipes.py` :

```python
from pipeline.importers.mh4u.jewel_recipes import load_jewel_recipes, parse_jewel_recipes


def jewel(item_id, *items):
    return {"item_id": item_id, "items": [{"id": i, "pivot": {"quantity": q}} for i, q in items]}


def test_parse_regroupe_les_variantes_dans_l_ordre_de_la_page():
    js = {"jewels": [jewel(1572, (2, 1)), jewel(1573, (1, 2)), jewel(1572, (3, 2), (1, 1))]}
    assert parse_jewel_recipes(js) == {1572: [[(2, 1)], [(3, 2), (1, 1)]], 1573: [[(1, 2)]]}


def test_load_ecrit_une_variante_par_recette(loaded, ghs_conn):
    out, report = loaded
    load_jewel_recipes(out, ghs_conn, {1572: [[(2, 1)], [(3, 2)]]}, report)
    rows = out.execute("SELECT variant, item_id, quantity FROM recipes "
                       "WHERE entity_id = 'mh4u:decoration:1572' ORDER BY variant").fetchall()
    assert rows == [(1, "mh4u:item:2", 1), (2, "mh4u:item:3", 2)]


def test_repli_ghs_si_joyau_absent_de_kiranico(loaded, ghs_conn):
    out, report = loaded
    ghs_conn.execute("INSERT INTO components VALUES (90, 1572, 2, 4, 'Create')")
    load_jewel_recipes(out, ghs_conn, {}, report)
    rows = out.execute("SELECT variant, item_id, quantity FROM recipes WHERE entity_id = 'mh4u:decoration:1572'").fetchall()
    assert rows == [(1, "mh4u:item:2", 4)]
    assert any("1572" in w for w in report.warnings_in("Recettes de joyaux : repli GHS"))


def test_repli_ghs_si_materiau_inconnu(loaded, ghs_conn):
    out, report = loaded
    ghs_conn.execute("INSERT INTO components VALUES (90, 1572, 2, 4, 'Create')")
    load_jewel_recipes(out, ghs_conn, {1572: [[(999999, 1)]]}, report)
    rows = out.execute("SELECT item_id FROM recipes WHERE entity_id = 'mh4u:decoration:1572'").fetchall()
    assert rows == [("mh4u:item:2",)]


def test_sans_page_kiranico_tout_vient_de_ghs(loaded, ghs_conn):
    out, report = loaded
    ghs_conn.execute("INSERT INTO components VALUES (90, 1572, 2, 4, 'Create')")
    load_jewel_recipes(out, ghs_conn, None, report)
    assert out.execute("SELECT COUNT(*) FROM recipes WHERE entity_id = 'mh4u:decoration:1572'").fetchone()[0] == 1
```

`pipeline/report.py` n'a pas de méthode pour lire les avertissements d'une catégorie : ajouter à la classe `Report`

```python
    def warnings_in(self, category: str) -> list[str]:
        """Avertissements d'une catégorie, dans l'ordre d'arrivée."""
        return [m for m, c in zip(self.warnings, self.warning_categories) if c == category]
```

- [ ] **Étape 2 : vérifier l'échec**

Lancer `.venv/Scripts/python -m pytest -q pipeline/tests/test_schema.py pipeline/tests/test_jewel_recipes.py`. Résultat attendu : ÉCHEC, car le module `jewel_recipes` n'existe pas et la colonne `variant` manque.

- [ ] **Étape 3 : schéma**

Dans `pipeline/schema/game_schema.sql`, remplacer la table `recipes` par :

```sql
-- Recettes de forge communes aux armes, aux armures et aux joyaux (les armes restent aussi dans weapon_recipes).
-- variant : numéro de recette quand un élément en a plusieurs (joyaux : 1, 2…) ; 1 pour les armes et armures.
CREATE TABLE recipes (
  entity_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('create', 'upgrade')),
  variant INTEGER NOT NULL DEFAULT 1,
  item_id TEXT NOT NULL REFERENCES items(id),
  quantity INTEGER NOT NULL,
  PRIMARY KEY (entity_id, kind, variant, item_id)
);
```

Les `INSERT INTO recipes (entity_id, kind, item_id, quantity)` existants (`ghs.py`, `fixture_db.py`) restent valables grâce à la valeur par défaut. Dans `pipeline/schema/__init__.py` : `SCHEMA_VERSION = 11`.

- [ ] **Étape 4 : module `jewel_recipes.py`**

```python
"""Recettes des joyaux MH4U : liste Kiranico des joyaux (une entrée par recette), repli sur GHS (recettes fusionnées)."""
import sqlite3

from pipeline.report import Report

GAME = "mh4u"
FALLBACK = "Recettes de joyaux : repli GHS"


def parse_jewel_recipes(js_vars: dict) -> dict[int, list[list[tuple[int, int]]]]:
    """Variable JS « jewels » de la page Kiranico → {objet du joyau: [variante, …]}, dans l'ordre de la page."""
    recipes: dict[int, list[list[tuple[int, int]]]] = {}
    for entry in js_vars.get("jewels", []):
        items = [(int(i["id"]), int(i["pivot"]["quantity"])) for i in entry.get("items", [])]
        if items:
            recipes.setdefault(int(entry["item_id"]), []).append(items)
    return recipes


def _ghs_merged(ghs: sqlite3.Connection, jewel_id: int) -> list[tuple[int, int]]:
    return [(int(i), int(q)) for i, q in ghs.execute(
        "SELECT component_item_id, SUM(quantity) FROM components WHERE created_item_id = ? AND type = 'Create' "
        "GROUP BY component_item_id ORDER BY MIN(_id)", (jewel_id,))]


def load_jewel_recipes(out: sqlite3.Connection, ghs: sqlite3.Connection,
                       recipes: dict[int, list[list[tuple[int, int]]]] | None, report: Report) -> None:
    known = {r[0] for r in out.execute("SELECT id FROM items")}
    decorations = [int(r[0].rsplit(":", 1)[1]) for r in out.execute("SELECT id FROM decorations ORDER BY id")]
    for jewel_id in decorations:
        variants = (recipes or {}).get(jewel_id)
        if variants and all(f"{GAME}:item:{i}" in known for v in variants for i, _ in v):
            chosen = variants
        else:
            merged = _ghs_merged(ghs, jewel_id)
            if not merged:
                continue
            chosen = [merged]
            report.warn(f"Joyau mh4u:decoration:{jewel_id} : recette fusionnée de GHS", FALLBACK)
        for n, items in enumerate(chosen, start=1):
            for item_id, quantity in items:
                out.execute(
                    "INSERT INTO recipes (entity_id, kind, variant, item_id, quantity) VALUES (?, 'create', ?, ?, ?) "
                    "ON CONFLICT (entity_id, kind, variant, item_id) DO UPDATE SET quantity = quantity + excluded.quantity",
                    (f"{GAME}:decoration:{jewel_id}", n, f"{GAME}:item:{item_id}", quantity))
```

Vérifier que les identifiants des joyaux sont bien de la forme `mh4u:decoration:<n>`, par exemple `mh4u:decoration:1572` dans la base de test.

- [ ] **Étape 5 : branchement**

`pipeline/importers/mh4u/pages.py` : ajouter `"jewels_fr": "/fr/mh4u/armure/bijou",` à `PAGES`.

`pipeline/importers/mh4u/importer.py` :
- ajouter l'import `from .jewel_recipes import load_jewel_recipes, parse_jewel_recipes` ;
- dans `fetch()`, après `self.client.get(PAGES["armor_sets_fr"])`, ajouter `self.client.get(PAGES["jewels_fr"])` ;
- dans `load()`, à l'intérieur du `try` qui suit `load_ghs(...)`, avant `ghs.close()`, ajouter :

```python
            try:
                jewel_recipes = parse_jewel_recipes(parse_js_vars(self.client.get(PAGES["jewels_fr"])))
            except (KiranicoCacheMiss, ValueError):
                jewel_recipes = None
                report.warn("Liste Kiranico des joyaux absente : recettes de joyaux reprises de GHS",
                            "Recettes de joyaux : repli GHS")
            load_jewel_recipes(conn, ghs, jewel_recipes, report)
```

`pipeline/tests/fixture_data.py` : ajouter

```python
def make_kiranico_jewels() -> dict[int, list[list[tuple[int, int]]]]:
    """Joyau attaque 1 (1572) avec deux recettes : objet 2 ×1, ou objet 3 ×2."""
    return {1572: [[(2, 1)], [(3, 2)]]}
```

`pipeline/fixture_db.py` :
- importer `load_jewel_recipes` et `make_kiranico_jewels` ;
- dans `build_fixture_db`, juste après `load_ghs(...)`, appeler `load_jewel_recipes(conn, ghs, make_kiranico_jewels(), report)`.

- [ ] **Étape 6 : tests**

Lancer `.venv/Scripts/python -m pytest -q pipeline/tests`. Résultat attendu : tout passe.

Si un test vérifie la clé ou les colonnes de `recipes`, ou la version 10 (`test_fixture_db.py`, `test_real_mh4u.py`), l'adapter à la variante et à la version 11.

- [ ] **Étape 7 : commit**

```bash
git add pipeline/schema pipeline/importers/mh4u/jewel_recipes.py pipeline/importers/mh4u/pages.py pipeline/importers/mh4u/importer.py pipeline/tests pipeline/fixture_db.py pipeline/report.py
git commit -m "feat(pipeline): schéma 11, recettes des joyaux depuis Kiranico (variantes), repli GHS

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

### Tâche 2 : l'appli accepte le schéma 11 ; bases reconstruites

**Fichiers :**
- Modifier : `app/src/data/gameDb.ts` (`SUPPORTED_SCHEMA_VERSIONS`, `SUPPORTED_SCHEMA_VERSION`)
- Modifier : `app/scripts/prepare-game-db.mjs` (`SUPPORTED = "11"`)
- Modifier : `app/tests/e2e/errors.spec.ts` (« attendu 10 » → « attendu 11 »)
- Régénérer : `app/tests/fixtures/test.game.db`
- Reconstruire : `data/mh4u.game.db`, qui n'est pas versionné

**Interfaces :**
- Produit : `GameDb.schemaVersion` vaut 11 avec la nouvelle base. Les tâches suivantes testent `db.schemaVersion >= 11` pour savoir si les joyaux ont des recettes.

- [ ] **Étape 1 :** dans `gameDb.ts`, écrire `SUPPORTED_SCHEMA_VERSIONS = ["5", "6", "7", "8", "9", "10", "11"]` et `SUPPORTED_SCHEMA_VERSION = "11"`. Dans `prepare-game-db.mjs`, écrire `const SUPPORTED = "11";`. Dans `errors.spec.ts`, remplacer `"attendu 10"` par `"attendu 11"`. Chercher `"10"` ailleurs dans `app/tests` pour repérer d'autres vérifications de version : `grep -rn "schema" app/tests/unit | grep 10`.
- [ ] **Étape 2 :** régénérer la base de test : `.venv/Scripts/python -m pipeline build-fixture app/tests/fixtures/test.game.db`.
- [ ] **Étape 3 :** reconstruire la vraie base, ce qui télécharge la page des joyaux une fois si elle n'est pas en cache : `.venv/Scripts/python -m pipeline fetch mh4u`, puis `.venv/Scripts/python -m pipeline build mh4u --offline`. Contrôler le résultat :

```bash
.venv/Scripts/python -c "import sqlite3; c=sqlite3.connect('data/mh4u.game.db'); print(c.execute(\"select count(distinct entity_id), max(variant) from recipes where entity_id like 'mh4u:decoration:%'\").fetchone()); print(c.execute(\"select variant, item_id, quantity from recipes where entity_id='mh4u:decoration:1573' order by variant\").fetchall())"
```

Résultat attendu : environ 289 joyaux, `max(variant) = 2`, et deux variantes pour 1573 (Joyau Poison 2). Lire la section « Recettes de joyaux : repli GHS » de `data/mh4u.report.md` : le nombre de joyaux en repli doit être faible.
- [ ] **Étape 4 :** lancer, dans `app/`, `npx tsc --noEmit -p .` puis `npx vitest run`, puis `npx playwright test tests/e2e/errors.spec.ts tests/e2e/smoke.spec.ts`. Résultat attendu : tout passe.
- [ ] **Étape 5 : commit** (la base de test est versionnée, `data/` ne l'est pas)

```bash
git add app/src/data/gameDb.ts app/scripts/prepare-game-db.mjs app/tests/e2e/errors.spec.ts app/tests/fixtures/test.game.db
git commit -m "feat: l'appli lit le schéma 11

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

### Tâche 3 : calcul « fabricable » (requête et domaine)

**Fichiers :**
- Créer : `app/src/domain/craftability.ts`, `app/src/data/queries/craftability.ts`
- Tests : `app/tests/unit/craftability.test.ts`, `app/tests/unit/craftabilityQuery.test.ts`

**Interfaces :**
- Produit (`domain/craftability.ts`) :

```ts
export type CraftState = "ok" | "locked" | "event";
/** Recettes : élément → variantes → matériaux. Sources : matériau → quêtes qui le donnent. */
export interface CraftData {
  recipes: Map<string, string[][]>;
  sources: Map<string, string[]>;
  eventQuests: ReadonlySet<string>;
  /** Faux pour une base de schéma ≤ 10 : les joyaux n'ont pas de recette. */
  jewelRecipes: boolean;
}
export function craftStates(data: CraftData, available: (questId: string) => boolean): Map<string, CraftState>;
export interface CraftFilter { craftableOnly: boolean; noEvent: boolean }
export function isExcluded(state: CraftState | undefined, f: CraftFilter): boolean;
export function excludedIds(states: ReadonlyMap<string, CraftState>, ids: Iterable<string>, f: CraftFilter): Set<string>;
```

- Produit (`data/queries/craftability.ts`) : `loadCraftData(db: QueryDb): Promise<CraftData>`.

- [ ] **Étape 1 : tests du domaine qui échouent**

`app/tests/unit/craftability.test.ts` :

```ts
import { describe, expect, it } from "vitest";
import { craftStates, excludedIds, isExcluded, type CraftData } from "../../src/domain/craftability";

const data = (over: Partial<CraftData> = {}): CraftData => ({
  recipes: new Map([
    ["a:open", [["m:open"]]],
    ["a:locked", [["m:open", "m:locked"]]],
    ["a:event", [["m:locked", "m:event"]]],
    ["a:shop", [["m:shop"]]],
    ["d:two", [["m:event"], ["m:open"]]],
    ["d:lockedOrEvent", [["m:event"], ["m:locked"]]],
  ]),
  sources: new Map([
    ["m:open", ["q:open", "q:event"]],
    ["m:locked", ["q:locked"]],
    ["m:event", ["q:event"]],
  ]),
  eventQuests: new Set(["q:event"]),
  jewelRecipes: true,
  ...over,
});
const available = (q: string) => q === "q:open" || q === "q:event"; // q:event « disponible » pour la Progression

describe("craftStates", () => {
  const s = craftStates(data(), available);
  it("matériau obtenable dans une quête disponible hors événement", () => expect(s.get("a:open")).toBe("ok"));
  it("un matériau dont aucune quête hors événement n'est disponible : pas encore accessible", () => expect(s.get("a:locked")).toBe("locked"));
  it("événement l'emporte sur pas encore accessible", () => expect(s.get("a:event")).toBe("event"));
  it("matériau sans source : obtenable", () => expect(s.get("a:shop")).toBe("ok"));
  it("joyau : la meilleure variante compte", () => {
    expect(s.get("d:two")).toBe("ok");
    expect(s.get("d:lockedOrEvent")).toBe("locked");
  });
  it("élément sans recette : absent (donc jamais écarté)", () => {
    expect(s.get("a:inconnu")).toBeUndefined();
    expect(isExcluded(undefined, { craftableOnly: true, noEvent: true })).toBe(false);
  });
});

describe("filtres", () => {
  it("craftableOnly écarte locked et event ; noEvent seulement event", () => {
    expect(isExcluded("locked", { craftableOnly: true, noEvent: false })).toBe(true);
    expect(isExcluded("event", { craftableOnly: true, noEvent: false })).toBe(true);
    expect(isExcluded("locked", { craftableOnly: false, noEvent: true })).toBe(false);
    expect(isExcluded("event", { craftableOnly: false, noEvent: true })).toBe(true);
    expect(isExcluded("ok", { craftableOnly: true, noEvent: true })).toBe(false);
  });
  it("excludedIds ne garde que les identifiants demandés", () => {
    const s = craftStates(data(), available);
    expect(excludedIds(s, ["a:open", "a:locked", "a:event"], { craftableOnly: false, noEvent: true })).toEqual(new Set(["a:event"]));
  });
});
```

- [ ] **Étape 2 : vérifier l'échec.** Lancer, dans `app/`, `npx vitest run tests/unit/craftability.test.ts`. Résultat attendu : ÉCHEC, car le module est introuvable.

- [ ] **Étape 3 : `domain/craftability.ts`**

```ts
// Pièces et joyaux fabricables selon la Progression : un matériau est obtenable s'il vient d'au moins une quête disponible hors
// événement, ou s'il ne vient d'aucune quête (acheté, combiné… : l'appli ne juge pas).
export type CraftState = "ok" | "locked" | "event";

export interface CraftData {
  recipes: Map<string, string[][]>;
  sources: Map<string, string[]>;
  eventQuests: ReadonlySet<string>;
  jewelRecipes: boolean;
}

export interface CraftFilter { craftableOnly: boolean; noEvent: boolean }

const RANK: Record<CraftState, number> = { ok: 0, locked: 1, event: 2 };

function materialState(data: CraftData, itemId: string, available: (questId: string) => boolean): CraftState {
  const quests = data.sources.get(itemId) ?? [];
  if (quests.length === 0) return "ok";
  const normal = quests.filter((q) => !data.eventQuests.has(q));
  if (normal.length === 0) return "event";
  return normal.some(available) ? "ok" : "locked";
}

/** État de chaque élément qui a une recette : pire matériau d'une variante, meilleure variante de l'élément. */
export function craftStates(data: CraftData, available: (questId: string) => boolean): Map<string, CraftState> {
  const memo = new Map<string, CraftState>();
  const material = (id: string) => {
    let s = memo.get(id);
    if (s === undefined) memo.set(id, (s = materialState(data, id, available)));
    return s;
  };
  const out = new Map<string, CraftState>();
  for (const [id, variants] of data.recipes) {
    let best: CraftState | null = null;
    for (const items of variants) {
      const worst = items.reduce<CraftState>((w, i) => (RANK[material(i)] > RANK[w] ? material(i) : w), "ok");
      if (best === null || RANK[worst] < RANK[best]) best = worst;
    }
    if (best !== null) out.set(id, best);
  }
  return out;
}

export function isExcluded(state: CraftState | undefined, f: CraftFilter): boolean {
  if (state === undefined || state === "ok") return false;
  return state === "event" ? f.craftableOnly || f.noEvent : f.craftableOnly;
}

export function excludedIds(states: ReadonlyMap<string, CraftState>, ids: Iterable<string>, f: CraftFilter): Set<string> {
  const out = new Set<string>();
  for (const id of ids) if (isExcluded(states.get(id), f)) out.add(id);
  return out;
}
```

- [ ] **Étape 4 : vérifier.** Lancer `npx vitest run tests/unit/craftability.test.ts`. Résultat attendu : PASS.

- [ ] **Étape 5 : test de la requête qui échoue**

`app/tests/unit/craftabilityQuery.test.ts`. La base de test contient :
- l'armure `mh4u:armor:9100` (recette : objet 2 ×2) ;
- le joyau `mh4u:decoration:1572`, avec deux variantes (objet 2 ×1, objet 3 ×2), ajouté à la tâche 1 ;
- la quête d'événement `mh4u:quest:3`.

```ts
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { openGameDb, type GameDb } from "../../src/data/gameDb";
import { loadCraftData } from "../../src/data/queries/craftability";
import { openNodeDb } from "../support/nodeExecutor";
import { nodeFileOps } from "../support/nodeFileOps";

const FIXTURE = join(import.meta.dirname, "..", "fixtures", "test.game.db");

describe("loadCraftData", () => {
  let db: GameDb;
  beforeAll(async () => {
    db = await openGameDb(FIXTURE, nodeFileOps, async (p) => openNodeDb(p, { readOnly: true }));
  });
  it("charge les recettes d'armure et les variantes des joyaux", async () => {
    const d = await loadCraftData(db);
    expect(d.recipes.get("mh4u:armor:9100")).toEqual([["mh4u:item:2"]]);
    expect(d.recipes.get("mh4u:decoration:1572")).toEqual([["mh4u:item:2"], ["mh4u:item:3"]]);
    expect(d.jewelRecipes).toBe(true);
  });
  it("donne les quêtes sources des matériaux et les quêtes d'événement", async () => {
    const d = await loadCraftData(db);
    expect(d.eventQuests.has("mh4u:quest:3")).toBe(true);
    expect((d.sources.get("mh4u:item:3") ?? []).length).toBeGreaterThan(0); // récolte du lieu 1 au rang LR
  });
});
```

Si `mh4u:item:3` n'a pas de quête source dans la base de test, choisir un autre matériau de la recette qui en a une, à partir des données de `pipeline/fixture_db.py`, et le noter dans le rapport.

- [ ] **Étape 6 : vérifier l'échec.** Lancer `npx vitest run tests/unit/craftabilityQuery.test.ts`. Résultat attendu : ÉCHEC.

- [ ] **Étape 7 : `data/queries/craftability.ts`**

La requête des sources reprend les trois cas de `QS` dans `materialSources.ts` (drop au rang de drop, récompense, récolte du lieu au rang de la quête), pour tous les matériaux des recettes d'armures et de joyaux à la fois :

```ts
import type { CraftData } from "../../domain/craftability";
import type { QueryDb } from "../gameDb";

type Raw = Record<string, unknown>;

const MATERIALS = `SELECT DISTINCT item_id FROM recipes
  WHERE kind = 'create' AND (entity_id LIKE 'mh4u:armor:%' OR entity_id LIKE 'mh4u:decoration:%')`;

/** Recettes des pièces d'armure et des joyaux, quêtes qui donnent chacun de leurs matériaux, quêtes d'événement. */
export async function loadCraftData(db: QueryDb): Promise<CraftData> {
  const jewelRecipes = (db.schemaVersion ?? 0) >= 11;
  const recipes = new Map<string, string[][]>();
  const rows = await db.select<Raw>(
    `SELECT entity_id, ${jewelRecipes ? "variant" : "1"} AS variant, item_id FROM recipes
     WHERE kind = 'create' AND (entity_id LIKE 'mh4u:armor:%' OR entity_id LIKE 'mh4u:decoration:%')
     ORDER BY entity_id, variant`);
  for (const r of rows) {
    const id = String(r.entity_id);
    const variants = recipes.get(id) ?? [];
    const v = Number(r.variant) - 1;
    (variants[v] ??= []).push(String(r.item_id));
    recipes.set(id, variants);
  }
  for (const [id, v] of recipes) recipes.set(id, v.filter((x) => x !== undefined));

  const sources = new Map<string, string[]>();
  const srcRows = await db.select<Raw>(
    `WITH m AS (${MATERIALS})
     SELECT d.item_id AS item_id, qm.quest_id AS quest_id FROM quest_monsters qm
       JOIN monster_drops d ON d.monster_id = qm.monster_id AND d.rank = qm.drop_rank
       WHERE d.item_id IN (SELECT item_id FROM m)
     UNION
     SELECT r.item_id, r.quest_id FROM quest_rewards r WHERE r.item_id IN (SELECT item_id FROM m)
     UNION
     SELECT g.item_id, q.id FROM gathering_points g JOIN quests q ON q.location_id = g.location_id AND q.rank = g.rank
       WHERE g.item_id IN (SELECT item_id FROM m) AND (g.percentage IS NULL OR g.percentage > 0)`);
  for (const r of srcRows) {
    const item = String(r.item_id);
    const list = sources.get(item) ?? [];
    list.push(String(r.quest_id));
    sources.set(item, list);
  }
  const eventQuests = new Set((await db.select<Raw>("SELECT id FROM quests WHERE hub = 'event'")).map((r) => String(r.id)));
  return { recipes, sources, eventQuests, jewelRecipes };
}
```

`QueryDb` expose `schemaVersion?` (facultatif) : d'où le `?? 0`.

- [ ] **Étape 8 : vérifier.** Lancer `npx tsc --noEmit -p .` puis `npx vitest run tests/unit/craftability.test.ts tests/unit/craftabilityQuery.test.ts`. Résultat attendu : PASS.

- [ ] **Étape 9 : commit**

```bash
git add app/src/domain/craftability.ts app/src/data/queries/craftability.ts app/tests/unit/craftability.test.ts app/tests/unit/craftabilityQuery.test.ts
git commit -m "feat(builds): calcul des pièces et joyaux fabricables selon la Progression

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

### Tâche 4 : la recherche écarte les éléments non fabricables

**Fichiers :**
- Modifier : `app/src/domain/buildSearch.ts` (`SearchRequest`, `SearchInput`, `prepare`, `filteredPool`)
- Modifier : `app/src/domain/buildSearchRequest.ts` (`DEFAULT_SEARCH`, `parseSearchRequest`)
- Tests : `app/tests/unit/buildSearch.test.ts`, `app/tests/unit/buildSearchRequest.test.ts` (fichiers existants)

**Interfaces :**
- Consomme : rien des tâches précédentes. Les ensembles sont calculés à la tâche 5.
- Produit :
  - `SearchRequest.craftableOnly: boolean`, `SearchRequest.noEvent: boolean` ;
  - `SearchInput.excluded?: { armor: ReadonlySet<string>; decorations: ReadonlySet<string> }` (absent : rien n'est écarté) ;
  - `prepare(data, req, watch?, excludedDecorations?: ReadonlySet<string>)`.

- [ ] **Étape 1 : tests qui échouent**

Dans `buildSearchRequest.test.ts` :

```ts
it("une demande enregistrée sans les filtres de fabrication les reçoit à vrai", () => {
  const raw = JSON.stringify({ ...DEFAULT_SEARCH, craftableOnly: undefined, noEvent: undefined });
  const { value, error } = parseSearchRequest(raw);
  expect(error).toBe(false);
  expect([value.craftableOnly, value.noEvent]).toEqual([true, true]);
});
it("les filtres de fabrication enregistrés sont relus", () => {
  const { value } = parseSearchRequest(JSON.stringify({ ...DEFAULT_SEARCH, craftableOnly: false, noEvent: true }));
  expect([value.craftableOnly, value.noEvent]).toEqual([false, true]);
});
it("un filtre de fabrication d'un mauvais type est une erreur", () => {
  expect(parseSearchRequest(JSON.stringify({ ...DEFAULT_SEARCH, noEvent: "oui" })).error).toBe(true);
});
```

Dans `buildSearch.test.ts`, repérer les données de test déjà utilisées pour une recherche qui trouve un résultat et le joyau qu'elle emploie. Puis ajouter, en suivant les helpers du fichier :

```ts
it("les pièces et joyaux écartés ne sont jamais proposés", () => {
  // Reprendre une entrée de recherche existante du fichier (ex. `input`) qui trouve des résultats.
  const base = runSearch(input);
  const armorId = base.results[0].armor.Head;
  const jewelId = Object.values(base.results[0].jewels).flat()[0];
  const out = runSearch({ ...input, excluded: { armor: new Set([armorId]), decorations: new Set(jewelId ? [jewelId] : []) } });
  for (const r of out.results) {
    expect(r.armor.Head).not.toBe(armorId);
    if (jewelId) expect(Object.values(r.jewels).flat()).not.toContain(jewelId);
  }
});
```

Remplacer `runSearch` et `input` par les noms réels du fichier : la fonction qui lance `searchBuilds(input, msg, opts)` de façon synchrone, et une entrée existante. Si aucun résultat existant n'utilise de joyau, garder seulement la vérification de la pièce et ajouter un test de `prepare` : `prepare(data, req, undefined, new Set([decoId])).decos` ne contient pas `decoId`.

- [ ] **Étape 2 : vérifier l'échec.** Lancer `npx vitest run tests/unit/buildSearch.test.ts tests/unit/buildSearchRequest.test.ts`. Résultat attendu : ÉCHEC, par erreurs de type ou d'assertion.

- [ ] **Étape 3 : implémentation**

Dans `buildSearch.ts` :
- ajouter à `SearchRequest`, après `forgedOnly` :

```ts
  /** Seulement les pièces et joyaux fabricables d'après la Progression (spec 2026-12-19). */
  craftableOnly: boolean;
  /** Écarter les pièces et joyaux dont un matériau ne vient que des quêtes d'événement. */
  noEvent: boolean;
```

- ajouter à `SearchInput` :

```ts
  /** Pièces et joyaux écartés par les filtres de fabrication, calculés sur le fil principal (absent : aucun). */
  excluded?: { armor: ReadonlySet<string>; decorations: ReadonlySet<string> };
```

- donner à `prepare` un paramètre `excludedDecorations?: ReadonlySet<string>` et, dans la boucle des joyaux, écrire `if (d.jpOnly || d.slots < 1 || d.slots > 3 || excludedDecorations?.has(d.id)) continue;` ;
- dans `filteredPool`, ajouter `&& !input.excluded?.armor.has(p.id)` au filtre ;
- passer `input.excluded?.decorations` à chaque appel de `prepare(...)` qui reçoit un `SearchInput`. Pour les trouver : `grep -n "prepare(" app/src/domain/buildSearch.ts app/src/workers/*.ts`.

Dans `buildSearchRequest.ts` :
- `DEFAULT_SEARCH` : ajouter `craftableOnly: true, noEvent: true` ;
- `parseSearchRequest` : lire `craftableOnly` et `noEvent`. Valeur absente : `true`. Valeur non booléenne : `bad`. Les recopier dans `value`.
- `withFilters` et tout objet qui copie la demande champ par champ : vérifier que les deux nouveaux champs suivent (`grep -n "forgedOnly" app/src/domain/buildSearchRequest.ts`).

- [ ] **Étape 4 : vérifier.** Lancer `npx tsc --noEmit -p .` puis `npx vitest run`. Résultat attendu : tout passe. Corriger les tests qui construisent un `SearchRequest` complet en y ajoutant `craftableOnly: false, noEvent: false`, pour ne pas changer leur comportement.

- [ ] **Étape 5 : commit**

```bash
git add app/src/domain/buildSearch.ts app/src/domain/buildSearchRequest.ts app/tests/unit
git commit -m "feat(builds): la recherche écarte les pièces et joyaux non fabricables

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

### Tâche 5 : écran de recherche (cases, compte, rappel, diagnostic)

**Fichiers :**
- Créer : `app/src/modules/builds/useCraftStates.ts`
- Modifier : `app/src/modules/builds/BuildsPage.tsx`, `app/src/modules/builds/SearchTab.tsx`, `app/src/App.tsx` (prop `hunterRank` de BuildsPage)
- Modifier : `app/src/i18n/areas/builds.ts` (FR et EN)
- Test : `app/tests/unit/craftability.test.ts` (compte des quêtes faites)

**Interfaces :**
- Consomme :
  - `loadCraftData` et `craftStates`, `excludedIds` (tâche 3) ;
  - `SearchInput.excluded`, `craftableOnly` et `noEvent` (tâche 4) ;
  - `useProgression(db, progress, hunterRank)` et `isQuestAvailable` (`domain/progression.ts`).
- Produit :
  - le hook `useCraftStates(db: GameDb, progress: ProgressMap, hunterRank: number | null): { states: Map<string, CraftState>; jewelRecipes: boolean; doneQuests: number } | null` ;
  - la fonction `countDoneQuests(progress: ProgressMap): number`, ajoutée à `domain/craftability.ts`.

- [ ] **Étape 1 : test qui échoue** (`craftability.test.ts`)

```ts
import { countDoneQuests } from "../../src/domain/craftability";
it("compte les quêtes faites de la Progression", () => {
  const progress = new Map([["mh4u:quest:1", "done"], ["mh4u:quest:2", "done"], ["mh4u:armor:1", "forged"]]) as never;
  expect(countDoneQuests(progress)).toBe(2);
});
```

Vérifier dans `domain/forgeTypes.ts` le type exact de `ProgressMap` et la valeur d'une quête faite (`"done"`), et adapter le test si nécessaire.

- [ ] **Étape 2 :** lancer le test et constater l'échec, puis ajouter à `domain/craftability.ts` :

```ts
import type { ProgressMap } from "./forgeTypes";
/** Nombre de quêtes cochées « faites » (rappel : le filtre suit la Progression). */
export function countDoneQuests(progress: ProgressMap): number {
  let n = 0;
  for (const [id, state] of progress) if (id.includes(":quest:") && state === "done") n++;
  return n;
}
```

Relancer : PASS.

- [ ] **Étape 3 : hook `useCraftStates.ts`**

```ts
import { useEffect, useMemo, useState } from "react";
import { error } from "@tauri-apps/plugin-log";
import type { GameDb } from "../../data/gameDb";
import { loadCraftData } from "../../data/queries/craftability";
import { countDoneQuests, craftStates, type CraftData, type CraftState } from "../../domain/craftability";
import type { ProgressMap } from "../../domain/forgeTypes";
import { isQuestAvailable } from "../../domain/progression";
import { useI18n } from "../../i18n";
import { useProgression } from "../progression/useProgression";

/** États de fabrication des pièces et joyaux d'après la Progression ; null tant que les données ne sont pas chargées. */
export function useCraftStates(db: GameDb, progress: ProgressMap, hunterRank: number | null) {
  const { t } = useI18n();
  const [data, setData] = useState<CraftData | null>(null);
  useEffect(() => {
    let live = true;
    setData(null);
    loadCraftData(db).then((d) => { if (live) setData(d); })
      .catch((e) => { void error(`Builds : fabrication illisible : ${String(e)}`).catch(() => {}); });
    return () => { live = false; };
  }, [db]);
  const progression = useProgression(db, progress, hunterRank);
  return useMemo(() => {
    if (!data) return null;
    const states: Map<string, CraftState> = craftStates(data, (q) => isQuestAvailable(progression, q, t));
    return { states, jewelRecipes: data.jewelRecipes, doneQuests: countDoneQuests(progress) };
  }, [data, progression, progress, t]);
}
```

- [ ] **Étape 4 : textes** (`i18n/areas/builds.ts`, dans le bloc `search` de chaque langue)

FR :
```ts
    craftableOnly: "Seulement ce que je peux fabriquer (selon Progression)",
    noEvent: "Exclure les pièces d'événement",
    excluded: (pieces: number, jewels: number) => `${pieces} pièces et ${jewels} joyaux écartés`,
    jewelsNotFiltered: " (joyaux non filtrés : base à mettre à jour)",
    tickProgression: "Coche tes quêtes faites dans Progression pour que ce filtre suive ta partie.",
    diagCraft: (pieces: number, jewels: number) => `Filtres de fabrication actifs : ${pieces} pièces et ${jewels} joyaux écartés.`,
```
EN :
```ts
    craftableOnly: "Only what I can craft (from Progress)",
    noEvent: "Exclude event pieces",
    excluded: (pieces: number, jewels: number) => `${pieces} pieces and ${jewels} decorations excluded`,
    jewelsNotFiltered: " (decorations not filtered: game database out of date)",
    tickProgression: "Tick your completed quests in Progress so this filter follows your game.",
    diagCraft: (pieces: number, jewels: number) => `Crafting filters on: ${pieces} pieces and ${jewels} decorations excluded.`,
```

Vérifier le nom exact du bloc qui contient `noWeapon` (`tr.builds.search.noWeapon`) et y placer ces clés.

- [ ] **Étape 5 : BuildsPage et App**

- `BuildsPageProps` : ajouter `hunterRank: number | null;`. Dans `App.tsx`, passer `hunterRank={hunterRank}` à `<BuildsPage …>`.
- Dans `BuildsPage`, écrire `const craft = useCraftStates(p.db, p.progress, p.hunterRank);`, puis passer `craft={craft}` à `<SearchTab …>`. À la tâche 6, `craft` sera aussi passé aux `GearRow`.

- [ ] **Étape 6 : SearchTab**

- Ajouter la prop `craft: ReturnType<typeof useCraftStates>` à `SearchTabProps`.
- Calculer les ensembles écartés :

```ts
const excluded = useMemo(() => {
  if (!p.craft) return undefined;
  const f = { craftableOnly: req.craftableOnly, noEvent: req.noEvent };
  return {
    armor: excludedIds(p.craft.states, data.armor.keys(), f),
    decorations: excludedIds(p.craft.states, data.decorations.keys(), f),
  };
}, [p.craft, data, req.craftableOnly, req.noEvent]);
```

- Les passer à `startSearch({ …, excluded })`. Vérifier que `workers/buildSearchJob.ts` transmet bien `SearchInput` tel quel au worker. Les `Set` passent par `postMessage` (clonage structuré).
- Sous la case `search-forged-only`, ajouter deux cases dans la même `filters-row`, avec `set({ craftableOnly })` et `set({ noEvent })` (même mécanisme que les autres champs simples) :
  - `data-testid="search-craftable-only"`, libellé `tr.builds.search.craftableOnly` ;
  - `data-testid="search-no-event"`, libellé `tr.builds.search.noEvent`.
- Sous la rangée, si `excluded` existe et qu'un filtre est coché, afficher `<p className="note" data-testid="search-excluded">{tr.builds.search.excluded(excluded.armor.size, excluded.decorations.size)}{p.craft && !p.craft.jewelRecipes ? tr.builds.search.jewelsNotFiltered : ""}</p>`.
- Si `req.craftableOnly && p.craft && p.craft.doneQuests < 5`, afficher `<p className="note" data-testid="search-tick-progression">{tr.builds.search.tickProgression}</p>`.
- Diagnostic : quand la recherche est terminée sans résultat (`run.state === "done" && run.outcome.results.length === 0`) et qu'un filtre est coché, afficher en tête de la liste du diagnostic `<li data-testid="search-diag-craft">{tr.builds.search.diagCraft(...)}</li>`. Les nombres sont ceux des ensembles passés à la recherche.

- [ ] **Étape 7 : vérifier.** Lancer `npx tsc --noEmit -p .`, `npx vitest run`, puis `npx playwright test tests/e2e/build-search.spec.ts tests/e2e/builds.spec.ts tests/e2e/language-screens.spec.ts`. Résultat attendu : tout passe.

Si un test de bout en bout existant n'a plus de résultat parce que la Progression est vide dans le harness, décocher `search-craftable-only` dans ce test. C'est le comportement voulu : le filtre est actif par défaut. Le noter dans le rapport.

- [ ] **Étape 8 : commit**

```bash
git add app/src app/tests/unit
git commit -m "feat(builds): cases « fabricable » et « événement » dans la recherche

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

### Tâche 6 : mentions dans l'assembleur

**Fichiers :**
- Modifier : `app/src/modules/builds/GearRow.tsx`, `app/src/modules/builds/BuildsPage.tsx`
- Modifier : `app/src/i18n/areas/builds.ts` (bloc `gear`)

**Interfaces :**
- Consomme : `useCraftStates` (tâche 5), dont la valeur est passée en prop `craft` à `GearRow`.

- [ ] **Étape 1 : textes** (bloc `gear`)
  - FR : `craftLocked: "pas encore accessible"`, `craftEvent: "événement"` ;
  - EN : `craftLocked: "not yet available"`, `craftEvent: "event"`.

- [ ] **Étape 2 : GearRow**
- Ajouter la prop `craft: { states: Map<string, CraftState> } | null`, passée depuis `BuildsPage`.
- Écrire une fonction locale :

```ts
const craftMark = (id: string) => {
  const s = p.craft?.states.get(id);
  return s === "locked" ? tr.builds.gear.craftLocked : s === "event" ? tr.builds.gear.craftEvent : null;
};
```

- **Liste des pièces** (`options`) : pour les pièces d'armure, écrire `label: craftMark(a.id) ? \`${a.nameFr} — ${craftMark(a.id)}\` : a.nameFr`. `Picker` retrouve l'élément par son libellé : vérifier que `selected` utilise le même libellé, sinon la saisie ne correspond plus.
- **Pièce choisie :** dans `build-row-detail`, si `craftMark(id)` n'est pas nul, afficher `<span className="unforged" data-testid={\`build-craft-${slot}\`}>{craftMark(id)}</span>`.
- **Joyaux :**
  - dans le `<select>` d'ajout, ajouter ` — ${craftMark(d.id)}` au texte de l'option quand la mention existe ;
  - sur une puce de joyau déjà posé, ajouter la mention en `title` et en petit texte `<small data-testid={\`build-jewel-craft-${slot}\`}>`.

- [ ] **Étape 3 : vérifier.** Lancer `npx tsc --noEmit -p .`, `npx vitest run`, puis `npx playwright test tests/e2e/builds.spec.ts`. Résultat attendu : tout passe. Si un test choisit une pièce par son libellé exact et que ce libellé porte maintenant une mention, utiliser le libellé avec la mention.

- [ ] **Étape 4 : commit**

```bash
git add app/src
git commit -m "feat(builds): l'assembleur signale les pièces et joyaux pas encore accessibles ou d'événement

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

### Tâche 7 : bout en bout et README

**Fichiers :**
- Modifier : `app/tests/e2e/build-search.spec.ts`, `README.md` (section « Builds »)

- [ ] **Étape 1 : test de bout en bout**, avec le harness du fichier, sur la vraie base reconstruite à la tâche 2 :

```ts
test("filtre « fabricable » : Progression vide, pas de pièce de fin de jeu ; décocher la fait revenir", async () => {
  // Lancer l'appli comme les autres tests du fichier (Progression vide), ouvrir Builds > Recherche.
  // 1. Les cases search-craftable-only et search-no-event sont cochées ; search-excluded est visible ;
  //    search-tick-progression est visible.
  // 2. Ajouter le talent voulu « Maîtrise » (arbre Châtiment, pièces Nerscylla de rang haut et G) avec le même helper que les
  //    tests existants, lancer la recherche : aucun résultat ne contient une pièce dont le nom contient « Nerscylla ».
  // 3. Décocher search-craftable-only, relancer : au moins un résultat contient une pièce « Nerscylla ».
});

test("l'assembleur signale une pièce pas encore accessible", async () => {
  // Progression vide ; choisir dans l'assembleur la tête « Heaume Nerscylla Z » (libellé suivi de « — pas encore accessible ») ;
  // build-craft-Head affiche « pas encore accessible ».
});
```

Écrire ces tests avec les helpers réels de `build-search.spec.ts` et `builds.spec.ts` : lancement, onglet Recherche, ajout d'un talent, lecture des résultats.
- Vérifier sur la base que les pièces visées ont bien l'état attendu. Par exemple, Nerscylla est un monstre de rang haut dont les quêtes ne sont pas disponibles sans Progression.
- Si « Maîtrise » ne donne aucun résultat même sans filtre, prendre un autre talent fourni par des pièces de rang haut, et noter le choix dans le rapport.

- [ ] **Étape 2 : README**

Dans la section « Builds », paragraphe « Onglet « Recherche » », ajouter après « seulement mes pièces forgées » :

> « seulement ce que je peux fabriquer (selon Progression) » : une pièce ou un joyau n'est proposé que si chacun de ses matériaux s'obtient dans une quête déjà débloquée dans Progression. Un matériau qui ne vient d'aucune quête (acheté, combiné) ne bloque pas. « Exclure les pièces d'événement » écarte ce dont un matériau ne vient que de quêtes d'événement. Les deux cases sont cochées par défaut, et une ligne indique combien de pièces et de joyaux sont écartés. Dans l'assembleur, ces éléments restent choisissables avec la mention « pas encore accessible » ou « événement ». Les recettes des joyaux viennent de Kiranico : une base de schéma 10 ou plus ancienne ne filtre pas les joyaux.

- [ ] **Étape 3 : vérifier.** Lancer, dans `app/`, `npx playwright test` (suite complète) puis `npx vitest run`, et à la racine `.venv/Scripts/python -m pytest -q pipeline/tests`. Résultat attendu : tout passe.

- [ ] **Étape 4 : commit**

```bash
git add app/tests/e2e README.md
git commit -m "test(builds): filtres de fabrication de bout en bout ; README

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```
