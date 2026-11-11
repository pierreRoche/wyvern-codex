# Arbres de forge et collection (sous-projet 3) — Plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Un écran « Collection » : arbres d'armes en graphe horizontal et armures par set, cases « forgée » / « objectif », chemin et matériaux de chaque objectif, liste de courses, progression en %.

**Architecture:** Le pipeline ajoute une table de recettes commune (armes et armures), le coût des armures et les sets d'armure récupérés sur Kiranico (schéma v5). L'appli charge ces données en mémoire par des requêtes typées, calcule mise en page, chemins, liste de courses et pourcentages dans des modules purs, et enregistre la progression dans la table `progress` de `user.db`.

**Tech Stack:** Python 3.14 (pipeline, pytest), Tauri 2, React 19, TypeScript 6, Vitest 5, Playwright 1.65 (WebView2 CDP), `node:sqlite` dans les tests.

**Spec :** [docs/superpowers/specs/2026-11-11-forge-collection-design.md](../specs/2026-11-11-forge-collection-design.md) ; contrat de données : [pipeline/schema/LIRE_LES_DONNEES.md](../../../pipeline/schema/LIRE_LES_DONNEES.md).

## Global Constraints

- Windows. Commandes npm dans `app/`, pipeline à la racine avec `.venv/Scripts/python`. Si `cargo` n'est pas dans le PATH (e2e) : `export PATH="/c/Users/Pierre Roche/.cargo/bin:$PATH"` (Git Bash).
- Textes de l'interface, messages et commentaires en français.
- Requêtes SQL : paramètres numérotés `?1`, `?2`… (jamais `$1`). La base de jeu n'est jamais écrite par l'appli.
- `schema_version` après ce plan : `5`.
- Kiranico : pages mises en cache (`pipeline/sources/mh4u/kiranico/`), au plus une requête par seconde, usage personnel ; aucune donnée personnelle envoyée.
- Progression perso : table existante `progress(entity_id, state, updated_at)` de `user.db`, sans migration ; `state` ∈ `forged`, `goal` ; ligne absente = ni l'un ni l'autre ; identifiants stables (`mh4u:weapon:…`, `mh4u:armor:…`).
- Contenu `jp_only = 1` masqué par défaut et non compté dans les %, sauf si « Afficher le contenu masqué » est coché.
- Chaque message de commit se termine par `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Ne jamais commiter `.superpowers/`, `data/` ni `pipeline/sources/`. `app/tests/fixtures/test.game.db` est versionnée (régénérée par `python -m pipeline build-fixture app/tests/fixtures/test.game.db`).

## Faits établis (2026-11-11)

- `weapons.parent_id` donne les arbres : 400 armes racines pour 2 324 armes ; 212 armes ont aussi une recette `create` en milieu d'arbre (233 dans GHS brut : 21 améliorations y sont stockées par erreur en `create`, avec l'arme parente en matériau et le prix dans `creation_cost` ; le pipeline les reclasse en `upgrade`).
- Les recettes d'amélioration GHS listent l'**arme parente comme matériau** (1 891 lignes `upgrade` dont `item_id` = `mh4u:item:<numéro du parent>`) : elle est exclue de la table `recipes`.
- Recettes d'armure : `components` GHS dont `created_item_id` est une armure, toutes de type `Create`. Prix de forge d'une armure : `items.buy` GHS de l'objet de même numéro.
- Armure : `hunter_type` ∈ `Blade`, `Gunner`, `Both`, `''` ; `gender` ∈ `Male`, `Female`, `Both`, `''`.
- Sets : page Kiranico `/fr/mh4u/armure/ensemble/tout`, 643 blocs ; chaque bloc a un lien `…/fr/mh4u/armure?a=<ids>` (1 à 5 identifiants Kiranico) ; identifiant GHS de la pièce = identifiant Kiranico + **1913** (vérifié : Gore Artilleur 322–326 ↔ 2235–2239, Rathalos Lame 327 ↔ 2240). Les blocs n'ont pas de nom de set : le nom est déduit des noms des pièces.

## Carte des fichiers

| Fichier | Rôle |
|---|---|
| `pipeline/schema/game_schema.sql`, `pipeline/schema/__init__.py` | schéma v5 : `recipes`, `armor_sets`, `armor.set_id`, `armor.creation_cost` |
| `pipeline/importers/mh4u/ghs.py` | recettes d'armure, coût d'armure, copie des recettes d'armes |
| `pipeline/importers/mh4u/armor_sets.py` | lecture de la page Kiranico des sets, noms, rangs, rattachement |
| `pipeline/importers/mh4u/importer.py`, `pages.py` | récupération de la page des sets |
| `app/src/data/queries/forge.ts`, `armorSets.ts` | données de la collection |
| `app/src/data/userDb.ts`, `app/src/state/useProgress.ts` | lecture et écriture de la progression |
| `app/src/domain/forgeLayout.ts`, `forgePath.ts`, `shoppingList.ts`, `collectionStats.ts` | logique pure |
| `app/src/modules/collection/*` | écrans |

---

### Task 1 : Pipeline — schéma v5, recettes communes, coût des armures

**Files:**
- Modify: `pipeline/schema/game_schema.sql`, `pipeline/schema/__init__.py`, `pipeline/importers/mh4u/ghs.py`, `pipeline/fixture_db.py`, `pipeline/schema/LIRE_LES_DONNEES.md`, `app/src/data/gameDb.ts`, `app/scripts/prepare-game-db.mjs`
- Test: `pipeline/tests/test_schema.py`, `pipeline/tests/test_ghs_loader.py`, `pipeline/tests/test_fixture_db.py`, `pipeline/tests/test_real_mh4u.py`, `app/tests/unit/gameDb.test.ts`, `app/tests/e2e/errors.spec.ts`
- Regenerate: `app/tests/fixtures/test.game.db`

**Interfaces:**
- Produces : table `recipes(entity_id, kind, item_id, quantity)` (`kind` ∈ `create`, `upgrade`), clé primaire `(entity_id, kind, item_id)` ; table `armor_sets(id, name_fr, name_en, rank, hunter_type, rarity)` ; colonnes `armor.set_id` et `armor.creation_cost` ; `SCHEMA_VERSION = 5`.
- Produces (base de test) : arbre de volto-haches `mh4u:weapon:6634` (racine, créable, 1 000 z) → `6635` (amélioration, 2 000 z) et `6634` → `9002` « Lame test feu » (amélioration, 3 000 z) → `9003` « Lame test feu + » (amélioration 5 000 z **et** création directe 20 000 z) ; set `mh4u:armor_set:1` « Test » (Lame, rang HR, pièces `mh4u:armor:9100`–`9104`) et set `mh4u:armor_set:2` « Test » (Artilleur, pièces `9105`–`9109`, dont `9109` réservée aux femmes) ; pièce `mh4u:armor:1914` sans set.

- [ ] **Step 1 : schéma**

Dans `pipeline/schema/game_schema.sql` :
- table `armor` : ajouter après `jp_only` : `, set_id TEXT REFERENCES armor_sets(id), creation_cost INTEGER` (déplacer la création de `armor_sets` avant celle d'`armor`) ;
- ajouter :

```sql
CREATE TABLE armor_sets (
  id TEXT PRIMARY KEY,
  name_fr TEXT NOT NULL,
  name_en TEXT NOT NULL,
  rank TEXT NOT NULL,
  hunter_type TEXT NOT NULL,
  rarity INTEGER
);

-- Recettes de forge communes aux armes et aux armures (les armes restent aussi dans weapon_recipes).
-- Les recettes d'amélioration n'incluent pas l'arme parente.
CREATE TABLE recipes (
  entity_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('create', 'upgrade')),
  item_id TEXT NOT NULL REFERENCES items(id),
  quantity INTEGER NOT NULL,
  PRIMARY KEY (entity_id, kind, item_id)
);
```

`pipeline/schema/__init__.py` : `SCHEMA_VERSION = 5`. Mettre à jour les attentes : `test_schema.py` (`test_schema_version_is_5`, `== 5`, `"recipes"` et `"armor_sets"` dans `EXPECTED_TABLES`), `test_fixture_db.py` (`== "5"`), `test_real_mh4u.py` (`== "5"`), `app/src/data/gameDb.ts` (`"5"`), `app/tests/unit/gameDb.test.ts` (`toBe("5")`), `app/scripts/prepare-game-db.mjs` (`"5"`), `app/tests/e2e/errors.spec.ts` (`"attendu 5"`).

- [ ] **Step 2 : tests du chargement GHS**

Ajouter à `pipeline/tests/test_ghs_loader.py` (le fixture `loaded` charge `ghs_mini.sql`) :

```python
def test_recettes_communes(loaded):
    conn, _ = loaded
    rows = conn.execute("SELECT entity_id, kind, item_id, quantity FROM recipes ORDER BY entity_id, kind, item_id").fetchall()
    # 6634 : création (Minerai ×5) ; 6635 : amélioration, l'arme parente 6634 est exclue ; 1914 : armure (Éclat ×3).
    assert ("mh4u:weapon:6634", "create", "mh4u:item:3", 5) in rows
    assert ("mh4u:weapon:6635", "upgrade", "mh4u:item:1", 2) in rows
    assert not any(r[0] == "mh4u:weapon:6635" and r[2] == "mh4u:item:6634" for r in rows)
    assert ("mh4u:armor:1914", "create", "mh4u:item:1", 3) in rows


def test_cout_des_armures(ghs_conn, fr_names, maps):
    ghs_conn.execute("UPDATE items SET buy = 4500 WHERE _id = 1914")
    out, _ = _load(ghs_conn, fr_names, maps)
    assert one(out, "SELECT creation_cost FROM armor WHERE id = 'mh4u:armor:1914'")[0] == 4500
```

Ajouter à `pipeline/tests/test_fixture_db.py` :

```python
def test_fixture_collection(tmp_path):
    out = tmp_path / "t.db"
    build_fixture_db(out)
    conn = sqlite3.connect(out)
    one = lambda sql: conn.execute(sql).fetchone()[0]
    assert one("SELECT parent_id FROM weapons WHERE id = 'mh4u:weapon:9003'") == "mh4u:weapon:9002"
    assert one("SELECT COUNT(*) FROM recipes WHERE entity_id = 'mh4u:weapon:9003'") == 3
    assert one("SELECT COUNT(*) FROM armor WHERE set_id = 'mh4u:armor_set:2'") == 5
    assert one("SELECT gender FROM armor WHERE id = 'mh4u:armor:9109'") == "Female"
    assert one("SELECT set_id FROM armor WHERE id = 'mh4u:armor:1914'") is None
    conn.close()
```

Run: `.venv/Scripts/python -m pytest pipeline/tests/test_ghs_loader.py pipeline/tests/test_fixture_db.py pipeline/tests/test_schema.py -q` → FAIL.

- [ ] **Step 3 : chargement GHS**

Dans `pipeline/importers/mh4u/ghs.py` :
- `armor_and_decorations` : ajouter `i.buy` à la requête des armures et `"creation_cost": self.int_field("armor", row_id, "creation_cost", buy)` à l'insertion ;
- `recipes` : à la fin, copier les recettes d'armes dans `recipes`, sans l'arme parente, puis charger les recettes d'armure :

```python
        # Table commune : recettes d'armes sans l'arme parente (listée comme matériau par GHS).
        self.out.execute(
            "INSERT INTO recipes (entity_id, kind, item_id, quantity) "
            "SELECT r.weapon_id, r.kind, r.item_id, SUM(r.quantity) FROM weapon_recipes r "
            "JOIN weapons w ON w.id = r.weapon_id "
            "WHERE r.kind IN ('create', 'upgrade') "
            "AND NOT (r.kind = 'upgrade' AND w.parent_id IS NOT NULL "
            "         AND r.item_id = 'mh4u:item:' || substr(w.parent_id, 13)) "
            "GROUP BY r.weapon_id, r.kind, r.item_id")
```

et une méthode `armor_recipes`, appelée dans `load` après `armor_and_decorations()` :

```python
    def armor_recipes(self) -> None:
        rows = self.ghs.execute(
            "SELECT x.created_item_id, x.component_item_id, SUM(x.quantity) FROM components x "
            "JOIN armor a ON a._id = x.created_item_id WHERE x.type = 'Create' "
            "GROUP BY x.created_item_id, x.component_item_id")
        for armor_id, item_id, quantity in rows:
            self.out.execute("INSERT INTO recipes (entity_id, kind, item_id, quantity) VALUES (?, 'create', ?, ?)",
                             (sid("armor", armor_id), sid("item", item_id), quantity))
```

(`'mh4u:weapon:'` fait 12 caractères : `substr(w.parent_id, 13)` donne le numéro. Si `self.insert` impose un format différent, utiliser `self.insert` à la place de l'`execute` direct.)

- [ ] **Step 4 : base de test**

Dans `pipeline/fixture_db.py`, ajouter à `APP_STATEMENTS` (adapter les colonnes obligatoires d'après `CREATE TABLE`, sans changer les valeurs) :

```python
    "UPDATE weapons SET creation_cost = 1000 WHERE id = 'mh4u:weapon:6634'",
    "UPDATE weapons SET upgrade_cost = 2000 WHERE id = 'mh4u:weapon:6635'",
    "INSERT INTO weapons (id, name_fr, name_en, weapon_type, parent_id, rarity, attack, creation_cost, upgrade_cost) VALUES "
    "('mh4u:weapon:9002', 'Lame test feu', 'Fire test blade', 'charge_blade', 'mh4u:weapon:6634', 2, 300, NULL, 3000), "
    "('mh4u:weapon:9003', 'Lame test feu +', 'Fire test blade+', 'charge_blade', 'mh4u:weapon:9002', 3, 350, 20000, 5000)",
    "INSERT INTO recipes (entity_id, kind, item_id, quantity) VALUES "
    "('mh4u:weapon:9002', 'upgrade', 'mh4u:item:2', 3), "
    "('mh4u:weapon:9003', 'upgrade', 'mh4u:item:1', 1), ('mh4u:weapon:9003', 'upgrade', 'mh4u:item:2', 1), "
    "('mh4u:weapon:9003', 'create', 'mh4u:item:3', 10), "
    "('mh4u:armor:9100', 'create', 'mh4u:item:2', 2)",
    "INSERT INTO armor_sets (id, name_fr, name_en, rank, hunter_type, rarity) VALUES "
    "('mh4u:armor_set:1', 'Test', 'Test', 'HR', 'Blade', 5), ('mh4u:armor_set:2', 'Test', 'Test', 'HR', 'Gunner', 5)",
```

puis, à la fin de `APP_STATEMENTS`, les dix pièces (une instruction générée en Python) :

```python
SLOTS = ("Head", "Body", "Arms", "Waist", "Legs")
APP_STATEMENTS.append(
    "INSERT INTO armor (id, name_fr, name_en, slot, rarity, gender, hunter_type, slots, jp_only, set_id, creation_cost) VALUES "
    + ", ".join(
        f"('mh4u:armor:{9100 + i}', 'Pièce test {i}', 'Test piece {i}', '{SLOTS[i % 5]}', 5, "
        f"'{'Female' if i == 9 else 'Both'}', '{'Blade' if i < 5 else 'Gunner'}', 0, 0, "
        f"'mh4u:armor_set:{1 if i < 5 else 2}', {4000 if i == 0 else 1000})"
        for i in range(10)))
```

Régénérer : `.venv/Scripts/python -m pipeline build-fixture app/tests/fixtures/test.game.db`.

- [ ] **Step 5 : documentation**

Dans `pipeline/schema/LIRE_LES_DONNEES.md` : section « Recettes et sets d'armure » (table `recipes`, arme parente exclue des améliorations, `armor.creation_cost` = prix de forge, `armor_sets`/`armor.set_id` remplis à la Task 2), et version 5.

- [ ] **Step 6 : vérifier**

Run: `.venv/Scripts/python -m pytest pipeline -q -m "not real"` → PASS ; dans `app/` : `npm test`, `npm run typecheck` → PASS (sauf `app/tests/unit/realDb.test.ts`, en échec jusqu'à la reconstruction de la vraie base en Task 2 : le noter dans le rapport). Ne pas lancer les e2e ni reconstruire la vraie base.

- [ ] **Step 7 : commit**

```bash
git add pipeline app/src/data/gameDb.ts app/scripts/prepare-game-db.mjs app/tests
git commit -m "feat(pipeline): recettes communes armes et armures, coût des armures (schéma v5)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2 : Pipeline — sets d'armure depuis Kiranico

**Files:**
- Create: `pipeline/importers/mh4u/armor_sets.py`, `pipeline/tests/test_armor_sets.py`
- Modify: `pipeline/importers/mh4u/pages.py`, `pipeline/importers/mh4u/importer.py`, `pipeline/tests/test_real_mh4u.py`, `pipeline/schema/LIRE_LES_DONNEES.md`

**Interfaces:**
- Consumes: schéma v5 (Task 1).
- Produces: `PAGES["armor_sets_fr"] = "/fr/mh4u/armure/ensemble/tout"` ; `parse_armor_set_ids(html) -> list[list[int]]` ; `set_name_fr(names) -> str` ; `set_name_en(names) -> str` ; `rank_of_rarity(rarity) -> str` ; `load_armor_sets(conn, html, report) -> None` ; constante `KIRANICO_ARMOR_OFFSET = 1913`.

- [ ] **Step 1 : tests**

```python
# pipeline/tests/test_armor_sets.py
import sqlite3

import pytest

from pipeline.importers.mh4u.armor_sets import (
    KIRANICO_ARMOR_OFFSET, load_armor_sets, parse_armor_set_ids, rank_of_rarity, set_name_en, set_name_fr,
)
from pipeline.report import Report
from pipeline.schema import create_schema

HTML = """
<a target="_blank" href="https://kiranico.com/fr/mh4u/armure?a=1,2"> Créateur d'armure </a>
<a href="https://kiranico.com/fr/mh4u/armure/tete/heaume-rathalos">Heaume Rathalos</a>
<a target="_blank" href="https://kiranico.com/fr/mh4u/armure?a=3"> Créateur d'armure </a>
"""


def test_lecture_des_blocs():
    assert parse_armor_set_ids(HTML) == [[1, 2], [3]]
    assert KIRANICO_ARMOR_OFFSET == 1913


def test_noms_de_set():
    assert set_name_fr(["Heaume Rathalos", "Cotte Rathalos", "Grèves Rathalos"]) == "Rathalos"
    assert set_name_fr(["Casque de cuir", "Veste de cuir"]) == "Cuir"
    assert set_name_fr(["Casque Rathalos X", "Cotte Rathalos X"]) == "Rathalos X"
    assert set_name_fr(["Seul"]) == "Seul"
    assert set_name_fr(["Abc", "Def"]) == "Abc"
    assert set_name_en(["Rathalos Helm", "Rathalos Mail"]) == "Rathalos"
    assert set_name_en(["Leather Headgear"]) == "Leather Headgear"


def test_rang_selon_rarete():
    assert [rank_of_rarity(r) for r in (1, 3, 4, 7, 8, 10, None)] == ["LR", "LR", "HR", "HR", "G", "G", "LR"]


@pytest.fixture
def conn():
    c = sqlite3.connect(":memory:")
    create_schema(c)
    pieces = [
        (1914, "Heaume Rathalos", "Rathalos Helm", "Head", 3, "Blade"),
        (1915, "Cotte Rathalos", "Rathalos Mail", "Body", 3, "Blade"),
        (1916, "Calot Gore", "Gore Cap", "Head", 5, "Gunner"),
    ]
    for n, fr, en, slot, rarity, hunter in pieces:
        c.execute("INSERT INTO armor (id, name_fr, name_en, slot, rarity, gender, hunter_type) VALUES (?, ?, ?, ?, ?, 'Both', ?)",
                  (f"mh4u:armor:{n}", fr, en, slot, rarity, hunter))
    yield c
    c.close()


def test_rattachement(conn):
    report = Report()
    load_armor_sets(conn, HTML, report)
    sets = conn.execute("SELECT id, name_fr, name_en, rank, hunter_type, rarity FROM armor_sets ORDER BY id").fetchall()
    assert sets == [("mh4u:armor_set:1", "Rathalos", "Rathalos", "LR", "Blade", 3),
                    ("mh4u:armor_set:3", "Calot Gore", "Gore Cap", "HR", "Gunner", 5)]
    assert conn.execute("SELECT set_id FROM armor WHERE id = 'mh4u:armor:1915'").fetchone()[0] == "mh4u:armor_set:1"
    assert report.errors == []


def test_piece_absente_et_type_mixte(conn):
    conn.execute("UPDATE armor SET hunter_type = 'Gunner' WHERE id = 'mh4u:armor:1915'")
    report = Report()
    load_armor_sets(conn, HTML + '<a href="https://kiranico.com/fr/mh4u/armure?a=999">x</a>', report)
    assert any("mh4u:armor_set:1" in e and "type" in e for e in report.errors)
    assert any("999" in w for w in report.warnings)


def test_pieces_sans_set_signalees(conn):
    report = Report()
    load_armor_sets(conn, '<a href="https://kiranico.com/fr/mh4u/armure?a=1">x</a>', report)
    assert any("sans set" in w and "mh4u:armor:1916" in w for w in report.warnings)
```

(Si `Report.warn` regroupe les avertissements par catégorie et que `report.warnings` ne contient pas le texte détaillé, lire `pipeline/report.py` et adapter l'assertion à la structure réelle, sans retirer la vérification.)

Run: `.venv/Scripts/python -m pytest pipeline/tests/test_armor_sets.py -q` → FAIL.

- [ ] **Step 2 : module**

```python
# pipeline/importers/mh4u/armor_sets.py
"""Sets d'armure MH4U : page Kiranico « ensemble/tout », un bloc par set (identifiants Kiranico des pièces)."""
import re
import sqlite3

from pipeline.report import Report

KIRANICO_ARMOR_OFFSET = 1913  # identifiant GHS d'une pièce = identifiant Kiranico + 1913
_BLOCK = re.compile(r"/mh4u/armure\?a=([0-9,]+)")
_ARTICLES = re.compile(r"^(de la |de l'|de |du |des |d')", re.IGNORECASE)


def parse_armor_set_ids(html: str) -> list[list[int]]:
    return [[int(x) for x in m.group(1).split(",") if x] for m in _BLOCK.finditer(html)]


def _common(words: list[list[str]], from_end: bool) -> list[str]:
    out: list[str] = []
    for column in zip(*[(w[::-1] if from_end else w) for w in words]):
        if len(set(column)) != 1:
            break
        out.append(column[0])
    return out[::-1] if from_end else out


def set_name_fr(names: list[str]) -> str:
    """Suffixe commun des noms de pièces (« Heaume Rathalos », « Cotte Rathalos » → « Rathalos »)."""
    if len(names) < 2:
        return names[0] if names else ""
    common = " ".join(_common([n.split() for n in names], from_end=True))
    common = _ARTICLES.sub("", common).strip()
    return common[:1].upper() + common[1:] if common else names[0]


def set_name_en(names: list[str]) -> str:
    """Préfixe commun des noms anglais (« Rathalos Helm », « Rathalos Mail » → « Rathalos »)."""
    if len(names) < 2:
        return names[0] if names else ""
    common = " ".join(_common([n.split() for n in names], from_end=False))
    return common or names[0]


def rank_of_rarity(rarity) -> str:
    """MH4U : rareté 1–3 rang inférieur, 4–7 rang supérieur, 8 et plus rang G."""
    if rarity is None or rarity <= 3:
        return "LR"
    return "HR" if rarity <= 7 else "G"


def load_armor_sets(conn: sqlite3.Connection, html: str, report: Report) -> None:
    for block in parse_armor_set_ids(html):
        pieces = []
        for kid in block:
            piece_id = f"mh4u:armor:{kid + KIRANICO_ARMOR_OFFSET}"
            row = conn.execute("SELECT id, name_fr, name_en, rarity, hunter_type FROM armor WHERE id = ?",
                               (piece_id,)).fetchone()
            if row is None:
                report.warn(f"Set Kiranico : pièce {kid} ({piece_id}) absente de la base", "Sets d'armure")
                continue
            pieces.append(row)
        if not pieces:
            continue
        set_id = f"mh4u:armor_set:{block[0]}"
        types = {p[4] or "Both" for p in pieces}
        if len(types) > 1:
            report.error(f"Set d'armure {set_id} : pièces de type mixte {sorted(types)}")
        rarity = max((p[3] for p in pieces if p[3] is not None), default=None)
        conn.execute(
            "INSERT INTO armor_sets (id, name_fr, name_en, rank, hunter_type, rarity) VALUES (?, ?, ?, ?, ?, ?)",
            (set_id, set_name_fr([p[1] for p in pieces]), set_name_en([p[2] for p in pieces]),
             rank_of_rarity(rarity), sorted(types)[0], rarity))
        conn.executemany("UPDATE armor SET set_id = ? WHERE id = ?", [(set_id, p[0]) for p in pieces])
    for (piece_id,) in conn.execute("SELECT id FROM armor WHERE set_id IS NULL ORDER BY id"):
        report.warn(f"Pièce d'armure sans set : {piece_id}", "Sets d'armure")
    conn.commit()
```

- [ ] **Step 3 : branchement**

- `pipeline/importers/mh4u/pages.py` : `PAGES["armor_sets_fr"] = "/fr/mh4u/armure/ensemble/tout"`.
- `pipeline/importers/mh4u/importer.py` : dans `fetch`, `self.client.get(PAGES["armor_sets_fr"])` ; dans `load`, après `load_ghs(...)` (la connexion GHS peut être fermée), `load_armor_sets(conn, self.client.get(PAGES["armor_sets_fr"]), report)`.
- Les corrections (`pipeline/corrections/mh4u.yaml`, `fixes` sur `armor.set_id` ou `armor_sets.name_fr`) s'appliquent après le chargement : c'est le moyen de corriger un set mal rattaché ou mal nommé.

- [ ] **Step 4 : tests sur la vraie base**

Ajouter à `pipeline/tests/test_real_mh4u.py` :

```python
def test_sets_armure(db):
    (orphans,) = one(db, "SELECT COUNT(*) FROM armor WHERE set_id IS NULL AND jp_only = 0")
    assert orphans == 0
    types = {r[0] for r in db.execute("SELECT s.hunter_type FROM armor_sets s WHERE s.name_fr = 'Rathalos'")}
    assert {"Blade", "Gunner"} <= types
    (sets,) = one(db, "SELECT COUNT(*) FROM armor_sets")
    assert sets > 500


def test_recettes_armure_et_cout(db):
    (n,) = one(db, "SELECT COUNT(DISTINCT entity_id) FROM recipes WHERE entity_id LIKE 'mh4u:armor:%'")
    assert n > 2500
    (parent,) = one(db, "SELECT COUNT(*) FROM recipes r JOIN weapons w ON w.id = r.entity_id "
                        "WHERE r.kind = 'upgrade' AND r.item_id = 'mh4u:item:' || substr(w.parent_id, 13)")
    assert parent == 0
```

Si `orphans` n'est pas 0, regarder les pièces concernées : pièces DLC ou absentes de Kiranico → ajouter un set par correction si un regroupement évident existe, sinon assouplir le test en listant explicitement les identifiants tolérés (avec un commentaire), jamais en supprimant la vérification. Si le set Rathalos s'appelle autrement (nom déduit), corriger le nom par correction ou adapter le test au nom réel en le justifiant.

- [ ] **Step 5 : reconstruire et vérifier**

La page est déjà en cache (récupérée le 2026-11-11). Run: `.venv/Scripts/python -m pipeline build mh4u --offline` → 0 erreur ; `.venv/Scripts/python -m pytest pipeline -q` ; dans `app/` : `npm test`, `npm run typecheck`, `npm run test:e2e` → PASS (vraie base en v5).

- [ ] **Step 6 : documentation et commit**

`LIRE_LES_DONNEES.md` : origine des sets (page Kiranico, décalage 1913, nom déduit, rang selon la rareté, corrections possibles).

```bash
git add pipeline
git commit -m "feat(pipeline): sets d'armure depuis Kiranico

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3 : Domaine — mise en page, chemins et liste de courses

**Files:**
- Create: `app/src/domain/forgeTypes.ts`, `app/src/domain/forgeLayout.ts`, `app/src/domain/forgePath.ts`, `app/src/domain/shoppingList.ts`
- Test: `app/tests/unit/forgeLayout.test.ts`, `app/tests/unit/forgePath.test.ts`

**Interfaces:**
- Produces:

```ts
// forgeTypes.ts
export type ProgressState = "forged" | "goal";
export type ProgressMap = ReadonlyMap<string, ProgressState>;
export interface RecipeLine { itemId: string; itemName: string; quantity: number }
export interface Recipes { create: RecipeLine[]; upgrade: RecipeLine[] }
export interface ForgeWeapon { id: string; nameFr: string; type: string; parentId: string | null; rarity: number | null; attack: number; jpOnly: boolean; creationCost: number | null; upgradeCost: number | null }
export type ArmorSlot = "Head" | "Body" | "Arms" | "Waist" | "Legs";
export interface ArmorPiece { id: string; nameFr: string; slot: string; hunterType: string; gender: string; rarity: number | null; jpOnly: boolean; setId: string | null; creationCost: number | null }
export interface ArmorSet { id: string; nameFr: string; rank: "LR" | "HR" | "G"; hunterType: string; rarity: number | null; pieces: ArmorPiece[] }
export interface PathStep { entityId: string; kind: "create" | "upgrade"; items: RecipeLine[]; zenny: number | null }
export interface ForgePath { goalId: string; startFrom: string | null; steps: PathStep[]; complete: boolean }
// forgeLayout.ts
export interface LayoutNode { id: string; col: number; row: number }
export interface LayoutEdge { from: string; to: string }
export interface TreeLayout { rootId: string; nodes: LayoutNode[]; edges: LayoutEdge[]; rows: number; cols: number }
export function layoutTrees(weapons: Pick<ForgeWeapon, "id" | "parentId">[]): TreeLayout[];
// forgePath.ts
export function weaponPath(goalId: string, weapons: ReadonlyMap<string, ForgeWeapon>, recipes: ReadonlyMap<string, Recipes>, progress: ProgressMap): ForgePath;
export function armorPath(piece: ArmorPiece, recipes: ReadonlyMap<string, Recipes>): ForgePath;
// shoppingList.ts
export interface ShoppingLine { itemId: string; itemName: string; quantity: number }
export interface ShoppingList { items: ShoppingLine[]; zenny: number; incomplete: string[] }
export function shoppingList(paths: ForgePath[]): ShoppingList;
```

- [ ] **Step 1 : tests**

```ts
// app/tests/unit/forgeLayout.test.ts
import { describe, expect, it } from "vitest";
import { layoutTrees } from "../../src/domain/forgeLayout";

describe("mise en page des arbres", () => {
  it("branches empilées sous le parent, profondeur en colonnes", () => {
    const trees = layoutTrees([
      { id: "A", parentId: null }, { id: "B", parentId: "A" }, { id: "C", parentId: "A" }, { id: "D", parentId: "B" },
      { id: "E", parentId: null },
    ]);
    expect(trees.map((t) => t.rootId)).toEqual(["A", "E"]);
    const a = trees[0];
    const pos = Object.fromEntries(a.nodes.map((n) => [n.id, [n.col, n.row]]));
    expect(pos).toEqual({ A: [0, 0], B: [1, 0], D: [2, 0], C: [1, 1] });
    expect(a.edges).toEqual([{ from: "A", to: "B" }, { from: "B", to: "D" }, { from: "A", to: "C" }]);
    expect([a.cols, a.rows]).toEqual([3, 2]);
    expect(trees[1]).toEqual({ rootId: "E", nodes: [{ id: "E", col: 0, row: 0 }], edges: [], rows: 1, cols: 1 });
  });
  it("parent absent de la liste (masqué) : l'arme devient racine", () => {
    expect(layoutTrees([{ id: "B", parentId: "X" }]).map((t) => t.rootId)).toEqual(["B"]);
  });
});
```

```ts
// app/tests/unit/forgePath.test.ts
import { describe, expect, it } from "vitest";
import type { ArmorPiece, ForgeWeapon, ProgressMap, Recipes } from "../../src/domain/forgeTypes";
import { armorPath, weaponPath } from "../../src/domain/forgePath";
import { shoppingList } from "../../src/domain/shoppingList";

const w = (id: string, parentId: string | null, creationCost: number | null, upgradeCost: number | null): ForgeWeapon =>
  ({ id, nameFr: id, type: "charge_blade", parentId, rarity: 1, attack: 100, jpOnly: false, creationCost, upgradeCost });
// A (créable) → B → C ; C est aussi créable directement ; A → D.
const WEAPONS = new Map([w("A", null, 1000, null), w("B", "A", null, 2000), w("C", "B", 9000, 3000), w("D", "A", null, 500)].map((x) => [x.id, x]));
const line = (itemId: string, quantity: number) => ({ itemId, itemName: itemId, quantity });
const RECIPES = new Map<string, Recipes>([
  ["A", { create: [line("ore", 5)], upgrade: [] }],
  ["B", { create: [], upgrade: [line("shard", 2)] }],
  ["C", { create: [line("gem", 1)], upgrade: [line("shard", 1), line("scale", 3)] }],
  ["D", { create: [], upgrade: [line("ore", 2)] }],
]);
const progress = (entries: [string, "forged" | "goal"][]): ProgressMap => new Map(entries);

describe("chemin d'un objectif", () => {
  it("depuis la dernière arme forgée de la lignée", () => {
    const p = weaponPath("C", WEAPONS, RECIPES, progress([["A", "forged"], ["C", "goal"]]));
    expect(p.startFrom).toBe("A");
    expect(p.steps.map((s) => [s.entityId, s.kind, s.zenny])).toEqual([["B", "upgrade", 2000], ["C", "upgrade", 3000]]);
    expect(p.complete).toBe(true);
  });
  it("sans arme forgée : création directe la plus proche de l'objectif", () => {
    const p = weaponPath("C", WEAPONS, RECIPES, progress([]));
    expect(p.startFrom).toBeNull();
    expect(p.steps.map((s) => [s.entityId, s.kind])).toEqual([["C", "create"]]);
    const d = weaponPath("D", WEAPONS, RECIPES, progress([]));
    expect(d.steps.map((s) => [s.entityId, s.kind])).toEqual([["A", "create"], ["D", "upgrade"]]);
  });
  it("objectif déjà forgé : aucun pas", () => {
    expect(weaponPath("B", WEAPONS, RECIPES, progress([["B", "forged"]])).steps).toEqual([]);
  });
  it("recette manquante : chemin incomplet", () => {
    const noRecipe = new Map(RECIPES);
    noRecipe.delete("B");
    expect(weaponPath("B", WEAPONS, noRecipe, progress([["A", "forged"]])).complete).toBe(false);
  });
  it("armure : une étape de création", () => {
    const piece: ArmorPiece = { id: "P", nameFr: "P", slot: "Head", hunterType: "Blade", gender: "Both", rarity: 1, jpOnly: false, setId: "S", creationCost: 400 };
    const p = armorPath(piece, new Map([["P", { create: [line("hide", 2)], upgrade: [] }]]));
    expect(p.steps).toEqual([{ entityId: "P", kind: "create", items: [line("hide", 2)], zenny: 400 }]);
    expect(armorPath({ ...piece, id: "Q" }, new Map()).complete).toBe(false);
  });
});

describe("liste de courses", () => {
  it("additionne les objectifs sans compter deux fois une étape commune", () => {
    const none = progress([]);
    const list = shoppingList([weaponPath("B", WEAPONS, RECIPES, none), weaponPath("D", WEAPONS, RECIPES, none)]);
    // B : créer A (ore 5, 1000) + améliorer B (shard 2, 2000) ; D : créer A (déjà compté) + améliorer D (ore 2, 500).
    expect(list.items).toEqual([line("ore", 7), line("shard", 2)]);
    expect(list.zenny).toBe(3500);
    expect(list.incomplete).toEqual([]);
  });
  it("signale les objectifs incomplets", () => {
    const list = shoppingList([{ goalId: "X", startFrom: null, steps: [], complete: false }]);
    expect(list.incomplete).toEqual(["X"]);
  });
});
```

Run: `npm test -- forgeLayout forgePath` → FAIL.

- [ ] **Step 2 : implémentation**

```ts
// app/src/domain/forgeTypes.ts
// (coller exactement les déclarations du bloc « Produces (forgeTypes.ts) » ci-dessus)
```

```ts
// app/src/domain/forgeLayout.ts
import type { ForgeWeapon } from "./forgeTypes";

export interface LayoutNode { id: string; col: number; row: number }
export interface LayoutEdge { from: string; to: string }
export interface TreeLayout { rootId: string; nodes: LayoutNode[]; edges: LayoutEdge[]; rows: number; cols: number }

/** Un arbre par arme racine ; colonne = profondeur ; les branches s'empilent sous leur parent (comme en jeu). */
export function layoutTrees(weapons: Pick<ForgeWeapon, "id" | "parentId">[]): TreeLayout[] {
  const ids = new Set(weapons.map((w) => w.id));
  const children = new Map<string, string[]>();
  const roots: string[] = [];
  for (const w of weapons) {
    if (w.parentId && ids.has(w.parentId)) {
      const list = children.get(w.parentId) ?? [];
      list.push(w.id);
      children.set(w.parentId, list);
    } else roots.push(w.id);
  }
  return roots.map((rootId) => {
    const nodes: LayoutNode[] = [];
    const edges: LayoutEdge[] = [];
    let nextRow = 0;
    let cols = 0;
    const visit = (id: string, col: number): number => {
      cols = Math.max(cols, col + 1);
      const kids = children.get(id) ?? [];
      let row = nextRow;
      if (kids.length === 0) nextRow += 1;
      kids.forEach((kid, i) => {
        edges.push({ from: id, to: kid });
        const kidRow = visit(kid, col + 1);
        if (i === 0) row = kidRow;
      });
      nodes.push({ id, col, row });
      return row;
    };
    visit(rootId, 0);
    nodes.sort((a, b) => a.col - b.col || a.row - b.row);
    return { rootId, nodes, edges, rows: nextRow, cols };
  });
}
```

Note : le test attend les nœuds dans l'ordre de l'objet `pos` (comparaison par clés : l'ordre n'importe pas) et `trees[1]` égal à `{ rootId, nodes, edges, rows, cols }` dans cet ordre de propriétés (indifférent pour `toEqual`).

```ts
// app/src/domain/forgePath.ts
import type { ArmorPiece, ForgePath, ForgeWeapon, PathStep, ProgressMap, Recipes } from "./forgeTypes";

