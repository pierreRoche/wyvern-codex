# Encyclopédie et recherche de drops (sous-projet 1) — Plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Une fiche monstre riche (faiblesses par phase, drops par rang, hitzones, objets et statuts) et, sur la fiche objet, une section « Où l'obtenir » qui classe les quêtes par chance d'obtenir l'objet, avec filtres mémorisés, conseils et hypothèses de calcul modifiables.

**Architecture:** Le pipeline ajoute `monsters.body_carves` (schéma v3). Dans l'appli, trois couches séparées : des **requêtes typées** (`app/src/data/queries/`) qui lisent la base sans rien calculer, un **domaine pur** (`app/src/domain/`) qui calcule les chances, filtre et classe, et des **composants** (`app/src/modules/monster/`, `app/src/modules/item/`, `app/src/modules/settings/`). Les réglages (hypothèses, filtres) sont du JSON dans la table `settings` de `user.db`, sous des clés préfixées par le jeu.

**Tech Stack:** Python 3.14 (pipeline, pytest), Tauri 2, React 19, TypeScript 6, Vite 8, Vitest 5, Playwright 1.65 (WebView2 CDP), `node:sqlite` dans les tests.

**Spec :** [docs/superpowers/specs/2026-11-10-encyclopedie-drops-design.md](../specs/2026-11-10-encyclopedie-drops-design.md) ; contrat de données : [pipeline/schema/LIRE_LES_DONNEES.md](../../../pipeline/schema/LIRE_LES_DONNEES.md).

## Global Constraints

- Windows. Les commandes npm se lancent dans `app/`, celles du pipeline à la racine avec `.venv/Scripts/python`. Si `cargo` n'est pas dans le PATH (tests e2e) : `export PATH="/c/Users/Pierre Roche/.cargo/bin:$PATH"` (Git Bash).
- Textes de l'interface, messages et commentaires en français.
- **Requêtes SQL : paramètres numérotés `?1`, `?2`…** (jamais `$1`).
- La base de jeu n'est jamais écrite par l'appli (`GameDb` n'expose que `select`).
- `schema_version` supportée après ce plan : `3`.
- Valeurs `NULL` affichées « — ». Quêtes `not_in_fr = 1` masquées par défaut ; objets `jp_only = 1` signalés par un bandeau.
- Ne jamais supposer qu'une boîte de récompense totalise 100 %. La boîte `sub` ne compte que si `quests.sub_goal_en` n'est pas `NULL`.
- Drops d'un monstre dans une quête : `monster_drops.rank = quest_monsters.drop_rank`. Récolte d'une quête : `gathering_points.location_id = quests.location_id` **et** `gathering_points.rank = quests.rank`.
- Chaque message de commit se termine par `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Ne jamais commiter `.superpowers/`, `data/` ni `pipeline/sources/`. `app/tests/fixtures/test.game.db` est versionnée (base de test générée).

## Carte des fichiers

| Fichier | Rôle |
|---|---|
| `pipeline/schema/game_schema.sql`, `pipeline/schema/__init__.py` | colonne `monsters.body_carves`, schéma v3 |
| `pipeline/corrections/mh4u.yaml` | valeurs `body_carves` des monstres à plus de 3 découpes |
| `pipeline/fixture_db.py` | cas de test supplémentaires pour l'appli |
| `app/src/domain/assumptions.ts` | hypothèses de calcul : valeurs par défaut, bornes, lecture du JSON |
| `app/src/domain/dropChance.ts` | moteur pur : chance par source, scénarios, conseils, espérance |
| `app/src/domain/gameTerms.ts` | rangs, lieux, libellés FR, type de source d'une condition |
| `app/src/domain/materialFilters.ts` | filtres « Où l'obtenir » : défauts, lecture, application |
| `app/src/domain/materialRanking.ts` | filtre + calcul + tri des quêtes |
| `app/src/domain/format.ts` | formats FR des pourcentages et nombres |
| `app/src/data/queries/monster.ts` | fiche monstre |
| `app/src/data/queries/materialSources.ts` | sources d'un objet par quête |
| `app/src/data/userDb.ts` | magasin de réglages par jeu |
| `app/src/state/useGameJson.ts` | hook : réglage JSON par jeu, chargé et enregistré |
| `app/src/modules/routes.tsx` | choix de la page selon le type d'entité |
| `app/src/modules/monster/*` | fiche monstre (en-tête, onglets) |
| `app/src/modules/item/*` | fiche objet, filtres, cartes de quête |
| `app/src/modules/settings/AssumptionsPanel.tsx` | panneau des hypothèses |

---

### Task 1 : Pipeline — colonne `body_carves` et schéma v3

**Files:**
- Modify: `pipeline/schema/game_schema.sql` (table `monsters`), `pipeline/schema/__init__.py`, `pipeline/corrections/mh4u.yaml`, `pipeline/schema/LIRE_LES_DONNEES.md`
- Test: `pipeline/tests/test_schema.py`, `pipeline/tests/test_corrections.py`, `pipeline/tests/test_fixture_db.py`, `pipeline/tests/test_real_mh4u.py`

**Interfaces:**
- Produces: colonne `monsters.body_carves INTEGER` (NULL = inconnu, sinon 1 à 10) ; `SCHEMA_VERSION = 3` ; `meta.schema_version = '3'`.

- [ ] **Step 1 : tests du schéma**

Dans `pipeline/tests/test_schema.py`, remplacer `test_schema_version_is_2` par :

```python
def test_schema_version_is_3():
    assert SCHEMA_VERSION == 3


def test_monsters_body_carves():
    conn = sqlite3.connect(":memory:")
    create_schema(conn)
    conn.execute("INSERT INTO monsters (id, name_fr, name_en, size) VALUES ('mh4u:monster:1', 'A', 'A', 'large')")
    assert conn.execute("SELECT body_carves FROM monsters").fetchone()[0] is None
    conn.execute("UPDATE monsters SET body_carves = 4")
    assert conn.execute("SELECT body_carves FROM monsters").fetchone()[0] == 4
    with pytest.raises(sqlite3.IntegrityError):
        conn.execute("UPDATE monsters SET body_carves = 0")
```

Dans `pipeline/tests/test_fixture_db.py`, remplacer `== "2"` par `== "3"`. Dans `pipeline/tests/test_real_mh4u.py`, `test_meta` : remplacer `meta["schema_version"] == "2"` par `meta["schema_version"] == "3"`.

Ajouter à la fin de `pipeline/tests/test_corrections.py` (ajouter les imports manquants en tête si besoin : `sqlite3`, `create_schema`, `Report`, `Corrections`, `Fix`, `apply_corrections`) :

```python
def test_correction_body_carves():
    conn = sqlite3.connect(":memory:")
    create_schema(conn)
    conn.execute("INSERT INTO monsters (id, name_fr, name_en, size) VALUES ('mh4u:monster:104', 'Fatalis', 'Fatalis', 'large')")
    report = Report()
    apply_corrections(conn, Corrections(fixes=[Fix("monsters", "mh4u:monster:104", "body_carves", 4, "test")]), report)
    assert report.errors == []
    assert conn.execute("SELECT body_carves FROM monsters").fetchone()[0] == 4
```

- [ ] **Step 2 : vérifier l'échec**

Run: `.venv/Scripts/python -m pytest pipeline/tests/test_schema.py pipeline/tests/test_corrections.py pipeline/tests/test_fixture_db.py -q`
Expected: FAIL (`SCHEMA_VERSION == 2`, colonne `body_carves` inconnue).

- [ ] **Step 3 : schéma**

Dans `pipeline/schema/game_schema.sql`, table `monsters`, ajouter après `size` :

```sql
  body_carves INTEGER CHECK (body_carves IS NULL OR body_carves BETWEEN 1 AND 10),
```

(la virgule finale garde `extra` en dernière colonne). Dans `pipeline/schema/__init__.py` : `SCHEMA_VERSION = 3`.

- [ ] **Step 4 : vérifier**

Run: `.venv/Scripts/python -m pytest pipeline -q -m "not real"`
Expected: PASS (tous les tests hors vraie base).

- [ ] **Step 5 : rechercher les nombres de découpes**

Le joueur a confirmé : 3 découpes du corps pour tous les gros monstres de MH4U, **sauf** quelques-uns (Fatalis, Dah'ren Mohran…). Pour chacun des candidats ci-dessous, chercher le nombre de découpes du corps dans MH4U (Monster Hunter Wiki `monsterhunterwiki.org`, Kiranico, wiki Fandom), avec `WebSearch` puis `WebFetch` (au moins 1 s entre deux requêtes vers un même site) :

`mh4u:monster:96` Dah'ren Mohran · `101` Dalamadur · `102` Dalamadur Shah · `103` Gogmazios · `104` Fatalis · `105` Fatalis rouge · `106` Fatalis ancien, ainsi que les dragons anciens de MH4U (Kushala Daora, Kushala Daora rouillé, Teostra, Chameleos, Kirin, Kirin Oroshi, Shagaru Magala, Akantor, Ukanlos) : leurs ids se lisent avec `SELECT id, name_en FROM monsters WHERE size = 'large' ORDER BY name_en` sur `data/mh4u.game.db`.

Ne retenir que les valeurs **différentes de 3** qui sont trouvées dans une source. Pour chacune, ajouter une correction dans `pipeline/corrections/mh4u.yaml`, sous `fixes`, avec un commentaire qui cite la source et l'URL :

```yaml
  # Nombre de découpes du corps (défaut 3, non écrit). Source par monstre dans le commentaire.
  - {table: monsters, id: "mh4u:monster:104", field: body_carves, value: <valeur trouvée>, comment: "Fatalis : <source> <URL>"}
```

Si aucune source ne donne de valeur pour Fatalis (`104`), s'arrêter et le signaler (le joueur affirme qu'il en a plus de 3) : ne pas inventer de valeur.

- [ ] **Step 6 : test sur la vraie base**

Ajouter à `pipeline/tests/test_real_mh4u.py` :

```python
def test_body_carves_match_corrections(db):
    raw = yaml.safe_load((ROOT / "pipeline" / "corrections" / "mh4u.yaml").read_text(encoding="utf-8"))
    fixes = [f for f in raw["fixes"] if f["table"] == "monsters" and f["field"] == "body_carves"]
    assert fixes, "aucune correction body_carves"
    for f in fixes:
        (value,) = one(db, "SELECT body_carves FROM monsters WHERE id = ?", f["id"])
        assert value == f["value"]
    (fatalis,) = one(db, "SELECT body_carves FROM monsters WHERE id = 'mh4u:monster:104'")
    assert fatalis is not None and fatalis > 3
    (others,) = one(db, "SELECT COUNT(*) FROM monsters WHERE body_carves IS NOT NULL")
    assert others == len(fixes)
```

- [ ] **Step 7 : documenter**

Dans `pipeline/schema/LIRE_LES_DONNEES.md`, section des monstres (créer une sous-section « Monstres » si elle n'existe pas), ajouter :

```markdown
- `monsters.body_carves` : nombre de découpes du corps. `NULL` = valeur par défaut du jeu (3 dans MH4U pour un gros monstre, 1 pour un petit). Seules les exceptions sont renseignées, depuis `pipeline/corrections/<jeu>.yaml` (source citée dans le commentaire de chaque correction).
```

et remplacer toute mention de `schema_version` `2` par `3`.

- [ ] **Step 8 : reconstruire et vérifier la vraie base**

Run: `.venv/Scripts/python -m pipeline build mh4u --offline` puis `.venv/Scripts/python -m pytest pipeline -q`
Expected: build sans erreur ; tous les tests passent, y compris `-m real`.

- [ ] **Step 9 : commit**

```bash
git add pipeline/schema pipeline/corrections/mh4u.yaml pipeline/tests
git commit -m "feat(pipeline): nombre de découpes par monstre (schéma v3)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2 : Base de test enrichie et appli en schéma v3

**Files:**
- Modify: `pipeline/fixture_db.py`, `pipeline/tests/test_fixture_db.py`, `app/src/data/gameDb.ts`, `app/tests/unit/gameDb.test.ts`
- Regenerate: `app/tests/fixtures/test.game.db`

**Interfaces:**
- Consumes: schéma v3 (Task 1).
- Produces, dans la base de test (ids utilisés par les tâches suivantes) :
  - `mh4u:monster:72` Rathalos (gros, capturable en G) : drops G `body_carve` objet 1 à 38 % **et** 5 % (doublon à additionner : 43 %), objet 2 à 62 % ; `tail_carve` objet 2 48 %, objet 1 52 % ; `break_head` objet 3 60 % ×2 ; `capture` objet 1 10 % ; drops HR `body_carve` objet 2 30 %. Faiblesses `normal` et `enraged`.
  - `mh4u:monster:900` « Fatalis » (gros, `body_carves = 4`, non capturable) : drop G `body_carve` objet 1 à 4 %.
  - `mh4u:monster:1` Konchu (petit) : drop LR `body_carve` objet 3 à 30 %.
  - `mh4u:quest:1` Caravane ★1 LR, lieu 1, sans sous-objectif : Konchu (`drop_rank` LR) ; boîte `sub` objet 1 garanti (à ignorer) ; récolte LR du lieu 1 : objet 3 à 36 %.
  - `mh4u:quest:2` Guilde ★8 G, lieu 2, avec sous-objectif : Rathalos (`drop_rank` G) ; boîte A objet 1 garanti, objet 2 20 % ; boîte `sub` objet 3 80 % ×2 et objet 1 garanti.
  - `mh4u:quest:3` Événement ★10 G, `not_in_fr = 1` : Rathalos instable.
  - `mh4u:quest:5` « Le dragon noir » Caravane ★10 **HR**, lieu 1 : « Fatalis » (`drop_rank` **G**, ≠ rang) et Rathalos instable ; récolte HR du lieu 1 : objet 1 à 10 % (ajouté) et objet 5 « Camp · Cueillette » à % inconnu (`NULL`) ×2 (déjà présent : `mh4u:gathering:2`).

- [ ] **Step 1 : test du fixture**

Ajouter à `pipeline/tests/test_fixture_db.py` :

```python
def test_fixture_cas_appli(tmp_path):
    out = tmp_path / "t.db"
    build_fixture_db(out)
    conn = sqlite3.connect(out)
    one = lambda sql: conn.execute(sql).fetchone()[0]
    assert one("SELECT SUM(percentage) FROM monster_drops WHERE monster_id = 'mh4u:monster:72' AND rank = 'G' "
               "AND condition = 'body_carve' AND item_id = 'mh4u:item:1'") == 43
    assert one("SELECT body_carves FROM monsters WHERE id = 'mh4u:monster:900'") == 4
    assert one("SELECT drop_rank FROM quest_monsters WHERE quest_id = 'mh4u:quest:5' AND monster_id = 'mh4u:monster:900'") == "G"
    assert one("SELECT rank FROM quests WHERE id = 'mh4u:quest:5'") == "HR"
    assert one("SELECT unstable FROM quest_monsters WHERE quest_id = 'mh4u:quest:5' AND monster_id = 'mh4u:monster:72'") == 1
    assert one("SELECT COUNT(*) FROM quest_rewards WHERE quest_id = 'mh4u:quest:1' AND slot = 'sub'") == 1
    assert one("SELECT COUNT(*) FROM monster_weakness WHERE monster_id = 'mh4u:monster:72'") == 2
    assert one("SELECT COUNT(*) FROM monster_drops WHERE condition_kind = 'capture'") == 1
    conn.close()
```

- [ ] **Step 2 : vérifier l'échec**

Run: `.venv/Scripts/python -m pytest pipeline/tests/test_fixture_db.py -q`
Expected: FAIL (43 ≠ 38, monstre 900 absent).

- [ ] **Step 3 : ajouter les cas dans `pipeline/fixture_db.py`**

Ajouter avant `def build_fixture_db` :

```python
# Cas utiles aux tests de l'appli (sous-projet 1), ajoutés après l'import pour ne pas modifier les
# données partagées avec les tests du pipeline.
_DROP = ("INSERT INTO monster_drops (id, monster_id, rank, condition, condition_fr, condition_kind, item_id, "
         "percentage, quantity) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)")
APP_DROPS = [
    ("mh4u:drop:72:G:3:1:1:doublon", "mh4u:monster:72", "G", "body_carve", "Dépecer", "carve", "mh4u:item:1", 5, 1),
    ("mh4u:drop:72:G:36:1:1", "mh4u:monster:72", "G", "capture", "Capturer", "capture", "mh4u:item:1", 10, 1),
    ("mh4u:drop:72:HR:3:2:1", "mh4u:monster:72", "HR", "body_carve", "Dépecer", "carve", "mh4u:item:2", 30, 1),
    ("mh4u:drop:900:G:3:1:1", "mh4u:monster:900", "G", "body_carve", "Dépecer", "carve", "mh4u:item:1", 4, 1),
    ("mh4u:drop:1:LR:3:3:1", "mh4u:monster:1", "LR", "body_carve", "Dépecer", "carve", "mh4u:item:3", 30, 1),
]
APP_STATEMENTS = [
    "INSERT INTO monsters (id, name_fr, name_en, size, body_carves) VALUES "
    "('mh4u:monster:900', 'Fatalis', 'Fatalis', 'large', 4)",
    "INSERT INTO monster_weakness (id, monster_id, state, state_fr, fire, water, thunder, ice, dragon, poison, "
    "paralysis, sleep, pitfall_trap, shock_trap, flash_bomb, sonic_bomb, dung_bomb, meat) VALUES "
    "('mh4u:weakness:900', 'mh4u:monster:72', 'enraged', 'Enragé', 0, 3, 3, 1, 3, 2, 2, 2, 1, 1, 1, 0, 1, 1)",
    "INSERT INTO quests (id, name_fr, name_en, hub, category, rank, stars, location_id, goal_fr, goal_en, "
    "sub_goal_en, time_limit, fee, reward_z, hrp, sub_reward_z, sub_hrp, extra, not_in_fr) VALUES "
    "('mh4u:quest:5', 'Le dragon noir', 'Black Dragon', 'caravan', 'normal', 'HR', 10, 'mh4u:location:1', "
    "'Chasser un Fatalis', 'Hunt a Fatalis', NULL, 50, 0, 0, 0, NULL, NULL, '{}', 0)",
    "INSERT INTO quest_monsters (quest_id, monster_id, quantity, unstable, drop_rank) VALUES "
    "('mh4u:quest:5', 'mh4u:monster:900', 1, 0, 'G'), ('mh4u:quest:5', 'mh4u:monster:72', 1, 1, 'G'), "
    "('mh4u:quest:1', 'mh4u:monster:1', 1, 0, 'LR')",
    "INSERT INTO quest_rewards (id, quest_id, slot, item_id, percentage, quantity) VALUES "
    "('mh4u:qreward:1:sub:1:1:100:appli', 'mh4u:quest:1', 'sub', 'mh4u:item:1', 100, 1)",
    "INSERT INTO gathering_points (id, location_id, area_fr, area_en, kind, kind_fr, rank, item_id, percentage, "
    "quantity) VALUES ('mh4u:gathering:900', 'mh4u:location:1', 'Zone 3', 'Area 3', 'mine', 'Minage', 'HR', "
    "'mh4u:item:1', 10, 1)",
]


def add_app_cases(conn: sqlite3.Connection) -> None:
    for statement in APP_STATEMENTS:
        conn.execute(statement)
    conn.executemany(_DROP, APP_DROPS)
    conn.commit()
```

Dans `build_fixture_db`, après `compute_drop_ranks(conn, report)` et avant le test `if report.errors`, appeler `add_app_cases(conn)`.

Note : les colonnes `kind` / `kind_fr` et les vocabulaires (`mine`, `gather`, `normal`, `HR`) sont ceux déjà présents dans la base de test ; si l'insertion échoue sur une contrainte, lire `pipeline/schema/game_schema.sql` et ajuster le nom de colonne, jamais la donnée attendue par les tests.

- [ ] **Step 4 : vérifier, puis régénérer la base de test**

Run: `.venv/Scripts/python -m pytest pipeline/tests/test_fixture_db.py -q` → PASS.
Run: `.venv/Scripts/python -m pipeline build-fixture app/tests/fixtures/test.game.db`

- [ ] **Step 5 : appli en schéma 3**

Dans `app/src/data/gameDb.ts` : `export const SUPPORTED_SCHEMA_VERSION = "3";`. Dans `app/tests/unit/gameDb.test.ts`, remplacer `expect(error.expected).toBe("2")` par `toBe("3")`.

- [ ] **Step 6 : vérifier toute la suite de l'appli**

Run (dans `app/`) : `npm test` puis `npm run typecheck`
Expected: PASS. Si un test existant dépend d'un compte qui a changé à cause des nouveaux cas (monstres, quêtes), mettre à jour **l'attendu** avec la nouvelle valeur en le justifiant dans le message de commit.

- [ ] **Step 7 : commit**

```bash
git add pipeline/fixture_db.py pipeline/tests/test_fixture_db.py app/src/data/gameDb.ts app/tests app/tests/fixtures/test.game.db
git commit -m "test: base de test enrichie (doublon, capture, intrus, drop_rank ≠ rang) ; appli en schéma v3

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3 : Hypothèses de calcul (domaine)

**Files:**
- Create: `app/src/domain/assumptions.ts`
- Test: `app/tests/unit/assumptions.test.ts`

**Interfaces:**
- Produces:
  - `type Meal = "none" | "carver" | "carver_plus"`
  - `interface Assumptions { bodyCarves; tailCarves; otherCarves; breaks; captures; shiny; other; boxLines; gathering; carverRate; carverPlusRate: number; meal: Meal }`
  - `type NumericKey = Exclude<keyof Assumptions, "meal">`
  - `DEFAULT_ASSUMPTIONS: Assumptions`, `FIELDS: Record<NumericKey, FieldInfo>`, `MEAL_LABELS: Record<Meal, string>`
  - `checkField(key: NumericKey, raw: string): number | null`
  - `parseAssumptions(raw: string | null): { value: Assumptions; error: boolean }`

- [ ] **Step 1 : test**

```ts
// app/tests/unit/assumptions.test.ts
import { describe, expect, it } from "vitest";
import { checkField, DEFAULT_ASSUMPTIONS, FIELDS, parseAssumptions } from "../../src/domain/assumptions";

describe("hypothèses de calcul", () => {
  it("valeurs par défaut de la spec", () => {
    expect(DEFAULT_ASSUMPTIONS).toEqual({
      bodyCarves: 3, tailCarves: 1, otherCarves: 1, breaks: 1, captures: 2, shiny: 1, other: 1,
      boxLines: 3, gathering: 1, meal: "none", carverRate: 25, carverPlusRate: 50,
    });
  });

  it("seules les découpes du corps et de la queue ne sont pas des estimations", () => {
    const confirmed = Object.entries(FIELDS).filter(([, f]) => !f.estimate).map(([k]) => k);
    expect(confirmed.sort()).toEqual(["bodyCarves", "tailCarves"]);
  });

  it("checkField accepte un entier dans les bornes", () => {
    expect(checkField("captures", "4")).toBe(4);
    expect(checkField("captures", " 0 ")).toBe(0);
    expect(checkField("carverRate", "100")).toBe(100);
  });

  it("checkField refuse hors bornes, décimal ou texte", () => {
    expect(checkField("captures", "11")).toBeNull();
    expect(checkField("bodyCarves", "0")).toBeNull();
    expect(checkField("carverRate", "101")).toBeNull();
    expect(checkField("captures", "2.5")).toBeNull();
    expect(checkField("captures", "-1")).toBeNull();
    expect(checkField("captures", "abc")).toBeNull();
    expect(checkField("captures", "")).toBeNull();
  });

  it("parseAssumptions : absent → défauts sans erreur", () => {
    expect(parseAssumptions(null)).toEqual({ value: DEFAULT_ASSUMPTIONS, error: false });
  });

  it("parseAssumptions : valeurs valides gardées", () => {
    const r = parseAssumptions(JSON.stringify({ captures: 3, meal: "carver_plus" }));
    expect(r.error).toBe(false);
    expect(r.value).toEqual({ ...DEFAULT_ASSUMPTIONS, captures: 3, meal: "carver_plus" });
  });

  it("parseAssumptions : JSON invalide → défauts avec erreur", () => {
    expect(parseAssumptions("{oups")).toEqual({ value: DEFAULT_ASSUMPTIONS, error: true });
    expect(parseAssumptions("[1]")).toEqual({ value: DEFAULT_ASSUMPTIONS, error: true });
  });

  it("parseAssumptions : valeur invalide ou clé inconnue → défaut pour elle, erreur", () => {
    const r = parseAssumptions(JSON.stringify({ captures: 99, boxLines: 4, inconnue: 1, meal: "x" }));
    expect(r.error).toBe(true);
    expect(r.value).toEqual({ ...DEFAULT_ASSUMPTIONS, boxLines: 4 });
  });

  it("la valeur par défaut n'est jamais partagée (copie)", () => {
    const a = parseAssumptions(null).value;
    a.captures = 9;
    expect(DEFAULT_ASSUMPTIONS.captures).toBe(2);
  });
});
```

- [ ] **Step 2 : vérifier l'échec**

Run: `npm test -- assumptions` → FAIL (module introuvable).

- [ ] **Step 3 : implémentation**

```ts
// app/src/domain/assumptions.ts
export type Meal = "none" | "carver" | "carver_plus";

export interface Assumptions {
  bodyCarves: number;
  tailCarves: number;
  otherCarves: number;
  breaks: number;
  captures: number;
  shiny: number;
  other: number;
  boxLines: number;
  gathering: number;
  meal: Meal;
  carverRate: number;
  carverPlusRate: number;
}

export type NumericKey = Exclude<keyof Assumptions, "meal">;

export interface FieldInfo {
  label: string;
  help: string;
  min: number;
  max: number;
  /** Valeur non confirmée (affichée avec un badge « estimation »). */
  estimate: boolean;
}