/** Lignée de l'objectif vers la racine : [objectif, parent, grand-parent, …]. */
function lineage(goalId: string, weapons: ReadonlyMap<string, ForgeWeapon>): ForgeWeapon[] {
  const out: ForgeWeapon[] = [];
  let current = weapons.get(goalId);
  const seen = new Set<string>();
  while (current && !seen.has(current.id)) {
    seen.add(current.id);
    out.push(current);
    current = current.parentId ? weapons.get(current.parentId) : undefined;
  }
  return out;
}

export function weaponPath(goalId: string, weapons: ReadonlyMap<string, ForgeWeapon>, recipes: ReadonlyMap<string, Recipes>, progress: ProgressMap): ForgePath {
  const line = lineage(goalId, weapons);
  if (progress.get(goalId) === "forged") return { goalId, startFrom: goalId, steps: [], complete: true };
  const upgrade = (w: ForgeWeapon): PathStep => ({ entityId: w.id, kind: "upgrade", items: recipes.get(w.id)?.upgrade ?? [], zenny: w.upgradeCost });
  const create = (w: ForgeWeapon): PathStep => ({ entityId: w.id, kind: "create", items: recipes.get(w.id)?.create ?? [], zenny: w.creationCost });

  let steps: PathStep[];
  let startFrom: string | null = null;
  const forgedIndex = line.findIndex((w, i) => i > 0 && progress.get(w.id) === "forged");
  if (forgedIndex > 0) {
    startFrom = line[forgedIndex].id;
    steps = line.slice(0, forgedIndex).reverse().map(upgrade);
  } else {
    const creatable = line.findIndex((w) => (recipes.get(w.id)?.create.length ?? 0) > 0);
    const start = creatable >= 0 ? creatable : line.length - 1;
    steps = start >= 0 ? [create(line[start]), ...line.slice(0, start).reverse().map(upgrade)] : [];
  }
  return { goalId, startFrom, steps, complete: steps.every((s) => s.items.length > 0) && line.length > 0 };
}

export function armorPath(piece: ArmorPiece, recipes: ReadonlyMap<string, Recipes>): ForgePath {
  const items = recipes.get(piece.id)?.create ?? [];
  return { goalId: piece.id, startFrom: null, steps: [{ entityId: piece.id, kind: "create", items, zenny: piece.creationCost }], complete: items.length > 0 };
}
```

```ts
// app/src/domain/shoppingList.ts
import type { ForgePath } from "./forgeTypes";

export interface ShoppingLine { itemId: string; itemName: string; quantity: number }
export interface ShoppingList { items: ShoppingLine[]; zenny: number; incomplete: string[] }

export function shoppingList(paths: ForgePath[]): ShoppingList {
  const seen = new Set<string>();
  const totals = new Map<string, ShoppingLine>();
  let zenny = 0;
  for (const path of paths) {
    for (const step of path.steps) {
      const key = `${step.entityId}:${step.kind}`;
      if (seen.has(key)) continue;
      seen.add(key);
      zenny += step.zenny ?? 0;
      for (const item of step.items) {
        const current = totals.get(item.itemId);
        totals.set(item.itemId, { ...item, quantity: (current?.quantity ?? 0) + item.quantity });
      }
    }
  }
  return {
    items: [...totals.values()].sort((a, b) => a.itemName.localeCompare(b.itemName, "fr")),
    zenny,
    incomplete: paths.filter((p) => !p.complete).map((p) => p.goalId),
  };
}
```

- [ ] **Step 3 : vérifier et commiter**

Run: `npm test -- forgeLayout forgePath` → PASS ; `npm test`, `npm run typecheck` → PASS.

```bash
git add app/src/domain/forgeTypes.ts app/src/domain/forgeLayout.ts app/src/domain/forgePath.ts app/src/domain/shoppingList.ts app/tests/unit/forgeLayout.test.ts app/tests/unit/forgePath.test.ts
git commit -m "feat(app): mise en page des arbres, chemins d'objectif et liste de courses

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4 : Domaine — progression et profil d'armure