export const DEFAULT_ASSUMPTIONS: Assumptions = {
  bodyCarves: 3,
  tailCarves: 1,
  otherCarves: 1,
  breaks: 1,
  captures: 2,
  shiny: 1,
  other: 1,
  boxLines: 3,
  gathering: 1,
  meal: "none",
  carverRate: 25,
  carverPlusRate: 50,
};

export const FIELDS: Record<NumericKey, FieldInfo> = {
  bodyCarves: { label: "Découpes du corps", help: "Découpes sur un gros monstre tué (3 dans MH4U ; certains monstres ont leur propre nombre, les petits monstres 1).", min: 1, max: 10, estimate: false },
  tailCarves: { label: "Découpes de la queue", help: "Découpes sur une queue coupée.", min: 0, max: 10, estimate: false },
  otherCarves: { label: "Autres découpes", help: "Tête, bouche, « feint la mort », KO…", min: 0, max: 10, estimate: true },
  breaks: { label: "Tirages par partie cassée", help: "Objets obtenus pour chaque partie cassée.", min: 0, max: 10, estimate: true },
  captures: { label: "Objets de capture", help: "Objets reçus en récompense d'une capture.", min: 0, max: 10, estimate: true },
  shiny: { label: "Étoiles scintillantes", help: "Objets ramassés sur les étoiles laissées par le monstre.", min: 0, max: 10, estimate: true },
  other: { label: "Autres sources du monstre", help: "Virus, minage sur le dos…", min: 0, max: 10, estimate: true },
  boxLines: { label: "Lignes par boîte de récompense", help: "Tirages aléatoires dans chaque boîte (A, B, secondaire).", min: 0, max: 10, estimate: true },
  gathering: { label: "Récoltes par point", help: "Tirages sur chaque point de récolte de la zone de la quête.", min: 0, max: 10, estimate: true },
  carverRate: { label: "Taux Félyne dépeceur (%)", help: "Chance d'un dépeçage en plus (corps et queue). Aucun taux officiel connu.", min: 0, max: 100, estimate: true },
  carverPlusRate: { label: "Taux Félyne dépeceur+ (%)", help: "Chance d'un dépeçage en plus (corps et queue). Aucun taux officiel connu.", min: 0, max: 100, estimate: true },
};

export const MEAL_LABELS: Record<Meal, string> = {
  none: "Aucun",
  carver: "Félyne dépeceur",
  carver_plus: "Félyne dépeceur+",
};

const MEALS = Object.keys(MEAL_LABELS) as Meal[];

/** Entier dans les bornes du champ, sinon null. */
export function checkField(key: NumericKey, raw: string): number | null {
  const text = raw.trim();
  if (!/^\d+$/.test(text)) return null;
  const n = Number(text);
  const f = FIELDS[key];
  return n >= f.min && n <= f.max ? n : null;
}

/** Lit le JSON enregistré. Toute valeur illisible est remplacée par son défaut et signalée par `error`. */
export function parseAssumptions(raw: string | null): { value: Assumptions; error: boolean } {
  const value: Assumptions = { ...DEFAULT_ASSUMPTIONS };
  if (raw === null) return { value, error: false };
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { value, error: true };
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return { value, error: true };
  let error = false;
  for (const [k, v] of Object.entries(parsed)) {
    if (k === "meal") {
      if (typeof v === "string" && (MEALS as string[]).includes(v)) value.meal = v as Meal;
      else error = true;
      continue;
    }
    if (!Object.prototype.hasOwnProperty.call(FIELDS, k)) {
      error = true;
      continue;
    }
    const key = k as NumericKey;
    const n = typeof v === "number" ? checkField(key, String(v)) : null;
    if (n === null) error = true;
    else value[key] = n;
  }
  return { value, error };
}
```

- [ ] **Step 4 : vérifier**

Run: `npm test -- assumptions` → PASS ; `npm run typecheck` → OK.

- [ ] **Step 5 : commit**

```bash
git add app/src/domain/assumptions.ts app/tests/unit/assumptions.test.ts
git commit -m "feat(app): hypothèses de calcul des chances de drop

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4 : Moteur de calcul des chances

**Files:**
- Create: `app/src/domain/dropChance.ts`
- Test: `app/tests/unit/dropChance.test.ts`

**Interfaces:**
- Consumes: `Assumptions`, `DEFAULT_ASSUMPTIONS` (Task 3).
- Produces:

```ts
export type SourceKind = "body_carve" | "tail_carve" | "other_carve" | "break" | "capture" | "shiny" | "other" | "reward" | "gathering";
export type Box = "A" | "B" | "sub";
export interface ChanceSource { kind: SourceKind; label: string; monsterId: string | null; pct: number | null; quantity: number; guaranteed: boolean; box: Box | null }
export interface ChanceMonster { id: string; name: string; capturable: boolean; bodyCarves: number | null; unstable: boolean }
export interface QuestChanceInput { monsters: ChanceMonster[]; sources: ChanceSource[]; hasSubGoal: boolean }
export type Scenario = "kill" | "capture";
export interface SourceResult { source: ChanceSource; draws: number; chance: number; expected: number }
export type TipKind = "capture" | "kill" | "break" | "sub" | "meal";
export interface Tip { kind: TipKind; text: string; gainPts: number }
export interface QuestChance { scenario: Scenario; chance: number; otherChance: number | null; expected: number; meanQuests: number | null; questsFor90: number | null; sources: SourceResult[]; intruderSources: SourceResult[]; unknownSources: ChanceSource[]; tips: Tip[] }
export function atLeastOne(p: number, n: number): number
export function combine(chances: number[]): number
export function drawsFor(source: ChanceSource, monster: ChanceMonster | undefined, a: Assumptions): number
export function questsFor(chance: number, target: number): number | null
export function computeQuestChance(input: QuestChanceInput, a: Assumptions): QuestChance
```

Règles (spec, section 1) : `pct` est en % (0–100) **par tirage**, déjà additionné pour les doublons ; `bodyCarves` du monstre remplace l'hypothèse ; repas sur `body_carve` et `tail_carve` seulement ; boîte `sub` ignorée sans sous-objectif ; % inconnu (`pct === null` et non garanti) → `unknownSources` ; sources d'un monstre instable → `intruderSources` (calculées en scénario « tuer ») ; scénario « capturer » possible si au moins un monstre non instable est capturable, où les monstres capturables perdent `body_carve` et `other_carve` et gagnent `capture`, les autres restent « tués » ; en cas d'égalité, « tuer ».

- [ ] **Step 1 : test**

```ts
// app/tests/unit/dropChance.test.ts
import { describe, expect, it } from "vitest";
import { DEFAULT_ASSUMPTIONS as A } from "../../src/domain/assumptions";
import {
  atLeastOne, combine, computeQuestChance, drawsFor, questsFor,
  type ChanceMonster, type ChanceSource,
} from "../../src/domain/dropChance";

const ratha: ChanceMonster = { id: "m:72", name: "Rathalos", capturable: true, bodyCarves: null, unstable: false };
const fatalis: ChanceMonster = { id: "m:104", name: "Fatalis", capturable: false, bodyCarves: 4, unstable: false };

function src(kind: ChanceSource["kind"], pct: number | null, extra: Partial<ChanceSource> = {}): ChanceSource {
  return { kind, label: kind, monsterId: "m:72", pct, quantity: 1, guaranteed: false, box: null, ...extra };
}

describe("formules de base", () => {
  it("au moins un succès en n tirages", () => {
    expect(atLeastOne(0.38, 3)).toBeCloseTo(0.761672, 6);
    expect(atLeastOne(0.5, 0)).toBe(0);
  });
  it("combinaison de sources indépendantes", () => {
    expect(combine([0.5, 0.5])).toBeCloseTo(0.75);
    expect(combine([])).toBe(0);
  });
  it("tirages par type, découpes du monstre prioritaires", () => {
    expect(drawsFor(src("body_carve", 10), ratha, A)).toBe(3);
    expect(drawsFor(src("body_carve", 10, { monsterId: "m:104" }), fatalis, A)).toBe(4);
    expect(drawsFor(src("tail_carve", 10), ratha, A)).toBe(1);
    expect(drawsFor(src("capture", 10), ratha, A)).toBe(2);
    expect(drawsFor(src("reward", 10, { monsterId: null, box: "A" }), undefined, A)).toBe(3);
    expect(drawsFor(src("gathering", 10, { monsterId: null }), undefined, A)).toBe(1);
  });
  it("nombre de quêtes pour 90 %", () => {
    expect(questsFor(0.31, 0.9)).toBe(7);
    expect(questsFor(0.9, 0.9)).toBe(1);
    expect(questsFor(1, 0.9)).toBe(1);
    expect(questsFor(0, 0.9)).toBeNull();
  });
});

describe("computeQuestChance", () => {
  it("une découpe : chance, espérance, quêtes", () => {
    const r = computeQuestChance({ monsters: [ratha], sources: [src("body_carve", 38)], hasSubGoal: false }, A);
    expect(r.scenario).toBe("kill");
    expect(r.chance).toBeCloseTo(0.761672, 6);
    expect(r.expected).toBeCloseTo(1.14);
    expect(r.meanQuests).toBeCloseTo(1 / 0.761672, 4);
    expect(r.questsFor90).toBe(2);
    expect(r.sources[0].draws).toBe(3);
  });

  it("garanti → 100 %", () => {
    const r = computeQuestChance({ monsters: [], sources: [src("reward", 100, { monsterId: null, guaranteed: true, box: "A", quantity: 2 })], hasSubGoal: false }, A);
    expect(r.chance).toBe(1);
    expect(r.expected).toBe(2);
    expect(r.questsFor90).toBe(1);
  });

  it("monstre à 4 découpes", () => {
    const r = computeQuestChance({ monsters: [fatalis], sources: [src("body_carve", 10, { monsterId: "m:104" })], hasSubGoal: false }, A);
    expect(r.chance).toBeCloseTo(0.3439, 4);
    expect(r.otherChance).toBeNull();
  });

  it("repas dépeceur : un dépeçage en plus avec la probabilité du taux", () => {
    const a = { ...A, bodyCarves: 1, meal: "carver_plus" as const, carverPlusRate: 50 };
    const r = computeQuestChance({ monsters: [ratha], sources: [src("body_carve", 50)], hasSubGoal: false }, a);
    expect(r.chance).toBeCloseTo(0.625);
    expect(r.expected).toBeCloseTo(0.75);
  });

  it("le repas ne touche pas les casses", () => {
    const a = { ...A, meal: "carver_plus" as const };
    const r = computeQuestChance({ monsters: [ratha], sources: [src("break", 50)], hasSubGoal: false }, a);
    expect(r.chance).toBeCloseTo(0.5);
  });

  it("capturer bat tuer : scénario, autre chance et conseil", () => {
    const r = computeQuestChance({ monsters: [ratha], sources: [src("body_carve", 10), src("capture", 20)], hasSubGoal: false }, A);
    expect(r.scenario).toBe("capture");
    expect(r.chance).toBeCloseTo(0.36);
    expect(r.otherChance).toBeCloseTo(0.271);
    expect(r.tips).toContainEqual({ kind: "capture", text: "Capture plutôt que de tuer (+9 pts)", gainPts: 9 });
    expect(r.sources.map((s) => s.source.kind)).toEqual(["capture"]);
  });

  it("tuer bat capturer : conseil inverse", () => {
    const r = computeQuestChance({ monsters: [ratha], sources: [src("body_carve", 30), src("capture", 5)], hasSubGoal: false }, A);
    expect(r.scenario).toBe("kill");
    expect(r.tips[0].kind).toBe("kill");
    expect(r.tips[0].text).toMatch(/^Tue plutôt que de capturer \(\+\d+ pts\)$/);
  });

  it("la queue compte dans les deux scénarios", () => {
    const r = computeQuestChance({ monsters: [ratha], sources: [src("tail_carve", 50), src("capture", 1)], hasSubGoal: false }, A);
    expect(r.scenario).toBe("capture");
    expect(r.chance).toBeCloseTo(combine([0.5, atLeastOne(0.01, 2)]));
  });

  it("monstre non capturable : pas de scénario capture", () => {
    const r = computeQuestChance({ monsters: [fatalis], sources: [src("capture", 50, { monsterId: "m:104" })], hasSubGoal: false }, A);
    expect(r.scenario).toBe("kill");
    expect(r.otherChance).toBeNull();
    expect(r.chance).toBe(0);
  });

  it("deux monstres : le capturable est capturé, l'autre est tué", () => {
    const r = computeQuestChance({
      monsters: [ratha, fatalis],
      sources: [src("capture", 20), src("body_carve", 10, { monsterId: "m:104" })],
      hasSubGoal: false,
    }, A);
    expect(r.scenario).toBe("capture");
    expect(r.chance).toBeCloseTo(combine([0.36, 0.3439]));
  });

  it("intrus : exclu de la chance, listé à part", () => {
    const intrus = { ...ratha, unstable: true };
    const r = computeQuestChance({ monsters: [intrus], sources: [src("body_carve", 38)], hasSubGoal: false }, A);
    expect(r.chance).toBe(0);
    expect(r.intruderSources).toHaveLength(1);
    expect(r.intruderSources[0].chance).toBeCloseTo(0.761672, 6);
    expect(r.meanQuests).toBeNull();
  });

  it("boîte secondaire : ignorée sans sous-objectif, comptée et conseillée sinon", () => {
    const sub = src("reward", 100, { monsterId: null, guaranteed: true, box: "sub" });
    expect(computeQuestChance({ monsters: [], sources: [sub], hasSubGoal: false }, A).sources).toEqual([]);
    const r = computeQuestChance({ monsters: [], sources: [sub], hasSubGoal: true }, A);
    expect(r.chance).toBe(1);
    expect(r.tips).toContainEqual({ kind: "sub", text: "Objectif secondaire : garanti", gainPts: 0 });
  });

  it("% inconnu : signalé, ignoré du calcul", () => {
    const r = computeQuestChance({ monsters: [], sources: [src("gathering", null, { monsterId: null })], hasSubGoal: false }, A);
    expect(r.unknownSources).toHaveLength(1);
    expect(r.sources).toEqual([]);
    expect(r.chance).toBe(0);
  });

  it("conseil de casse quand la casse apporte au moins 1 point", () => {
    const r = computeQuestChance({
      monsters: [{ ...ratha, capturable: false }],
      sources: [src("body_carve", 10), src("break", 50, { label: "Blesser tête" })],
      hasSubGoal: false,
    }, A);
    expect(r.chance).toBeCloseTo(0.6355, 4);
    expect(r.tips).toContainEqual({ kind: "break", text: "Blesser tête (+36 pts)", gainPts: 36 });
  });

  it("conseil repas quand aucun repas n'est choisi et qu'il y a des découpes", () => {
    const r = computeQuestChance({ monsters: [{ ...ratha, capturable: false }], sources: [src("body_carve", 10)], hasSubGoal: false }, A);
    const meal = r.tips.find((t) => t.kind === "meal");
    expect(meal).toBeDefined();
    expect(meal!.text).toMatch(/^Félyne dépeceur\+ : \+\d+ pts$/);
    const withMeal = computeQuestChance({ monsters: [{ ...ratha, capturable: false }], sources: [src("body_carve", 10)], hasSubGoal: false }, { ...A, meal: "carver" });
    expect(withMeal.tips.some((t) => t.kind === "meal")).toBe(false);
  });

  it("plusieurs sources : combinées et espérances additionnées", () => {
    const r = computeQuestChance({
      monsters: [{ ...ratha, capturable: false }],
      sources: [src("body_carve", 10), src("reward", 20, { monsterId: null, box: "A", quantity: 2 })],
      hasSubGoal: false,
    }, A);
    expect(r.chance).toBeCloseTo(combine([0.271, atLeastOne(0.2, 3)]));
    expect(r.expected).toBeCloseTo(0.3 + 1.2);
  });
});
```