**Files:**
- Create: `app/src/domain/collectionStats.ts`
- Modify: `app/src/data/userDb.ts` (clé de réglage)
- Test: `app/tests/unit/collectionStats.test.ts`

**Interfaces:**
- Consumes: types de `forgeTypes.ts` (Task 3).
- Produces:

```ts
export interface Ratio { done: number; total: number; pct: number } // pct entier arrondi vers le bas, 0 si total = 0
export interface ArmorProfile { hunter: "Blade" | "Gunner" | "Both"; gender: "Male" | "Female" }
export const DEFAULT_PROFILE: ArmorProfile; // { hunter: "Both", gender: "Male" }
export function parseProfile(raw: string | null): { value: ArmorProfile; error: boolean };
export function ratio(done: number, total: number): Ratio;
export function pieceMatches(p: ArmorPiece, profile: ArmorProfile): boolean;
export function weaponStats(weapons: ForgeWeapon[], progress: ProgressMap, showHidden: boolean): { byType: Record<string, Ratio>; all: Ratio };
export function armorStats(sets: ArmorSet[], orphans: ArmorPiece[], progress: ProgressMap, profile: ArmorProfile, showHidden: boolean): { bySet: Record<string, Ratio>; all: Ratio };
// userDb.ts : GAME_SETTING_KEYS.armorProfile = "collection.armorProfile"
```

- [ ] **Step 1 : test**

```ts
// app/tests/unit/collectionStats.test.ts
import { describe, expect, it } from "vitest";
import { GAME_SETTING_KEYS } from "../../src/data/userDb";
import { armorStats, DEFAULT_PROFILE, parseProfile, pieceMatches, ratio, weaponStats } from "../../src/domain/collectionStats";
import type { ArmorPiece, ArmorSet, ForgeWeapon } from "../../src/domain/forgeTypes";

const w = (id: string, type: string, jpOnly = false): ForgeWeapon => ({ id, nameFr: id, type, parentId: null, rarity: 1, attack: 1, jpOnly, creationCost: null, upgradeCost: null });
const p = (id: string, hunterType: string, gender = "Both", jpOnly = false): ArmorPiece => ({ id, nameFr: id, slot: "Head", hunterType, gender, rarity: 1, jpOnly, setId: "S", creationCost: null });

describe("progression de la collection", () => {
  it("ratio", () => {
    expect(ratio(1, 3)).toEqual({ done: 1, total: 3, pct: 33 });
    expect(ratio(0, 0)).toEqual({ done: 0, total: 0, pct: 0 });
  });
  it("armes par type, contenu masqué exclu, objectifs non comptés comme forgés, identifiants inconnus ignorés", () => {
    const progress = new Map<string, "forged" | "goal">([["a", "forged"], ["b", "goal"], ["jp", "forged"], ["disparu", "forged"]]);
    const s = weaponStats([w("a", "hammer"), w("b", "hammer"), w("c", "lance"), w("jp", "lance", true)], progress, false);
    expect(s.byType).toEqual({ hammer: ratio(1, 2), lance: ratio(0, 1) });
    expect(s.all).toEqual(ratio(1, 3));
    expect(weaponStats([w("jp", "lance", true)], progress, true).all).toEqual(ratio(1, 1));
  });
  it("profil d'armure", () => {
    expect(DEFAULT_PROFILE).toEqual({ hunter: "Both", gender: "Male" });
    expect(pieceMatches(p("x", "Blade"), { hunter: "Gunner", gender: "Male" })).toBe(false);
    expect(pieceMatches(p("x", "Both"), { hunter: "Gunner", gender: "Male" })).toBe(true);
    expect(pieceMatches(p("x", ""), { hunter: "Gunner", gender: "Male" })).toBe(true);
    expect(pieceMatches(p("x", "Blade", "Female"), { hunter: "Both", gender: "Male" })).toBe(false);
    expect(pieceMatches(p("x", "Blade", "Female"), { hunter: "Blade", gender: "Female" })).toBe(true);
    expect(parseProfile(null)).toEqual({ value: DEFAULT_PROFILE, error: false });
    expect(parseProfile(JSON.stringify({ hunter: "Gunner", gender: "Female" }))).toEqual({ value: { hunter: "Gunner", gender: "Female" }, error: false });
    expect(parseProfile("{oups")).toEqual({ value: DEFAULT_PROFILE, error: true });
    expect(parseProfile(JSON.stringify({ hunter: "X", gender: "Female" }))).toEqual({ value: { ...DEFAULT_PROFILE, gender: "Female" }, error: true });
    expect(GAME_SETTING_KEYS.armorProfile).toBe("collection.armorProfile");
  });
  it("armures par set selon le profil", () => {
    const set: ArmorSet = { id: "S", nameFr: "S", rank: "HR", hunterType: "Blade", rarity: 5, pieces: [p("h", "Blade"), p("b", "Blade", "Female")] };
    const gunner: ArmorSet = { id: "G", nameFr: "G", rank: "HR", hunterType: "Gunner", rarity: 5, pieces: [p("g", "Gunner")] };
    const progress = new Map<string, "forged" | "goal">([["h", "forged"], ["g", "forged"]]);
    const s = armorStats([set, gunner], [p("o", "Both")], progress, { hunter: "Blade", gender: "Male" }, false);
    expect(s.bySet).toEqual({ S: ratio(1, 1) });
    expect(s.all).toEqual(ratio(1, 2));
  });
});
```

Run: `npm test -- collectionStats` → FAIL.

- [ ] **Step 2 : implémentation**

Dans `app/src/data/userDb.ts`, ajouter `armorProfile: "collection.armorProfile",` à `GAME_SETTING_KEYS`.