- [ ] **Step 2 : vérifier l'échec**

Run: `npm test -- dropChance` → FAIL (module introuvable).

- [ ] **Step 3 : implémentation**

```ts
// app/src/domain/dropChance.ts
import type { Assumptions } from "./assumptions";

export type SourceKind =
  | "body_carve" | "tail_carve" | "other_carve" | "break" | "capture" | "shiny" | "other" | "reward" | "gathering";
export type Box = "A" | "B" | "sub";

export interface ChanceSource {
  kind: SourceKind;
  /** Libellé affiché : « Dépecer », « Blesser tête », « Boîte A », « Zone 3 · Minage »… */
  label: string;
  /** Monstre d'origine ; null pour une récompense de quête ou une récolte. */
  monsterId: string | null;
  /** % par tirage (0–100), doublons déjà additionnés ; null = inconnu. */
  pct: number | null;
  /** Exemplaires obtenus quand le tirage réussit (moyenne si plusieurs quantités). */
  quantity: number;
  /** Récompense garantie (100 %). */
  guaranteed: boolean;
  box: Box | null;
}

export interface ChanceMonster {
  id: string;
  name: string;
  capturable: boolean;
  /** Découpes du corps propres au monstre ; null = hypothèse par défaut. */
  bodyCarves: number | null;
  /** Intrus non garanti. */
  unstable: boolean;
}

export interface QuestChanceInput {
  monsters: ChanceMonster[];
  sources: ChanceSource[];
  hasSubGoal: boolean;
}

export type Scenario = "kill" | "capture";
export interface SourceResult { source: ChanceSource; draws: number; chance: number; expected: number }
export type TipKind = "capture" | "kill" | "break" | "sub" | "meal";
export interface Tip { kind: TipKind; text: string; gainPts: number }

export interface QuestChance {
  scenario: Scenario;
  chance: number;
  otherChance: number | null;
  expected: number;
  meanQuests: number | null;
  questsFor90: number | null;
  sources: SourceResult[];
  intruderSources: SourceResult[];
  unknownSources: ChanceSource[];
  tips: Tip[];
}

const MEAL_KINDS: SourceKind[] = ["body_carve", "tail_carve"];

export function atLeastOne(p: number, n: number): number {
  return n <= 0 ? 0 : 1 - Math.pow(1 - p, n);
}

export function combine(chances: number[]): number {
  return 1 - chances.reduce((acc, c) => acc * (1 - c), 1);
}

export function drawsFor(source: ChanceSource, monster: ChanceMonster | undefined, a: Assumptions): number {
  switch (source.kind) {
    case "body_carve":
      return monster?.bodyCarves ?? a.bodyCarves;
    case "tail_carve":
      return a.tailCarves;
    case "other_carve":
      return a.otherCarves;
    case "break":
      return a.breaks;
    case "capture":
      return a.captures;
    case "shiny":
      return a.shiny;
    case "other":
      return a.other;
    case "reward":
      return a.boxLines;
    case "gathering":
      return a.gathering;
  }
}

/** Nombre de quêtes pour atteindre `target` de chances d'avoir au moins un exemplaire. */
export function questsFor(chance: number, target: number): number | null {
  if (chance <= 0) return null;
  if (chance >= 1) return 1;
  return Math.max(1, Math.ceil(Math.log(1 - target) / Math.log(1 - chance) - 1e-9));
}

function mealRate(a: Assumptions): number {
  if (a.meal === "carver") return a.carverRate / 100;
  if (a.meal === "carver_plus") return a.carverPlusRate / 100;
  return 0;
}

function evalSource(source: ChanceSource, monster: ChanceMonster | undefined, a: Assumptions): SourceResult {
  if (source.guaranteed) return { source, draws: 1, chance: 1, expected: source.quantity };
  const draws = drawsFor(source, monster, a);
  const p = (source.pct ?? 0) / 100;
  const q = MEAL_KINDS.includes(source.kind) ? mealRate(a) : 0;
  const chance = (1 - q) * atLeastOne(p, draws) + q * atLeastOne(p, draws + 1);
  return { source, draws, chance, expected: (draws + q) * p * source.quantity };
}

function inScenario(source: ChanceSource, monster: ChanceMonster | undefined, scenario: Scenario): boolean {
  if (!monster) return true; // récompense ou récolte : présente dans les deux scénarios
  if (scenario === "kill" || !monster.capturable) return source.kind !== "capture";
  return source.kind !== "body_carve" && source.kind !== "other_carve";
}

interface Evaluated { chance: number; expected: number; results: SourceResult[] }

function evaluate(sources: ChanceSource[], monsters: Map<string, ChanceMonster>, a: Assumptions, scenario: Scenario): Evaluated {
  const results = sources
    .filter((s) => inScenario(s, s.monsterId ? monsters.get(s.monsterId) : undefined, scenario))
    .map((s) => evalSource(s, s.monsterId ? monsters.get(s.monsterId) : undefined, a));
  return {
    chance: combine(results.map((r) => r.chance)),
    expected: results.reduce((acc, r) => acc + r.expected, 0),
    results,
  };
}

const pts = (x: number): number => Math.round(x * 100);

export function computeQuestChance(input: QuestChanceInput, a: Assumptions): QuestChance {
  const monsters = new Map(input.monsters.map((m) => [m.id, m]));
  const main: ChanceSource[] = [];
  const intruders: ChanceSource[] = [];
  const unknownSources: ChanceSource[] = [];
  for (const s of input.sources) {
    if (s.box === "sub" && !input.hasSubGoal) continue;
    if (!s.guaranteed && s.pct === null) {
      unknownSources.push(s);
      continue;
    }
    const m = s.monsterId ? monsters.get(s.monsterId) : undefined;
    (m?.unstable ? intruders : main).push(s);
  }

  const kill = evaluate(main, monsters, a, "kill");
  const canCapture = input.monsters.some((m) => !m.unstable && m.capturable);
  const capture = canCapture ? evaluate(main, monsters, a, "capture") : null;
  const scenario: Scenario = capture && capture.chance > kill.chance ? "capture" : "kill";
  const best = scenario === "capture" && capture ? capture : kill;
  const other = capture ? (scenario === "capture" ? kill : capture) : null;

  const tips: Tip[] = [];
  if (other) {
    const gain = pts(best.chance - other.chance);
    if (gain >= 1) {
      tips.push(
        scenario === "capture"
          ? { kind: "capture", text: `Capture plutôt que de tuer (+${gain} pts)`, gainPts: gain }
          : { kind: "kill", text: `Tue plutôt que de capturer (+${gain} pts)`, gainPts: gain },
      );
    }
  }
  for (const r of best.results) {
    if (r.source.kind !== "break") continue;
    const without = combine(best.results.filter((x) => x !== r).map((x) => x.chance));
    const gain = pts(best.chance - without);
    if (gain >= 1) tips.push({ kind: "break", text: `${r.source.label} (+${gain} pts)`, gainPts: gain });
  }
  if (best.results.some((r) => r.source.box === "sub" && r.source.guaranteed)) {
    tips.push({ kind: "sub", text: "Objectif secondaire : garanti", gainPts: 0 });
  }
  if (a.meal === "none" && best.results.some((r) => MEAL_KINDS.includes(r.source.kind))) {
    const withMeal = evaluate(main, monsters, { ...a, meal: "carver_plus" }, scenario);
    const gain = pts(withMeal.chance - best.chance);
    if (gain >= 1) tips.push({ kind: "meal", text: `Félyne dépeceur+ : +${gain} pts`, gainPts: gain });
  }

  return {
    scenario,
    chance: best.chance,
    otherChance: other ? other.chance : null,
    expected: best.expected,
    meanQuests: best.chance > 0 ? 1 / best.chance : null,
    questsFor90: questsFor(best.chance, 0.9),
    sources: best.results,
    intruderSources: evaluate(intruders, monsters, a, "kill").results,
    unknownSources,
    tips,
  };
}
```

- [ ] **Step 4 : vérifier**

Run: `npm test -- dropChance` → PASS ; `npm run typecheck` → OK.

- [ ] **Step 5 : commit**

```bash
git add app/src/domain/dropChance.ts app/tests/unit/dropChance.test.ts
git commit -m "feat(app): moteur de calcul des chances d'obtention par quête

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 5 : Termes du jeu et requête de la fiche monstre

**Files:**
- Create: `app/src/domain/gameTerms.ts`, `app/src/data/queries/monster.ts`
- Test: `app/tests/unit/gameTerms.test.ts`, `app/tests/unit/monsterQuery.test.ts`

**Interfaces:**
- Consumes: `SourceKind` (Task 4) ; base de test (Task 2).
- Produces:

```ts
// gameTerms.ts
export type Rank = "LR" | "HR" | "G";
export type Hub = "guild" | "caravan" | "event";
export const RANK_ORDER: Rank[];               // ["LR", "HR", "G"]
export const RANK_LABELS: Record<Rank, string>; // Inf., Sup., G
export const HUB_ORDER: Hub[];                  // ["guild", "caravan", "event"]
export const HUB_LABELS: Record<Hub, string>;   // Guilde, Caravane, Événement
export function sourceKindOf(condition: string, conditionKind: string): SourceKind;
export function conditionOrder(kind: SourceKind): number;
export function partName(conditionFr: string): string; // « Blesser tête » → « Tête »

// queries/monster.ts
export type WeaknessKey = "fire" | "water" | "thunder" | "ice" | "dragon" | "poison" | "paralysis" | "sleep" | "pitfall_trap" | "shock_trap" | "flash_bomb" | "sonic_bomb" | "dung_bomb" | "meat";
export type HitzoneKey = "cut" | "impact" | "shot" | "fire" | "water" | "thunder" | "ice" | "dragon" | "ko";
export type DamageType = "cut" | "impact" | "shot";
export interface WeaknessRow { state: string; stateFr: string; values: Record<WeaknessKey, number | null> }
export interface HitzoneRow { part: string; state: string; stateFr: string; values: Record<HitzoneKey, number | null> }
export interface DropLine { itemId: string; itemName: string; pct: number | null; quantity: number }
export interface DropGroup { condition: string; conditionFr: string; kind: SourceKind; lines: DropLine[] }
export interface RankDrops { rank: Rank; groups: DropGroup[] }
export interface StatusRow { status: string; statusFr: string; initial: number | null; increase: number | null; max: number | null; duration: number | null; damage: number | null }
export interface MonsterPageData { id: string; nameFr: string; nameEn: string; bodyCarves: number | null; weaknesses: WeaknessRow[]; hitzones: HitzoneRow[]; drops: RankDrops[]; statuses: StatusRow[]; breakableParts: string[]; tailCuttable: boolean; capturable: boolean }
export async function loadMonsterPage(db: Pick<GameDb, "select">, id: string): Promise<MonsterPageData | null>;
export function bestDamageTypes(row: HitzoneRow): DamageType[];
export function columnMaxima(rows: HitzoneRow[]): Record<HitzoneKey, number | null>;
```

- [ ] **Step 1 : tests**

```ts
// app/tests/unit/gameTerms.test.ts
import { describe, expect, it } from "vitest";
import { conditionOrder, partName, sourceKindOf } from "../../src/domain/gameTerms";

describe("termes du jeu", () => {
  it("type de source d'une condition", () => {
    expect(sourceKindOf("body_carve", "carve")).toBe("body_carve");
    expect(sourceKindOf("upper_body_carve", "carve")).toBe("body_carve");
    expect(sourceKindOf("lower_body_carve", "carve")).toBe("body_carve");
    expect(sourceKindOf("tail_carve", "carve")).toBe("tail_carve");
    expect(sourceKindOf("mouth_carve", "carve")).toBe("other_carve");
    expect(sourceKindOf("body_carve_apparent_death", "carve")).toBe("other_carve");
    expect(sourceKindOf("break_head", "break")).toBe("break");
    expect(sourceKindOf("capture", "capture")).toBe("capture");
    expect(sourceKindOf("shiny_drop", "shiny")).toBe("shiny");
    expect(sourceKindOf("virus_reward", "other")).toBe("other");
    expect(sourceKindOf("x", "reward")).toBe("other");
  });
  it("ordre d'affichage des conditions", () => {
    const kinds = ["capture", "break", "body_carve", "other", "tail_carve", "shiny", "other_carve"] as const;
    expect([...kinds].sort((a, b) => conditionOrder(a) - conditionOrder(b)))
      .toEqual(["body_carve", "tail_carve", "other_carve", "break", "capture", "shiny", "other"]);
  });
  it("nom de partie d'une condition de casse", () => {
    expect(partName("Blesser tête")).toBe("Tête");
    expect(partName("Casser cornes")).toBe("Cornes");
    expect(partName("Dos")).toBe("Dos");
  });
});
```

```ts
// app/tests/unit/monsterQuery.test.ts
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { openGameDb, type GameDb } from "../../src/data/gameDb";
import { bestDamageTypes, columnMaxima, loadMonsterPage } from "../../src/data/queries/monster";
import { openNodeDb } from "../support/nodeExecutor";
import { nodeFileOps } from "../support/nodeFileOps";

const FIXTURE = join(import.meta.dirname, "..", "fixtures", "test.game.db");

describe("fiche monstre", () => {
  let db: GameDb;
  beforeAll(async () => {
    db = await openGameDb(FIXTURE, nodeFileOps, async (p) => openNodeDb(p, { readOnly: true }));
  });
  afterAll(async () => {
    await db.close();
  });

  it("monstre inconnu → null", async () => {
    expect(await loadMonsterPage(db, "mh4u:monster:999")).toBeNull();
  });

  it("identité, faiblesses par phase (normale d'abord)", async () => {
    const m = (await loadMonsterPage(db, "mh4u:monster:72"))!;
    expect(m.nameFr).toBe("Rathalos");
    expect(m.bodyCarves).toBeNull();
    expect(m.weaknesses.map((w) => w.state)).toEqual(["normal", "enraged"]);
    expect(m.weaknesses[0].values.dragon).toBe(3);
    expect(m.weaknesses[1].values.water).toBe(3);
    expect(m.weaknesses[1].stateFr).toBe("Enragé");
  });

  it("drops : rangs dans l'ordre, groupes ordonnés, doublons additionnés", async () => {
    const m = (await loadMonsterPage(db, "mh4u:monster:72"))!;
    expect(m.drops.map((d) => d.rank)).toEqual(["HR", "G"]);
    const g = m.drops.find((d) => d.rank === "G")!;
    expect(g.groups.map((x) => x.kind)).toEqual(["body_carve", "tail_carve", "break", "capture"]);
    const carve = g.groups[0];
    expect(carve.lines.map((l) => [l.itemId, l.pct])).toEqual([["mh4u:item:2", 62], ["mh4u:item:1", 43]]);
    expect(g.groups[2].lines[0]).toEqual({ itemId: "mh4u:item:3", itemName: "Minerai de fer (K)", pct: 60, quantity: 2 });
  });

  it("parties cassables, queue coupable, capturable", async () => {
    const m = (await loadMonsterPage(db, "mh4u:monster:72"))!;
    expect(m.breakableParts).toEqual(["Tête"]);
    expect(m.tailCuttable).toBe(true);
    expect(m.capturable).toBe(true);
    const f = (await loadMonsterPage(db, "mh4u:monster:900"))!;
    expect(f.capturable).toBe(false);
    expect(f.bodyCarves).toBe(4);
    expect(f.weaknesses).toEqual([]);
  });

  it("hitzones et statuts", async () => {
    const m = (await loadMonsterPage(db, "mh4u:monster:72"))!;
    expect(m.hitzones).toHaveLength(4);
    const head = m.hitzones.find((h) => h.part === "Tête" && h.state === "normal")!;
    expect(head.values.cut).toBe(65);
    expect(m.statuses.map((s) => s.statusFr)).toEqual(["Paralysie", "KO"]);
    expect(m.statuses[1].damage).toBeNull();
  });

  it("meilleur type de dégâts et maxima par colonne", async () => {
    const m = (await loadMonsterPage(db, "mh4u:monster:72"))!;
    const normal = m.hitzones.filter((h) => h.state === "normal");
    const head = normal.find((h) => h.part === "Tête")!;
    const wing = normal.find((h) => h.part === "Aile")!;
    expect(bestDamageTypes(head)).toEqual(["cut", "impact"]);
    expect(bestDamageTypes(wing)).toEqual(["cut"]);
    const max = columnMaxima(normal);
    expect(max.cut).toBe(65);
    expect(max.shot).toBe(55);
    expect(max.ko).toBe(100);
  });
});
```

- [ ] **Step 2 : vérifier l'échec**

Run: `npm test -- gameTerms monsterQuery` → FAIL (modules introuvables).

- [ ] **Step 3 : implémentation**

```ts
// app/src/domain/gameTerms.ts
import type { SourceKind } from "./dropChance";

export type Rank = "LR" | "HR" | "G";
export type Hub = "guild" | "caravan" | "event";

export const RANK_ORDER: Rank[] = ["LR", "HR", "G"];
export const RANK_LABELS: Record<Rank, string> = { LR: "Inf.", HR: "Sup.", G: "G" };
export const HUB_ORDER: Hub[] = ["guild", "caravan", "event"];
export const HUB_LABELS: Record<Hub, string> = { guild: "Guilde", caravan: "Caravane", event: "Événement" };

const BODY_CARVES = new Set(["body_carve", "upper_body_carve", "lower_body_carve"]);

export function sourceKindOf(condition: string, conditionKind: string): SourceKind {
  switch (conditionKind) {
    case "carve":
      if (BODY_CARVES.has(condition)) return "body_carve";
      return condition === "tail_carve" ? "tail_carve" : "other_carve";
    case "break":
      return "break";
    case "capture":
      return "capture";
    case "shiny":
      return "shiny";
    default:
      return "other";
  }
}

const ORDER: SourceKind[] = ["body_carve", "tail_carve", "other_carve", "break", "capture", "shiny", "other", "reward", "gathering"];

export function conditionOrder(kind: SourceKind): number {
  return ORDER.indexOf(kind);
}

/** « Blesser tête » → « Tête ». */
export function partName(conditionFr: string): string {
  const part = conditionFr.replace(/^(Blesser|Casser)\s+/i, "");
  return part.charAt(0).toLocaleUpperCase("fr") + part.slice(1);
}
```

```ts
// app/src/data/queries/monster.ts
import type { SourceKind } from "../../domain/dropChance";
import { conditionOrder, partName, RANK_ORDER, sourceKindOf, type Rank } from "../../domain/gameTerms";
import type { GameDb } from "../gameDb";

export type WeaknessKey =
  | "fire" | "water" | "thunder" | "ice" | "dragon" | "poison" | "paralysis" | "sleep"
  | "pitfall_trap" | "shock_trap" | "flash_bomb" | "sonic_bomb" | "dung_bomb" | "meat";
export type HitzoneKey = "cut" | "impact" | "shot" | "fire" | "water" | "thunder" | "ice" | "dragon" | "ko";
export type DamageType = "cut" | "impact" | "shot";

export interface WeaknessRow { state: string; stateFr: string; values: Record<WeaknessKey, number | null> }
export interface HitzoneRow { part: string; state: string; stateFr: string; values: Record<HitzoneKey, number | null> }
export interface DropLine { itemId: string; itemName: string; pct: number | null; quantity: number }
export interface DropGroup { condition: string; conditionFr: string; kind: SourceKind; lines: DropLine[] }
export interface RankDrops { rank: Rank; groups: DropGroup[] }
export interface StatusRow {
  status: string; statusFr: string;
  initial: number | null; increase: number | null; max: number | null; duration: number | null; damage: number | null;
}
export interface MonsterPageData {
  id: string; nameFr: string; nameEn: string; bodyCarves: number | null;
  weaknesses: WeaknessRow[]; hitzones: HitzoneRow[]; drops: RankDrops[]; statuses: StatusRow[];
  breakableParts: string[]; tailCuttable: boolean; capturable: boolean;
}

export const WEAKNESS_KEYS: WeaknessKey[] = [
  "fire", "water", "thunder", "ice", "dragon", "poison", "paralysis", "sleep",
  "pitfall_trap", "shock_trap", "flash_bomb", "sonic_bomb", "dung_bomb", "meat",
];
export const HITZONE_KEYS: HitzoneKey[] = ["cut", "impact", "shot", "fire", "water", "thunder", "ice", "dragon", "ko"];
const DAMAGE_TYPES: DamageType[] = ["cut", "impact", "shot"];

type Db = Pick<GameDb, "select">;
type Raw = Record<string, unknown>;

const num = (v: unknown): number | null => (v === null || v === undefined ? null : Number(v));
const str = (v: unknown, fallback = ""): string => (v === null || v === undefined || v === "" ? fallback : String(v));

function pick<K extends string>(row: Raw, keys: K[]): Record<K, number | null> {
  return Object.fromEntries(keys.map((k) => [k, num(row[k])])) as Record<K, number | null>;
}

export async function loadMonsterPage(db: Db, id: string): Promise<MonsterPageData | null> {
  const rows = await db.select<Raw>("SELECT id, name_fr, name_en, body_carves FROM monsters WHERE id = ?1", [id]);
  const m = rows[0];
  if (!m) return null;

  const weaknesses = (await db.select<Raw>(
    `SELECT * FROM monster_weakness WHERE monster_id = ?1 ORDER BY CASE state WHEN 'normal' THEN 0 ELSE 1 END, rowid`,
    [id],
  )).map((r) => ({ state: str(r.state), stateFr: str(r.state_fr, str(r.state)), values: pick(r, WEAKNESS_KEYS) }));

  const hitzones = (await db.select<Raw>(
    `SELECT * FROM monster_hitzones WHERE monster_id = ?1 ORDER BY CASE state WHEN 'normal' THEN 0 ELSE 1 END, rowid`,
    [id],
  )).map((r) => ({
    part: str(r.part_fr, str(r.part_en)), state: str(r.state), stateFr: str(r.state_fr, str(r.state)),
    values: pick(r, HITZONE_KEYS),
  }));

  const dropRows = await db.select<Raw>(
    `SELECT d.rank, d.condition, d.condition_fr, d.condition_kind, d.item_id, i.name_fr AS item_name,
            CASE WHEN COUNT(d.percentage) < COUNT(*) THEN NULL ELSE SUM(d.percentage) END AS pct, d.quantity
     FROM monster_drops d JOIN items i ON i.id = d.item_id
     WHERE d.monster_id = ?1
     GROUP BY d.rank, d.condition, d.item_id, d.quantity`,
    [id],
  );
  const drops: RankDrops[] = [];
  for (const rank of RANK_ORDER) {
    const inRank = dropRows.filter((r) => r.rank === rank);
    if (inRank.length === 0) continue;
    const groups = new Map<string, DropGroup>();
    for (const r of inRank) {
      const condition = str(r.condition);
      let g = groups.get(condition);
      if (!g) {
        g = { condition, conditionFr: str(r.condition_fr, condition), kind: sourceKindOf(condition, str(r.condition_kind)), lines: [] };
        groups.set(condition, g);
      }
      g.lines.push({ itemId: str(r.item_id), itemName: str(r.item_name), pct: num(r.pct), quantity: Number(r.quantity) });
    }
    const sorted = [...groups.values()].sort(
      (a, b) => conditionOrder(a.kind) - conditionOrder(b.kind) || a.conditionFr.localeCompare(b.conditionFr, "fr"),
    );
    for (const g of sorted) g.lines.sort((a, b) => (b.pct ?? -1) - (a.pct ?? -1) || a.itemName.localeCompare(b.itemName, "fr"));
    drops.push({ rank, groups: sorted });
  }

  const statuses = (await db.select<Raw>(
    "SELECT status, status_fr, initial, increase, max, duration, damage FROM monster_status WHERE monster_id = ?1 ORDER BY rowid",
    [id],
  )).map((r) => ({
    status: str(r.status), statusFr: str(r.status_fr, str(r.status)),
    initial: num(r.initial), increase: num(r.increase), max: num(r.max), duration: num(r.duration), damage: num(r.damage),
  }));

  const breakableParts = [...new Set(dropRows
    .filter((r) => r.condition_kind === "break")
    .map((r) => partName(str(r.condition_fr, str(r.condition)))))]
    .sort((a, b) => a.localeCompare(b, "fr"));

  return {
    id: str(m.id), nameFr: str(m.name_fr), nameEn: str(m.name_en), bodyCarves: num(m.body_carves),
    weaknesses, hitzones, drops, statuses, breakableParts,
    tailCuttable: dropRows.some((r) => r.condition === "tail_carve"),
    capturable: dropRows.some((r) => r.condition_kind === "capture"),
  };
}

export function bestDamageTypes(row: HitzoneRow): DamageType[] {
  const known = DAMAGE_TYPES.filter((t) => row.values[t] !== null);
  if (known.length === 0) return [];
  const best = Math.max(...known.map((t) => row.values[t] as number));
  return known.filter((t) => row.values[t] === best);
}

export function columnMaxima(rows: HitzoneRow[]): Record<HitzoneKey, number | null> {
  const out = {} as Record<HitzoneKey, number | null>;
  for (const k of HITZONE_KEYS) {
    const values = rows.map((r) => r.values[k]).filter((v): v is number => v !== null);
    out[k] = values.length ? Math.max(...values) : null;
  }
  return out;
}
```

- [ ] **Step 4 : vérifier**

Run: `npm test -- gameTerms monsterQuery` → PASS ; `npm run typecheck` → OK.

- [ ] **Step 5 : commit**

```bash
git add app/src/domain/gameTerms.ts app/src/data/queries/monster.ts app/tests/unit/gameTerms.test.ts app/tests/unit/monsterQuery.test.ts
git commit -m "feat(app): requête typée de la fiche monstre

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 6 : Requête des sources d'un objet

**Files:**
- Create: `app/src/data/queries/materialSources.ts`
- Test: `app/tests/unit/materialSources.test.ts`

**Interfaces:**
- Consumes: `ChanceMonster`, `ChanceSource`, `Box` (Task 4) ; `Rank`, `Hub`, `sourceKindOf` (Task 5).
- Produces:

```ts
export interface MaterialMonster extends ChanceMonster { large: boolean; dropRank: Rank | null }
export interface MaterialQuest { id: string; name: string; hub: Hub; rank: Rank; stars: number; location: string | null; notInFr: boolean; hasSubGoal: boolean; monsters: MaterialMonster[]; sources: ChanceSource[] }
export interface ItemHeader { id: string; nameFr: string; nameEn: string; rarity: number | null; buy: number | null; sell: number | null; description: string | null; jpOnly: boolean }
export interface MaterialSources { item: ItemHeader; quests: MaterialQuest[] }
export async function loadMaterialSources(db: Pick<GameDb, "select">, itemId: string): Promise<MaterialSources | null>
```

Règles : un petit monstre a `bodyCarves = 1` (sauf valeur en base) et `large = false` ; `capturable` = drop de capture au `drop_rank` ; libellés : drop → `condition_fr` ; récompense → « Boîte A », « Boîte B », « Boîte secondaire » ; récolte → « <zone> · <type de point> ». Doublons additionnés : drops par (quête, monstre, condition), récompenses par (quête, boîte, garanti ou non), récolte par (quête, zone, type). Quantité d'une ligne additionnée : moyenne pondérée par le % (garanti : somme des quantités). La requête ne filtre rien (pas de `not_in_fr`, pas de boîte `sub`) : c'est le rôle des filtres et du moteur.

- [ ] **Step 1 : test**

```ts
// app/tests/unit/materialSources.test.ts
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { openGameDb, type GameDb } from "../../src/data/gameDb";
import { loadMaterialSources } from "../../src/data/queries/materialSources";
import { openNodeDb } from "../support/nodeExecutor";
import { nodeFileOps } from "../support/nodeFileOps";

const FIXTURE = join(import.meta.dirname, "..", "fixtures", "test.game.db");

describe("sources d'un objet", () => {
  let db: GameDb;
  beforeAll(async () => {
    db = await openGameDb(FIXTURE, nodeFileOps, async (p) => openNodeDb(p, { readOnly: true }));
  });
  afterAll(async () => {
    await db.close();
  });

  it("objet inconnu → null", async () => {
    expect(await loadMaterialSources(db, "mh4u:item:999")).toBeNull();
  });

  it("en-tête de l'objet", async () => {
    const s = (await loadMaterialSources(db, "mh4u:item:1"))!;
    expect(s.item).toMatchObject({ id: "mh4u:item:1", nameFr: "Éclat Rathalos", rarity: 7, sell: 1000, jpOnly: false });
    expect(s.item.description).toBe("A shard.");
  });

  it("quêtes trouvées par drop, récompense ou récolte", async () => {
    const s = (await loadMaterialSources(db, "mh4u:item:1"))!;
    expect(s.quests.map((q) => q.id).sort()).toEqual(["mh4u:quest:1", "mh4u:quest:2", "mh4u:quest:3", "mh4u:quest:5"]);
  });

  it("quête 2 : drops au drop_rank, doublons additionnés, récompenses par boîte", async () => {
    const q = (await loadMaterialSources(db, "mh4u:item:1"))!.quests.find((x) => x.id === "mh4u:quest:2")!;
    expect(q).toMatchObject({ name: "Seigneur du ciel", hub: "guild", rank: "G", stars: 8, hasSubGoal: true, notInFr: false, location: "Forêt primitive" });
    expect(q.monsters).toEqual([{ id: "mh4u:monster:72", name: "Rathalos", capturable: true, bodyCarves: null, unstable: false, large: true, dropRank: "G" }]);
    const byKind = Object.fromEntries(q.sources.filter((s) => s.monsterId).map((s) => [s.kind, s.pct]));
    expect(byKind).toEqual({ body_carve: 43, tail_carve: 52, capture: 10 });
    const rewards = q.sources.filter((s) => s.kind === "reward").map((s) => [s.label, s.box, s.guaranteed, s.quantity]);
    expect(rewards.sort()).toEqual([["Boîte A", "A", true, 1], ["Boîte secondaire", "sub", true, 1]]);
  });

  it("quête 5 : drop_rank ≠ rang, intrus, monstre non capturable, récolte au rang de la quête", async () => {
    const q = (await loadMaterialSources(db, "mh4u:item:1"))!.quests.find((x) => x.id === "mh4u:quest:5")!;
    expect(q.rank).toBe("HR");
    const fatalis = q.monsters.find((m) => m.id === "mh4u:monster:900")!;
    expect(fatalis).toMatchObject({ dropRank: "G", capturable: false, bodyCarves: 4, unstable: false });
    expect(q.monsters.find((m) => m.id === "mh4u:monster:72")!.unstable).toBe(true);
    const carve = q.sources.find((s) => s.monsterId === "mh4u:monster:900")!;
    expect(carve).toMatchObject({ kind: "body_carve", pct: 4, label: "Dépecer" });
    const gathering = q.sources.find((s) => s.kind === "gathering")!;
    expect(gathering).toMatchObject({ label: "Zone 3 · Minage", pct: 10, monsterId: null, box: null });
  });

  it("quête 1 : boîte secondaire présente (le moteur l'ignore), aucun drop de l'objet", async () => {
    const q = (await loadMaterialSources(db, "mh4u:item:1"))!.quests.find((x) => x.id === "mh4u:quest:1")!;
    expect(q.hasSubGoal).toBe(false);
    expect(q.sources.map((s) => s.box)).toEqual(["sub"]);
  });

  it("petit monstre : 1 découpe, pas gros", async () => {
    const q = (await loadMaterialSources(db, "mh4u:item:3"))!.quests.find((x) => x.id === "mh4u:quest:1")!;
    expect(q.monsters).toEqual([{ id: "mh4u:monster:1", name: "Konchu", capturable: false, bodyCarves: 1, unstable: false, large: false, dropRank: "LR" }]);
    expect(q.sources.map((s) => [s.kind, s.pct]).sort()).toEqual([["body_carve", 30], ["gathering", 36]]);
  });

  it("récolte à % inconnu", async () => {
    const q = (await loadMaterialSources(db, "mh4u:item:5"))!.quests.find((x) => x.id === "mh4u:quest:5")!;
    expect(q.sources).toEqual([{ kind: "gathering", label: "Camp · Cueillette", monsterId: null, pct: null, quantity: 2, guaranteed: false, box: null }]);
  });

  it("casse avec quantité 2 et récompense aléatoire à quantité 2", async () => {
    const q = (await loadMaterialSources(db, "mh4u:item:3"))!.quests.find((x) => x.id === "mh4u:quest:2")!;
    const brk = q.sources.find((s) => s.kind === "break")!;
    expect(brk).toMatchObject({ pct: 60, quantity: 2, label: "Blesser tête" });
    const sub = q.sources.find((s) => s.box === "sub")!;
    expect(sub).toMatchObject({ pct: 80, quantity: 2, guaranteed: false });
  });
});
```

- [ ] **Step 2 : vérifier l'échec**

Run: `npm test -- materialSources` → FAIL.

- [ ] **Step 3 : implémentation**