```ts
// app/src/domain/collectionStats.ts
import type { ArmorPiece, ArmorSet, ForgeWeapon, ProgressMap } from "./forgeTypes";

export interface Ratio { done: number; total: number; pct: number }
export interface ArmorProfile { hunter: "Blade" | "Gunner" | "Both"; gender: "Male" | "Female" }

export const DEFAULT_PROFILE: ArmorProfile = { hunter: "Both", gender: "Male" };
const HUNTERS = ["Blade", "Gunner", "Both"];
const GENDERS = ["Male", "Female"];

export function ratio(done: number, total: number): Ratio {
  return { done, total, pct: total > 0 ? Math.floor((done * 100) / total) : 0 };
}

export function parseProfile(raw: string | null): { value: ArmorProfile; error: boolean } {
  const value = { ...DEFAULT_PROFILE };
  if (raw === null) return { value, error: false };
  let o: unknown;
  try {
    o = JSON.parse(raw);
  } catch {
    return { value, error: true };
  }
  if (typeof o !== "object" || o === null) return { value, error: true };
  const r = o as Record<string, unknown>;
  let error = false;
  if (typeof r.hunter === "string" && HUNTERS.includes(r.hunter)) value.hunter = r.hunter as ArmorProfile["hunter"];
  else error = true;
  if (typeof r.gender === "string" && GENDERS.includes(r.gender)) value.gender = r.gender as ArmorProfile["gender"];
  else error = true;
  return { value, error };
}

export function pieceMatches(p: ArmorPiece, profile: ArmorProfile): boolean {
  const hunterOk = profile.hunter === "Both" || p.hunterType === "Both" || p.hunterType === "" || p.hunterType === profile.hunter;
  const genderOk = p.gender === "Both" || p.gender === "" || p.gender === profile.gender;
  return hunterOk && genderOk;
}

export function weaponStats(weapons: ForgeWeapon[], progress: ProgressMap, showHidden: boolean): { byType: Record<string, Ratio>; all: Ratio } {
  const counts: Record<string, [number, number]> = {};
  let done = 0;
  let total = 0;
  for (const w of weapons) {
    if (w.jpOnly && !showHidden) continue;
    const forged = progress.get(w.id) === "forged" ? 1 : 0;
    const c = (counts[w.type] ??= [0, 0]);
    c[0] += forged;
    c[1] += 1;
    done += forged;
    total += 1;
  }
  return { byType: Object.fromEntries(Object.entries(counts).map(([t, [d, n]]) => [t, ratio(d, n)])), all: ratio(done, total) };
}

export function armorStats(sets: ArmorSet[], orphans: ArmorPiece[], progress: ProgressMap, profile: ArmorProfile, showHidden: boolean): { bySet: Record<string, Ratio>; all: Ratio } {
  const visible = (p: ArmorPiece) => (showHidden || !p.jpOnly) && pieceMatches(p, profile);
  const forged = (p: ArmorPiece) => (progress.get(p.id) === "forged" ? 1 : 0);
  const bySet: Record<string, Ratio> = {};
  let done = 0;
  let total = 0;
  for (const s of sets) {
    const pieces = s.pieces.filter(visible);
    if (pieces.length === 0) continue;
    const d = pieces.reduce((a, p) => a + forged(p), 0);
    bySet[s.id] = ratio(d, pieces.length);
    done += d;
    total += pieces.length;
  }
  for (const p of orphans.filter(visible)) {
    done += forged(p);
    total += 1;
  }
  return { bySet, all: ratio(done, total) };
}
```

- [ ] **Step 3 : vérifier et commiter**

Run: `npm test -- collectionStats` → PASS ; `npm test`, `npm run typecheck` → PASS.

```bash
git add app/src/domain/collectionStats.ts app/src/data/userDb.ts app/tests/unit/collectionStats.test.ts
git commit -m "feat(app): progression de la collection et profil d'armure

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 5 : Requêtes de la collection et stockage de la progression

**Files:**
- Create: `app/src/data/queries/forge.ts`, `app/src/data/queries/armorSets.ts`, `app/src/state/useProgress.ts`
- Modify: `app/src/data/userDb.ts`, `app/src/state/useAppData.ts`
- Test: `app/tests/unit/collectionQueries.test.ts`, `app/tests/unit/userDb.test.ts` (ajout)

**Interfaces:**
- Consumes: types `forgeTypes.ts` (Task 3) ; base de test (Task 1).
- Produces:

```ts
// forge.ts
export interface ForgeData { weapons: ForgeWeapon[]; weaponRecipes: Map<string, Recipes>; armorRecipes: Map<string, Recipes> }
export async function loadForgeData(db: Pick<GameDb, "select">): Promise<ForgeData>;
// armorSets.ts
export const SLOT_ORDER: string[]; // ["Head", "Body", "Arms", "Waist", "Legs"]
export async function loadArmorSets(db: Pick<GameDb, "select">): Promise<{ sets: ArmorSet[]; orphans: ArmorPiece[] }>;
// userDb.ts
export interface ProgressStore { getAllProgress(): Promise<Map<string, ProgressState>>; setProgress(entityId: string, state: ProgressState | null): Promise<void> }
// UserDb étend ProgressStore ; AppData gagne `progressStore: ProgressStore | null`
// useProgress.ts
export function useProgress(store: ProgressStore | null, notify: (t: string) => void): [ProgressMap, (entityId: string, state: ProgressState | null) => void];
```

- [ ] **Step 1 : tests**

```ts
// app/tests/unit/collectionQueries.test.ts
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { openGameDb, type GameDb } from "../../src/data/gameDb";
import { loadArmorSets } from "../../src/data/queries/armorSets";
import { loadForgeData } from "../../src/data/queries/forge";
import { openNodeDb } from "../support/nodeExecutor";
import { nodeFileOps } from "../support/nodeFileOps";

const FIXTURE = join(import.meta.dirname, "..", "fixtures", "test.game.db");