```ts
// app/src/data/queries/materialSources.ts
import type { Box, ChanceMonster, ChanceSource } from "../../domain/dropChance";
import { sourceKindOf, type Hub, type Rank } from "../../domain/gameTerms";
import type { GameDb } from "../gameDb";

export interface MaterialMonster extends ChanceMonster { large: boolean; dropRank: Rank | null }
export interface MaterialQuest {
  id: string; name: string; hub: Hub; rank: Rank; stars: number; location: string | null;
  notInFr: boolean; hasSubGoal: boolean; monsters: MaterialMonster[]; sources: ChanceSource[];
}
export interface ItemHeader {
  id: string; nameFr: string; nameEn: string; rarity: number | null; buy: number | null; sell: number | null;
  description: string | null; jpOnly: boolean;
}
export interface MaterialSources { item: ItemHeader; quests: MaterialQuest[] }

type Db = Pick<GameDb, "select">;
type Raw = Record<string, unknown>;

const num = (v: unknown): number | null => (v === null || v === undefined || v === "" ? null : Number(v));
const str = (v: unknown, fallback = ""): string => (v === null || v === undefined || v === "" ? fallback : String(v));

// Quêtes qui peuvent donner l'objet ?1 : drop d'un monstre de la quête à son drop_rank,
// récompense, ou point de récolte du lieu de la quête à son rang.
const QS = `WITH qs AS (
  SELECT q.id FROM quests q WHERE
    EXISTS (SELECT 1 FROM quest_monsters qm JOIN monster_drops d
              ON d.monster_id = qm.monster_id AND d.rank = qm.drop_rank
            WHERE qm.quest_id = q.id AND d.item_id = ?1)
    OR EXISTS (SELECT 1 FROM quest_rewards r WHERE r.quest_id = q.id AND r.item_id = ?1)
    OR EXISTS (SELECT 1 FROM gathering_points g
               WHERE g.location_id = q.location_id AND g.rank = q.rank AND g.item_id = ?1))`;

// % additionné (NULL si une ligne a un % inconnu) et quantité moyenne pondérée par le %.
const PCT = (t: string) => `CASE WHEN COUNT(${t}.percentage) < COUNT(*) THEN NULL ELSE SUM(${t}.percentage) END AS pct,
  CAST(SUM(COALESCE(${t}.percentage, 0) * ${t}.quantity) AS REAL) / NULLIF(SUM(COALESCE(${t}.percentage, 0)), 0) AS qty,
  MAX(${t}.quantity) AS max_qty, SUM(${t}.quantity) AS total_qty`;

function quantityOf(r: Raw): number {
  return num(r.qty) ?? num(r.max_qty) ?? 1;
}

export async function loadMaterialSources(db: Db, itemId: string): Promise<MaterialSources | null> {
  const items = await db.select<Raw>(
    `SELECT id, name_fr, name_en, rarity, buy, sell, COALESCE(description_fr, description_en) AS description, jp_only
     FROM items WHERE id = ?1`,
    [itemId],
  );
  const it = items[0];
  if (!it) return null;
  const item: ItemHeader = {
    id: str(it.id), nameFr: str(it.name_fr, str(it.name_en)), nameEn: str(it.name_en), rarity: num(it.rarity),
    buy: num(it.buy), sell: num(it.sell), description: it.description ? String(it.description) : null,
    jpOnly: Number(it.jp_only) === 1,
  };

  const questRows = await db.select<Raw>(
    `${QS} SELECT q.id, q.name_fr, q.name_en, q.hub, q.rank, q.stars, q.not_in_fr, q.sub_goal_en, l.name_fr AS location
     FROM quests q JOIN qs ON qs.id = q.id LEFT JOIN locations l ON l.id = q.location_id`,
    [itemId],
  );
  const quests = new Map<string, MaterialQuest>();
  for (const r of questRows) {
    quests.set(str(r.id), {
      id: str(r.id), name: str(r.name_fr, str(r.name_en)), hub: str(r.hub) as Hub, rank: str(r.rank) as Rank,
      stars: Number(r.stars), location: r.location ? String(r.location) : null, notInFr: Number(r.not_in_fr) === 1,
      hasSubGoal: r.sub_goal_en !== null && r.sub_goal_en !== undefined, monsters: [], sources: [],
    });
  }

  const monsterRows = await db.select<Raw>(
    `${QS} SELECT qm.quest_id, m.id, m.name_fr, m.size, m.body_carves, qm.unstable, qm.drop_rank,
       EXISTS (SELECT 1 FROM monster_drops c WHERE c.monster_id = m.id AND c.rank = qm.drop_rank
               AND c.condition_kind = 'capture') AS capturable
     FROM quest_monsters qm JOIN qs ON qs.id = qm.quest_id JOIN monsters m ON m.id = qm.monster_id
     ORDER BY qm.quest_id, qm.unstable, m.name_fr`,
    [itemId],
  );
  for (const r of monsterRows) {
    const large = r.size === "large";
    quests.get(str(r.quest_id))?.monsters.push({
      id: str(r.id), name: str(r.name_fr), capturable: Number(r.capturable) === 1,
      bodyCarves: num(r.body_carves) ?? (large ? null : 1), unstable: Number(r.unstable) === 1,
      large, dropRank: r.drop_rank ? (String(r.drop_rank) as Rank) : null,
    });
  }

  const dropRows = await db.select<Raw>(
    `${QS} SELECT qm.quest_id, d.monster_id, d.condition, d.condition_fr, d.condition_kind, ${PCT("d")}
     FROM quest_monsters qm JOIN qs ON qs.id = qm.quest_id
     JOIN monster_drops d ON d.monster_id = qm.monster_id AND d.rank = qm.drop_rank
     WHERE d.item_id = ?1
     GROUP BY qm.quest_id, d.monster_id, d.condition`,
    [itemId],
  );
  for (const r of dropRows) {
    quests.get(str(r.quest_id))?.sources.push({
      kind: sourceKindOf(str(r.condition), str(r.condition_kind)), label: str(r.condition_fr, str(r.condition)),
      monsterId: str(r.monster_id), pct: num(r.pct), quantity: quantityOf(r), guaranteed: false, box: null,
    });
  }

  const rewardRows = await db.select<Raw>(
    `${QS} SELECT r.quest_id, r.slot, (r.percentage = 100) AS guaranteed, ${PCT("r")}
     FROM quest_rewards r JOIN qs ON qs.id = r.quest_id
     WHERE r.item_id = ?1
     GROUP BY r.quest_id, r.slot, (r.percentage = 100)`,
    [itemId],
  );
  for (const r of rewardRows) {
    const box = str(r.slot) as Box;
    const guaranteed = Number(r.guaranteed) === 1;
    quests.get(str(r.quest_id))?.sources.push({
      kind: "reward", label: box === "sub" ? "Boîte secondaire" : `Boîte ${box}`, monsterId: null,
      pct: guaranteed ? 100 : num(r.pct), quantity: guaranteed ? Number(r.total_qty) : quantityOf(r), guaranteed, box,
    });
  }

  const gatherRows = await db.select<Raw>(
    `${QS} SELECT q.id AS quest_id, g.area_fr, g.area_en, g.kind, g.kind_fr, ${PCT("g")}
     FROM quests q JOIN qs ON qs.id = q.id
     JOIN gathering_points g ON g.location_id = q.location_id AND g.rank = q.rank
     WHERE g.item_id = ?1
     GROUP BY q.id, g.area_en, g.kind`,
    [itemId],
  );
  for (const r of gatherRows) {
    quests.get(str(r.quest_id))?.sources.push({
      kind: "gathering", label: `${str(r.area_fr, str(r.area_en))} · ${str(r.kind_fr, str(r.kind))}`, monsterId: null,
      pct: num(r.pct), quantity: quantityOf(r), guaranteed: false, box: null,
    });
  }

  return { item, quests: [...quests.values()] };
}
```

- [ ] **Step 4 : vérifier**

Run: `npm test -- materialSources` → PASS ; `npm run typecheck` → OK.

- [ ] **Step 5 : commit**

```bash
git add app/src/data/queries/materialSources.ts app/tests/unit/materialSources.test.ts
git commit -m "feat(app): requête des sources d'un objet par quête

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 7 : Filtres, classement et formats

**Files:**
- Create: `app/src/domain/materialFilters.ts`, `app/src/domain/materialRanking.ts`, `app/src/domain/format.ts`
- Test: `app/tests/unit/materialFilters.test.ts`, `app/tests/unit/materialRanking.test.ts`, `app/tests/unit/format.test.ts`

**Interfaces:**
- Consumes: `MaterialQuest` (Task 6), `computeQuestChance`, `QuestChance`, `SourceKind` (Task 4), `Assumptions` (Task 3), `Hub`, `Rank`, `HUB_ORDER`, `RANK_ORDER` (Task 5).
- Produces:

```ts
// materialFilters.ts
export type SourceGroup = "monsters" | "rewards" | "gathering";
export interface MaterialFilters { hubs: Hub[]; ranks: Rank[]; starsMin: number; starsMax: number; sources: SourceGroup[]; singleMonster: boolean; showNotInFr: boolean }
export const SOURCE_GROUPS: SourceGroup[]; export const SOURCE_LABELS: Record<SourceGroup, string>;
export const DEFAULT_FILTERS: MaterialFilters;
export function sourceGroupOf(kind: SourceKind): SourceGroup;
export function parseFilters(raw: string | null): { value: MaterialFilters; error: boolean };
export function applyFilters(quests: MaterialQuest[], f: MaterialFilters): MaterialQuest[];
// materialRanking.ts
export interface RankedQuest { quest: MaterialQuest; result: QuestChance }
export function rankQuests(quests: MaterialQuest[], f: MaterialFilters, a: Assumptions): RankedQuest[];
// format.ts
export function formatChance(chance: number): string; // 0–1 → « 31 % »
export function formatPct(pct: number): string;       // 0–100 → « 43 % »
export function formatCount(x: number): string;       // « 3,2 »
```

- [ ] **Step 1 : tests**

```ts
// app/tests/unit/format.test.ts
import { describe, expect, it } from "vitest";
import { formatChance, formatCount, formatPct } from "../../src/domain/format";

describe("formats", () => {
  it("chance", () => {
    expect(formatChance(0.31)).toBe("31 %");
    expect(formatChance(0.042)).toBe("4,2 %");
    expect(formatChance(1)).toBe("100 %");
    expect(formatChance(0.996)).toBe("> 99 %");
    expect(formatChance(0.0004)).toBe("< 0,1 %");
    expect(formatChance(0)).toBe("0 %");
  });
  it("pourcentage par tirage et nombres", () => {
    expect(formatPct(43)).toBe("43 %");
    expect(formatPct(2.5)).toBe("2,5 %");
    expect(formatCount(3.2258)).toBe("3,2");
    expect(formatCount(0.4)).toBe("0,4");
    expect(formatCount(7)).toBe("7");
  });
});
```

```ts
// app/tests/unit/materialFilters.test.ts
import { describe, expect, it } from "vitest";
import type { MaterialQuest } from "../../src/data/queries/materialSources";
import { applyFilters, DEFAULT_FILTERS, parseFilters, sourceGroupOf } from "../../src/domain/materialFilters";

function quest(extra: Partial<MaterialQuest>): MaterialQuest {
  return {
    id: "q", name: "Q", hub: "guild", rank: "G", stars: 8, location: null, notInFr: false, hasSubGoal: false,
    monsters: [{ id: "m", name: "M", capturable: true, bodyCarves: null, unstable: false, large: true, dropRank: "G" }],
    sources: [{ kind: "body_carve", label: "Dépecer", monsterId: "m", pct: 10, quantity: 1, guaranteed: false, box: null }],
    ...extra,
  };
}

describe("filtres", () => {
  it("défauts de la spec", () => {
    expect(DEFAULT_FILTERS).toEqual({
      hubs: ["guild", "caravan", "event"], ranks: ["LR", "HR", "G"], starsMin: 1, starsMax: 10,
      sources: ["monsters", "rewards", "gathering"], singleMonster: false, showNotInFr: false,
    });
  });
  it("groupe de source", () => {
    expect(sourceGroupOf("capture")).toBe("monsters");
    expect(sourceGroupOf("reward")).toBe("rewards");
    expect(sourceGroupOf("gathering")).toBe("gathering");
  });
  it("lieu, rang, étoiles, contenu non FR", () => {
    expect(applyFilters([quest({})], DEFAULT_FILTERS)).toHaveLength(1);
    expect(applyFilters([quest({ hub: "event" })], { ...DEFAULT_FILTERS, hubs: ["guild"] })).toHaveLength(0);
    expect(applyFilters([quest({ rank: "HR" })], { ...DEFAULT_FILTERS, ranks: ["G"] })).toHaveLength(0);
    expect(applyFilters([quest({ stars: 10 })], { ...DEFAULT_FILTERS, starsMax: 9 })).toHaveLength(0);
    expect(applyFilters([quest({ notInFr: true })], DEFAULT_FILTERS)).toHaveLength(0);
    expect(applyFilters([quest({ notInFr: true })], { ...DEFAULT_FILTERS, showNotInFr: true })).toHaveLength(1);
  });
  it("1 seul monstre : ne compte que les gros monstres non instables", () => {
    const m = quest({}).monsters[0];
    const two = quest({ monsters: [m, { ...m, id: "m2" }] });
    const withIntrus = quest({ monsters: [m, { ...m, id: "m2", unstable: true }] });
    const withSmall = quest({ monsters: [m, { ...m, id: "m3", large: false }] });
    const f = { ...DEFAULT_FILTERS, singleMonster: true };
    expect(applyFilters([two, withIntrus, withSmall], f).map((q) => q.monsters.length)).toEqual([2, 2]);
  });
  it("sources décochées retirées ; quête vide retirée", () => {
    const q = quest({ sources: [...quest({}).sources, { kind: "reward", label: "Boîte A", monsterId: null, pct: 5, quantity: 1, guaranteed: false, box: "A" }] });
    const onlyRewards = applyFilters([q], { ...DEFAULT_FILTERS, sources: ["rewards"] });
    expect(onlyRewards[0].sources.map((s) => s.kind)).toEqual(["reward"]);
    expect(applyFilters([quest({})], { ...DEFAULT_FILTERS, sources: ["gathering"] })).toEqual([]);
  });
  it("lecture du JSON enregistré", () => {
    expect(parseFilters(null)).toEqual({ value: DEFAULT_FILTERS, error: false });
    expect(parseFilters(JSON.stringify({ ...DEFAULT_FILTERS, hubs: ["guild"] })).value.hubs).toEqual(["guild"]);
    expect(parseFilters("pas du json")).toEqual({ value: DEFAULT_FILTERS, error: true });
    const bad = parseFilters(JSON.stringify({ hubs: ["lune"], starsMin: 5, starsMax: 2, inconnue: 1 }));
    expect(bad.error).toBe(true);
    expect(bad.value.hubs).toEqual(DEFAULT_FILTERS.hubs);
    expect([bad.value.starsMin, bad.value.starsMax]).toEqual([1, 10]);
  });
});
```

```ts
// app/tests/unit/materialRanking.test.ts
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { openGameDb, type GameDb } from "../../src/data/gameDb";
import { loadMaterialSources } from "../../src/data/queries/materialSources";
import { DEFAULT_ASSUMPTIONS } from "../../src/domain/assumptions";
import { DEFAULT_FILTERS } from "../../src/domain/materialFilters";
import { rankQuests } from "../../src/domain/materialRanking";
import { openNodeDb } from "../support/nodeExecutor";
import { nodeFileOps } from "../support/nodeFileOps";

const FIXTURE = join(import.meta.dirname, "..", "fixtures", "test.game.db");

describe("classement des quêtes", () => {
  let db: GameDb;
  beforeAll(async () => {
    db = await openGameDb(FIXTURE, nodeFileOps, async (p) => openNodeDb(p, { readOnly: true }));
  });
  afterAll(async () => {
    await db.close();
  });

  it("Éclat Rathalos : quêtes classées, quête 1 (seule une boîte secondaire sans objet secondaire) retirée", async () => {
    const s = (await loadMaterialSources(db, "mh4u:item:1"))!;
    const ranked = rankQuests(s.quests, DEFAULT_FILTERS, DEFAULT_ASSUMPTIONS);
    expect(ranked.map((r) => r.quest.id)).toEqual(["mh4u:quest:2", "mh4u:quest:5"]);
    expect(ranked[0].result.chance).toBe(1); // boîte A garantie
    expect(ranked[1].result.intruderSources).toHaveLength(2);
  });

  it("le contenu non FR apparaît si demandé", async () => {
    const s = (await loadMaterialSources(db, "mh4u:item:1"))!;
    const ranked = rankQuests(s.quests, { ...DEFAULT_FILTERS, showNotInFr: true }, DEFAULT_ASSUMPTIONS);
    expect(ranked.map((r) => r.quest.id)).toContain("mh4u:quest:3");
  });

  it("tri : chance décroissante puis étoiles croissantes", async () => {
    const s = (await loadMaterialSources(db, "mh4u:item:3"))!;
    const ranked = rankQuests(s.quests, DEFAULT_FILTERS, DEFAULT_ASSUMPTIONS);
    const chances = ranked.map((r) => r.result.chance);
    expect(chances).toEqual([...chances].sort((a, b) => b - a));
  });

  it("une hypothèse modifiée change la chance", async () => {
    const s = (await loadMaterialSources(db, "mh4u:item:3"))!;
    const base = rankQuests(s.quests, DEFAULT_FILTERS, DEFAULT_ASSUMPTIONS).find((r) => r.quest.id === "mh4u:quest:1")!;
    const more = rankQuests(s.quests, DEFAULT_FILTERS, { ...DEFAULT_ASSUMPTIONS, gathering: 5 }).find((r) => r.quest.id === "mh4u:quest:1")!;
    expect(more.result.chance).toBeGreaterThan(base.result.chance);
  });
});
```

- [ ] **Step 2 : vérifier l'échec**

Run: `npm test -- format materialFilters materialRanking` → FAIL.

- [ ] **Step 3 : implémentation**

```ts
// app/src/domain/format.ts
const nf = (digits: number) => new Intl.NumberFormat("fr-FR", { maximumFractionDigits: digits, minimumFractionDigits: 0 });

/** Chance 0–1 → « 31 % », « 4,2 % », « > 99 % ». */
export function formatChance(chance: number): string {
  if (chance >= 1) return "100 %";
  const p = chance * 100;
  if (p >= 99.5) return "> 99 %";
  if (p > 0 && p < 0.1) return "< 0,1 %";
  return `${nf(p < 10 ? 1 : 0).format(p)} %`;
}

/** Pourcentage 0–100 → « 43 % », « 2,5 % ». */
export function formatPct(pct: number): string {
  return `${nf(1).format(pct)} %`;
}

export function formatCount(x: number): string {
  return nf(1).format(x);
}
```

```ts
// app/src/domain/materialFilters.ts
import type { MaterialQuest } from "../data/queries/materialSources";
import type { SourceKind } from "./dropChance";
import { HUB_ORDER, RANK_ORDER, type Hub, type Rank } from "./gameTerms";

export type SourceGroup = "monsters" | "rewards" | "gathering";

export interface MaterialFilters {
  hubs: Hub[];
  ranks: Rank[];
  starsMin: number;
  starsMax: number;
  sources: SourceGroup[];
  singleMonster: boolean;
  showNotInFr: boolean;
}

export const SOURCE_GROUPS: SourceGroup[] = ["monsters", "rewards", "gathering"];
export const SOURCE_LABELS: Record<SourceGroup, string> = { monsters: "Monstres", rewards: "Récompenses", gathering: "Récolte" };
export const STARS_MIN = 1;
export const STARS_MAX = 10;

export const DEFAULT_FILTERS: MaterialFilters = {
  hubs: [...HUB_ORDER],
  ranks: [...RANK_ORDER],
  starsMin: STARS_MIN,
  starsMax: STARS_MAX,
  sources: [...SOURCE_GROUPS],
  singleMonster: false,
  showNotInFr: false,
};

export function sourceGroupOf(kind: SourceKind): SourceGroup {
  if (kind === "reward") return "rewards";
  if (kind === "gathering") return "gathering";
  return "monsters";
}

function listOf<T extends string>(v: unknown, allowed: T[]): T[] | null {
  if (!Array.isArray(v) || !v.every((x) => typeof x === "string" && (allowed as string[]).includes(x))) return null;
  return allowed.filter((a) => v.includes(a)); // ordre canonique, sans doublon
}

const isStar = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= STARS_MIN && (v as number) <= STARS_MAX;

export function parseFilters(raw: string | null): { value: MaterialFilters; error: boolean } {
  const value: MaterialFilters = { ...DEFAULT_FILTERS, hubs: [...DEFAULT_FILTERS.hubs], ranks: [...DEFAULT_FILTERS.ranks], sources: [...DEFAULT_FILTERS.sources] };
  if (raw === null) return { value, error: false };
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { value, error: true };
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return { value, error: true };
  const o = parsed as Record<string, unknown>;
  let error = Object.keys(o).some((k) => !Object.prototype.hasOwnProperty.call(DEFAULT_FILTERS, k));
  const hubs = "hubs" in o ? listOf(o.hubs, HUB_ORDER) : value.hubs;
  const ranks = "ranks" in o ? listOf(o.ranks, RANK_ORDER) : value.ranks;
  const sources = "sources" in o ? listOf(o.sources, SOURCE_GROUPS) : value.sources;
  if (hubs) value.hubs = hubs; else error = true;
  if (ranks) value.ranks = ranks; else error = true;
  if (sources) value.sources = sources; else error = true;
  const min = "starsMin" in o ? o.starsMin : value.starsMin;
  const max = "starsMax" in o ? o.starsMax : value.starsMax;
  if (isStar(min) && isStar(max) && min <= max) {
    value.starsMin = min;
    value.starsMax = max;
  } else error = true;
  for (const k of ["singleMonster", "showNotInFr"] as const) {
    if (!(k in o)) continue;
    if (typeof o[k] === "boolean") value[k] = o[k] as boolean;
    else error = true;
  }
  return { value, error };
}

export function applyFilters(quests: MaterialQuest[], f: MaterialFilters): MaterialQuest[] {
  const out: MaterialQuest[] = [];
  for (const q of quests) {
    if (!f.hubs.includes(q.hub) || !f.ranks.includes(q.rank)) continue;
    if (q.stars < f.starsMin || q.stars > f.starsMax) continue;
    if (q.notInFr && !f.showNotInFr) continue;
    if (f.singleMonster && q.monsters.filter((m) => m.large && !m.unstable).length > 1) continue;
    const sources = q.sources.filter((s) => f.sources.includes(sourceGroupOf(s.kind)));
    if (sources.length === 0) continue;
    out.push({ ...q, sources });
  }
  return out;
}
```

```ts
// app/src/domain/materialRanking.ts
import type { MaterialQuest } from "../data/queries/materialSources";
import type { Assumptions } from "./assumptions";
import { computeQuestChance, type QuestChance } from "./dropChance";
import { applyFilters, type MaterialFilters } from "./materialFilters";

export interface RankedQuest { quest: MaterialQuest; result: QuestChance }

export function rankQuests(quests: MaterialQuest[], f: MaterialFilters, a: Assumptions): RankedQuest[] {
  return applyFilters(quests, f)
    .map((quest) => ({
      quest,
      result: computeQuestChance({ monsters: quest.monsters, sources: quest.sources, hasSubGoal: quest.hasSubGoal }, a),
    }))
    // Une quête dont il ne reste rien (ex. : boîte secondaire sans objectif secondaire) disparaît.
    .filter((r) => r.result.sources.length + r.result.unknownSources.length + r.result.intruderSources.length > 0)
    .sort((x, y) =>
      y.result.chance - x.result.chance || x.quest.stars - y.quest.stars || x.quest.name.localeCompare(y.quest.name, "fr"));
}
```

- [ ] **Step 4 : vérifier**

Run: `npm test` → PASS ; `npm run typecheck` → OK. Si `formatChance(0.31)` rend une espace insécable, c'est que le `%` vient d'`Intl` : le code ci-dessus ajoute lui-même `" %"` avec une espace normale, garder ce comportement.

- [ ] **Step 5 : commit**

```bash
git add app/src/domain app/tests/unit/format.test.ts app/tests/unit/materialFilters.test.ts app/tests/unit/materialRanking.test.ts
git commit -m "feat(app): filtres, classement des quêtes et formats français

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 8 : Réglages par jeu (user.db) et hook

**Files:**
- Modify: `app/src/data/userDb.ts`, `app/src/state/useAppData.ts`
- Create: `app/src/state/useGameJson.ts`
- Test: `app/tests/unit/userDb.test.ts` (ajout)

**Interfaces:**
- Produces:

```ts
// userDb.ts
export const GAME_SETTING_KEYS = { assumptions: "dropChance.assumptions", filters: "materialSearch.filters" } as const;
export interface GameSettingsStore { get(key: string): Promise<string | null>; set(key: string, value: string): Promise<void> }
export function gameSettingsStore(db: Pick<UserDb, "getSetting" | "setSetting">, game: string): GameSettingsStore;
// useAppData.ts : AppData gagne
gameSettings: GameSettingsStore | null;
notify: (text: string) => void;
// useGameJson.ts
export function useGameJson<T>(store: GameSettingsStore | null, key: string, parse: (raw: string | null) => { value: T; error: boolean }, fallback: T, notify: (text: string) => void): [T, (value: T) => void];
```

- [ ] **Step 1 : test du magasin**

Ajouter à `app/tests/unit/userDb.test.ts` (importer `gameSettingsStore` depuis `../../src/data/userDb`) :

```ts
describe("réglages par jeu", () => {
  it("préfixe les clés par le jeu", async () => {
    const data = new Map<string, string>();
    const fake = {
      getSetting: async (k: string) => data.get(k) ?? null,
      setSetting: async (k: string, v: string) => void data.set(k, v),
    };
    const mh4u = gameSettingsStore(fake, "mh4u");
    const mhgu = gameSettingsStore(fake, "mhgu");
    await mh4u.set("materialSearch.filters", "{}");
    expect(data.get("mh4u:materialSearch.filters")).toBe("{}");
    expect(await mh4u.get("materialSearch.filters")).toBe("{}");
    expect(await mhgu.get("materialSearch.filters")).toBeNull();
  });
});
```

(Si `describe`/`it`/`expect` ne sont pas déjà importés dans ce fichier, les ajouter à l'import de `vitest`.)

- [ ] **Step 2 : vérifier l'échec**

Run: `npm test -- userDb` → FAIL (`gameSettingsStore` absent).

- [ ] **Step 3 : implémentation**

Ajouter à la fin de `app/src/data/userDb.ts` :

```ts
/** Clés des réglages propres à un jeu (préfixées par le jeu dans la table settings). */
export const GAME_SETTING_KEYS = {
  assumptions: "dropChance.assumptions",
  filters: "materialSearch.filters",
} as const;

export interface GameSettingsStore {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
}

export function gameSettingsStore(db: Pick<UserDb, "getSetting" | "setSetting">, game: string): GameSettingsStore {
  return {
    get: (key) => db.getSetting(`${game}:${key}`),
    set: (key, value) => db.setSetting(`${game}:${key}`, value),
  };
}
```

Dans `app/src/state/useAppData.ts` :
- importer `useMemo` depuis `react` et `gameSettingsStore, type GameSettingsStore` depuis `../data/userDb` ;
- dans `AppData`, ajouter `gameSettings: GameSettingsStore | null;` et `notify: (text: string) => void;` ;
- avant le `return` final du hook :

```ts
  // Le magasin change avec le jeu ; il n'existe qu'une fois la base de progression ouverte.
  const gameSettings = useMemo(
    () => (status === "ready" && userDb.current && game ? gameSettingsStore(userDb.current, game) : null),
    [status, game],
  );
```

- ajouter `gameSettings` et `notify` à l'objet renvoyé.

Créer `app/src/state/useGameJson.ts` :

```ts
import { useCallback, useEffect, useState } from "react";
import { error } from "@tauri-apps/plugin-log";
import type { GameSettingsStore } from "../data/userDb";

/**
 * Réglage JSON propre au jeu : chargé à chaque changement de jeu, enregistré à chaque modification.
 * Une valeur illisible est remplacée par les défauts (renvoyés par `parse`) et signalée une fois.
 */
export function useGameJson<T>(
  store: GameSettingsStore | null,
  key: string,
  parse: (raw: string | null) => { value: T; error: boolean },
  fallback: T,
  notify: (text: string) => void,
): [T, (value: T) => void] {
  const [value, setValue] = useState<T>(fallback);

  useEffect(() => {
    if (!store) return;
    let cancelled = false;
    store
      .get(key)
      .then((raw) => {
        if (cancelled) return;
        const parsed = parse(raw);
        setValue(parsed.value);
        if (parsed.error) notify("Réglages illisibles : valeurs par défaut rétablies pour les valeurs en cause.");
      })
      .catch(async (e) => {
        await error(`Lecture du réglage ${key} impossible : ${String(e)}`).catch(() => {});
      });
    return () => {
      cancelled = true;
    };
    // `parse` et `notify` sont stables (fonction de module et useCallback).
  }, [store, key]); // eslint-disable-line react-hooks/exhaustive-deps

  const update = useCallback(
    (next: T) => {
      setValue(next);
      if (!store) return;
      store.set(key, JSON.stringify(next)).catch(async (e) => {
        await error(`Réglage ${key} non enregistré : ${String(e)}`).catch(() => {});
        notify("Impossible d'enregistrer le réglage.");
      });
    },
    [store, key, notify],
  );

  return [value, update];
}
```

(Le commentaire `eslint-disable-line` est inoffensif si ESLint n'est pas configuré.)

- [ ] **Step 4 : vérifier**

Run: `npm test` → PASS ; `npm run typecheck` → OK.

- [ ] **Step 5 : commit**

```bash
git add app/src/data/userDb.ts app/src/state app/tests/unit/userDb.test.ts
git commit -m "feat(app): réglages JSON par jeu dans la base de progression

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 9 : Routes et fiche monstre

**Files:**
- Create: `app/src/modules/routes.tsx`, `app/src/modules/monster/MonsterPage.tsx`, `app/src/modules/monster/DropsTab.tsx`, `app/src/modules/monster/HitzonesTab.tsx`, `app/src/modules/monster/ItemsStatusTab.tsx`, `app/src/modules/monster/rating.ts`
- Modify: `app/src/App.tsx`, `app/src/styles.css`, `app/tests/e2e/navigation.spec.ts`
- Test: `app/tests/unit/rating.test.ts`

**Interfaces:**
- Consumes: `loadMonsterPage`, `MonsterPageData`, `bestDamageTypes`, `columnMaxima`, `HitzoneRow`, `WeaknessKey` (Task 5) ; `RANK_LABELS`, `Rank` (Task 5) ; `formatPct` (Task 7) ; `formatValue` (`app/src/data/entities.ts`).
- Produces:

```ts
// routes.tsx
export interface EntityPageContext { db: GameDb; id: string; onOpen: (id: string) => void }
export function renderEntityPage(ctx: EntityPageContext): ReactNode;
// rating.ts
export function ratingText(v: number | null): string; // null → « — », 0 → « ✗ », n → n étoiles
```

Identifiants de test (`data-testid`) : `monster-page`, `entity-name` (h2), `weakness-<clé>`, `phase-<state>`, `not-capturable`, `tab-drops`, `tab-hitzones`, `tab-items`, `rank-LR|HR|G`, `drop-group`, `entity-link` (matériaux), `hitzones`, `hitzone-state-<state>`, `best-type`.

- [ ] **Step 1 : test de `ratingText`**

```ts
// app/tests/unit/rating.test.ts
import { describe, expect, it } from "vitest";
import { ratingText } from "../../src/modules/monster/rating";

describe("ratingText", () => {
  it("étoiles, croix ou tiret", () => {
    expect(ratingText(null)).toBe("—");
    expect(ratingText(0)).toBe("✗");
    expect(ratingText(3)).toBe("★★★");
  });
});
```

Run: `npm test -- rating` → FAIL.

- [ ] **Step 2 : `rating.ts`**

```ts
// app/src/modules/monster/rating.ts
/** Note 0–3 de faiblesse ou d'efficacité : ✗ pour 0, une étoile par point, « — » si inconnue. */
export function ratingText(v: number | null): string {
  if (v === null) return "—";
  if (v <= 0) return "✗";
  return "★".repeat(v);
}
```

Run: `npm test -- rating` → PASS.

- [ ] **Step 3 : composants de la fiche**

```tsx
// app/src/modules/monster/MonsterPage.tsx
import { useEffect, useState } from "react";
import { error } from "@tauri-apps/plugin-log";
import type { GameDb } from "../../data/gameDb";
import { loadMonsterPage, type MonsterPageData, type WeaknessKey } from "../../data/queries/monster";
import { DropsTab } from "./DropsTab";
import { HitzonesTab } from "./HitzonesTab";
import { ItemsStatusTab } from "./ItemsStatusTab";
import { ratingText } from "./rating";

type Tab = "drops" | "hitzones" | "items";
const TABS: { id: Tab; label: string }[] = [
  { id: "drops", label: "Drops" },
  { id: "hitzones", label: "Hitzones" },
  { id: "items", label: "Objets et statuts" },
];
const WEAKNESSES: [WeaknessKey, string][] = [
  ["fire", "Feu"], ["water", "Eau"], ["thunder", "Foudre"], ["ice", "Glace"], ["dragon", "Dragon"],
  ["poison", "Poison"], ["paralysis", "Paralysie"], ["sleep", "Sommeil"],
];

// Onglet gardé pendant la session, d'une fiche à l'autre.
let lastTab: Tab = "drops";

export function MonsterPage({ db, id, onOpen }: { db: GameDb; id: string; onOpen: (id: string) => void }) {
  const [data, setData] = useState<MonsterPageData | null | undefined>(undefined);
  const [tab, setTab] = useState<Tab>(lastTab);
  const [phase, setPhase] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setData(undefined);
    setPhase(0);
    loadMonsterPage(db, id)
      .then((d) => {
        if (!cancelled) setData(d);
      })
      .catch((e) => {
        void error(`Fiche monstre impossible (${id}) : ${String(e)}`).catch(() => {});
        if (!cancelled) setData(null);
      });
    return () => {
      cancelled = true;
    };
  }, [db, id]);

  if (data === undefined) return <p>Chargement…</p>;
  if (data === null) return <p>Fiche introuvable.</p>;

  const weakness = data.weaknesses[phase] ?? null;
  const choose = (t: Tab) => {
    lastTab = t;
    setTab(t);
  };

  return (
    <article className="monster-page" data-testid="monster-page">
      <h2 data-testid="entity-name">{data.nameFr}</h2>
      <p className="subtitle">{data.nameEn}</p>
      <section className="summary">
        {weakness ? (
          <div className="weaknesses">
            {WEAKNESSES.map(([k, label]) => (
              <span key={k} data-testid={`weakness-${k}`}>
                <span className="weakness-label">{label}</span> <span className="stars">{ratingText(weakness.values[k])}</span>
              </span>
            ))}
          </div>
        ) : (
          <p className="empty">Faiblesses inconnues</p>
        )}
        {data.weaknesses.length > 1 ? (
          <div className="chips" role="group" aria-label="Phase">
            Phase :
            {data.weaknesses.map((w, i) => (
              <button key={w.state} className="chip" aria-pressed={i === phase} data-testid={`phase-${w.state}`} onClick={() => setPhase(i)}>
                {w.stateFr}
              </button>
            ))}
          </div>
        ) : null}
        <div className="chips">
          {data.breakableParts.map((p) => (
            <span key={p} className="chip static">{p}</span>
          ))}
          {data.tailCuttable ? <span className="chip static">Queue (coupe)</span> : null}
          {!data.capturable ? <span className="chip static warn" data-testid="not-capturable">Non capturable</span> : null}
        </div>
      </section>
      <div className="tabs" role="tablist">
        {TABS.map((t) => (
          <button key={t.id} role="tab" aria-selected={tab === t.id} data-testid={`tab-${t.id}`} onClick={() => choose(t.id)}>
            {t.label}
          </button>
        ))}
      </div>
      {tab === "drops" ? (
        <DropsTab data={data} onOpen={onOpen} />
      ) : tab === "hitzones" ? (
        <HitzonesTab rows={data.hitzones} />
      ) : (
        <ItemsStatusTab data={data} phase={phase} />
      )}
    </article>
  );
}
```

```tsx
// app/src/modules/monster/DropsTab.tsx
import { useState } from "react";
import type { MonsterPageData } from "../../data/queries/monster";
import { formatPct } from "../../domain/format";
import { RANK_LABELS, type Rank } from "../../domain/gameTerms";

// Rang gardé pendant la session.
let lastRank: Rank | null = null;