describe("requêtes de la collection", () => {
  let db: GameDb;
  beforeAll(async () => {
    db = await openGameDb(FIXTURE, nodeFileOps, async (p) => openNodeDb(p, { readOnly: true }));
  });
  afterAll(async () => {
    await db.close();
  });

  it("armes et recettes", async () => {
    const d = await loadForgeData(db);
    const w = d.weapons.find((x) => x.id === "mh4u:weapon:9003")!;
    expect(w).toEqual({ id: "mh4u:weapon:9003", nameFr: "Lame test feu +", type: "charge_blade", parentId: "mh4u:weapon:9002", rarity: 3, attack: 350, jpOnly: false, creationCost: 20000, upgradeCost: 5000 });
    expect(d.weaponRecipes.get("mh4u:weapon:9003")).toEqual({
      create: [{ itemId: "mh4u:item:3", itemName: "Minerai de fer (K)", quantity: 10 }],
      upgrade: [{ itemId: "mh4u:item:1", itemName: "Éclat Rathalos", quantity: 1 }, { itemId: "mh4u:item:2", itemName: "Fouet Rathalos", quantity: 1 }],
    });
    expect(d.weaponRecipes.get("mh4u:weapon:6635")!.upgrade.map((l) => l.itemId)).not.toContain("mh4u:item:6634");
    expect(d.armorRecipes.get("mh4u:armor:9100")).toEqual({ create: [{ itemId: "mh4u:item:2", itemName: "Fouet Rathalos", quantity: 2 }], upgrade: [] });
  });

  it("sets d'armure, pièces dans l'ordre des emplacements, pièces sans set", async () => {
    const { sets, orphans } = await loadArmorSets(db);
    const gunner = sets.find((s) => s.id === "mh4u:armor_set:2")!;
    expect(gunner).toMatchObject({ nameFr: "Test", rank: "HR", hunterType: "Gunner", rarity: 5 });
    expect(gunner.pieces.map((p) => p.slot)).toEqual(["Head", "Body", "Arms", "Waist", "Legs"]);
    expect(gunner.pieces.find((p) => p.id === "mh4u:armor:9109")!.gender).toBe("Female");
    expect(orphans.map((p) => p.id)).toContain("mh4u:armor:1914");
  });
});
```

Ajouter à `app/tests/unit/userDb.test.ts` (créer une base perso temporaire comme les tests existants du fichier, avec `openUserDb(path, nodeFileOps, openNode)`) :

```ts
describe("progression", () => {
  it("lit, écrit, remplace et efface les états", async () => {
    const dir = mkdtempSync(join(tmpdir(), "mh-progress-"));
    const opened = await openUserDb(join(dir, "user.db"), nodeFileOps, openNode);
    try {
      await opened.db.setProgress("mh4u:weapon:1", "goal");
      await opened.db.setProgress("mh4u:weapon:1", "forged");
      await opened.db.setProgress("mh4u:armor:2", "goal");
      expect(await opened.db.getAllProgress()).toEqual(new Map([["mh4u:weapon:1", "forged"], ["mh4u:armor:2", "goal"]]));
      await opened.db.setProgress("mh4u:armor:2", null);
      expect(await opened.db.getAllProgress()).toEqual(new Map([["mh4u:weapon:1", "forged"]]));
    } finally {
      await opened.db.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
```

(Importer `mkdtempSync`, `rmSync`, `tmpdir`, `join`, `openNode` s'ils manquent ; réutiliser les imports existants du fichier.)

Run: `npm test -- collectionQueries userDb` → FAIL.

- [ ] **Step 2 : implémentation**

```ts
// app/src/data/queries/forge.ts
import type { ForgeWeapon, RecipeLine, Recipes } from "../../domain/forgeTypes";
import type { GameDb } from "../gameDb";

type Db = Pick<GameDb, "select">;
type Raw = Record<string, unknown>;
const num = (v: unknown): number | null => (v === null || v === undefined || v === "" ? null : Number(v));

export interface ForgeData { weapons: ForgeWeapon[]; weaponRecipes: Map<string, Recipes>; armorRecipes: Map<string, Recipes> }

export async function loadForgeData(db: Db): Promise<ForgeData> {
  const weapons: ForgeWeapon[] = (await db.select<Raw>(
    "SELECT id, name_fr, weapon_type, parent_id, rarity, attack, jp_only, creation_cost, upgrade_cost FROM weapons ORDER BY rowid",
  )).map((r) => ({
    id: String(r.id), nameFr: String(r.name_fr), type: String(r.weapon_type), parentId: r.parent_id ? String(r.parent_id) : null,
    rarity: num(r.rarity), attack: Number(r.attack), jpOnly: Number(r.jp_only) === 1,
    creationCost: num(r.creation_cost), upgradeCost: num(r.upgrade_cost),
  }));
  const rows = await db.select<Raw>(
    "SELECT r.entity_id, r.kind, r.item_id, i.name_fr AS item_name, r.quantity FROM recipes r JOIN items i ON i.id = r.item_id ORDER BY r.entity_id, r.kind, i.name_fr",
  );
  const weaponRecipes = new Map<string, Recipes>();
  const armorRecipes = new Map<string, Recipes>();
  for (const r of rows) {
    const id = String(r.entity_id);
    const target = id.includes(":armor:") ? armorRecipes : weaponRecipes;
    const rec = target.get(id) ?? { create: [], upgrade: [] };
    const line: RecipeLine = { itemId: String(r.item_id), itemName: String(r.item_name), quantity: Number(r.quantity) };
    (r.kind === "upgrade" ? rec.upgrade : rec.create).push(line);
    target.set(id, rec);
  }
  // Tri français (SQLite trie « Éclat » après « Fouet »).
  const byName = (a: RecipeLine, b: RecipeLine) => a.itemName.localeCompare(b.itemName, "fr");
  for (const map of [weaponRecipes, armorRecipes]) for (const rec of map.values()) {
    rec.create.sort(byName);
    rec.upgrade.sort(byName);
  }
  return { weapons, weaponRecipes, armorRecipes };
}
```

```ts
// app/src/data/queries/armorSets.ts
import type { ArmorPiece, ArmorSet } from "../../domain/forgeTypes";
import type { GameDb } from "../gameDb";

type Raw = Record<string, unknown>;
export const SLOT_ORDER = ["Head", "Body", "Arms", "Waist", "Legs"];
const num = (v: unknown): number | null => (v === null || v === undefined || v === "" ? null : Number(v));

export async function loadArmorSets(db: Pick<GameDb, "select">): Promise<{ sets: ArmorSet[]; orphans: ArmorPiece[] }> {
  const setRows = await db.select<Raw>("SELECT id, name_fr, rank, hunter_type, rarity FROM armor_sets ORDER BY rarity, rowid");
  const sets = new Map<string, ArmorSet>(setRows.map((r) => [String(r.id), {
    id: String(r.id), nameFr: String(r.name_fr), rank: String(r.rank) as ArmorSet["rank"], hunterType: String(r.hunter_type),
    rarity: num(r.rarity), pieces: [],
  }]));
  const pieceRows = await db.select<Raw>(
    "SELECT id, name_fr, slot, hunter_type, gender, rarity, jp_only, set_id, creation_cost FROM armor ORDER BY rowid");
  const orphans: ArmorPiece[] = [];
  for (const r of pieceRows) {
    const piece: ArmorPiece = {
      id: String(r.id), nameFr: String(r.name_fr), slot: String(r.slot), hunterType: String(r.hunter_type ?? ""),
      gender: String(r.gender ?? ""), rarity: num(r.rarity), jpOnly: Number(r.jp_only) === 1,
      setId: r.set_id ? String(r.set_id) : null, creationCost: num(r.creation_cost),
    };
    const set = piece.setId ? sets.get(piece.setId) : undefined;
    if (set) set.pieces.push(piece);
    else orphans.push(piece);
  }
  for (const s of sets.values()) s.pieces.sort((a, b) => SLOT_ORDER.indexOf(a.slot) - SLOT_ORDER.indexOf(b.slot));
  return { sets: [...sets.values()], orphans };
}
```

Dans `app/src/data/userDb.ts` :
- importer `type ProgressState` depuis `../domain/forgeTypes` ;
- `export interface ProgressStore { getAllProgress(): Promise<Map<string, ProgressState>>; setProgress(entityId: string, state: ProgressState | null): Promise<void> }` et `UserDb` étend `ProgressStore` ;
- dans l'objet renvoyé par `migrate` :

```ts
      async getAllProgress() {
        const rows = await db.select<{ entity_id: string; state: string }>("SELECT entity_id, state FROM progress");
        return new Map(rows.filter((r) => r.state === "forged" || r.state === "goal").map((r) => [r.entity_id, r.state as ProgressState]));
      },
      async setProgress(entityId, state) {
        if (state === null) {
          await db.execute("DELETE FROM progress WHERE entity_id = ?1", [entityId]);
          return;
        }
        await db.execute(
          "INSERT INTO progress (entity_id, state, updated_at) VALUES (?1, ?2, datetime('now')) " +
            "ON CONFLICT(entity_id) DO UPDATE SET state = excluded.state, updated_at = excluded.updated_at",
          [entityId, state],
        );
      },
```

Dans `app/src/state/useAppData.ts` : `progressStore: ProgressStore | null` dans `AppData`, calculé comme `gameSettings` (`useMemo` sur `status`, renvoie `userDb.current` quand la base est prête).

```ts
// app/src/state/useProgress.ts
import { useCallback, useEffect, useRef, useState } from "react";
import { error } from "@tauri-apps/plugin-log";
import type { ProgressStore } from "../data/userDb";
import type { ProgressMap, ProgressState } from "../domain/forgeTypes";

/** Progression (forgé / objectif) : chargée une fois, modifiée de façon optimiste, rétablie si l'écriture échoue. */
export function useProgress(store: ProgressStore | null, notify: (t: string) => void): [ProgressMap, (entityId: string, state: ProgressState | null) => void] {
  const [map, setMap] = useState<ProgressMap>(new Map());
  const mapRef = useRef(map);
  mapRef.current = map;

  useEffect(() => {
    if (!store) return;
    let cancelled = false;
    store.getAllProgress()
      .then((m) => {
        if (!cancelled) setMap(m);
      })
      .catch(async (e) => {
        await error(`Lecture de la progression impossible : ${String(e)}`).catch(() => {});
        notify("Impossible de lire la progression.");
      });
    return () => {
      cancelled = true;
    };
  }, [store, notify]);

  const set = useCallback((entityId: string, state: ProgressState | null) => {
    if (!store) return;
    const previous = mapRef.current.get(entityId) ?? null;
    const apply = (value: ProgressState | null) =>
      setMap((m) => {
        const next = new Map(m);
        if (value === null) next.delete(entityId);
        else next.set(entityId, value);
        return next;
      });
    apply(state);
    store.setProgress(entityId, state).catch(async (e) => {
      apply(previous);
      await error(`Progression non enregistrée (${entityId}) : ${String(e)}`).catch(() => {});
      notify("Impossible d'enregistrer la progression.");
    });
  }, [store, notify]);

  return [map, set];
}
```

- [ ] **Step 3 : vérifier et commiter**

Run: `npm test`, `npm run typecheck` → PASS.

```bash
git add app/src/data app/src/state app/tests/unit/collectionQueries.test.ts app/tests/unit/userDb.test.ts
git commit -m "feat(app): requêtes de la collection et enregistrement de la progression

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 6 : Écran Collection — armes

**Files:**
- Create: `app/src/modules/collection/CollectionPage.tsx`, `app/src/modules/collection/WeaponsTab.tsx`, `app/src/modules/collection/WeaponDetail.tsx`, `app/src/modules/collection/WeaponProgressBar.tsx`
- Modify: `app/src/shell/history.ts`, `app/src/shell/Sidebar.tsx`, `app/src/modules/routes.tsx`, `app/src/App.tsx`, `app/src/styles.css`

**Interfaces:**
- Consumes: `loadForgeData` (Task 5), `loadArmorSets` (Task 5, pour la page), `useProgress` (Task 5), `layoutTrees` (Task 3), `weaponPath` (Task 3), `weaponStats`, `ratio` (Task 4), `WEAPON_TYPE_LABELS` (`app/src/data/queries/weapon.ts`, ajouter les trois types à distance : `bow: "Arc"`, `light_bowgun: "Fusarbalète léger"`, `heavy_bowgun: "Fusarbalète lourd"` — sans les ajouter à `MELEE_TYPES`).
- Produces: route `{ view: "collection"; tab: "weapons" | "armor"; focus: string | null }` ; `Sidebar` prop `onCollection: () => void` et `collectionActive: boolean` ; `EntityPageContext` gagne `progress: ProgressMap`, `onProgress: (id: string, s: ProgressState | null) => void`, `onShowInTree: (weaponId: string) => void` ; `CollectionPage` props `{ db, tab, focus, showHidden, progress, onProgress, onOpen, onTab, profile, onProfile }` (`profile`/`onProfile` servent à la Task 7).

Identifiants de test : `sidebar-collection`, `collection-page`, `collection-tab-weapons`, `collection-tab-armor`, `collection-total`, `weapon-type-<type>` (puces, avec le %), `weapon-search`, `forge-tree`, `forge-node` (attribut `data-id`, classe `forged` ou `goal`), `forge-detail`, `forge-toggle-forged`, `forge-toggle-goal`, `forge-open`, `forge-path`, `forge-path-total`, `weapon-progress-forged`, `weapon-progress-goal`, `weapon-progress-tree`.

- [ ] **Step 1 : route et barre latérale**

`history.ts` : ajouter `| { view: "collection"; tab: "weapons" | "armor"; focus: string | null }`. `Sidebar.tsx` : bouton `sidebar-collection` (« Collection » / court « Coll. »), sur le modèle du bouton Comparateur.

- [ ] **Step 2 : composants**

```tsx
// app/src/modules/collection/WeaponDetail.tsx
import type { ForgeWeapon, ProgressMap, ProgressState, Recipes } from "../../domain/forgeTypes";
import { weaponPath } from "../../domain/forgePath";

const fmt = (n: number) => new Intl.NumberFormat("fr-FR").format(n);

export function WeaponDetail({ weapon, weapons, recipes, progress, onProgress, onOpen }: {
  weapon: ForgeWeapon; weapons: ReadonlyMap<string, ForgeWeapon>; recipes: ReadonlyMap<string, Recipes>;
  progress: ProgressMap; onProgress: (id: string, s: ProgressState | null) => void; onOpen: (id: string) => void;
}) {
  const state = progress.get(weapon.id) ?? null;
  const path = state === "goal" ? weaponPath(weapon.id, weapons, recipes, progress) : null;
  const total = path ? path.steps.reduce((a, s) => a + (s.zenny ?? 0), 0) : 0;
  return (
    <aside className="forge-detail" data-testid="forge-detail">
      <h3>{weapon.nameFr}</h3>
      <div className="panel-actions">
        <button data-testid="forge-toggle-forged" aria-pressed={state === "forged"} onClick={() => onProgress(weapon.id, state === "forged" ? null : "forged")}>✓ Forgée</button>
        <button data-testid="forge-toggle-goal" aria-pressed={state === "goal"} onClick={() => onProgress(weapon.id, state === "goal" ? null : "goal")}>★ Objectif</button>
        <button data-testid="forge-open" onClick={() => onOpen(weapon.id)}>Fiche</button>
      </div>
      {path ? (
        <div data-testid="forge-path">
          <p className="meta">{path.startFrom ? `Depuis ${weapons.get(path.startFrom)?.nameFr ?? path.startFrom} :` : "Aucune arme forgée dans cette lignée :"}</p>
          <ol>
            {path.steps.map((s) => (
              <li key={`${s.entityId}:${s.kind}`}>
                {s.kind === "create" ? "Forger" : "Améliorer en"} {weapons.get(s.entityId)?.nameFr ?? s.entityId}
                {s.zenny !== null ? ` · ${fmt(s.zenny)} z` : ""}
                {s.items.length ? ` — ${s.items.map((i) => `${i.itemName} ×${i.quantity}`).join(", ")}` : " — recette inconnue"}
              </li>
            ))}
          </ol>
          <p data-testid="forge-path-total">Total : {fmt(total)} z{path.complete ? "" : " · matériaux incomplets"}</p>
        </div>
      ) : null}
    </aside>
  );
}
```

```tsx
// app/src/modules/collection/WeaponsTab.tsx
import { useEffect, useMemo, useRef, useState } from "react";
import { WEAPON_TYPE_LABELS } from "../../data/queries/weapon";
import type { ForgeData } from "../../data/queries/forge";
import { weaponStats } from "../../domain/collectionStats";
import { layoutTrees } from "../../domain/forgeLayout";
import type { ProgressMap, ProgressState } from "../../domain/forgeTypes";
import { WeaponDetail } from "./WeaponDetail";

const NODE_W = 190;
const NODE_H = 46;
const GAP_X = 34;
const GAP_Y = 10;
const TYPES = Object.keys(WEAPON_TYPE_LABELS);
let lastType = "great_sword";

export function WeaponsTab({ data, progress, onProgress, onOpen, focus, showHidden }: {
  data: ForgeData; progress: ProgressMap; onProgress: (id: string, s: ProgressState | null) => void;
  onOpen: (id: string) => void; focus: string | null; showHidden: boolean;
}) {
  const byId = useMemo(() => new Map(data.weapons.map((w) => [w.id, w])), [data]);
  const focused = focus ? byId.get(focus) : undefined;
  const [type, setType] = useState(focused?.type ?? lastType);
  const [selected, setSelected] = useState<string | null>(focused?.id ?? null);
  const [search, setSearch] = useState("");
  const scroller = useRef<HTMLDivElement>(null);
  const stats = useMemo(() => weaponStats(data.weapons, progress, showHidden), [data, progress, showHidden]);
  const shown = useMemo(() => data.weapons.filter((w) => w.type === type && (showHidden || !w.jpOnly)), [data, type, showHidden]);
  const trees = useMemo(() => layoutTrees(shown), [shown]);
  const visible = useMemo(() => data.weapons.filter((w) => showHidden || !w.jpOnly), [data, showHidden]);

  useEffect(() => {
    if (!selected) return;
    const el = scroller.current?.querySelector(`[data-id="${CSS.escape(selected)}"]`);
    el?.scrollIntoView({ block: "center", inline: "center" });
  }, [selected, type]);

  const choose = (t: string) => {
    lastType = t;
    setType(t);
    setSelected(null);
  };

  return (
    <div className="weapons-tab">
      <div className="chips">
        {TYPES.map((t) => (
          <button key={t} className="chip" aria-pressed={t === type} data-testid={`weapon-type-${t}`} onClick={() => choose(t)}>
            {WEAPON_TYPE_LABELS[t]} {stats.byType[t] ? `${stats.byType[t].pct} %` : ""}
          </button>
        ))}
      </div>
      <input data-testid="weapon-search" list="forge-weapons" placeholder="Chercher une arme…" value={search}
        onChange={(e) => {
          setSearch(e.target.value);
          const w = visible.find((x) => x.nameFr === e.target.value);
          if (w) {
            lastType = w.type;
            setType(w.type);
            setSelected(w.id);
          }
        }} />
      <datalist id="forge-weapons">{visible.map((w) => <option key={w.id} value={w.nameFr} />)}</datalist>
      <div className="forge-layout">
        <div className="forge-scroller" ref={scroller}>
          {trees.map((t) => (
            <div key={t.rootId} className="forge-tree" data-testid="forge-tree"
              style={{ width: t.cols * (NODE_W + GAP_X), height: t.rows * (NODE_H + GAP_Y) }}>
              <svg className="forge-edges" width={t.cols * (NODE_W + GAP_X)} height={t.rows * (NODE_H + GAP_Y)}>
                {t.edges.map((e) => {
                  const a = t.nodes.find((n) => n.id === e.from)!;
                  const b = t.nodes.find((n) => n.id === e.to)!;
                  const x1 = a.col * (NODE_W + GAP_X) + NODE_W;
                  const y1 = a.row * (NODE_H + GAP_Y) + NODE_H / 2;
                  const x2 = b.col * (NODE_W + GAP_X);
                  const y2 = b.row * (NODE_H + GAP_Y) + NODE_H / 2;
                  return <path key={`${e.from}-${e.to}`} d={`M${x1},${y1} H${x1 + GAP_X / 2} V${y2} H${x2}`} />;
                })}
              </svg>
              {t.nodes.map((n) => {
                const w = byId.get(n.id)!;
                const state = progress.get(n.id) ?? "";
                return (
                  <button key={n.id} data-testid="forge-node" data-id={n.id}
                    className={`forge-node ${state} ${selected === n.id ? "selected" : ""}`}
                    style={{ left: n.col * (NODE_W + GAP_X), top: n.row * (NODE_H + GAP_Y), width: NODE_W, height: NODE_H }}
                    onClick={() => setSelected(n.id)}>
                    <span className="forge-name">{state === "forged" ? "✓ " : state === "goal" ? "★ " : ""}{w.nameFr}</span>
                    <small>Rareté {w.rarity ?? "—"} · {w.attack}</small>
                  </button>
                );
              })}
            </div>
          ))}
        </div>
        {selected && byId.get(selected) ? (
          <WeaponDetail weapon={byId.get(selected)!} weapons={byId} recipes={data.weaponRecipes} progress={progress} onProgress={onProgress} onOpen={onOpen} />
        ) : null}
      </div>
    </div>
  );
}
```

```tsx
// app/src/modules/collection/CollectionPage.tsx
import { useEffect, useMemo, useState } from "react";
import { error } from "@tauri-apps/plugin-log";
import type { GameDb } from "../../data/gameDb";
import { loadArmorSets } from "../../data/queries/armorSets";
import { loadForgeData, type ForgeData } from "../../data/queries/forge";
import { weaponStats, type ArmorProfile } from "../../domain/collectionStats";
import type { ArmorPiece, ArmorSet, ProgressMap, ProgressState } from "../../domain/forgeTypes";
import { WeaponsTab } from "./WeaponsTab";

export interface CollectionPageProps {
  db: GameDb;
  tab: "weapons" | "armor";
  focus: string | null;
  showHidden: boolean;
  progress: ProgressMap;
  onProgress: (id: string, s: ProgressState | null) => void;
  onOpen: (id: string) => void;
  onTab: (tab: "weapons" | "armor") => void;
  profile: ArmorProfile;
  onProfile: (p: ArmorProfile) => void;
}

export function CollectionPage(p: CollectionPageProps) {
  const [data, setData] = useState<ForgeData | null | undefined>(undefined);
  const [armor, setArmor] = useState<{ sets: ArmorSet[]; orphans: ArmorPiece[] } | null>(null);
  useEffect(() => {
    let cancelled = false;
    Promise.all([loadForgeData(p.db), loadArmorSets(p.db)])
      .then(([d, a]) => {
        if (cancelled) return;
        setData(d);
        setArmor(a);
      })
      .catch((e) => {
        void error(`Collection : chargement impossible : ${String(e)}`).catch(() => {});
        if (!cancelled) setData(null);
      });
    return () => {
      cancelled = true;
    };
  }, [p.db]);
  const total = useMemo(() => (data ? weaponStats(data.weapons, p.progress, p.showHidden).all : null), [data, p.progress, p.showHidden]);

  if (data === undefined) return <p>Chargement…</p>;
  if (data === null || !armor) return <p className="empty" data-testid="collection-error">Chargement de la collection impossible.</p>;

  return (
    <article className="collection-page" data-testid="collection-page">
      <h2>Collection</h2>
      <div className="tabs" role="tablist">
        <button role="tab" aria-selected={p.tab === "weapons"} data-testid="collection-tab-weapons" onClick={() => p.onTab("weapons")}>Armes</button>
        <button role="tab" aria-selected={p.tab === "armor"} data-testid="collection-tab-armor" onClick={() => p.onTab("armor")}>Armures</button>
      </div>
      {p.tab === "weapons" ? (
        <>
          {total ? <p className="meta" data-testid="collection-total">{total.done} / {total.total} armes forgées ({total.pct} %)</p> : null}
          <WeaponsTab key={p.focus ?? "none"} data={data} progress={p.progress} onProgress={p.onProgress} onOpen={p.onOpen} focus={p.focus} showHidden={p.showHidden} />
        </>
      ) : (
        <p className="empty">Armures : disponible à la Task 7.</p>
      )}
    </article>
  );
}
```

(La Task 7 remplace le paragraphe « Armures » par `ArmorTab` et ajoute la liste de courses.)

```tsx
// app/src/modules/collection/WeaponProgressBar.tsx
import type { ProgressMap, ProgressState } from "../../domain/forgeTypes";

export function WeaponProgressBar({ id, progress, onProgress, onShowInTree }: {
  id: string; progress: ProgressMap; onProgress: (id: string, s: ProgressState | null) => void; onShowInTree: (id: string) => void;
}) {
  const state = progress.get(id) ?? null;
  return (
    <div className="panel-actions">
      <button data-testid="weapon-progress-forged" aria-pressed={state === "forged"} onClick={() => onProgress(id, state === "forged" ? null : "forged")}>✓ Forgée</button>
      <button data-testid="weapon-progress-goal" aria-pressed={state === "goal"} onClick={() => onProgress(id, state === "goal" ? null : "goal")}>★ Objectif</button>
      <button data-testid="weapon-progress-tree" onClick={() => onShowInTree(id)}>Voir dans l'arbre</button>
    </div>
  );
}
```

- [ ] **Step 3 : branchements**

- `routes.tsx` : `EntityPageContext` gagne `progress`, `onProgress`, `onShowInTree` ; cas `weapon` : `<><WeaponProgressBar id={ctx.id} progress={ctx.progress} onProgress={ctx.onProgress} onShowInTree={ctx.onShowInTree} /><EntityPage key={ctx.id} db={ctx.db} id={ctx.id} onOpen={ctx.onOpen} /></>`.
- `App.tsx` :

```tsx
  const [progress, setProgress] = useProgress(data.progressStore, data.notify);
  const [armorProfile, setArmorProfile] = useGameJson(
    data.gameSettings, GAME_SETTING_KEYS.armorProfile, parseProfile, DEFAULT_PROFILE, data.notify);
  const openCollection = useCallback((tab: "weapons" | "armor", focus: string | null) =>
    setHistory((h) => push(h, { view: "collection", tab, focus })), []);
```

vue :

```tsx
  else if (route.view === "collection")
    content = <CollectionPage db={data.gameDb} tab={route.tab} focus={route.focus} showHidden={data.settings.showHidden}
      progress={progress} onProgress={setProgress} onOpen={openEntity} onTab={(tab) => openCollection(tab, null)}
      profile={armorProfile} onProfile={setArmorProfile} />;
```

`renderEntityPage({ …, progress, onProgress: setProgress, onShowInTree: (id) => openCollection("weapons", id) })` ; `<Sidebar … onCollection={() => openCollection("weapons", null)} collectionActive={route.view === "collection"} />`.
- `weapon.ts` : compléter `WEAPON_TYPE_LABELS` avec `bow`, `light_bowgun`, `heavy_bowgun` (libellés ci-dessus), `MELEE_TYPES` inchangé.
- `styles.css` :

```css
.forge-layout { display: flex; gap: 12px; align-items: flex-start; }
.forge-scroller { flex: 1; min-width: 0; max-height: 70vh; overflow: auto; background: var(--bg); border: 1px solid var(--line); border-radius: 6px; padding: 10px; }
.forge-tree { position: relative; margin-bottom: 18px; }
.forge-edges { position: absolute; inset: 0; pointer-events: none; }
.forge-edges path { fill: none; stroke: #4a4f5c; stroke-width: 1.5; }
.forge-node { position: absolute; display: flex; flex-direction: column; justify-content: center; text-align: left; background: var(--panel); color: var(--text); border: 1px solid var(--line); border-radius: 5px; padding: 3px 8px; font: inherit; font-size: 12px; cursor: pointer; overflow: hidden; }
.forge-node small { color: var(--muted); }
.forge-node .forge-name { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.forge-node.forged { border-color: #4c9a4c; background: #1d2a1f; }
.forge-node.goal { border-color: #d4a24c; background: #2e2716; }
.forge-node.selected { outline: 2px solid var(--accent); }
.forge-detail { width: 300px; flex: none; background: var(--panel); border-radius: 6px; padding: 10px; font-size: 13px; }
.forge-detail ol { padding-left: 18px; }
.weapons-tab input[list] { margin: 6px 0; background: var(--bg); color: var(--text); border: 1px solid var(--line); border-radius: 4px; padding: 4px 6px; font: inherit; }
```

- [ ] **Step 4 : vérifier**

Run: `npm test`, `npm run typecheck`, `npm run build`, `npm run test:e2e` (tests existants) → PASS. Vérifier aussi avec un test e2e temporaire non commité : barre latérale « Collection » → puce « Volto-hache » → clic sur une arme → « ✓ Forgée » → la case devient verte et le % change ; sur une arme fille, « ★ Objectif » → `forge-path` visible ; fiche d'une arme → « Voir dans l'arbre » sélectionne l'arme. Noter ce qui a été vérifié dans le rapport.

- [ ] **Step 5 : commit**

```bash
git add app/src
git commit -m "feat(app): collection, arbres de forge des armes, états forgée et objectif

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 7 : Écran Collection — armures et liste de courses

**Files:**
- Create: `app/src/modules/collection/ArmorTab.tsx`, `app/src/modules/collection/ShoppingPanel.tsx`
- Modify: `app/src/modules/collection/CollectionPage.tsx`, `app/src/styles.css`

**Interfaces:**
- Consumes: `armorStats`, `pieceMatches`, `ArmorProfile` (Task 4), `weaponPath`, `armorPath` (Task 3), `shoppingList` (Task 3), `CollectionPage` (Task 6).

Identifiants de test : `armor-hunter` (select), `armor-gender` (select), `armor-total`, `armor-rank-<LR|HR|G>`, `armor-set` (une ligne par set), `armor-set-pct`, `armor-piece` (attribut `data-id`), `armor-forged-<id>`, `armor-goal-<id>`, `open-shopping`, `shopping-panel`, `shopping-line`, `shopping-zenny`, `shopping-incomplete`, `shopping-close`.

- [ ] **Step 1 : composants**

```tsx
// app/src/modules/collection/ArmorTab.tsx
import { armorStats, pieceMatches, type ArmorProfile } from "../../domain/collectionStats";
import type { ArmorPiece, ArmorSet, ProgressMap, ProgressState } from "../../domain/forgeTypes";

const RANKS: { id: ArmorSet["rank"]; label: string }[] = [{ id: "LR", label: "Rang inférieur" }, { id: "HR", label: "Rang supérieur" }, { id: "G", label: "Rang G" }];

export function ArmorTab({ sets, orphans, progress, onProgress, profile, onProfile, showHidden }: {
  sets: ArmorSet[]; orphans: ArmorPiece[]; progress: ProgressMap; onProgress: (id: string, s: ProgressState | null) => void;
  profile: ArmorProfile; onProfile: (p: ArmorProfile) => void; showHidden: boolean;
}) {
  const stats = armorStats(sets, orphans, progress, profile, showHidden);
  const visible = (p: ArmorPiece) => (showHidden || !p.jpOnly) && pieceMatches(p, profile);
  const groups: { id: string; label: string; sets: ArmorSet[] }[] = RANKS.map((r) => ({ id: r.id, label: r.label, sets: sets.filter((s) => s.rank === r.id && s.pieces.some(visible)) }));
  const orphanVisible = orphans.filter(visible);
  if (orphanVisible.length) groups.push({ id: "none", label: "Sans set", sets: [{ id: "none", nameFr: "Sans set", rank: "LR", hunterType: "", rarity: null, pieces: orphanVisible }] });

  const Piece = ({ p }: { p: ArmorPiece }) => {
    const state = progress.get(p.id) ?? null;
    return (
      <span className={`armor-piece ${state ?? ""}`} data-testid="armor-piece" data-id={p.id}>
        {p.nameFr}
        <button data-testid={`armor-forged-${p.id}`} aria-pressed={state === "forged"} title="Forgée" onClick={() => onProgress(p.id, state === "forged" ? null : "forged")}>✓</button>
        <button data-testid={`armor-goal-${p.id}`} aria-pressed={state === "goal"} title="Objectif" onClick={() => onProgress(p.id, state === "goal" ? null : "goal")}>★</button>
      </span>
    );
  };

  return (
    <div className="armor-tab">
      <div className="filters-row">
        <label>Je joue{" "}
          <select data-testid="armor-hunter" value={profile.hunter} onChange={(e) => onProfile({ ...profile, hunter: e.target.value as ArmorProfile["hunter"] })}>
            <option value="Both">Lame et Artilleur</option><option value="Blade">Lame</option><option value="Gunner">Artilleur</option>
          </select>
        </label>
        <label>Personnage{" "}
          <select data-testid="armor-gender" value={profile.gender} onChange={(e) => onProfile({ ...profile, gender: e.target.value as ArmorProfile["gender"] })}>
            <option value="Male">Homme</option><option value="Female">Femme</option>
          </select>
        </label>
        <span data-testid="armor-total">{stats.all.done} / {stats.all.total} pièces forgées ({stats.all.pct} %)</span>
      </div>
      {groups.filter((g) => g.sets.length).map((g) => (
        <section key={g.id} data-testid={`armor-rank-${g.id}`}>
          <h3>{g.label}</h3>
          {g.sets.map((s) => (
            <div key={s.id} className="armor-set" data-testid="armor-set">
              <b>{s.nameFr}</b>{s.hunterType && s.hunterType !== "Both" ? <small> ({s.hunterType === "Blade" ? "Lame" : "Artilleur"})</small> : null}
              {stats.bySet[s.id] ? <span className="meta" data-testid="armor-set-pct"> {stats.bySet[s.id].pct} %</span> : null}
              <div className="armor-pieces">{s.pieces.filter(visible).map((p) => <Piece key={p.id} p={p} />)}</div>
            </div>
          ))}
        </section>
      ))}
    </div>
  );
}
```

```tsx
// app/src/modules/collection/ShoppingPanel.tsx
import type { ShoppingList } from "../../domain/shoppingList";

const fmt = (n: number) => new Intl.NumberFormat("fr-FR").format(n);

export function ShoppingPanel({ list, goalNames, onOpen, onClose }: {
  list: ShoppingList; goalNames: Map<string, string>; onOpen: (id: string) => void; onClose: () => void;
}) {
  return (
    <div className="panel-backdrop" onClick={onClose}>
      <aside className="side-panel" data-testid="shopping-panel" onClick={(e) => e.stopPropagation()}>
        <h2>Liste de courses</h2>
        {list.items.length === 0 ? <p className="empty">Aucun objectif.</p> : (
          <ul>
            {list.items.map((i) => (
              <li key={i.itemId} data-testid="shopping-line">
                <button data-testid="entity-link" onClick={() => onOpen(i.itemId)}>{i.itemName}</button> ×{i.quantity}
              </li>
            ))}
          </ul>
        )}
        <p data-testid="shopping-zenny">Zennys : {fmt(list.zenny)} z</p>
        {list.incomplete.length ? (
          <p className="warn" data-testid="shopping-incomplete">Matériaux incomplets pour : {list.incomplete.map((id) => goalNames.get(id) ?? id).join(", ")}</p>
        ) : null}
        <div className="panel-actions"><button data-testid="shopping-close" onClick={onClose}>Fermer</button></div>
      </aside>
    </div>
  );
}
```

- [ ] **Step 2 : branchement dans `CollectionPage`**

- remplacer le paragraphe « Armures : disponible à la Task 7. » par `<ArmorTab sets={armor.sets} orphans={armor.orphans} progress={p.progress} onProgress={p.onProgress} profile={p.profile} onProfile={p.onProfile} showHidden={p.showHidden} />` ;
- ajouter un bouton `open-shopping` (« Liste de courses ») sous les onglets et l'état `shoppingOpen` ;
- calculer la liste (avec `useMemo` sur `data`, `armor`, `p.progress`) :

```ts
  const shopping = useMemo(() => {
    if (!data || !armor) return null;
    const byId = new Map(data.weapons.map((w) => [w.id, w]));
    const pieces = new Map([...armor.sets.flatMap((s) => s.pieces), ...armor.orphans].map((x) => [x.id, x]));
    const goals = [...p.progress].filter(([, s]) => s === "goal").map(([id]) => id);
    const paths = goals.flatMap((id) =>
      byId.has(id) ? [weaponPath(id, byId, data.weaponRecipes, p.progress)]
        : pieces.has(id) ? [armorPath(pieces.get(id)!, data.armorRecipes)] : []);
    const names = new Map<string, string>([...data.weapons.map((w) => [w.id, w.nameFr] as [string, string]), ...[...pieces.values()].map((x) => [x.id, x.nameFr] as [string, string])]);
    return { list: shoppingList(paths), names };
  }, [data, armor, p.progress]);
```

et afficher `{shoppingOpen && shopping ? <ShoppingPanel list={shopping.list} goalNames={shopping.names} onOpen={p.onOpen} onClose={() => setShoppingOpen(false)} /> : null}`. (Les identifiants de progression qui ne correspondent à aucune arme ni pièce sont ignorés : règle « progression vers un identifiant disparu ».)

- `styles.css` :

```css
.armor-set { background: var(--panel); border-radius: 6px; padding: 6px 10px; margin: 6px 0; }
.armor-pieces { display: flex; flex-wrap: wrap; gap: 4px 12px; margin-top: 4px; font-size: 12px; }
.armor-piece { display: inline-flex; align-items: center; gap: 3px; }
.armor-piece.forged { color: #8fd18f; }
.armor-piece.goal { color: #ffd27a; }
.armor-piece button { background: var(--line); color: var(--text); border: 0; border-radius: 3px; padding: 0 5px; cursor: pointer; font: inherit; }
.armor-piece button[aria-pressed="true"] { background: var(--accent); color: var(--bg); }
```

- [ ] **Step 3 : vérifier et commiter**

Run: `npm test`, `npm run typecheck`, `npm run build`, `npm run test:e2e` → PASS ; vérification par test e2e temporaire non commité (profil Artilleur : les pièces Lame disparaissent ; objectif sur une pièce → liste de courses non vide ; zennys affichés).

```bash
git add app/src
git commit -m "feat(app): armures par set selon le profil et liste de courses

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 8 : Vraie base, bout en bout et documentation

**Files:**
- Create: `app/tests/e2e/collection.spec.ts`
- Modify: `app/tests/unit/realDb.test.ts`, `docs/superpowers/specs/2026-11-11-forge-collection-design.md` (« Écarts d'implémentation »), `README.md`, `docs/roadmap.md`

- [ ] **Step 1 : vraie base**

Ajouter à `app/tests/unit/realDb.test.ts` (dans le `describe.skipIf` existant ; imports `loadForgeData`, `loadArmorSets`, `weaponPath`) :

```ts
  it("collection : arbres, chemin d'un objectif sans arme forgée, sets d'armure", async () => {
    const data = await loadForgeData(db);
    const byId = new Map(data.weapons.map((w) => [w.id, w]));
    const path = weaponPath("mh4u:weapon:6695", byId, data.weaponRecipes, new Map());
    expect(path.steps[0].kind).toBe("create");
    expect(path.steps[path.steps.length - 1].entityId).toBe("mh4u:weapon:6695");
    expect(path.complete).toBe(true);
    for (const step of path.steps.slice(1)) {
      const parent = byId.get(step.entityId)!.parentId!;
      expect(step.items.map((i) => i.itemId)).not.toContain(parent.replace(":weapon:", ":item:"));
    }
    const { sets } = await loadArmorSets(db);
    expect(sets.length).toBeGreaterThan(500);
    expect(sets.some((s) => s.nameFr === "Rathalos" && s.hunterType === "Gunner")).toBe(true);
  });
```

- [ ] **Step 2 : bout en bout**

```ts
// app/tests/e2e/collection.spec.ts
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

async function openCharge(page: Page) {
  await page.getByTestId("sidebar-collection").click();
  await expect(page.getByTestId("collection-page")).toBeVisible();
  await page.getByTestId("weapon-type-charge_blade").click();
  await expect(page.getByTestId("forge-tree").first()).toBeVisible();
}

test("armes : forgée change le %, objectif montre le chemin et la liste de courses ; mémorisé au redémarrage", async () => {
  const userDir = makeTempDir("mhapp-user-");
  let app = await launch(userDir);
  let forgedId = "";
  try {
    await openCharge(app.page);
    const before = await app.page.getByTestId("collection-total").textContent();
    const first = app.page.getByTestId("forge-node").first();
    forgedId = (await first.getAttribute("data-id"))!;
    await first.click();
    await app.page.getByTestId("forge-toggle-forged").click();
    await expect(first).toHaveClass(/forged/);
    await expect(app.page.getByTestId("collection-total")).not.toHaveText(before ?? "");
    await app.page.getByTestId("forge-node").nth(2).click();
    await app.page.getByTestId("forge-toggle-goal").click();
    await expect(app.page.getByTestId("forge-path")).toBeVisible();
    await app.page.getByTestId("open-shopping").click();
    await expect(app.page.getByTestId("shopping-line").first()).toBeVisible();
    await app.page.getByTestId("shopping-close").click();
  } finally {
    await app.close();
  }
  app = await launch(userDir);
  try {
    await openCharge(app.page);
    await expect(app.page.locator(`[data-testid="forge-node"][data-id="${forgedId}"]`)).toHaveClass(/forged/);
  } finally {
    await app.close();
  }
});

test("armures : le profil Artilleur masque les pièces Lame", async () => {
  const app = await launch();
  try {
    await app.page.getByTestId("sidebar-collection").click();
    await app.page.getByTestId("collection-tab-armor").click();
    await expect(app.page.getByTestId("armor-set").first()).toBeVisible();
    const all = await app.page.getByTestId("armor-piece").count();
    await app.page.getByTestId("armor-hunter").selectOption("Gunner");
    await expect.poll(() => app.page.getByTestId("armor-piece").count()).toBeLessThan(all);
  } finally {
    await app.close();
  }
});

test("fiche d'une arme : Forgée et Voir dans l'arbre", async () => {
  const app = await launch();
  try {
    await app.page.keyboard.press("Control+K");
    await app.page.getByTestId("search-input").fill("galvanisecte");
    await app.page.keyboard.press("Enter");
    await expect(app.page.getByTestId("entity-name")).toHaveText("Galvanisecte");
    await app.page.getByTestId("weapon-progress-forged").click();
    await app.page.getByTestId("weapon-progress-tree").click();
    await expect(app.page.locator('[data-testid="forge-node"][data-id="mh4u:weapon:6695"]')).toHaveClass(/forged/);
  } finally {
    await app.close();
  }
});
```

Run (dans `app/`) : `npm run test:e2e` → PASS (tous).

- [ ] **Step 3 : documentation**

- Spec : `## Écarts d'implémentation` (écarts constatés, dont la déduction des noms et des rangs de sets, les pièces sans set tolérées s'il y en a, l'exclusion de l'arme parente des recettes d'amélioration).
- README : section Collection (accès, états, liste de courses, où sont enregistrées les cases).
- Roadmap : sous-projet 3 « ✅ Terminé ».

- [ ] **Step 4 : vérification complète et commit**

Run : `.venv/Scripts/python -m pytest pipeline -q` ; dans `app/` : `npm test`, `npm run typecheck`, `npm run test:e2e` → tout passe.

```bash
git add app/tests docs README.md
git commit -m "test: collection sur la vraie base et de bout en bout ; documentation

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

## Couverture de la spec (auto-relecture)

| Spec | Tâche |
|---|---|
| 1. Recettes d'armure, table `recipes`, coût des armures, schéma v5 | 1 |
| 1. Sets d'armure Kiranico, rattachement, validation, corrections | 2 |
| 1. Progression dans `progress`, profil par jeu | 4, 5 |
| 2. Mise en page, chemin d'objectif (forgée / création la plus proche / armure), liste de courses sans double compte, % selon le profil et le contenu masqué, règles d'états | 3, 4, 6 |
| 3. Accès (barre latérale, fiche d'arme), onglet Armes (puces, graphe, panneau, recherche), onglet Armures (profil, rangs, sets, %), liste de courses, mémorisation | 6, 7 |
| 5. Erreurs : identifiant disparu, recette inconnue, échec d'écriture, pièce sans set | 3, 4, 5, 7 |
| 6. Tests : pipeline, domaine, requêtes, vraie base, bout en bout | 1 à 8 |