export function DropsTab({ data, onOpen }: { data: MonsterPageData; onOpen: (id: string) => void }) {
  const ranks = data.drops.map((d) => d.rank);
  const [rank, setRank] = useState<Rank | null>(lastRank && ranks.includes(lastRank) ? lastRank : (ranks[ranks.length - 1] ?? null));
  if (data.drops.length === 0) return <p className="empty">Aucun drop connu.</p>;
  const current = data.drops.find((d) => d.rank === rank) ?? data.drops[data.drops.length - 1];

  return (
    <div>
      <div className="tabs sub" role="tablist">
        {data.drops.map((d) => (
          <button
            key={d.rank}
            role="tab"
            aria-selected={d.rank === current.rank}
            data-testid={`rank-${d.rank}`}
            onClick={() => {
              lastRank = d.rank;
              setRank(d.rank);
            }}
          >
            {RANK_LABELS[d.rank]}
          </button>
        ))}
      </div>
      {current.groups.map((g) => (
        <section key={g.condition} className="drop-group" data-testid="drop-group">
          <h3>
            {g.conditionFr}
            {g.kind === "body_carve" ? ` (×${data.bodyCarves ?? 3})` : ""}
          </h3>
          <table className="grid">
            <tbody>
              {g.lines.map((l) => (
                <tr key={l.itemId}>
                  <td>
                    <button data-testid="entity-link" onClick={() => onOpen(l.itemId)}>
                      {l.itemName}
                    </button>
                    {l.minQuantity !== l.quantity ? ` ×${l.minQuantity}–${l.quantity}` : l.quantity > 1 ? ` ×${l.quantity}` : ""}
                  </td>
                  <td className="num">{l.pct === null ? "—" : formatPct(l.pct)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ))}
    </div>
  );
}
```

```tsx
// app/src/modules/monster/HitzonesTab.tsx
import { useState } from "react";
import { bestDamageTypes, columnMaxima, type DamageType, type HitzoneKey, type HitzoneRow } from "../../data/queries/monster";

const COLUMNS: [HitzoneKey, string][] = [
  ["cut", "Tranchant"], ["impact", "Contondant"], ["shot", "Tir"], ["fire", "Feu"], ["water", "Eau"],
  ["thunder", "Foudre"], ["ice", "Glace"], ["dragon", "Dragon"], ["ko", "KO"],
];
const TYPE_LABELS: Record<DamageType, string> = { cut: "Tranchant", impact: "Contondant", shot: "Tir" };

export function HitzonesTab({ rows }: { rows: HitzoneRow[] }) {
  const states: { state: string; stateFr: string }[] = [];
  for (const r of rows) if (!states.some((s) => s.state === r.state)) states.push({ state: r.state, stateFr: r.stateFr });
  const [state, setState] = useState(states[0]?.state ?? "normal");
  if (rows.length === 0) return <p className="empty">Hitzones inconnues.</p>;
  const shown = rows.filter((r) => r.state === state);
  const max = columnMaxima(shown);

  return (
    <div>
      {states.length > 1 ? (
        <div className="chips" role="group" aria-label="État">
          État :
          {states.map((s) => (
            <button key={s.state} className="chip" aria-pressed={s.state === state} data-testid={`hitzone-state-${s.state}`} onClick={() => setState(s.state)}>
              {s.stateFr}
            </button>
          ))}
        </div>
      ) : null}
      <table className="grid hitzones" data-testid="hitzones">
        <thead>
          <tr>
            <th>Partie</th>
            {COLUMNS.map(([k, label]) => (
              <th key={k} className="num">{label}</th>
            ))}
            <th>Meilleur type</th>
          </tr>
        </thead>
        <tbody>
          {shown.map((r, i) => (
            <tr key={`${r.part}-${i}`}>
              <td>{r.part}</td>
              {COLUMNS.map(([k]) => {
                const v = r.values[k];
                return (
                  <td key={k} className={v !== null && v > 0 && v === max[k] ? "num best" : "num"}>
                    {v ?? "—"}
                  </td>
                );
              })}
              <td data-testid="best-type">{bestDamageTypes(r).map((t) => TYPE_LABELS[t]).join(", ") || "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
```

```tsx
// app/src/modules/monster/ItemsStatusTab.tsx
import { formatValue } from "../../data/entities";
import type { MonsterPageData, WeaknessKey } from "../../data/queries/monster";
import { ratingText } from "./rating";

const ITEMS: [WeaknessKey, string][] = [
  ["pitfall_trap", "Piège à fosse"], ["shock_trap", "Piège électrique"], ["flash_bomb", "Bombe flash"],
  ["sonic_bomb", "Bombe sonique"], ["dung_bomb", "Bombe de fumier"], ["meat", "Viande"],
];

export function ItemsStatusTab({ data, phase }: { data: MonsterPageData; phase: number }) {
  const w = data.weaknesses[phase] ?? data.weaknesses[0] ?? null;
  return (
    <div>
      <h3>Objets</h3>
      {w ? (
        <table className="grid">
          <tbody>
            {ITEMS.map(([k, label]) => (
              <tr key={k}>
                <td>{label}</td>
                <td className="stars" data-testid={`item-${k}`}>{ratingText(w.values[k])}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="empty">Inconnu.</p>
      )}
      <h3>Statuts</h3>
      {data.statuses.length === 0 ? (
        <p className="empty">Inconnu.</p>
      ) : (
        <table className="grid">
          <thead>
            <tr>
              <th>Statut</th><th className="num">Seuil initial</th><th className="num">Augmentation</th>
              <th className="num">Maximum</th><th className="num">Durée</th><th className="num">Dégâts</th>
            </tr>
          </thead>
          <tbody>
            {data.statuses.map((s) => (
              <tr key={s.status}>
                <td>{s.statusFr}</td>
                <td className="num">{formatValue(s.initial)}</td>
                <td className="num">{formatValue(s.increase)}</td>
                <td className="num">{formatValue(s.max)}</td>
                <td className="num">{formatValue(s.duration)}</td>
                <td className="num">{formatValue(s.damage)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
```

```tsx
// app/src/modules/routes.tsx
import type { ReactNode } from "react";
import { kindOfId } from "../data/entities";
import type { GameDb } from "../data/gameDb";
import { EntityPage } from "./EntityPage";
import { MonsterPage } from "./monster/MonsterPage";

export interface EntityPageContext {
  db: GameDb;
  id: string;
  onOpen: (id: string) => void;
}

/** Page riche selon le type d'entité ; page générique pour les autres types. */
export function renderEntityPage(ctx: EntityPageContext): ReactNode {
  switch (kindOfId(ctx.id)) {
    case "monster":
      return <MonsterPage key={ctx.id} db={ctx.db} id={ctx.id} onOpen={ctx.onOpen} />;
    default:
      return <EntityPage key={ctx.id} db={ctx.db} id={ctx.id} onOpen={ctx.onOpen} />;
  }
}
```

Dans `app/src/App.tsx` : remplacer l'import d'`EntityPage` par `import { renderEntityPage } from "./modules/routes";` et la ligne de la vue `entity` par :

```tsx
  else if (route.view === "entity") content = renderEntityPage({ db: data.gameDb, id: route.id, onOpen: openEntity });
```

Ajouter à la fin de `app/src/styles.css` :

```css
.chips { display: flex; flex-wrap: wrap; gap: 4px; align-items: center; margin: 6px 0; color: var(--muted); font-size: 12px; }
.chip { background: var(--line); color: var(--text); border: 0; border-radius: 10px; padding: 2px 9px; font: inherit; font-size: 12px; cursor: pointer; }
.chip[aria-pressed="true"] { background: var(--accent); color: var(--bg); font-weight: 600; }
.chip.static { cursor: default; }
.chip.warn { color: #ffb4a8; }
.summary { background: var(--panel); border-radius: 6px; padding: 8px 12px; margin-bottom: 10px; }
.weaknesses { display: flex; flex-wrap: wrap; gap: 4px 16px; }
.weakness-label { color: var(--muted); }
.stars { color: var(--accent); letter-spacing: 1px; }
.tabs { display: flex; flex-wrap: wrap; gap: 4px; margin: 10px 0 6px; border-bottom: 1px solid var(--line); }
.tabs button { background: none; border: 0; border-bottom: 2px solid transparent; color: var(--muted); padding: 6px 10px; font: inherit; cursor: pointer; }
.tabs button[aria-selected="true"] { color: var(--accent); border-bottom-color: var(--accent); }
.tabs.sub { border-bottom: 0; margin-top: 0; }
.grid { border-collapse: collapse; width: 100%; max-width: 720px; }
.grid th, .grid td { border-bottom: 1px solid var(--line); padding: 3px 8px; text-align: left; }
.grid th { color: var(--muted); font-weight: normal; }
.grid .num { text-align: right; font-variant-numeric: tabular-nums; }
.grid .best { background: #3b3220; color: #ffd27a; font-weight: 600; }
.hitzones { max-width: none; }
.drop-group h3 { margin-top: 12px; }
```

- [ ] **Step 4 : adapter le test de navigation existant**

Dans `app/tests/e2e/navigation.spec.ts`, test « matériau → fiche objet → Alt+← revient au monstre », remplacer :

```ts
    await app.page.getByTestId("section-Drops").getByTestId("entity-link").first().click();
```

par :

```ts
    await app.page.getByTestId("tab-drops").click();
    await app.page.getByTestId("drop-group").first().getByTestId("entity-link").first().click();
```

- [ ] **Step 5 : vérifier**

Run: `npm test` → PASS ; `npm run typecheck` → OK ; `npm run build` → OK.
Puis lancer l'appli (`npm run tauri dev`) et ouvrir Rathalos avec Ctrl+K : en-tête de faiblesses avec sélecteur de phase, onglets Drops / Hitzones / Objets et statuts, rangs Inf./Sup./G, meilleure valeur surlignée dans les hitzones. Vérifier Fatalis : « Non capturable », « ×n » sur la découpe du corps.
Run (e2e, dans `app/`) : `npm run test:e2e` → PASS.

- [ ] **Step 6 : commit**

```bash
git add app/src app/tests
git commit -m "feat(app): fiche monstre (faiblesses par phase, drops par rang, hitzones, objets et statuts)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 10 : Fiche objet « Où l'obtenir » et panneau des hypothèses

**Files:**
- Create: `app/src/modules/item/ItemPage.tsx`, `app/src/modules/item/FilterBar.tsx`, `app/src/modules/item/QuestCard.tsx`, `app/src/modules/settings/AssumptionsPanel.tsx`
- Modify: `app/src/modules/routes.tsx`, `app/src/App.tsx`, `app/src/shell/Sidebar.tsx`, `app/src/styles.css`

**Interfaces:**
- Consumes: `loadMaterialSources`, `MaterialSources` (Task 6) ; `rankQuests`, `RankedQuest`, `MaterialFilters`, `DEFAULT_FILTERS`, `parseFilters`, `SOURCE_GROUPS`, `SOURCE_LABELS`, `STARS_MIN`, `STARS_MAX`, `formatChance`, `formatPct`, `formatCount` (Task 7) ; `Assumptions`, `DEFAULT_ASSUMPTIONS`, `FIELDS`, `MEAL_LABELS`, `checkField`, `parseAssumptions`, `NumericKey`, `Meal` (Task 3) ; `useGameJson`, `GAME_SETTING_KEYS`, `AppData.gameSettings`, `AppData.notify` (Task 8) ; `loadEntity` (`app/src/data/entities.ts`, pour la section « Utilisé dans »).
- Produces: `EntityPageContext` complété (`assumptions`, `filters`, `onFilters`, `onOpenAssumptions`) ; prop `onAssumptions: () => void` de `Sidebar`.

Identifiants de test : `item-page`, `entity-name`, `where-to-get`, `filters`, `filter-hub-<hub>`, `filter-rank-<rang>`, `filter-source-<groupe>`, `filter-single-monster`, `filter-not-in-fr`, `stars-min`, `stars-max`, `filters-reset`, `open-assumptions`, `quest-card`, `quest-chance`, `quest-stats`, `quest-tips`, `show-more`, `no-source`, `no-match`, `sidebar-assumptions`, `assumptions-panel`, `assumption-<clé>`, `assumption-meal`, `assumptions-reset`, `assumptions-close`.

- [ ] **Step 1 : carte de quête**

```tsx
// app/src/modules/item/QuestCard.tsx
import type { SourceResult } from "../../domain/dropChance";
import { formatChance, formatCount, formatPct } from "../../domain/format";
import { HUB_LABELS, RANK_LABELS } from "../../domain/gameTerms";
import type { RankedQuest } from "../../domain/materialRanking";

export function QuestCard({ ranked, onOpen }: { ranked: RankedQuest; onOpen: (id: string) => void }) {
  const { quest: q, result: r } = ranked;
  const names = new Map(q.monsters.map((m) => [m.id, m.name]));
  const several = q.monsters.length > 1;
  const describe = (s: SourceResult): string => {
    const who = several && s.source.monsterId ? `${names.get(s.source.monsterId) ?? ""} · ` : "";
    const how = s.source.guaranteed ? "Garanti" : `${formatPct(s.source.pct ?? 0)} ×${s.draws}`;
    const sub = s.source.box === "sub" ? " (si objectif secondaire)" : "";
    return `${who}${s.source.label} ${how}${sub}`;
  };

  return (
    <div className="quest-card" data-testid="quest-card">
      <div className="quest-card-head">
        <span className="chance" data-testid="quest-chance">{formatChance(r.chance)}</span>
        <button data-testid="entity-link" onClick={() => onOpen(q.id)}>{q.name}</button>
        <span className="meta">
          {" "}· {HUB_LABELS[q.hub]} ★{q.stars} · {RANK_LABELS[q.rank]}
          {q.location ? ` · ${q.location}` : ""}
        </span>
      </div>
      <div className="meta">
        {q.monsters.map((m, i) => (
          <span key={m.id}>
            {i > 0 ? ", " : ""}
            <button data-testid="entity-link" onClick={() => onOpen(m.id)}>{m.name}</button>
            {m.unstable ? " (intrus)" : ""}
          </span>
        ))}
      </div>
      {r.meanQuests !== null ? (
        <div className="meta" data-testid="quest-stats">
          ≈ {formatCount(r.meanQuests)} quêtes en moyenne · {r.questsFor90} pour 90 % · ≈ {formatCount(r.expected)} par quête
        </div>
      ) : null}
      {r.sources.length > 0 ? <div className="sources">{r.sources.map(describe).join(" · ")}</div> : null}
      {r.tips.length > 0 ? (
        <div className="tips" data-testid="quest-tips">💡 {r.tips.map((t) => t.text).join(" · ")}</div>
      ) : null}
      {r.unknownSources.length > 0 ? (
        <div className="warn">Donnée incomplète : {r.unknownSources.map((s) => s.label).join(", ")} (% inconnu)</div>
      ) : null}
      {r.intruderSources.length > 0 ? (
        <div className="meta">Bonus possible si l'intrus apparaît : {r.intruderSources.map(describe).join(" · ")}</div>
      ) : null}
    </div>
  );
}
```

- [ ] **Step 2 : barre de filtres**

```tsx
// app/src/modules/item/FilterBar.tsx
import { HUB_LABELS, HUB_ORDER, RANK_LABELS, RANK_ORDER } from "../../domain/gameTerms";
import {
  DEFAULT_FILTERS, SOURCE_GROUPS, SOURCE_LABELS, STARS_MAX, STARS_MIN, type MaterialFilters,
} from "../../domain/materialFilters";

function toggle<T>(list: T[], v: T): T[] {
  return list.includes(v) ? list.filter((x) => x !== v) : [...list, v];
}

function Chip({ id, on, label, onClick }: { id: string; on: boolean; label: string; onClick: () => void }) {
  return (
    <button className="chip" data-testid={`filter-${id}`} aria-pressed={on} onClick={onClick}>
      {label}
    </button>
  );
}

const STARS = Array.from({ length: STARS_MAX - STARS_MIN + 1 }, (_, i) => STARS_MIN + i);

export function FilterBar({ filters: f, onChange, onAssumptions }: {
  filters: MaterialFilters;
  onChange: (f: MaterialFilters) => void;
  onAssumptions: () => void;
}) {
  return (
    <div className="filters" data-testid="filters">
      <div className="chips">
        {HUB_ORDER.map((h) => (
          <Chip key={h} id={`hub-${h}`} on={f.hubs.includes(h)} label={HUB_LABELS[h]} onClick={() => onChange({ ...f, hubs: toggle(f.hubs, h) })} />
        ))}
        {RANK_ORDER.map((r) => (
          <Chip key={r} id={`rank-${r}`} on={f.ranks.includes(r)} label={RANK_LABELS[r]} onClick={() => onChange({ ...f, ranks: toggle(f.ranks, r) })} />
        ))}
        {SOURCE_GROUPS.map((s) => (
          <Chip key={s} id={`source-${s}`} on={f.sources.includes(s)} label={SOURCE_LABELS[s]} onClick={() => onChange({ ...f, sources: toggle(f.sources, s) })} />
        ))}
        <Chip id="single-monster" on={f.singleMonster} label="1 seul monstre" onClick={() => onChange({ ...f, singleMonster: !f.singleMonster })} />
        <Chip id="not-in-fr" on={f.showNotInFr} label="Contenu JP / absent de la version FR" onClick={() => onChange({ ...f, showNotInFr: !f.showNotInFr })} />
      </div>
      <div className="filters-row">
        <label>
          Étoiles{" "}
          <select data-testid="stars-min" value={f.starsMin} onChange={(e) => {
            const v = Number(e.target.value);
            onChange({ ...f, starsMin: v, starsMax: Math.max(v, f.starsMax) });
          }}>
            {STARS.map((s) => <option key={s} value={s}>★{s}</option>)}
          </select>{" "}
          à{" "}
          <select data-testid="stars-max" value={f.starsMax} onChange={(e) => {
            const v = Number(e.target.value);
            onChange({ ...f, starsMax: v, starsMin: Math.min(v, f.starsMin) });
          }}>
            {STARS.map((s) => <option key={s} value={s}>★{s}</option>)}
          </select>
        </label>
        <button className="link" data-testid="filters-reset" onClick={() => onChange(DEFAULT_FILTERS)}>Réinitialiser</button>
        <button className="link" data-testid="open-assumptions" onClick={onAssumptions}>Hypothèses de calcul</button>
      </div>
    </div>
  );
}
```

- [ ] **Step 3 : fiche objet**

```tsx
// app/src/modules/item/ItemPage.tsx
import { useEffect, useMemo, useState } from "react";
import { error } from "@tauri-apps/plugin-log";
import { formatValue, kindOfId, loadEntity, type LinkSection } from "../../data/entities";
import type { GameDb } from "../../data/gameDb";
import { loadMaterialSources, type MaterialSources } from "../../data/queries/materialSources";
import type { Assumptions } from "../../domain/assumptions";
import { DEFAULT_FILTERS, type MaterialFilters } from "../../domain/materialFilters";
import { rankQuests } from "../../domain/materialRanking";
import { FilterBar } from "./FilterBar";
import { QuestCard } from "./QuestCard";

const PAGE = 20;

export interface ItemPageProps {
  db: GameDb;
  id: string;
  onOpen: (id: string) => void;
  assumptions: Assumptions;
  filters: MaterialFilters;
  onFilters: (f: MaterialFilters) => void;
  onOpenAssumptions: () => void;
}

export function ItemPage(p: ItemPageProps) {
  const [data, setData] = useState<MaterialSources | null | undefined>(undefined);
  const [usedIn, setUsedIn] = useState<LinkSection | null>(null);
  const [limit, setLimit] = useState(PAGE);

  useEffect(() => {
    let cancelled = false;
    setData(undefined);
    setLimit(PAGE);
    Promise.all([loadMaterialSources(p.db, p.id), loadEntity(p.db, p.id)])
      .then(([sources, view]) => {
        if (cancelled) return;
        setData(sources);
        setUsedIn(view?.sections.find((s) => s.title === "Utilisé dans") ?? null);
      })
      .catch((e) => {
        void error(`Fiche objet impossible (${p.id}) : ${String(e)}`).catch(() => {});
        if (!cancelled) setData(null);
      });
    return () => {
      cancelled = true;
    };
  }, [p.db, p.id]);

  const ranked = useMemo(
    () => (data ? rankQuests(data.quests, p.filters, p.assumptions) : []),
    [data, p.filters, p.assumptions],
  );

  if (data === undefined) return <p>Chargement…</p>;
  if (data === null) return <p>Fiche introuvable.</p>;
  const item = data.item;

  return (
    <article className="item-page" data-testid="item-page">
      <h2 data-testid="entity-name">{item.nameFr}</h2>
      <p className="subtitle">{item.nameEn}</p>
      {item.jpOnly ? <p className="banner">Contenu de la version japonaise</p> : null}
      <table className="fields">
        <tbody>
          <tr><th>Rareté</th><td>{formatValue(item.rarity)}</td></tr>
          <tr><th>Prix d'achat</th><td>{formatValue(item.buy)}</td></tr>
          <tr><th>Prix de vente</th><td>{formatValue(item.sell)}</td></tr>
        </tbody>
      </table>
      {item.description ? <p className="description">{item.description}</p> : null}

      <section data-testid="where-to-get">
        <h3>Où l'obtenir</h3>
        <FilterBar filters={p.filters} onChange={p.onFilters} onAssumptions={p.onOpenAssumptions} />
        {data.quests.length === 0 ? (
          <p className="empty" data-testid="no-source">Cet objet ne s'obtient pas en quête.</p>
        ) : ranked.length === 0 ? (
          <p className="empty" data-testid="no-match">
            Aucune quête ne donne cet objet avec ces filtres.{" "}
            <button className="link" onClick={() => p.onFilters(DEFAULT_FILTERS)}>Réinitialiser</button>
          </p>
        ) : (
          <>
            {ranked.slice(0, limit).map((r) => (
              <QuestCard key={r.quest.id} ranked={r} onOpen={p.onOpen} />
            ))}
            {ranked.length > limit ? (
              <button data-testid="show-more" onClick={() => setLimit((l) => l + PAGE)}>
                Afficher plus ({ranked.length - limit} restantes)
              </button>
            ) : null}
          </>
        )}
      </section>

      {usedIn && usedIn.rows.length > 0 ? (
        <section data-testid="section-Utilisé dans">
          <h3>Utilisé dans</h3>
          <ul>
            {usedIn.rows.map((r, i) => (
              <li key={`${r.id ?? "x"}-${i}`}>
                {r.id !== null && kindOfId(r.id) !== null ? (
                  <button data-testid="entity-link" onClick={() => p.onOpen(r.id as string)}>{r.label}</button>
                ) : (
                  <span>{r.label}</span>
                )}
                {r.detail ? <span className="detail"> — {r.detail}</span> : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </article>
  );
}
```

- [ ] **Step 4 : panneau des hypothèses**

```tsx
// app/src/modules/settings/AssumptionsPanel.tsx
import { useEffect, useState } from "react";
import {
  checkField, DEFAULT_ASSUMPTIONS, FIELDS, MEAL_LABELS, type Assumptions, type Meal, type NumericKey,
} from "../../domain/assumptions";

const KEYS = Object.keys(FIELDS) as NumericKey[];
const MEALS = Object.keys(MEAL_LABELS) as Meal[];

function toRaw(a: Assumptions): Record<NumericKey, string> {
  return Object.fromEntries(KEYS.map((k) => [k, String(a[k])])) as Record<NumericKey, string>;
}

export function AssumptionsPanel({ value, onChange, onClose }: {
  value: Assumptions;
  onChange: (a: Assumptions) => void;
  onClose: () => void;
}) {
  const [raw, setRaw] = useState(() => toRaw(value));
  const [invalid, setInvalid] = useState<Set<NumericKey>>(new Set());

  // Une valeur changée ailleurs (défauts, autre jeu) remplace la saisie en cours.
  useEffect(() => {
    setRaw(toRaw(value));
    setInvalid(new Set());
  }, [value]);

  function edit(key: NumericKey, text: string) {
    setRaw((r) => ({ ...r, [key]: text }));
    const n = checkField(key, text);
    setInvalid((s) => {
      const next = new Set(s);
      if (n === null) next.add(key);
      else next.delete(key);
      return next;
    });
    if (n !== null && n !== value[key]) onChange({ ...value, [key]: n });
  }

  return (
    <div className="panel-backdrop" onClick={onClose}>
      <aside className="side-panel" data-testid="assumptions-panel" onClick={(e) => e.stopPropagation()}>
        <h2>Hypothèses de calcul</h2>
        <p className="subtitle">
          Elles servent à estimer la chance d'obtenir un objet par quête. Les valeurs marquées « estimation » ne sont pas confirmées.
        </p>
        {KEYS.map((k) => (
          <label key={k} className={invalid.has(k) ? "field invalid" : "field"}>
            <span>
              {FIELDS[k].label}
              {FIELDS[k].estimate ? <span className="badge">estimation</span> : null}
            </span>
            <input
              type="number"
              min={FIELDS[k].min}
              max={FIELDS[k].max}
              step={1}
              data-testid={`assumption-${k}`}
              aria-invalid={invalid.has(k)}
              value={raw[k]}
              onChange={(e) => edit(k, e.target.value)}
            />
            <small>{FIELDS[k].help} ({FIELDS[k].min} à {FIELDS[k].max})</small>
          </label>
        ))}
        <label className="field">
          <span>Repas</span>
          <select data-testid="assumption-meal" value={value.meal} onChange={(e) => onChange({ ...value, meal: e.target.value as Meal })}>
            {MEALS.map((m) => <option key={m} value={m}>{MEAL_LABELS[m]}</option>)}
          </select>
        </label>
        <div className="panel-actions">
          <button data-testid="assumptions-reset" onClick={() => onChange({ ...DEFAULT_ASSUMPTIONS })}>Valeurs par défaut</button>
          <button data-testid="assumptions-close" onClick={onClose}>Fermer</button>
        </div>
      </aside>
    </div>
  );
}
```

- [ ] **Step 5 : brancher routes, App et barre latérale**

`app/src/modules/routes.tsx` devient :

```tsx
import type { ReactNode } from "react";
import { kindOfId } from "../data/entities";
import type { GameDb } from "../data/gameDb";
import type { Assumptions } from "../domain/assumptions";
import type { MaterialFilters } from "../domain/materialFilters";
import { EntityPage } from "./EntityPage";
import { ItemPage } from "./item/ItemPage";
import { MonsterPage } from "./monster/MonsterPage";

export interface EntityPageContext {
  db: GameDb;
  id: string;
  onOpen: (id: string) => void;
  assumptions: Assumptions;
  filters: MaterialFilters;
  onFilters: (f: MaterialFilters) => void;
  onOpenAssumptions: () => void;
}

/** Page riche selon le type d'entité ; page générique pour les autres types. */
export function renderEntityPage(ctx: EntityPageContext): ReactNode {
  switch (kindOfId(ctx.id)) {
    case "monster":
      return <MonsterPage key={ctx.id} db={ctx.db} id={ctx.id} onOpen={ctx.onOpen} />;
    case "item":
      return <ItemPage key={ctx.id} {...ctx} />;
    default:
      return <EntityPage key={ctx.id} db={ctx.db} id={ctx.id} onOpen={ctx.onOpen} />;
  }
}
```

`app/src/shell/Sidebar.tsx` : ajouter la prop `onAssumptions: () => void` et, après la liste des catégories :

```tsx
      <button
        data-testid="sidebar-assumptions"
        className="sidebar-extra"
        title="Hypothèses de calcul"
        onClick={onAssumptions}
      >
        <span className="full">Hypothèses de calcul</span>
        <span className="short">Hyp.</span>
      </button>
```

`app/src/App.tsx` :
- imports : `useGameJson` (`./state/useGameJson`), `GAME_SETTING_KEYS` (`./data/userDb`), `DEFAULT_ASSUMPTIONS, parseAssumptions` (`./domain/assumptions`), `DEFAULT_FILTERS, parseFilters` (`./domain/materialFilters`), `AssumptionsPanel` (`./modules/settings/AssumptionsPanel`) ;
- après `const route = current(history);` :

```tsx
  const [assumptions, setAssumptions] = useGameJson(
    data.gameSettings, GAME_SETTING_KEYS.assumptions, parseAssumptions, DEFAULT_ASSUMPTIONS, data.notify);
  const [filters, setFilters] = useGameJson(
    data.gameSettings, GAME_SETTING_KEYS.filters, parseFilters, DEFAULT_FILTERS, data.notify);
  const [assumptionsOpen, setAssumptionsOpen] = useState(false);
```

- vue `entity` :

```tsx
  else if (route.view === "entity")
    content = renderEntityPage({
      db: data.gameDb, id: route.id, onOpen: openEntity, assumptions, filters,
      onFilters: setFilters, onOpenAssumptions: () => setAssumptionsOpen(true),
    });
```

- `<Sidebar active={activeKind} onSelect={openList} onAssumptions={() => setAssumptionsOpen(true)} />`
- avant la palette :

```tsx
      {assumptionsOpen && ready ? (
        <AssumptionsPanel value={assumptions} onChange={setAssumptions} onClose={() => setAssumptionsOpen(false)} />
      ) : null}
```

- dans le gestionnaire clavier, au début de `onKey` : `if (e.key === "Escape" && assumptionsOpen) { setAssumptionsOpen(false); return; }` et ajouter `assumptionsOpen` aux dépendances de l'effet.

Ajouter à la fin de `app/src/styles.css` :

```css
.sidebar-extra { margin-top: auto; color: var(--muted) !important; }
.filters { background: var(--panel); border-radius: 6px; padding: 6px 10px; margin-bottom: 8px; }
.filters-row { display: flex; flex-wrap: wrap; gap: 8px 16px; align-items: center; font-size: 12px; color: var(--muted); }
button.link { background: none; border: 0; color: var(--accent); text-decoration: underline; cursor: pointer; font: inherit; padding: 0; }
.quest-card { background: var(--panel); border-radius: 6px; padding: 8px 12px; margin: 8px 0; }
.quest-card-head { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px; }
.quest-card .chance { order: 2; margin-left: auto; font-size: 18px; font-weight: 700; color: #ffd27a; }
.quest-card .meta, .quest-card .sources { color: var(--muted); font-size: 12px; }
.quest-card .tips { color: #8fd18f; font-size: 12px; }
.quest-card .warn, .banner { color: #ffb4a8; font-size: 12px; }
.description { color: var(--muted); }
.panel-backdrop { position: fixed; inset: 0; background: rgba(0, 0, 0, 0.45); display: flex; justify-content: flex-end; }
.side-panel { width: min(420px, 100vw); height: 100%; overflow-y: auto; background: var(--panel); border-left: 1px solid var(--line); padding: 16px; }
.field { display: grid; grid-template-columns: 1fr 80px; gap: 2px 10px; margin: 10px 0; align-items: center; }
.field small { grid-column: 1 / -1; color: var(--muted); }
.field input, .field select { background: var(--bg); color: var(--text); border: 1px solid var(--line); border-radius: 4px; padding: 4px 6px; font: inherit; }
.field.invalid input { border-color: #e5534b; }
.badge { margin-left: 6px; font-size: 10px; padding: 0 5px; border-radius: 8px; background: var(--line); color: var(--muted); }
.panel-actions { display: flex; gap: 8px; margin-top: 16px; }
.panel-actions button, [data-testid="show-more"] { background: var(--line); color: var(--text); border: 0; border-radius: 4px; padding: 6px 12px; font: inherit; cursor: pointer; }
```

- [ ] **Step 6 : vérifier**

Run: `npm test` → PASS ; `npm run typecheck` → OK ; `npm run build` → OK.
Lancer `npm run tauri dev`, ouvrir « Rubis Rathalos » (Ctrl+K) : cartes triées par chance, détail des sources, conseils en vert, « ≈ … quêtes en moyenne · … pour 90 % ». Décocher « Événement », fermer et relancer l'appli : le filtre est retrouvé. Ouvrir « Hypothèses de calcul », passer « Objets de capture » à 4 : les % changent ; saisir 50 : champ en rouge, % inchangés. Vérifier la console (aucune erreur).
Run: `npm run test:e2e` → PASS (les tests existants restent verts).

- [ ] **Step 7 : commit**

```bash
git add app/src
git commit -m "feat(app): « Où l'obtenir » sur la fiche objet, filtres mémorisés et panneau des hypothèses

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 11 : Tests sur la vraie base, tests de bout en bout et documentation

**Files:**
- Create: `app/tests/unit/realDb.test.ts`, `app/tests/e2e/encyclopedia.spec.ts`
- Modify: `docs/superpowers/specs/2026-11-10-encyclopedie-drops-design.md` (section « Écarts d'implémentation »), `README.md`

**Interfaces:**
- Consumes: tout ce qui précède ; `launchApp`, `makeTempDir`, `removeTempDirs` (`app/tests/e2e/harness.ts`).

- [ ] **Step 1 : tests sur la vraie base**

```ts
// app/tests/unit/realDb.test.ts
import { existsSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { openGameDb, type GameDb } from "../../src/data/gameDb";
import { loadMaterialSources } from "../../src/data/queries/materialSources";
import { loadMonsterPage } from "../../src/data/queries/monster";
import { DEFAULT_ASSUMPTIONS } from "../../src/domain/assumptions";
import { DEFAULT_FILTERS } from "../../src/domain/materialFilters";
import { rankQuests } from "../../src/domain/materialRanking";
import { openNodeDb } from "../support/nodeExecutor";
import { nodeFileOps } from "../support/nodeFileOps";

const REAL = join(import.meta.dirname, "..", "..", "..", "data", "mh4u.game.db");

describe.skipIf(!existsSync(REAL))("vraie base MH4U", () => {
  let db: GameDb;
  beforeAll(async () => {
    db = await openGameDb(REAL, nodeFileOps, async (p) => openNodeDb(p, { readOnly: true }));
  });
  afterAll(async () => {
    await db.close();
  });

  it("Rubis Rathalos : des quêtes de rang G, une chance non nulle, un scénario capture", async () => {
    const s = (await loadMaterialSources(db, "mh4u:item:695"))!;
    expect(s.item.nameFr).toBe("Rubis Rathalos");
    const ranked = rankQuests(s.quests, DEFAULT_FILTERS, DEFAULT_ASSUMPTIONS);
    expect(ranked.length).toBeGreaterThan(5);
    expect(ranked.some((r) => r.quest.rank === "G")).toBe(true);
    expect(ranked[0].result.chance).toBeGreaterThan(0);
    expect(ranked.some((r) => r.result.otherChance !== null)).toBe(true);
  });

  it("Fatalis : non capturable, découpes du corps renseignées", async () => {
    const m = (await loadMonsterPage(db, "mh4u:monster:104"))!;
    expect(m.capturable).toBe(false);
    expect(m.bodyCarves).toBeGreaterThan(3);
  });

  it("Rathalos : drops sur les trois rangs, faiblesses connues", async () => {
    const m = (await loadMonsterPage(db, "mh4u:monster:72"))!;
    expect(m.drops.map((d) => d.rank)).toEqual(["LR", "HR", "G"]);
    expect(m.weaknesses.length).toBeGreaterThan(0);
    expect(m.breakableParts.length).toBeGreaterThan(0);
  });
});
```

Run: `npm test -- realDb` → PASS (la vraie base v3 existe depuis la Task 1).

- [ ] **Step 2 : tests de bout en bout**

```ts
// app/tests/e2e/encyclopedia.spec.ts
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { launchApp, makeTempDir, removeTempDirs } from "./harness";

test.afterEach(removeTempDirs);

const DATA = join(import.meta.dirname, "..", "..", "..", "data");

async function launch(userDir = makeTempDir("mhapp-user-")) {
  const app = await launchApp({ dataDir: DATA, userDir });
  await expect(app.page.locator(".home")).toBeVisible();
  return app;
}

async function open(page: Page, query: string, expected: string) {
  await page.keyboard.press("Control+K");
  await page.getByTestId("search-input").fill(query);
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("entity-name")).toHaveText(expected);
}

test("fiche monstre : onglets et rangs", async () => {
  const app = await launch();
  try {
    await open(app.page, "rathalos", "Rathalos");
    await expect(app.page.getByTestId("monster-page")).toBeVisible();
    await expect(app.page.getByTestId("weakness-dragon")).toBeVisible();
    await app.page.getByTestId("tab-hitzones").click();
    await expect(app.page.getByTestId("hitzones")).toBeVisible();
    await app.page.getByTestId("tab-drops").click();
    await app.page.getByTestId("rank-HR").click();
    await expect(app.page.getByTestId("rank-HR")).toHaveAttribute("aria-selected", "true");
    await expect(app.page.getByTestId("drop-group").first()).toBeVisible();
    await app.page.getByTestId("tab-items").click();
    await expect(app.page.getByTestId("item-pitfall_trap")).toBeVisible();
  } finally {
    await app.close();
  }
});

test("« Où l'obtenir » : filtre, réinitialisation et mémorisation après redémarrage", async () => {
  const userDir = makeTempDir("mhapp-user-");
  let app = await launch(userDir);
  try {
    await open(app.page, "rubis rathalos", "Rubis Rathalos");
    await expect(app.page.getByTestId("quest-card").first()).toBeVisible();
    const event = app.page.getByTestId("filter-hub-event");
    await expect(event).toHaveAttribute("aria-pressed", "true");
    await event.click();
    await expect(event).toHaveAttribute("aria-pressed", "false");
    await app.page.getByTestId("filters-reset").click();
    await expect(event).toHaveAttribute("aria-pressed", "true");
    await event.click();
    await expect(event).toHaveAttribute("aria-pressed", "false");
  } finally {
    await app.close();
  }
  app = await launch(userDir);
  try {
    await open(app.page, "rubis rathalos", "Rubis Rathalos");
    await expect(app.page.getByTestId("filter-hub-event")).toHaveAttribute("aria-pressed", "false");
  } finally {
    await app.close();
  }
});

test("une hypothèse modifiée change le % affiché ; une saisie invalide est refusée", async () => {
  const app = await launch();
  try {
    await open(app.page, "rubis rathalos", "Rubis Rathalos");
    await expect(app.page.getByTestId("quest-chance").first()).toBeVisible();
    // Toutes les chances affichées : la première carte peut être à 100 % (récompense garantie).
    const chances = async () => (await app.page.getByTestId("quest-chance").allTextContents()).join("|");
    const before = await chances();
    await app.page.getByTestId("open-assumptions").click();
    await expect(app.page.getByTestId("assumptions-panel")).toBeVisible();
    await app.page.getByTestId("assumption-captures").fill("10");
    await app.page.getByTestId("assumption-boxLines").fill("10");
    await expect.poll(chances).not.toBe(before);
    const after = await chances();
    await app.page.getByTestId("assumption-captures").fill("50");
    await expect(app.page.getByTestId("assumption-captures")).toHaveAttribute("aria-invalid", "true");
    expect(await chances()).toBe(after);
    await app.page.getByTestId("assumptions-close").click();
    await expect(app.page.getByTestId("assumptions-panel")).toHaveCount(0);
  } finally {
    await app.close();
  }
});
```

Run (dans `app/`) : `npm run test:e2e` → PASS (tous les tests, anciens et nouveaux).

- [ ] **Step 3 : documentation**

Dans la spec `docs/superpowers/specs/2026-11-10-encyclopedie-drops-design.md`, ajouter une section finale `## Écarts d'implémentation` qui liste chaque écart constaté pendant les tâches (y compris « aucun » s'il n'y en a pas) et les valeurs `body_carves` retenues avec leur source.
Dans `README.md`, section des tests : mentionner que `npm test` inclut des tests sur la vraie base (`app/tests/unit/realDb.test.ts`), sautés si `data/mh4u.game.db` n'existe pas, et que la base doit être reconstruite (`python -m pipeline build mh4u --offline`) après le passage au schéma v3.

- [ ] **Step 4 : vérification complète**

Run, à la racine : `.venv/Scripts/python -m pytest pipeline -q`
Run, dans `app/` : `npm test`, `npm run typecheck`, `npm run test:e2e`
Expected: tout passe ; noter les nombres de tests dans le message de commit.

- [ ] **Step 5 : commit**

```bash
git add app/tests docs README.md
git commit -m "test: vraie base et parcours de bout en bout de l'encyclopédie ; documentation

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

## Couverture de la spec (auto-relecture)

| Spec | Tâche |
|---|---|
| 1. Moteur : tirages par type, formules, repas, scénarios, intrus, boîte `sub`, % inconnu, conseils, espérance, nombre de quêtes | 3, 4 |
| 1. Petits monstres (1 découpe, non capturables, hors filtre « 1 seul monstre ») | 6 (requête), 7 (filtre) |
| 2. Schéma v3 `body_carves`, corrections sourcées, LIRE_LES_DONNEES | 1 |
| 2. Déductions (type de source, capturable, cassable, faiblesses, hitzones, statuts) | 5, 6 |
| 2. Requêtes typées `monster.ts`, `materialSources.ts` | 5, 6 |
| 2. Base de test enrichie | 2 |
| 2. Réglages perso par jeu | 8 |
| 3. Fiche monstre (en-tête, phases, cassables, non capturable, onglets, rangs, hitzones, objets et statuts) et registre de routes | 9 |
| 4. Fiche objet, filtres mémorisés, Réinitialiser, cartes, pagination, cas vides, bandeau JP | 7, 10 |
| 5. Panneau des hypothèses (bornes, badge estimation, valeurs par défaut, recalcul immédiat) | 3, 10 |
| 6. Erreurs (saisie, réglages illisibles, SQL, base v2) | 3, 7, 8, 9, 10, 2 |
| 7. Tests (moteur, requêtes, pipeline, vraie base, e2e) | 1 à 11 |
