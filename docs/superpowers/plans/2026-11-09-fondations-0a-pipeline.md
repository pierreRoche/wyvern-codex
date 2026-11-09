# Fondations 0a — Pipeline de données MH4U — Plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `python -m pipeline build mh4u` produit `data/mh4u.game.db` (schéma commun, noms FR) et un rapport `data/mh4u.report.md`, avec validations bloquantes et vérification croisée.

**Architecture:** Le pipeline charge les sources (base SQLite GHS + pages Kiranico mises en cache) dans une base SQLite **en mémoire** qui porte déjà le schéma commun. Les étapes partagées (corrections, validation, écriture atomique) travaillent sur cette base en SQL. Tout ce qui est propre à MH4U vit dans `pipeline/importers/mh4u/`.

**Tech Stack:** Python ≥ 3.12 (3.14 installé), `sqlite3` (stdlib), PyYAML, pytest.

**Spec :** [docs/superpowers/specs/2026-11-09-fondations-design.md](../specs/2026-11-09-fondations-design.md). Ce plan couvre les sections 3 (côté pipeline), 4, 5 et 7 (pipeline). L'appli fait l'objet du plan 0b.

## Global Constraints

- Plateforme : Windows. Les commandes sont écrites pour Git Bash (`.venv/Scripts/python`).
- Toutes les commandes se lancent depuis la racine du dépôt `E:\Dev\MonsterHunterAppli`.
- Identifiants stables : `mh4u:<type>:<_id GHS>` (types : `item`, `location`, `monster`, `hitzone`, `status`, `weakness`, `drop`, `quest`, `qreward`, `weapon`, `recipe`, `skilltree`, `skill`, `armor`, `decoration`).
- `meta.schema_version` = `1`.
- Priorité des sources : correction manuelle > Kiranico FR > base GHS. Un nom FR absent partout → nom anglais affiché, ligne `sources` en `fallback_en`, avertissement dans le rapport.
- Kiranico : au moins 1 seconde entre deux requêtes réseau ; toute page est mise en cache dans `pipeline/sources/mh4u/kiranico/` ; un build avec le cache complet ne fait aucune requête réseau.
- Les tests n'accèdent jamais au réseau (fixtures et clients factices).
- Rangs des quêtes MH4U (vérifiés sur Kiranico) : Caravane ★1-6 = `LR`, ★7-10 = `HR` ; Guilde et Événement ★1-3 = `LR`, ★4-7 = `HR`, ★8-10 = `G`.
- Messages du rapport et des erreurs en français.
- Commits fréquents ; chaque message de commit se termine par la ligne `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Faits établis sur les sources (à ne pas redécouvrir)

- Base GHS : `https://raw.githubusercontent.com/gatheringhallstudios/MonsterHunter4UDatabase/master/app/src/main/assets/databases/mh4u.db.zip` (licence MIT), qui contient le fichier `mh4u.db` (UTF-8).
- Les armes, armures et joyaux sont aussi des lignes de `items` (même `_id`). Une recette d'arme peut demander une autre arme (le parent, ou dans 4 cas une arme d'une autre branche), et une récompense de quête est une armure. **La table `items` du schéma commun garde donc tous les objets, types `Weapon`, `Armor` et `Decoration` compris.**
- `components.type` ∈ `Create`, `Create A`, `Create B`, `Improve`.
- `weapons.affinity` vaut `''`, `'15'` ou `'-45/20'` (affinité / affinité en frénésie). `weapons.sharpness` vaut `'r.o.y.g.b.w.p r.o.y.g.b.w.p'` (normal / avec Tranchant +1). `parent_id` vaut `0` pour une racine.
- `monster_damage.body_part` contient l'état entre parenthèses (`'Head (Enraged)'`). `ko = -1` signifie « non applicable ».
- `monster_to_quest` n'a pas de colonne quantité : un même monstre peut apparaître sur plusieurs lignes d'une quête (4 cas). On prend `quantity` = nombre de lignes.
- Kiranico FR. La liste `/fr/mh4u/qu%C3%AAte` donne les 569 quêtes **dans le même ordre que GHS trié par `_id`** (même suite lieu/étoiles). 72 quêtes événement y ont pour nom `#N/A`.
- Kiranico. Les listes `/en/mh4u/monster` ↔ `/fr/mh4u/monstre` (106) et `/en/mh4u/item` ↔ `/fr/mh4u/article` (1916) sont alignées position par position.
- Kiranico. Les pages d'armes (`/en/mh4u/weapon/<type>`, `/fr/mh4u/arme/<type>`) embarquent `js_vars = {"weapons": [...]}` avec `id`, `local_name`, `attack`, `rarity`. Les pages monstre (`/fr/mh4u/monstre/<slug>`) embarquent `js_vars = {"monster": {...}}`, dont `monsterbodyparts[].local_name` (nom **anglais**) et `pivot.res_cut`, `res_impact`, `res_shot`, `res_fire`, `res_water`, `res_ice`, `res_thunder`, `res_dragon`.

## Structure des fichiers

```
pyproject.toml                         # dépendances + config pytest
pipeline/
  __init__.py
  __main__.py                          # CLI : fetch / build
  text.py                              # décodage, nettoyage, clés de comparaison
  report.py                            # Report (erreurs, avertissements, notes → markdown)
  schema/__init__.py                   # SCHEMA_VERSION, create_schema()
  schema/game_schema.sql               # DDL du schéma commun
  kiranico/__init__.py
  kiranico/client.py                   # KiranicoClient (cache + délai)
  kiranico/parse.py                    # parse_js_vars, parse_quest_list, parse_link_list
  importers/__init__.py                # IMPORTERS = {"mh4u": Mh4uImporter}
  importers/base.py                    # Protocol Importer
  importers/mh4u/__init__.py
  importers/mh4u/mappings.py           # Mh4uMappings (YAML → traductions, rangs, codes)
  importers/mh4u/fields.py             # parsing des champs GHS (affinité, tranchant, éléments…)
  importers/mh4u/pages.py              # chemins des pages Kiranico
  importers/mh4u/names.py              # FrNames, collect_fr_names()
  importers/mh4u/ghs.py                # load_ghs() : GHS → schéma commun
  importers/mh4u/importer.py           # Mh4uImporter (fetch/load/crosscheck)
  corrections.py                       # load_corrections(), apply_corrections()
  validate.py                          # validate()
  crosscheck.py                        # crosscheck_weapons(), crosscheck_hitzones()
  build.py                             # build_game(), write_meta(), write_atomic()
  mappings/mh4u.yaml                   # traductions des parties, états, conditions, statuts, types d'armes, rangs
  corrections/mh4u.yaml                # corrections manuelles (vide au départ)
  tests/
    conftest.py
    fixtures/ghs_mini.sql              # mini base GHS
    golden/mh4u.yaml                   # valeurs de référence réelles
    test_text.py, test_report.py, test_schema.py, test_kiranico_client.py,
    test_kiranico_parse.py, test_mappings.py, test_fields.py, test_names.py,
    test_ghs_loader.py, test_corrections.py, test_validate.py, test_crosscheck.py,
    test_build.py, test_cli.py, test_real_mh4u.py
```

---

### Task 1 : Projet Python et utilitaires de texte

**Files:**
- Create: `pyproject.toml`, `pipeline/__init__.py`, `pipeline/text.py`, `pipeline/tests/__init__.py`, `pipeline/tests/test_text.py`

**Interfaces:**
- Produces: `decode_mixed(data: bytes) -> str`, `clean_text(s: str) -> str`, `norm_key(s: str) -> str`

- [ ] **Step 1 : Créer le projet et l'environnement virtuel**

`pyproject.toml` :

```toml
[build-system]
requires = ["setuptools>=69"]
build-backend = "setuptools.build_meta"

[project]
name = "mh-pipeline"
version = "0.1.0"
requires-python = ">=3.12"
dependencies = ["pyyaml>=6.0"]

[project.optional-dependencies]
dev = ["pytest>=8.0"]

[tool.setuptools.packages.find]
include = ["pipeline*"]

[tool.pytest.ini_options]
testpaths = ["pipeline/tests"]
markers = ["real: tests sur la vraie base générée (data/mh4u.game.db)"]
```

`pipeline/__init__.py` et `pipeline/tests/__init__.py` : fichiers vides.

Run:
```bash
python -m venv .venv
.venv/Scripts/python -m pip install -e ".[dev]"
```
Expected: `Successfully installed ... mh-pipeline-0.1.0 ... pytest ... PyYAML ...`

- [ ] **Step 2 : Écrire les tests**

`pipeline/tests/test_text.py` :

```python
from pipeline.text import clean_text, decode_mixed, norm_key


def test_decode_mixed_handles_utf8():
    assert decode_mixed("Éclat Rathalos".encode("utf-8")) == "Éclat Rathalos"


def test_decode_mixed_falls_back_to_cp1252_for_invalid_bytes():
    assert decode_mixed(b"Cl\xe9 caf\xc3\xa9") == "Clé café"


def test_clean_text_unescapes_entities_and_collapses_spaces():
    assert clean_text("  Le&ccedil;on :\n &Eacute;p&eacute;e  ") == "Leçon : Épée"


def test_norm_key_lowercases_strips_accents_and_punctuation():
    assert norm_key("Sword & Shield") == "sword shield"
    assert norm_key("Épée longue") == "epee longue"
    assert norm_key("Defender's Blade") == "defender s blade"


def test_norm_key_keeps_plus_signs():
    assert norm_key("Rathalos Scale+") == "rathalos scale+"
    assert norm_key("Rathalos Scale+") != norm_key("Rathalos Scale")
```

- [ ] **Step 3 : Vérifier que les tests échouent**

Run: `.venv/Scripts/python -m pytest pipeline/tests/test_text.py -v`
Expected: FAIL avec `ModuleNotFoundError: No module named 'pipeline.text'`

- [ ] **Step 4 : Implémenter**

`pipeline/text.py` :

```python
"""Utilitaires texte : décodage robuste, nettoyage HTML, clés de comparaison."""
import codecs
import html
import re
import unicodedata


def _cp1252_fallback(err: UnicodeDecodeError) -> tuple[str, int]:
    chunk = err.object[err.start:err.end]
    return chunk.decode("cp1252", errors="replace"), err.end


codecs.register_error("cp1252_fallback", _cp1252_fallback)


def decode_mixed(data: bytes) -> str:
    """Décode de l'UTF-8 ; les octets invalides sont relus en cp1252."""
    return data.decode("utf-8", errors="cp1252_fallback")


def clean_text(s: str) -> str:
    """Décode les entités HTML et normalise les espaces."""
    return re.sub(r"\s+", " ", html.unescape(s)).strip()


def norm_key(s: str) -> str:
    """Clé de comparaison : minuscules, sans accents, ponctuation → espace ('+' conservé)."""
    s = unicodedata.normalize("NFKD", s)
    s = "".join(ch for ch in s if not unicodedata.combining(ch))
    s = re.sub(r"[^a-z0-9+]+", " ", s.lower())
    return s.strip()
```

- [ ] **Step 5 : Vérifier que les tests passent**

Run: `.venv/Scripts/python -m pytest pipeline/tests/test_text.py -v`
Expected: 5 passed

- [ ] **Step 6 : Commit**

```bash
git add pyproject.toml pipeline/__init__.py pipeline/text.py pipeline/tests/__init__.py pipeline/tests/test_text.py
git commit -m "feat(pipeline): projet Python et utilitaires de texte

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2 : Rapport et schéma commun

**Files:**
- Create: `pipeline/report.py`, `pipeline/schema/__init__.py`, `pipeline/schema/game_schema.sql`, `pipeline/tests/test_report.py`, `pipeline/tests/test_schema.py`

**Interfaces:**
- Produces: `Report` (`errors`, `warnings`, `notes`, `error()`, `warn()`, `note()`, `ok`, `to_markdown(title)`), `SCHEMA_VERSION = 1`, `create_schema(conn)`

- [ ] **Step 1 : Écrire les tests**

`pipeline/tests/test_report.py` :

```python
from pipeline.report import Report


def test_report_is_ok_without_errors():
    report = Report()
    report.warn("attention")
    report.note("info")
    assert report.ok


def test_report_not_ok_with_error():
    report = Report()
    report.error("cassé")
    assert not report.ok


def test_to_markdown_lists_all_sections_with_counts():
    report = Report()
    report.error("E1")
    report.warn("W1")
    report.warn("W2")
    md = report.to_markdown("Rapport test")
    assert md.startswith("# Rapport test")
    assert "## Erreurs (1)" in md and "- E1" in md
    assert "## Avertissements (2)" in md and "- W2" in md
    assert "## Notes (0)" in md
```

`pipeline/tests/test_schema.py` :

```python
import sqlite3

import pytest

from pipeline.schema import SCHEMA_VERSION, create_schema

EXPECTED_TABLES = {
    "meta", "locations", "items", "monsters", "monster_hitzones", "monster_status",
    "monster_weakness", "monster_drops", "quests", "quest_monsters", "quest_rewards",
    "quest_prereqs", "weapons", "weapon_recipes", "skill_trees", "skills", "armor",
    "armor_skills", "decorations", "decoration_skills", "motion_values",
    "rules_constants", "modifiers", "sources",
}


def test_schema_version_is_1():
    assert SCHEMA_VERSION == 1


def test_create_schema_creates_all_tables():
    conn = sqlite3.connect(":memory:")
    create_schema(conn)
    tables = {r[0] for r in conn.execute("SELECT name FROM sqlite_master WHERE type='table'")}
    assert EXPECTED_TABLES <= tables


def test_duplicate_ids_are_rejected():
    conn = sqlite3.connect(":memory:")
    create_schema(conn)
    conn.execute("INSERT INTO locations VALUES ('mh4u:location:1', 'A', 'A')")
    with pytest.raises(sqlite3.IntegrityError):
        conn.execute("INSERT INTO locations VALUES ('mh4u:location:1', 'B', 'B')")


def test_foreign_key_check_detects_orphans():
    conn = sqlite3.connect(":memory:")
    create_schema(conn)
    conn.execute(
        "INSERT INTO monster_hitzones (id, monster_id, part_en, state) "
        "VALUES ('mh4u:hitzone:1', 'mh4u:monster:999', 'Head', 'normal')"
    )
    assert conn.execute("PRAGMA foreign_key_check").fetchall()
```

- [ ] **Step 2 : Vérifier que les tests échouent**

Run: `.venv/Scripts/python -m pytest pipeline/tests/test_report.py pipeline/tests/test_schema.py -v`
Expected: FAIL avec `ModuleNotFoundError`

- [ ] **Step 3 : Implémenter**

`pipeline/report.py` :

```python
"""Rapport d'import : erreurs (bloquantes), avertissements, notes."""
from dataclasses import dataclass, field


@dataclass
class Report:
    errors: list[str] = field(default_factory=list)
    warnings: list[str] = field(default_factory=list)
    notes: list[str] = field(default_factory=list)

    def error(self, msg: str) -> None:
        self.errors.append(msg)

    def warn(self, msg: str) -> None:
        self.warnings.append(msg)

    def note(self, msg: str) -> None:
        self.notes.append(msg)

    @property
    def ok(self) -> bool:
        return not self.errors

    def to_markdown(self, title: str) -> str:
        lines = [f"# {title}", ""]
        for heading, items in (
            ("Erreurs", self.errors),
            ("Avertissements", self.warnings),
            ("Notes", self.notes),
        ):
            lines.append(f"## {heading} ({len(items)})")
            lines.append("")
            lines.extend(f"- {item}" for item in items)
            lines.append("")
        return "\n".join(lines)
```

`pipeline/schema/__init__.py` :

```python
"""Schéma commun des bases de jeu (contrat entre le pipeline et l'appli)."""
import sqlite3
from pathlib import Path

SCHEMA_VERSION = 1

_DDL = Path(__file__).with_name("game_schema.sql")


def create_schema(conn: sqlite3.Connection) -> None:
    conn.executescript(_DDL.read_text(encoding="utf-8"))
```

`pipeline/schema/game_schema.sql` :

```sql
-- Schéma commun des bases <jeu>.game.db — version 1.
-- Tous les identifiants sont des textes stables « <jeu>:<type>:<id source> ».

CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);

CREATE TABLE locations (
  id TEXT PRIMARY KEY,
  name_fr TEXT NOT NULL,
  name_en TEXT NOT NULL
);

CREATE TABLE items (
  id TEXT PRIMARY KEY,
  name_fr TEXT NOT NULL,
  name_en TEXT NOT NULL,
  type TEXT NOT NULL,
  rarity INTEGER,
  buy INTEGER,
  sell INTEGER,
  description_fr TEXT,
  description_en TEXT
);

CREATE TABLE monsters (
  id TEXT PRIMARY KEY,
  name_fr TEXT NOT NULL,
  name_en TEXT NOT NULL,
  size TEXT NOT NULL CHECK (size IN ('large', 'small')),
  extra TEXT NOT NULL DEFAULT '{}'
);

CREATE TABLE monster_hitzones (
  id TEXT PRIMARY KEY,
  monster_id TEXT NOT NULL REFERENCES monsters(id),
  part_en TEXT NOT NULL,
  part_fr TEXT,
  state TEXT NOT NULL,
  state_fr TEXT,
  cut INTEGER, impact INTEGER, shot INTEGER,
  fire INTEGER, water INTEGER, thunder INTEGER, ice INTEGER, dragon INTEGER,
  ko INTEGER
);

CREATE TABLE monster_status (
  id TEXT PRIMARY KEY,
  monster_id TEXT NOT NULL REFERENCES monsters(id),
  status TEXT NOT NULL,
  status_fr TEXT,
  initial INTEGER, increase INTEGER, max INTEGER, duration INTEGER, damage INTEGER
);

CREATE TABLE monster_weakness (
  id TEXT PRIMARY KEY,
  monster_id TEXT NOT NULL REFERENCES monsters(id),
  state TEXT NOT NULL,
  fire INTEGER, water INTEGER, thunder INTEGER, ice INTEGER, dragon INTEGER,
  poison INTEGER, paralysis INTEGER, sleep INTEGER,
  pitfall_trap INTEGER, shock_trap INTEGER, flash_bomb INTEGER,
  sonic_bomb INTEGER, dung_bomb INTEGER, meat INTEGER
);

CREATE TABLE monster_drops (
  id TEXT PRIMARY KEY,
  monster_id TEXT NOT NULL REFERENCES monsters(id),
  rank TEXT NOT NULL CHECK (rank IN ('LR', 'HR', 'G')),
  condition TEXT NOT NULL,
  condition_fr TEXT,
  item_id TEXT NOT NULL REFERENCES items(id),
  percentage INTEGER NOT NULL,
  quantity INTEGER NOT NULL
);

CREATE TABLE quests (
  id TEXT PRIMARY KEY,
  name_fr TEXT NOT NULL,
  name_en TEXT NOT NULL,
  hub TEXT NOT NULL CHECK (hub IN ('caravan', 'guild', 'event')),
  category TEXT NOT NULL CHECK (category IN ('normal', 'key', 'urgent')),
  rank TEXT NOT NULL CHECK (rank IN ('LR', 'HR', 'G')),
  stars INTEGER NOT NULL,
  location_id TEXT NOT NULL REFERENCES locations(id),
  goal_fr TEXT,
  goal_en TEXT NOT NULL,
  sub_goal_en TEXT,
  time_limit INTEGER, fee INTEGER, reward_z INTEGER, hrp INTEGER,
  sub_reward_z INTEGER, sub_hrp INTEGER
);

CREATE TABLE quest_monsters (
  quest_id TEXT NOT NULL REFERENCES quests(id),
  monster_id TEXT NOT NULL REFERENCES monsters(id),
  quantity INTEGER,
  unstable INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (quest_id, monster_id)
);

CREATE TABLE quest_rewards (
  id TEXT PRIMARY KEY,
  quest_id TEXT NOT NULL REFERENCES quests(id),
  slot TEXT NOT NULL CHECK (slot IN ('A', 'B', 'sub')),
  item_id TEXT NOT NULL REFERENCES items(id),
  percentage INTEGER NOT NULL,
  quantity INTEGER NOT NULL
);

CREATE TABLE quest_prereqs (
  quest_id TEXT NOT NULL REFERENCES quests(id),
  prereq_quest_id TEXT NOT NULL REFERENCES quests(id),
  PRIMARY KEY (quest_id, prereq_quest_id)
);

CREATE TABLE weapons (
  id TEXT PRIMARY KEY,
  name_fr TEXT NOT NULL,
  name_en TEXT NOT NULL,
  weapon_type TEXT NOT NULL,
  parent_id TEXT REFERENCES weapons(id),
  rarity INTEGER,
  attack INTEGER NOT NULL,
  affinity INTEGER NOT NULL DEFAULT 0,
  elements TEXT NOT NULL DEFAULT '[]',
  sharpness TEXT,
  slots INTEGER NOT NULL DEFAULT 0,
  defense INTEGER,
  creation_cost INTEGER,
  upgrade_cost INTEGER,
  is_final INTEGER NOT NULL DEFAULT 0,
  extra TEXT NOT NULL DEFAULT '{}'
);

CREATE TABLE weapon_recipes (
  id TEXT PRIMARY KEY,
  weapon_id TEXT NOT NULL REFERENCES weapons(id),
  kind TEXT NOT NULL CHECK (kind IN ('create', 'create_a', 'create_b', 'upgrade')),
  item_id TEXT NOT NULL REFERENCES items(id),
  quantity INTEGER NOT NULL
);

CREATE TABLE skill_trees (
  id TEXT PRIMARY KEY,
  name_fr TEXT NOT NULL,
  name_en TEXT NOT NULL
);

CREATE TABLE skills (
  id TEXT PRIMARY KEY,
  skill_tree_id TEXT NOT NULL REFERENCES skill_trees(id),
  points INTEGER NOT NULL,
  name_fr TEXT NOT NULL,
  name_en TEXT NOT NULL,
  description_fr TEXT,
  description_en TEXT
);

CREATE TABLE armor (
  id TEXT PRIMARY KEY,
  name_fr TEXT NOT NULL,
  name_en TEXT NOT NULL,
  slot TEXT NOT NULL,
  rarity INTEGER,
  defense INTEGER, max_defense INTEGER,
  fire_res INTEGER, water_res INTEGER, thunder_res INTEGER, ice_res INTEGER, dragon_res INTEGER,
  gender TEXT, hunter_type TEXT,
  slots INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE armor_skills (
  armor_id TEXT NOT NULL REFERENCES armor(id),
  skill_tree_id TEXT NOT NULL REFERENCES skill_trees(id),
  points INTEGER NOT NULL,
  PRIMARY KEY (armor_id, skill_tree_id)
);

CREATE TABLE decorations (
  id TEXT PRIMARY KEY,
  name_fr TEXT NOT NULL,
  name_en TEXT NOT NULL,
  rarity INTEGER,
  slots INTEGER NOT NULL
);

CREATE TABLE decoration_skills (
  decoration_id TEXT NOT NULL REFERENCES decorations(id),
  skill_tree_id TEXT NOT NULL REFERENCES skill_trees(id),
  points INTEGER NOT NULL,
  PRIMARY KEY (decoration_id, skill_tree_id)
);

-- Données de calcul : forme fixée ici, contenu défini par le sous-projet 2.
CREATE TABLE motion_values (
  id TEXT PRIMARY KEY,
  weapon_type TEXT NOT NULL,
  attack_fr TEXT NOT NULL,
  attack_en TEXT NOT NULL,
  "values" TEXT NOT NULL,
  damage_type TEXT NOT NULL,
  element_mult REAL,
  extra TEXT NOT NULL DEFAULT '{}'
);

CREATE TABLE rules_constants (key TEXT PRIMARY KEY, value TEXT NOT NULL);

CREATE TABLE modifiers (
  id TEXT PRIMARY KEY,
  source_kind TEXT NOT NULL CHECK (source_kind IN ('skill', 'item', 'food', 'felyne', 'other')),
  source_id TEXT,
  name_fr TEXT NOT NULL,
  effects TEXT NOT NULL
);

-- Provenance des données qui ne viennent pas de la source par défaut (GHS).
CREATE TABLE sources (
  table_name TEXT NOT NULL,
  row_id TEXT NOT NULL,
  source TEXT NOT NULL CHECK (source IN ('ghs', 'kiranico', 'manual', 'fallback_en')),
  ref TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (table_name, row_id, source, ref)
);

CREATE INDEX idx_drops_item ON monster_drops(item_id);
CREATE INDEX idx_drops_monster ON monster_drops(monster_id, rank);
CREATE INDEX idx_rewards_item ON quest_rewards(item_id);
CREATE INDEX idx_rewards_quest ON quest_rewards(quest_id);
CREATE INDEX idx_quest_monsters_monster ON quest_monsters(monster_id);
CREATE INDEX idx_weapons_parent ON weapons(parent_id);
CREATE INDEX idx_weapons_type ON weapons(weapon_type);
CREATE INDEX idx_hitzones_monster ON monster_hitzones(monster_id);
CREATE INDEX idx_recipes_weapon ON weapon_recipes(weapon_id);
```

- [ ] **Step 4 : Vérifier que les tests passent**

Run: `.venv/Scripts/python -m pytest pipeline/tests/test_report.py pipeline/tests/test_schema.py -v`
Expected: 7 passed

- [ ] **Step 5 : Commit**

```bash
git add pipeline/report.py pipeline/schema pipeline/tests/test_report.py pipeline/tests/test_schema.py
git commit -m "feat(pipeline): rapport d'import et schéma commun v1

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3 : Client Kiranico avec cache et délai

**Files:**
- Create: `pipeline/kiranico/__init__.py` (vide), `pipeline/kiranico/client.py`, `pipeline/tests/test_kiranico_client.py`

**Interfaces:**
- Consumes: `decode_mixed` (Task 1)
- Produces: `KiranicoClient(cache_dir: Path, http_get=..., delay=1.0, offline=False, sleep=time.sleep, clock=time.monotonic)`, `.get(path: str) -> str`, `.cache_path(path) -> Path`, `.cached_page_count -> int`, exception `KiranicoCacheMiss`, constante `BASE_URL`

- [ ] **Step 1 : Écrire les tests**

`pipeline/tests/test_kiranico_client.py` :

```python
import pytest

from pipeline.kiranico.client import BASE_URL, KiranicoCacheMiss, KiranicoClient


class FakeHttp:
    def __init__(self):
        self.urls = []

    def __call__(self, url):
        self.urls.append(url)
        return "<p>Qu\u00eate</p>".encode("utf-8")


class FakeTime:
    def __init__(self):
        self.now = 100.0
        self.slept = []

    def clock(self):
        return self.now

    def sleep(self, seconds):
        self.slept.append(seconds)
        self.now += seconds


def make_client(tmp_path, **kw):
    http, t = FakeHttp(), FakeTime()
    client = KiranicoClient(tmp_path, http_get=http, sleep=t.sleep, clock=t.clock, **kw)
    return client, http, t


def test_get_fetches_then_serves_from_cache(tmp_path):
    client, http, _ = make_client(tmp_path)
    assert client.get("/fr/mh4u/monstre") == "<p>Quête</p>"
    assert client.get("/fr/mh4u/monstre") == "<p>Quête</p>"
    assert http.urls == [BASE_URL + "/fr/mh4u/monstre"]
    assert client.cached_page_count == 1


def test_cache_survives_new_client(tmp_path):
    client, _, _ = make_client(tmp_path)
    client.get("/a")
    other, http, _ = make_client(tmp_path)
    other.get("/a")
    assert http.urls == []


def test_waits_between_network_requests(tmp_path):
    client, _, t = make_client(tmp_path, delay=1.0)
    client.get("/a")
    t.now += 0.25
    client.get("/b")
    assert t.slept == [pytest.approx(0.75)]


def test_offline_raises_on_cache_miss(tmp_path):
    client, http, _ = make_client(tmp_path, offline=True)
    with pytest.raises(KiranicoCacheMiss):
        client.get("/absent")
    assert http.urls == []
```

- [ ] **Step 2 : Vérifier que les tests échouent**

Run: `.venv/Scripts/python -m pytest pipeline/tests/test_kiranico_client.py -v`
Expected: FAIL avec `ModuleNotFoundError`

- [ ] **Step 3 : Implémenter**

`pipeline/kiranico/client.py` :

```python
"""Accès à Kiranico : cache disque systématique et délai entre requêtes."""
import hashlib
import time
import urllib.request
from pathlib import Path
from typing import Callable

from pipeline.text import decode_mixed

BASE_URL = "https://kiranico.com"
USER_AGENT = "MonsterHunterAppli-pipeline/0.1 (usage personnel, requetes espacees et mises en cache)"


class KiranicoCacheMiss(Exception):
    """Page absente du cache alors que le client est hors-ligne."""


def _http_get(url: str) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(req, timeout=30) as resp:
        return resp.read()


class KiranicoClient:
    def __init__(
        self,
        cache_dir: Path,
        http_get: Callable[[str], bytes] = _http_get,
        delay: float = 1.0,
        offline: bool = False,
        sleep: Callable[[float], None] = time.sleep,
        clock: Callable[[], float] = time.monotonic,
    ):
        self.cache_dir = Path(cache_dir)
        self._http_get = http_get
        self.delay = delay
        self.offline = offline
        self._sleep = sleep
        self._clock = clock
        self._last_request: float | None = None

    def cache_path(self, path: str) -> Path:
        digest = hashlib.sha1(path.encode("utf-8")).hexdigest()
        return self.cache_dir / f"{digest}.html"

    def get(self, path: str) -> str:
        cached = self.cache_path(path)
        if cached.exists():
            return decode_mixed(cached.read_bytes())
        if self.offline:
            raise KiranicoCacheMiss(path)
        if self._last_request is not None:
            wait = self.delay - (self._clock() - self._last_request)
            if wait > 0:
                self._sleep(wait)
        data = self._http_get(BASE_URL + path)
        self._last_request = self._clock()
        self.cache_dir.mkdir(parents=True, exist_ok=True)
        cached.write_bytes(data)
        return decode_mixed(data)

    @property
    def cached_page_count(self) -> int:
        if not self.cache_dir.exists():
            return 0
        return sum(1 for _ in self.cache_dir.glob("*.html"))
```

- [ ] **Step 4 : Vérifier que les tests passent**

Run: `.venv/Scripts/python -m pytest pipeline/tests/test_kiranico_client.py -v`
Expected: 4 passed

- [ ] **Step 5 : Commit**

```bash
git add pipeline/kiranico pipeline/tests/test_kiranico_client.py
git commit -m "feat(pipeline): client Kiranico avec cache disque et délai

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4 : Parsers Kiranico

**Files:**
- Create: `pipeline/kiranico/parse.py`, `pipeline/tests/test_kiranico_parse.py`

**Interfaces:**
- Consumes: `clean_text` (Task 1)
- Produces: `QuestRow(hub_slug: str, stars: int, name: str | None, goal: str | None)` (frozen dataclass), `parse_js_vars(html) -> dict`, `parse_quest_list(html) -> list[QuestRow]`, `parse_link_list(html, section) -> list[tuple[str, str]]` (slug, texte)

- [ ] **Step 1 : Écrire les tests**

Les fragments HTML reprennent la structure réelle des pages (relevée le 2026-11-09).

`pipeline/tests/test_kiranico_parse.py` :

```python
import pytest

from pipeline.kiranico.parse import QuestRow, parse_js_vars, parse_link_list, parse_quest_list

QUEST_LIST = """
<h2>Caravane</h2> <table class="table table-bordered">
<tr> <td class="shrink" rowspan="2">1</td> <td class="expand">
<a href="https://kiranico.com/fr/mh4u/qu%C3%AAte/caravane/1/quete-du-steak">Qu&ecirc;te du steak</a>
<span class="badge">Clé</span> </td> </tr>
<tr> <td><small>Livrer 1 steak à point ou 1 steak saignant</small></td> </tr>
<tr> <td class="shrink" rowspan="2">10</td> <td class="expand">
<a href="https://kiranico.com/fr/mh4u/qu%C3%AAte/evenement/10/na">#N/A</a> </td> </tr>
<tr> <td><small>#N/A</small></td> </tr>
"""

LINKS = """
<a href="https://kiranico.com/fr/mh4u/monstre">Monstres</a>
<a href="https://kiranico.com/fr/mh4u/monstre/seltas">Seltas</a>
<a href="https://kiranico.com/fr/mh4u/monstre/seltas-du-desert">Seltas du d&eacute;sert</a>
<a href="https://kiranico.com/index.php/fr/mh4u/monstre/rathalos" class="x">Rathalos</a>
"""

JS_VARS = """<script>
var js_vars = {"weapons":[{"id":1479,"local_name":"Hache en os","attack":378,"rarity":1}]};
</script>"""


def test_parse_quest_list_extracts_hub_stars_name_goal():
    rows = parse_quest_list(QUEST_LIST)
    assert rows[0] == QuestRow("caravane", 1, "Quête du steak", "Livrer 1 steak à point ou 1 steak saignant")


def test_parse_quest_list_turns_na_into_none():
    rows = parse_quest_list(QUEST_LIST)
    assert rows[1] == QuestRow("evenement", 10, None, None)


def test_parse_link_list_returns_slug_and_clean_text_in_order():
    assert parse_link_list(LINKS, "monstre") == [
        ("seltas", "Seltas"),
        ("seltas-du-desert", "Seltas du désert"),
        ("rathalos", "Rathalos"),
    ]


def test_parse_js_vars_decodes_embedded_json():
    data = parse_js_vars(JS_VARS)
    assert data["weapons"][0]["local_name"] == "Hache en os"


def test_parse_js_vars_raises_when_missing():
    with pytest.raises(ValueError, match="js_vars"):
        parse_js_vars("<html></html>")
```

- [ ] **Step 2 : Vérifier que les tests échouent**

Run: `.venv/Scripts/python -m pytest pipeline/tests/test_kiranico_parse.py -v`
Expected: FAIL avec `ModuleNotFoundError`

- [ ] **Step 3 : Implémenter**

`pipeline/kiranico/parse.py` :

```python
"""Extraction de données depuis les pages HTML de Kiranico."""
import json
import re
from dataclasses import dataclass

from pipeline.text import clean_text

_JS_VARS = re.compile(r"js_vars\s*=\s*(\{.*?\});\s*</script>", re.S)
_QUEST = re.compile(
    r'href="https://kiranico\.com/fr/mh4u/qu%C3%AAte/([a-z]+)/(\d+)/[^"]+">([^<]+)</a>'
    r".*?<small>([^<]*)</small>",
    re.S,
)


@dataclass(frozen=True)
class QuestRow:
    hub_slug: str
    stars: int
    name: str | None
    goal: str | None


def parse_js_vars(html: str) -> dict:
    match = _JS_VARS.search(html)
    if match is None:
        raise ValueError("js_vars introuvable dans la page")
    return json.loads(match.group(1))


def _value_or_none(text: str) -> str | None:
    cleaned = clean_text(text)
    return None if cleaned in ("", "#N/A") else cleaned


def parse_quest_list(html: str) -> list[QuestRow]:
    return [
        QuestRow(hub, int(stars), _value_or_none(name), _value_or_none(goal))
        for hub, stars, name, goal in _QUEST.findall(html)
    ]


def parse_link_list(html: str, section: str) -> list[tuple[str, str]]:
    """Liens « .../mh4u/<section>/<slug> » dans l'ordre du document."""
    pattern = re.compile(
        r'href="https://kiranico\.com/(?:index\.php/)?(?:fr|en)/mh4u/'
        + re.escape(section)
        + r'/([^"/]+)"[^>]*>([^<]+)<'
    )
    return [(slug, clean_text(text)) for slug, text in pattern.findall(html)]
```

- [ ] **Step 4 : Vérifier que les tests passent**

Run: `.venv/Scripts/python -m pytest pipeline/tests/test_kiranico_parse.py -v`
Expected: 5 passed

- [ ] **Step 5 : Commit**

```bash
git add pipeline/kiranico/parse.py pipeline/tests/test_kiranico_parse.py
git commit -m "feat(pipeline): parsers des pages Kiranico

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 5 : Tables de correspondance MH4U et parsing des champs GHS

**Files:**
- Create: `pipeline/mappings/mh4u.yaml`, `pipeline/importers/__init__.py` (temporairement vide), `pipeline/importers/mh4u/__init__.py` (vide), `pipeline/importers/mh4u/mappings.py`, `pipeline/importers/mh4u/fields.py`, `pipeline/tests/test_mappings.py`, `pipeline/tests/test_fields.py`

**Interfaces:**
- Consumes: `norm_key` (Task 1)
- Produces:
  - `WeaponType(code, kiranico_en, kiranico_fr, name_fr)`
  - `Mh4uMappings.load(path) -> Mh4uMappings` avec `.weapon_types: dict[str, WeaponType]` (clé = libellé GHS `wtype`), `.quest_rank(hub_en, stars) -> str`, `.condition(label_en) -> tuple[str, str | None]`, `.part(raw) -> tuple[str, str | None, str, str | None]` (part_en, part_fr, state, state_fr), `.state(label_en) -> tuple[str, str | None]`, `.status(label_en) -> tuple[str, str | None]`
  - `to_int(v) -> int | None`, `parse_affinity(v) -> tuple[int, int | None]`, `parse_sharpness(v) -> dict | None`, `parse_elements(pairs) -> list[dict]`, `weapon_extra(fields: dict) -> dict`

Les traductions FR ci-dessous sont des propositions. Elles se corrigent dans le YAML, sans toucher au code.

- [ ] **Step 1 : Créer `pipeline/mappings/mh4u.yaml`**

```yaml
# Correspondances MH4U : rangs, traductions FR des libellés absents des sources.
# Les traductions sont modifiables ici sans toucher au code.

quest_ranks:            # vérifié sur Kiranico (rank_id) le 2026-11-09
  Caravan: {LR: [1, 6], HR: [7, 10]}
  Guild:   {LR: [1, 3], HR: [4, 7], G: [8, 10]}
  Event:   {LR: [1, 3], HR: [4, 7], G: [8, 10]}

part_atoms:             # parties de monstre ; « A/B » est traduit atome par atome
  Arms: Bras
  Back: Dos
  Back Blade: Lame dorsale
  Back Fin: Nageoire dorsale
  Back Legs: Pattes arrière
  Belly: Ventre
  Blowhole: Évent
  Body: Corps
  Breast: Poitrail
  Broken Claw: Pince brisée
  Butt: Arrière-train
  Chest: Torse
  Claw: Pince
  Claw Tip: Bout de pince
  Face: Face
  Fang: Croc
  Fin: Nageoire
  Front Fin: Nageoire avant
  Front Legs: Pattes avant
  Head: Tête
  Head Weakness: Point faible de la tête
  Horn: Corne
  Leg Tip: Bout de patte
  Legs: Pattes
  Lower Body: Bas du corps
  Lowermost Lower Body: Extrémité du bas du corps
  Mouth: Bouche
  Neck: Cou
  Poison Stinger: Dard venimeux
  Resonating Organs: Organes résonants
  Shell: Carapace
  Tail: Queue
  Tail Pincer: Pince caudale
  Tail Tip: Bout de queue
  Thigh: Cuisse
  Thorn: Épine
  Upper Body: Haut du corps
  Uppermost Lower Body: Haut du bas du corps
  Wing: Aile
  Wing Flaps: Membranes alaires
  Winglegs: Ailes-pattes
  Wings: Ailes

states:                 # états des hitzones et des faiblesses
  Normal: {code: normal, fr: Normal}
  Break Part: {code: broken, fr: Partie brisée}
  Charged: {code: charged, fr: Chargé}
  Enraged: {code: enraged, fr: Enragé}
  Fatiqued: {code: exhausted, fr: Épuisé}
  Guarded: {code: guarded, fr: En garde}
  Ice Shield: {code: ice_shield, fr: Bouclier de glace}
  Invisible: {code: invisible, fr: Invisible}
  On Back: {code: on_back, fr: Sur le dos}
  Savaged: {code: savage, fr: Déchaîné}
  Tail Inflated: {code: tail_inflated, fr: Queue gonflée}
  Virused: {code: frenzy, fr: Frénésie}
  Wind Barriered: {code: wind_barrier, fr: Barrière de vent}
  Without Hide: {code: hideless, fr: Sans carapace}

conditions:             # conditions d'obtention des drops de monstres
  Body Carve: Découpe du corps
  Body Carve (Apparent Death): Découpe du corps (mort apparente)
  Body Carve (KO Large Kelbi): Découpe du corps (grand Kelbi assommé)
  Body Carve (KO): Découpe du corps (assommé)
  Break Antenna: Casser antenne
  Break Back: Casser dos
  Break Back Leg: Casser patte arrière
  Break Beak: Casser bec
  Break Belly: Casser ventre
  Break Blowhole: Casser évent
  Break Body: Casser corps
  Break Chest: Casser torse
  Break Claw: Casser pince
  Break Cover Skin: Casser peau protectrice
  Break Ear: Casser oreille
  Break Eye: Casser œil
  Break Fin: Casser nageoire
  Break Front Leg: Casser patte avant
  Break Head: Casser tête
  Break Horn: Casser corne
  Break Jaw: Casser mâchoire
  Break Leg: Casser patte
  Break Poison Stinger: Casser dard venimeux
  Break Shell: Casser carapace
  Break Tail: Casser queue
  Break Talon: Casser serre
  Break Wing: Casser aile
  Break Wing Leg: Casser aile-patte
  Bug-Catching Back: Capture d'insectes (dos)
  Capture: Capture
  Head Carve: Découpe de la tête
  Lower Body Carve: Découpe du bas du corps
  Mining Back: Minage (dos)
  Mining Ore: Minage (minerai)
  Mining Scale: Minage (écaille)
  Mouth Carve: Découpe de la bouche
  Shiny Drop: Objet brillant
  Shiny Drop (Ballista): Objet brillant (baliste)
  Shiny Drop (Blue): Objet brillant (bleu)
  Shiny Drop (Bone): Objet brillant (os)
  Shiny Drop (Breaking Ice): Objet brillant (glace brisée)
  Shiny Drop (Egg): Objet brillant (œuf)
  Shiny Drop (Gold Egg): Objet brillant (œuf doré)
  Shiny Drop (Gold): Objet brillant (doré)
  Shiny Drop (Gray): Objet brillant (gris)
  Shiny Drop (Green): Objet brillant (vert)
  Shiny Drop (Mushroom): Objet brillant (champignon)
  Shiny Drop (Orange): Objet brillant (orange)
  Shiny Drop (Ore): Objet brillant (minerai)
  Tail Carve: Découpe de la queue
  Upper Body Carve: Découpe du haut du corps
  Virus Reward: Récompense de frénésie

statuses:
  Blast: {code: blast, fr: Explosion}
  Exhaust: {code: exhaust, fr: Épuisement}
  Jump: {code: jump, fr: Saut}
  KO: {code: ko, fr: KO}
  Mount: {code: mount, fr: Chevauchée}
  Para: {code: paralysis, fr: Paralysie}
  Poison: {code: poison, fr: Poison}
  Sleep: {code: sleep, fr: Sommeil}

weapon_types:           # clé = libellé GHS (weapons.wtype)
  Great Sword: {code: great_sword, kiranico_en: greatsword, kiranico_fr: grandeepee, name_fr: Grande épée}
  Long Sword: {code: long_sword, kiranico_en: longsword, kiranico_fr: epeelongue, name_fr: Épée longue}
  Sword and Shield: {code: sword_and_shield, kiranico_en: sword, kiranico_fr: epeebouclier, name_fr: Épée et bouclier}
  Dual Blades: {code: dual_blades, kiranico_en: dualblades, kiranico_fr: lamesdoubles, name_fr: Lames doubles}
  Hammer: {code: hammer, kiranico_en: hammer, kiranico_fr: marteau, name_fr: Marteau}
  Hunting Horn: {code: hunting_horn, kiranico_en: huntinghorn, kiranico_fr: cornedechasse, name_fr: Corne de chasse}
  Lance: {code: lance, kiranico_en: lance, kiranico_fr: lance, name_fr: Lance}
  Gunlance: {code: gunlance, kiranico_en: gunlance, kiranico_fr: lancecanon, name_fr: Lancecanon}
  Switch Axe: {code: switch_axe, kiranico_en: switchaxe, kiranico_fr: morphohache, name_fr: Morpho-hache}
  Charge Blade: {code: charge_blade, kiranico_en: chargeblade, kiranico_fr: voltohache, name_fr: Volto-hache}
  Insect Glaive: {code: insect_glaive, kiranico_en: insectglaive, kiranico_fr: insectoglaive, name_fr: Insectoglaive}
  Light Bowgun: {code: light_bowgun, kiranico_en: lightbowgun, kiranico_fr: fusarbaleteleger, name_fr: Fusarbalète léger}
  Heavy Bowgun: {code: heavy_bowgun, kiranico_en: heavybowgun, kiranico_fr: fusarbaletelourd, name_fr: Fusarbalète lourd}
  Bow: {code: bow, kiranico_en: bow, kiranico_fr: arc, name_fr: Arc}
```

- [ ] **Step 2 : Écrire les tests**

`pipeline/tests/conftest.py` (fixture partagée, complétée en Task 7) :

```python
from pathlib import Path

import pytest

from pipeline.importers.mh4u.mappings import Mh4uMappings

PIPELINE_DIR = Path(__file__).resolve().parents[1]
FIXTURES = Path(__file__).parent / "fixtures"


@pytest.fixture
def maps() -> Mh4uMappings:
    return Mh4uMappings.load(PIPELINE_DIR / "mappings" / "mh4u.yaml")
```

`pipeline/tests/test_mappings.py` :

```python
import pytest


@pytest.mark.parametrize(
    "hub, stars, rank",
    [("Caravan", 1, "LR"), ("Caravan", 6, "LR"), ("Caravan", 7, "HR"), ("Caravan", 10, "HR"),
     ("Guild", 3, "LR"), ("Guild", 4, "HR"), ("Guild", 7, "HR"), ("Guild", 8, "G"),
     ("Event", 10, "G")],
)
def test_quest_rank(maps, hub, stars, rank):
    assert maps.quest_rank(hub, stars) == rank


def test_quest_rank_unknown_raises(maps):
    with pytest.raises(ValueError):
        maps.quest_rank("Caravan", 11)


def test_condition_code_and_label(maps):
    assert maps.condition("Tail Carve") == ("tail_carve", "Découpe de la queue")
    assert maps.condition("Shiny Drop (Ore)") == ("shiny_drop_ore", "Objet brillant (minerai)")
    assert maps.condition("Inconnue") == ("inconnue", None)


def test_part_without_state_is_normal(maps):
    assert maps.part("Head") == ("Head", "Tête", "normal", "Normal")


def test_part_with_state(maps):
    assert maps.part("Back Legs (Enraged)") == ("Back Legs", "Pattes arrière", "enraged", "Enragé")


def test_composite_part_is_translated_atom_by_atom(maps):
    assert maps.part("Claw/Tail Pincer (Break Part)") == (
        "Claw/Tail Pincer", "Pince / Pince caudale", "broken", "Partie brisée")


def test_unknown_part_atom_gives_none(maps):
    assert maps.part("Antenna") == ("Antenna", None, "normal", "Normal")


def test_status(maps):
    assert maps.status("Para") == ("paralysis", "Paralysie")


def test_weapon_types_cover_14_types(maps):
    assert len(maps.weapon_types) == 14
    assert maps.weapon_types["Charge Blade"].kiranico_fr == "voltohache"
```

`pipeline/tests/test_fields.py` :

```python
from pipeline.importers.mh4u.fields import (
    parse_affinity, parse_elements, parse_sharpness, to_int, weapon_extra,
)


def test_to_int():
    assert to_int(None) is None
    assert to_int("") is None
    assert to_int("-10") == -10
    assert to_int(250) == 250


def test_parse_affinity():
    assert parse_affinity("") == (0, None)
    assert parse_affinity(None) == (0, None)
    assert parse_affinity("15") == (15, None)
    assert parse_affinity("-45/20") == (-45, 20)


def test_parse_sharpness():
    assert parse_sharpness("5.7.13.5.0.0.0 5.7.13.13.0.0.0") == {
        "base": [5, 7, 13, 5, 0, 0, 0],
        "plus1": [5, 7, 13, 13, 0, 0, 0],
    }
    assert parse_sharpness("") is None


def test_parse_elements_skips_empty_and_flags_awaken():
    pairs = [("Fire", 250, False), ("", None, False), ("Blastblight", "120", True)]
    assert parse_elements(pairs) == [
        {"type": "fire", "value": 250, "awaken": False},
        {"type": "blastblight", "value": 120, "awaken": True},
    ]


def test_weapon_extra_keeps_only_non_empty_values():
    assert weapon_extra({"phial": "Impact", "horn_notes": "", "ammo": None}) == {"phial": "Impact"}
```

- [ ] **Step 3 : Vérifier que les tests échouent**

Run: `.venv/Scripts/python -m pytest pipeline/tests/test_mappings.py pipeline/tests/test_fields.py -v`
Expected: FAIL avec `ModuleNotFoundError`

- [ ] **Step 4 : Implémenter**

`pipeline/importers/mh4u/mappings.py` :

```python
"""Correspondances MH4U chargées depuis pipeline/mappings/mh4u.yaml."""
import re
from dataclasses import dataclass
from pathlib import Path

import yaml

from pipeline.text import norm_key

_PART_STATE = re.compile(r"^(.*?)(?: \(([^)]+)\))?$")


def _code(label: str) -> str:
    return norm_key(label).replace(" ", "_")


@dataclass(frozen=True)
class WeaponType:
    code: str
    kiranico_en: str
    kiranico_fr: str
    name_fr: str


@dataclass
class Mh4uMappings:
    quest_ranks: dict[str, dict[str, list[int]]]
    part_atoms: dict[str, str]
    states: dict[str, dict[str, str]]
    conditions: dict[str, str]
    statuses: dict[str, dict[str, str]]
    weapon_types: dict[str, WeaponType]

    @classmethod
    def load(cls, path: Path) -> "Mh4uMappings":
        raw = yaml.safe_load(Path(path).read_text(encoding="utf-8"))
        return cls(
            quest_ranks=raw["quest_ranks"],
            part_atoms=raw["part_atoms"],
            states=raw["states"],
            conditions=raw["conditions"],
            statuses=raw["statuses"],
            weapon_types={en: WeaponType(**v) for en, v in raw["weapon_types"].items()},
        )

    def quest_rank(self, hub: str, stars: int) -> str:
        for rank, (low, high) in self.quest_ranks[hub].items():
            if low <= stars <= high:
                return rank
        raise ValueError(f"Aucun rang défini pour {hub} {stars}★")

    def condition(self, label_en: str) -> tuple[str, str | None]:
        return _code(label_en), self.conditions.get(label_en)

    def state(self, label_en: str) -> tuple[str, str | None]:
        entry = self.states.get(label_en)
        if entry is None:
            return _code(label_en), None
        return entry["code"], entry["fr"]

    def part(self, raw: str) -> tuple[str, str | None, str, str | None]:
        """'Head (Enraged)' → ('Head', 'Tête', 'enraged', 'Enragé')."""
        match = _PART_STATE.match(raw.strip())
        part_en, state_en = match.group(1), match.group(2) or "Normal"
        atoms = [self.part_atoms.get(atom.strip()) for atom in part_en.split("/")]
        part_fr = None if None in atoms else " / ".join(atoms)
        state, state_fr = self.state(state_en)
        return part_en, part_fr, state, state_fr

    def status(self, label_en: str) -> tuple[str, str | None]:
        entry = self.statuses.get(label_en)
        if entry is None:
            return _code(label_en), None
        return entry["code"], entry["fr"]
```

`pipeline/importers/mh4u/fields.py` :

```python
"""Conversion des champs texte de la base GHS."""
from pipeline.text import norm_key


def to_int(value) -> int | None:
    if value is None:
        return None
    text = str(value).strip()
    if text in ("", "-"):
        return None
    return int(text)


def parse_affinity(value) -> tuple[int, int | None]:
    """'' → (0, None) ; '15' → (15, None) ; '-45/20' → (-45, 20) (affinité en frénésie)."""
    text = "" if value is None else str(value).strip()
    if not text:
        return 0, None
    if "/" in text:
        base, virus = text.split("/", 1)
        return int(base), int(virus)
    return int(text), None


def parse_sharpness(value) -> dict | None:
    """'r.o.y.g.b.w.p r.o.y.g.b.w.p' → {'base': [...7], 'plus1': [...7]}."""
    text = (value or "").strip()
    if not text:
        return None
    bars = [[int(n) for n in part.split(".")] for part in text.split()]
    return {"base": bars[0], "plus1": bars[1] if len(bars) > 1 else None}


def parse_elements(pairs) -> list[dict]:
    """pairs : itérable de (élément, valeur, éveil)."""
    out = []
    for element, value, awaken in pairs:
        if element:
            out.append({"type": norm_key(element).replace(" ", "_"), "value": to_int(value), "awaken": awaken})
    return out


def weapon_extra(fields: dict) -> dict:
    return {k: v for k, v in fields.items() if v not in (None, "")}
```

- [ ] **Step 5 : Vérifier que les tests passent**

Run: `.venv/Scripts/python -m pytest pipeline/tests/test_mappings.py pipeline/tests/test_fields.py -v`
Expected: 22 passed

- [ ] **Step 6 : Commit**

```bash
git add pipeline/mappings pipeline/importers pipeline/tests/conftest.py pipeline/tests/test_mappings.py pipeline/tests/test_fields.py
git commit -m "feat(pipeline): correspondances MH4U et parsing des champs GHS

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 6 : Collecte des noms FR depuis Kiranico

**Files:**
- Create: `pipeline/importers/mh4u/pages.py`, `pipeline/importers/mh4u/names.py`, `pipeline/tests/test_names.py`

**Interfaces:**
- Consumes: `KiranicoClient.get` (Task 3), `parse_*` (Task 4), `Mh4uMappings` (Task 5), `Report` (Task 2)
- Produces:
  - `PAGES: dict[str, str]`, `weapon_pages(wt: WeaponType) -> tuple[str, str]` (EN, FR), `monster_page_fr(slug) -> str`
  - `FrNames` : `monsters: dict[str, str]` (norm_key EN → FR), `items: dict[str, str]`, `weapons: dict[tuple[str, str], dict]` ((code type, norm_key EN) → `{"fr", "attack", "rarity"}`), `quests: list[QuestRow]`, `monster_pages: dict[str, str]` (norm_key EN → slug FR)
  - `pair_names(en, fr, label, report) -> dict[str, str]`, `collect_fr_names(client, maps, report) -> FrNames`

- [ ] **Step 1 : Écrire les tests**

`pipeline/tests/test_names.py` :

```python
import json

from pipeline.importers.mh4u.names import FrNames, collect_fr_names, pair_names
from pipeline.importers.mh4u.pages import PAGES, monster_page_fr, weapon_pages
from pipeline.report import Report


class FakeClient:
    def __init__(self, pages):
        self.pages = pages

    def get(self, path):
        return self.pages.get(path, "<html></html>")


def links(lang, section, entries):
    return "".join(
        f'<a href="https://kiranico.com/{lang}/mh4u/{section}/{slug}">{name}</a>' for slug, name in entries
    )


def weapons_page(weapons):
    return f"<script>var js_vars = {json.dumps({'weapons': weapons})};</script>"


def test_pair_names_maps_english_key_to_french():
    report = Report()
    result = pair_names([("a", "Rathalos Lash")], [("b", "Fouet Rathalos")], "objets", report)
    assert result == {"rathalos lash": "Fouet Rathalos"}


def test_pair_names_length_mismatch_is_an_error():
    report = Report()
    assert pair_names([("a", "A")], [], "objets", report) == {}
    assert "objets" in report.errors[0]


def test_pair_names_drops_ambiguous_keys_with_warning():
    report = Report()
    result = pair_names([("a", "Potion"), ("b", "Potion")], [("c", "Potion"), ("d", "Potion verte")], "objets", report)
    assert result == {}
    assert "potion" in report.warnings[0]


def test_collect_fr_names(maps):
    cb_en, cb_fr = weapon_pages(maps.weapon_types["Charge Blade"])
    client = FakeClient({
        PAGES["monsters_en"]: links("en", "monster", [("rathalos", "Rathalos")]),
        PAGES["monsters_fr"]: links("fr", "monstre", [("rathalos-fr", "Rathalos")]),
        PAGES["items_en"]: links("en", "item", [("rathalos-lash", "Rathalos Lash")]),
        PAGES["items_fr"]: links("fr", "article", [("fouet-rathalos", "Fouet Rathalos")]),
        PAGES["quests_fr"]: (
            '<a href="https://kiranico.com/fr/mh4u/qu%C3%AAte/caravane/1/x">Qu&ecirc;te du steak</a>'
            "<small>Livrer 1 steak</small>"
        ),
        cb_en: weapons_page([{"id": 7, "local_name": "Elite Blade", "attack": 252, "rarity": 1}]),
        cb_fr: weapons_page([{"id": 7, "local_name": "Lame garde d'élite", "attack": 252, "rarity": 1}]),
    })
    report = Report()
    fr = collect_fr_names(client, maps, report)
    assert isinstance(fr, FrNames)
    assert fr.monsters == {"rathalos": "Rathalos"}
    assert fr.monster_pages == {"rathalos": "rathalos-fr"}
    assert fr.items == {"rathalos lash": "Fouet Rathalos"}
    assert fr.quests[0].name == "Quête du steak"
    assert fr.weapons[("charge_blade", "elite blade")] == {"fr": "Lame garde d'élite", "attack": 252, "rarity": 1}
    assert report.ok


def test_monster_page_path():
    assert monster_page_fr("rathalos") == "/fr/mh4u/monstre/rathalos"
```

Note : les pages d'armes absentes du `FakeClient` renvoient `<html></html>`. `collect_fr_names` doit donc tolérer une page sans `js_vars` : avertissement, puis passage au type suivant.

- [ ] **Step 2 : Vérifier que les tests échouent**

Run: `.venv/Scripts/python -m pytest pipeline/tests/test_names.py -v`
Expected: FAIL avec `ModuleNotFoundError`

- [ ] **Step 3 : Implémenter**

`pipeline/importers/mh4u/pages.py` :

```python
"""Chemins des pages Kiranico utilisées pour MH4U."""
from .mappings import WeaponType

PAGES = {
    "monsters_en": "/en/mh4u/monster",
    "monsters_fr": "/fr/mh4u/monstre",
    "items_en": "/en/mh4u/item",
    "items_fr": "/fr/mh4u/article",
    "quests_fr": "/fr/mh4u/qu%C3%AAte",
}


def weapon_pages(wt: WeaponType) -> tuple[str, str]:
    return f"/en/mh4u/weapon/{wt.kiranico_en}", f"/fr/mh4u/arme/{wt.kiranico_fr}"


def monster_page_fr(slug: str) -> str:
    return f"/fr/mh4u/monstre/{slug}"
```

`pipeline/importers/mh4u/names.py` :

```python
"""Noms français issus de Kiranico (prioritaires sur la base GHS)."""
from dataclasses import dataclass, field

from pipeline.kiranico.parse import QuestRow, parse_js_vars, parse_link_list, parse_quest_list
from pipeline.report import Report
from pipeline.text import clean_text, norm_key

from .mappings import Mh4uMappings
from .pages import PAGES, weapon_pages


@dataclass
class FrNames:
    monsters: dict[str, str] = field(default_factory=dict)
    items: dict[str, str] = field(default_factory=dict)
    weapons: dict[tuple[str, str], dict] = field(default_factory=dict)
    quests: list[QuestRow] = field(default_factory=list)
    monster_pages: dict[str, str] = field(default_factory=dict)


def pair_names(en: list[tuple[str, str]], fr: list[tuple[str, str]], label: str, report: Report) -> dict[str, str]:
    """Associe deux listes Kiranico alignées (EN/FR) : clé EN normalisée → nom FR."""
    if len(en) != len(fr):
        report.error(f"Listes Kiranico {label} non alignées : {len(en)} EN / {len(fr)} FR")
        return {}
    result: dict[str, str] = {}
    ambiguous: set[str] = set()
    for (_, name_en), (_, name_fr) in zip(en, fr):
        key = norm_key(name_en)
        if key in result and result[key] != name_fr:
            ambiguous.add(key)
        result[key] = name_fr
    for key in sorted(ambiguous):
        del result[key]
        report.warn(f"Kiranico {label} : nom anglais ambigu « {key} » ignoré (à résoudre dans les corrections)")
    return result


def collect_fr_names(client, maps: Mh4uMappings, report: Report) -> FrNames:
    names = FrNames()

    monsters_en = parse_link_list(client.get(PAGES["monsters_en"]), "monster")
    monsters_fr = parse_link_list(client.get(PAGES["monsters_fr"]), "monstre")
    names.monsters = pair_names(monsters_en, monsters_fr, "monstres", report)
    if len(monsters_en) == len(monsters_fr):
        names.monster_pages = {
            norm_key(name_en): slug_fr for (_, name_en), (slug_fr, _) in zip(monsters_en, monsters_fr)
        }

    items_en = parse_link_list(client.get(PAGES["items_en"]), "item")
    items_fr = parse_link_list(client.get(PAGES["items_fr"]), "article")
    names.items = pair_names(items_en, items_fr, "objets", report)

    names.quests = parse_quest_list(client.get(PAGES["quests_fr"]))

    for wtype in maps.weapon_types.values():
        path_en, path_fr = weapon_pages(wtype)
        try:
            weapons_en = parse_js_vars(client.get(path_en))["weapons"]
            weapons_fr = {w["id"]: w for w in parse_js_vars(client.get(path_fr))["weapons"]}
        except ValueError:
            report.warn(f"Kiranico : page d'armes illisible pour {wtype.code}")
            continue
        for weapon in weapons_en:
            french = weapons_fr.get(weapon["id"])
            if french is None:
                report.warn(f"Kiranico : arme {weapon['id']} absente de la page FR {wtype.code}")
                continue
            names.weapons[(wtype.code, norm_key(weapon["local_name"]))] = {
                "fr": clean_text(french["local_name"]),
                "attack": weapon["attack"],
                "rarity": weapon["rarity"],
            }
    return names
```

- [ ] **Step 4 : Vérifier que les tests passent**

Run: `.venv/Scripts/python -m pytest pipeline/tests/test_names.py -v`
Expected: 5 passed

- [ ] **Step 5 : Commit**

```bash
git add pipeline/importers/mh4u/pages.py pipeline/importers/mh4u/names.py pipeline/tests/test_names.py
git commit -m "feat(pipeline): collecte des noms FR depuis Kiranico

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 7 : Chargement de la base GHS vers le schéma commun

**Files:**
- Create: `pipeline/tests/fixtures/ghs_mini.sql`, `pipeline/importers/mh4u/ghs.py`, `pipeline/tests/test_ghs_loader.py`
- Modify: `pipeline/tests/conftest.py` (ajouter les fixtures `ghs_conn`, `fr_names`, `loaded`)

**Interfaces:**
- Consumes: `create_schema` (Task 2), `Mh4uMappings` (Task 5), `fields` (Task 5), `FrNames`, `QuestRow` (Tasks 4 et 6)
- Produces: `load_ghs(ghs: sqlite3.Connection, out: sqlite3.Connection, fr: FrNames, maps: Mh4uMappings, report: Report) -> None`, `sid(kind: str, n) -> str`, constante `GAME = "mh4u"`

- [ ] **Step 1 : Créer la mini base GHS de test**

`pipeline/tests/fixtures/ghs_mini.sql`. Ce sont les colonnes GHS réellement lues, avec des valeurs inspirées des vraies données.

```sql
CREATE TABLE locations (_id INTEGER PRIMARY KEY, name TEXT, name_fr TEXT);
INSERT INTO locations VALUES (1, 'Ancestral Steppe', 'Steppe ancestrale'), (2, 'Primal Forest', 'Forêt primitive');

CREATE TABLE items (_id INTEGER PRIMARY KEY, name TEXT, name_fr TEXT, type TEXT, rarity INTEGER,
  buy INTEGER, sell INTEGER, description TEXT);
INSERT INTO items VALUES
  (1, 'Rathalos Shard', 'Éclat Rathalos', 'Flesh', 7, 0, 1000, 'A shard.'),
  (2, 'Rathalos Lash', 'Fouet Rathalos', 'Flesh', 7, 0, 2000, 'A lash.'),
  (3, 'Iron Ore', 'Minerai de fer', 'Ore', 1, 0, 10, 'Ore.'),
  (5, 'Nectar: Dragon++', 'Nectar : Dragon++', '', 3, 0, 0, ''),
  (6634, 'Elite Blade', 'Elite Blade', 'Weapon', 1, 0, 0, ''),
  (6635, 'Elite Blade+', 'Elite Blade+', 'Weapon', 2, 0, 0, ''),
  (1914, 'Rathalos Helm', 'Casque Rathalos', 'Armor', 5, 0, 0, ''),
  (1572, 'Attack Jewel 1', 'Joyau attaque 1', 'Decoration', 4, 0, 0, '');

CREATE TABLE monsters (_id INTEGER PRIMARY KEY, class TEXT, name TEXT, name_fr TEXT);
INSERT INTO monsters VALUES (72, 'Boss', 'Rathalos', 'Rathalos'), (1, 'Minion', 'Konchu', 'Konchu');

CREATE TABLE monster_damage (_id INTEGER PRIMARY KEY, monster_id INTEGER, body_part TEXT, cut INTEGER,
  impact INTEGER, shot INTEGER, fire INTEGER, water INTEGER, ice INTEGER, thunder INTEGER,
  dragon INTEGER, ko INTEGER);
INSERT INTO monster_damage VALUES
  (507, 72, 'Head', 65, 65, 55, 0, 10, 10, 15, 20, 100),
  (508, 72, 'Head (Enraged)', 70, 70, 60, 0, 10, 10, 15, 20, 100),
  (511, 72, 'Tail', 45, 40, 25, 0, 5, 5, 10, 20, -1);

CREATE TABLE monster_status (_id INTEGER PRIMARY KEY, monster_id INTEGER, status TEXT, initial INTEGER,
  increase INTEGER, max INTEGER, duration INTEGER, damage INTEGER);
INSERT INTO monster_status VALUES (1, 72, 'Para', 150, 100, 750, 10, 0), (2, 72, 'KO', 150, 100, 750, 10, NULL);

CREATE TABLE monster_weakness (_id INTEGER PRIMARY KEY, monster_id INTEGER, state TEXT, fire INTEGER,
  water INTEGER, thunder INTEGER, ice INTEGER, dragon INTEGER, poison INTEGER, paralysis INTEGER,
  sleep INTEGER, pitfall_trap INTEGER, shock_trap INTEGER, flash_bomb INTEGER, sonic_bomb INTEGER,
  dung_bomb INTEGER, meat INTEGER);
INSERT INTO monster_weakness VALUES (1, 72, 'Normal', 0, 2, 2, 1, 3, 2, 2, 2, 1, 1, 1, 0, 1, 1);

CREATE TABLE hunting_rewards (_id INTEGER PRIMARY KEY, item_id INTEGER, condition TEXT, monster_id INTEGER,
  rank TEXT, stack_size INTEGER, percentage INTEGER);
INSERT INTO hunting_rewards VALUES
  (1, 1, 'Body Carve', 72, 'G', 1, 38),
  (2, 2, 'Body Carve', 72, 'G', 1, 62),
  (3, 2, 'Tail Carve', 72, 'G', 1, 48),
  (4, 1, 'Tail Carve', 72, 'G', 1, 52),
  (5, 3, 'Break Head', 72, 'G', 2, 60);

CREATE TABLE quests (_id INTEGER PRIMARY KEY, name TEXT, goal TEXT, hub TEXT, type TEXT, stars INTEGER,
  location_id INTEGER, time_limit INTEGER, fee INTEGER, reward INTEGER, hrp INTEGER, sub_goal TEXT,
  sub_reward INTEGER, sub_hrp INTEGER);
INSERT INTO quests VALUES
  (1, 'Steak Your Ground', 'Deliver 1 Well-done Steak', 'Caravan', 'Key', 1, 1, 50, 0, 60, 30, NULL, NULL, NULL),
  (2, 'Sky Lord', 'Hunt a Rathalos', 'Guild', 'Normal', 8, 2, 50, 1200, 15000, 700, 'Break the head', 1500, 100),
  (3, 'Bonus: Something', 'Hunt a Rathalos', 'Event', 'Normal', 10, 2, 50, 1200, 15000, 700, NULL, NULL, NULL);

CREATE TABLE monster_to_quest (_id INTEGER PRIMARY KEY, monster_id INTEGER, quest_id INTEGER, unstable TEXT);
INSERT INTO monster_to_quest VALUES (1, 72, 2, 'no'), (2, 72, 3, 'yes'), (3, 72, 3, 'no');

CREATE TABLE quest_rewards (_id INTEGER PRIMARY KEY, quest_id INTEGER, item_id INTEGER, reward_slot TEXT,
  percentage INTEGER, stack_size INTEGER);
INSERT INTO quest_rewards VALUES (1, 2, 1, 'A', 100, 1), (2, 2, 2, 'A', 20, 1), (3, 2, 3, 'Sub', 80, 2);

CREATE TABLE quest_prereqs (_id INTEGER PRIMARY KEY, quest_id INTEGER, prereq_id INTEGER);
INSERT INTO quest_prereqs VALUES (1, 2, 1);

CREATE TABLE weapons (_id INTEGER PRIMARY KEY, parent_id INTEGER, wtype TEXT, creation_cost INTEGER,
  upgrade_cost INTEGER, attack INTEGER, max_attack INTEGER, element TEXT, element_attack INTEGER,
  element_2 TEXT, element_2_attack INTEGER, awaken TEXT, awaken_attack INTEGER, defense INTEGER,
  sharpness TEXT, affinity TEXT, horn_notes TEXT, shelling_type TEXT, phial TEXT, charges TEXT,
  coatings TEXT, recoil TEXT, reload_speed TEXT, rapid_fire TEXT, deviation TEXT, ammo TEXT,
  special_ammo TEXT, num_slots INTEGER, final INTEGER);
INSERT INTO weapons VALUES
  (6634, 0, 'Charge Blade', 1000, NULL, 252, NULL, '', NULL, '', NULL, '', NULL, 0,
   '7.6.17.0.0.0.0 7.6.17.8.0.0.0', '', '', '', 'Impact', '', '', '', '', '', '', '', '', 0, 0),
  (6635, 6634, 'Charge Blade', NULL, 2000, 324, NULL, 'Fire', 250, '', NULL, '', NULL, 0,
   '5.7.13.5.0.0.0 5.7.13.13.0.0.0', '-10/15', '', '', 'Impact', '', '', '', '', '', '', '', '', 1, 1);

CREATE TABLE components (_id INTEGER PRIMARY KEY, created_item_id INTEGER, component_item_id INTEGER,
  quantity INTEGER, type TEXT);
INSERT INTO components VALUES
  (1, 6634, 3, 5, 'Create'),
  (2, 6635, 6634, 1, 'Improve'),
  (3, 6635, 1, 2, 'Improve'),
  (4, 1914, 1, 3, 'Create');

CREATE TABLE skill_trees (_id INTEGER PRIMARY KEY, name TEXT, name_fr TEXT);
INSERT INTO skill_trees VALUES (1, 'Attack', 'Attaque');

CREATE TABLE skills (_id INTEGER PRIMARY KEY, skill_tree_id INTEGER, required_skill_tree_points INTEGER,
  name TEXT, name_fr TEXT, description TEXT, description_fr TEXT);
INSERT INTO skills VALUES (1, 1, 10, 'Attack Up (S)', 'Attaque + (P)', 'Attack +10', 'Attaque +10');

CREATE TABLE armor (_id INTEGER PRIMARY KEY, slot TEXT, defense INTEGER, max_defense INTEGER,
  fire_res INTEGER, thunder_res INTEGER, dragon_res INTEGER, water_res INTEGER, ice_res INTEGER,
  gender TEXT, hunter_type TEXT, num_slots INTEGER);
INSERT INTO armor VALUES (1914, 'Head', 40, 80, 3, 0, -2, 1, 0, 'Both', 'Both', 1);

CREATE TABLE decorations (_id INTEGER PRIMARY KEY, num_slots INTEGER);
INSERT INTO decorations VALUES (1572, 1);

CREATE TABLE item_to_skill_tree (_id INTEGER PRIMARY KEY, item_id INTEGER, skill_tree_id INTEGER,
  point_value INTEGER);
INSERT INTO item_to_skill_tree VALUES (1, 1914, 1, 2), (2, 1572, 1, 1), (3, 3, 1, 9);
```

- [ ] **Step 2 : Compléter `pipeline/tests/conftest.py`**

Remplacer le contenu par :

```python
import sqlite3
from pathlib import Path

import pytest

from pipeline.importers.mh4u.ghs import load_ghs
from pipeline.importers.mh4u.mappings import Mh4uMappings
from pipeline.importers.mh4u.names import FrNames
from pipeline.kiranico.parse import QuestRow
from pipeline.report import Report
from pipeline.schema import create_schema

PIPELINE_DIR = Path(__file__).resolve().parents[1]
FIXTURES = Path(__file__).parent / "fixtures"


@pytest.fixture
def maps() -> Mh4uMappings:
    return Mh4uMappings.load(PIPELINE_DIR / "mappings" / "mh4u.yaml")


@pytest.fixture
def ghs_conn():
    conn = sqlite3.connect(":memory:")
    conn.executescript((FIXTURES / "ghs_mini.sql").read_text(encoding="utf-8"))
    yield conn
    conn.close()


@pytest.fixture
def fr_names() -> FrNames:
    return FrNames(
        monsters={"rathalos": "Rathalos"},
        items={"rathalos shard": "Éclat Rathalos", "iron ore": "Minerai de fer (K)"},
        weapons={
            ("charge_blade", "elite blade"): {"fr": "Lame garde d'élite", "attack": 252, "rarity": 1},
            ("charge_blade", "elite blade+"): {"fr": "Lame garde d'élite +", "attack": 324, "rarity": 2},
        },
        quests=[
            QuestRow("caravane", 1, "Quête du steak", "Livrer 1 steak à point"),
            QuestRow("guilde", 8, "Seigneur du ciel", "Chasser un Rathalos"),
            QuestRow("evenement", 10, None, None),
        ],
        monster_pages={"rathalos": "rathalos"},
    )


@pytest.fixture
def loaded(ghs_conn, fr_names, maps):
    """Base au schéma commun remplie depuis la mini base GHS : (conn, report)."""
    out = sqlite3.connect(":memory:")
    create_schema(out)
    report = Report()
    load_ghs(ghs_conn, out, fr_names, maps, report)
    yield out, report
    out.close()
```

- [ ] **Step 3 : Écrire les tests**

`pipeline/tests/test_ghs_loader.py` :

```python
import json
import sqlite3

import pytest

from pipeline.importers.mh4u.ghs import load_ghs, sid
from pipeline.kiranico.parse import QuestRow
from pipeline.report import Report
from pipeline.schema import create_schema


def one(conn, sql, *args):
    return conn.execute(sql, args).fetchone()


def test_sid():
    assert sid("weapon", 6634) == "mh4u:weapon:6634"


def test_items_keep_all_types_and_prefer_kiranico(loaded):
    conn, _ = loaded
    assert one(conn, "SELECT COUNT(*) FROM items")[0] == 8
    assert one(conn, "SELECT name_fr FROM items WHERE id='mh4u:item:3'")[0] == "Minerai de fer (K)"
    assert one(conn, "SELECT source FROM sources WHERE table_name='items' AND row_id='mh4u:item:3'")[0] == "kiranico"
    assert one(conn, "SELECT type FROM items WHERE id='mh4u:item:5'")[0] == "Other"


def test_weapon_items_get_weapon_french_name(loaded):
    conn, _ = loaded
    assert one(conn, "SELECT name_fr FROM items WHERE id='mh4u:item:6634'")[0] == "Lame garde d'élite"


def test_monsters_size_and_fallback_to_ghs_name(loaded):
    conn, _ = loaded
    assert one(conn, "SELECT size, name_fr FROM monsters WHERE id='mh4u:monster:72'") == ("large", "Rathalos")
    assert one(conn, "SELECT size, name_fr FROM monsters WHERE id='mh4u:monster:1'") == ("small", "Konchu")


def test_hitzones_split_part_and_state(loaded):
    conn, _ = loaded
    assert one(conn, "SELECT part_en, part_fr, state, state_fr, cut, thunder, ice FROM monster_hitzones "
                     "WHERE id='mh4u:hitzone:507'") == ("Head", "Tête", "normal", "Normal", 65, 15, 10)
    assert one(conn, "SELECT state, state_fr FROM monster_hitzones WHERE id='mh4u:hitzone:508'") == ("enraged", "Enragé")
    assert one(conn, "SELECT ko FROM monster_hitzones WHERE id='mh4u:hitzone:511'")[0] is None


def test_status_and_weakness(loaded):
    conn, _ = loaded
    assert one(conn, "SELECT status, status_fr FROM monster_status WHERE id='mh4u:status:1'") == ("paralysis", "Paralysie")
    assert one(conn, "SELECT state, dragon FROM monster_weakness WHERE id='mh4u:weakness:1'") == ("normal", 3)


def test_drops(loaded):
    conn, _ = loaded
    assert one(conn, "SELECT monster_id, rank, condition, condition_fr, item_id, percentage, quantity "
                     "FROM monster_drops WHERE id='mh4u:drop:3'") == (
        "mh4u:monster:72", "G", "tail_carve", "Découpe de la queue", "mh4u:item:2", 48, 1)


def test_quests(loaded):
    conn, _ = loaded
    assert one(conn, "SELECT name_fr, hub, category, rank, stars, location_id, goal_fr FROM quests "
                     "WHERE id='mh4u:quest:1'") == (
        "Quête du steak", "caravan", "key", "LR", 1, "mh4u:location:1", "Livrer 1 steak à point")
    assert one(conn, "SELECT rank, sub_goal_en, sub_reward_z FROM quests WHERE id='mh4u:quest:2'") == (
        "G", "Break the head", 1500)


def test_quest_without_french_name_falls_back_to_english(loaded):
    conn, report = loaded
    assert one(conn, "SELECT name_fr, goal_fr FROM quests WHERE id='mh4u:quest:3'") == ("Bonus: Something", None)
    assert one(conn, "SELECT source FROM sources WHERE row_id='mh4u:quest:3'")[0] == "fallback_en"
    assert any("Bonus: Something" in w for w in report.warnings)


def test_misaligned_quest_list_is_an_error(ghs_conn, fr_names, maps):
    fr_names.quests = [QuestRow("guilde", 1, "X", None)]
    out = sqlite3.connect(":memory:")
    create_schema(out)
    report = Report()
    load_ghs(ghs_conn, out, fr_names, maps, report)
    assert any("non alignée" in e for e in report.errors)


def test_quest_monsters_count_and_unstable(loaded):
    conn, _ = loaded
    assert one(conn, "SELECT quantity, unstable FROM quest_monsters WHERE quest_id='mh4u:quest:3'") == (2, 1)
    assert one(conn, "SELECT quantity, unstable FROM quest_monsters WHERE quest_id='mh4u:quest:2'") == (1, 0)


def test_quest_rewards_and_prereqs(loaded):
    conn, _ = loaded
    assert one(conn, "SELECT slot, item_id, percentage, quantity FROM quest_rewards WHERE id='mh4u:qreward:3'") == (
        "sub", "mh4u:item:3", 80, 2)
    assert one(conn, "SELECT prereq_quest_id FROM quest_prereqs WHERE quest_id='mh4u:quest:2'")[0] == "mh4u:quest:1"


def test_weapons(loaded):
    conn, _ = loaded
    row = one(conn, "SELECT name_fr, weapon_type, parent_id, rarity, attack, affinity, elements, sharpness, "
                    "slots, is_final, extra FROM weapons WHERE id='mh4u:weapon:6635'")
    assert row[:6] == ("Lame garde d'élite +", "charge_blade", "mh4u:weapon:6634", 2, 324, -10)
    assert json.loads(row[6]) == [{"type": "fire", "value": 250, "awaken": False}]
    assert json.loads(row[7]) == {"base": [5, 7, 13, 5, 0, 0, 0], "plus1": [5, 7, 13, 13, 0, 0, 0]}
    assert row[8:10] == (1, 1)
    assert json.loads(row[10]) == {"phial": "Impact", "affinity_virus": 15}
    assert one(conn, "SELECT parent_id FROM weapons WHERE id='mh4u:weapon:6634'")[0] is None


def test_weapon_recipes_only_for_weapons(loaded):
    conn, _ = loaded
    rows = conn.execute("SELECT weapon_id, kind, item_id, quantity FROM weapon_recipes ORDER BY id").fetchall()
    assert rows == [
        ("mh4u:weapon:6634", "create", "mh4u:item:3", 5),
        ("mh4u:weapon:6635", "upgrade", "mh4u:item:6634", 1),
        ("mh4u:weapon:6635", "upgrade", "mh4u:item:1", 2),
    ]


def test_skills_armor_decorations(loaded):
    conn, _ = loaded
    assert one(conn, "SELECT name_fr FROM skill_trees WHERE id='mh4u:skilltree:1'")[0] == "Attaque"
    assert one(conn, "SELECT points, name_fr, description_fr FROM skills WHERE id='mh4u:skill:1'") == (
        10, "Attaque + (P)", "Attaque +10")
    assert one(conn, "SELECT name_fr, slot, defense, dragon_res, slots FROM armor WHERE id='mh4u:armor:1914'") == (
        "Casque Rathalos", "Head", 40, -2, 1)
    assert one(conn, "SELECT points FROM armor_skills WHERE armor_id='mh4u:armor:1914'")[0] == 2
    assert one(conn, "SELECT name_fr, slots FROM decorations WHERE id='mh4u:decoration:1572'") == ("Joyau attaque 1", 1)
    assert one(conn, "SELECT points FROM decoration_skills WHERE decoration_id='mh4u:decoration:1572'")[0] == 1
    assert one(conn, "SELECT COUNT(*) FROM armor_skills")[0] == 1


def test_no_orphan_references(loaded):
    conn, _ = loaded
    assert conn.execute("PRAGMA foreign_key_check").fetchall() == []
```

- [ ] **Step 4 : Vérifier que les tests échouent**

Run: `.venv/Scripts/python -m pytest pipeline/tests/test_ghs_loader.py -v`
Expected: FAIL avec `ImportError` (module `pipeline.importers.mh4u.ghs` absent)

- [ ] **Step 5 : Implémenter**

`pipeline/importers/mh4u/ghs.py` :

```python
"""Conversion de la base GHS MH4U vers le schéma commun."""
import json
import sqlite3

from pipeline.report import Report
from pipeline.text import norm_key

from .fields import parse_affinity, parse_elements, parse_sharpness, to_int, weapon_extra
from .mappings import Mh4uMappings
from .names import FrNames

GAME = "mh4u"
HUB_SLUGS = {"caravane": "Caravan", "guilde": "Guild", "evenement": "Event"}
HUB_CODES = {"Caravan": "caravan", "Guild": "guild", "Event": "event"}
CATEGORY_CODES = {"Normal": "normal", "Key": "key", "Urgent": "urgent"}
SLOT_CODES = {"A": "A", "B": "B", "Sub": "sub"}
RECIPE_KINDS = {"Create": "create", "Create A": "create_a", "Create B": "create_b", "Improve": "upgrade"}


def sid(kind: str, n) -> str:
    return f"{GAME}:{kind}:{n}"


class _Loader:
    def __init__(self, ghs: sqlite3.Connection, out: sqlite3.Connection, fr: FrNames,
                 maps: Mh4uMappings, report: Report):
        self.ghs, self.out, self.fr, self.maps, self.report = ghs, out, fr, maps, report
        self.fallbacks: list[str] = []

    # --- helpers -------------------------------------------------------------
    def source(self, table: str, row_id: str, source: str, ref: str) -> None:
        self.out.execute(
            "INSERT OR IGNORE INTO sources (table_name, row_id, source, ref) VALUES (?, ?, ?, ?)",
            (table, row_id, source, ref),
        )

    def name_fr(self, table: str, row_id: str, name_en: str, ghs_fr: str | None, kiranico_fr: str | None) -> str:
        if kiranico_fr:
            if kiranico_fr != ghs_fr:
                self.source(table, row_id, "kiranico", "name_fr")
            return kiranico_fr
        if ghs_fr and ghs_fr.strip():
            return ghs_fr
        self.source(table, row_id, "fallback_en", "name_fr")
        self.fallbacks.append(f"{table} {row_id} « {name_en} »")
        return name_en

    def insert(self, table: str, row: dict) -> None:
        cols = ", ".join(f'"{c}"' for c in row)
        marks = ", ".join("?" for _ in row)
        self.out.execute(f"INSERT INTO {table} ({cols}) VALUES ({marks})", tuple(row.values()))

    # --- entités ---------------------------------------------------------------
    def locations(self) -> None:
        for _id, name, name_fr in self.ghs.execute("SELECT _id, name, name_fr FROM locations"):
            row_id = sid("location", _id)
            self.insert("locations", {"id": row_id, "name_fr": self.name_fr("locations", row_id, name, name_fr, None),
                                      "name_en": name})

    def items(self) -> None:
        rows = self.ghs.execute("SELECT _id, name, name_fr, type, rarity, buy, sell, description FROM items")
        for _id, name, name_fr, type_, rarity, buy, sell, description in rows:
            row_id = sid("item", _id)
            self.insert("items", {
                "id": row_id,
                "name_fr": self.name_fr("items", row_id, name, name_fr, self.fr.items.get(norm_key(name))),
                "name_en": name, "type": type_ or "Other", "rarity": rarity, "buy": buy, "sell": sell,
                "description_fr": None, "description_en": description or None,
            })

    def monsters(self) -> None:
        for _id, class_, name, name_fr in self.ghs.execute("SELECT _id, class, name, name_fr FROM monsters"):
            row_id = sid("monster", _id)
            self.insert("monsters", {
                "id": row_id,
                "name_fr": self.name_fr("monsters", row_id, name, name_fr, self.fr.monsters.get(norm_key(name))),
                "name_en": name, "size": "large" if class_ == "Boss" else "small",
            })

    def hitzones(self) -> None:
        rows = self.ghs.execute("SELECT _id, monster_id, body_part, cut, impact, shot, fire, water, thunder, ice, "
                                "dragon, ko FROM monster_damage")
        for _id, monster_id, body_part, cut, impact, shot, fire, water, thunder, ice, dragon, ko in rows:
            part_en, part_fr, state, state_fr = self.maps.part(body_part)
            self.insert("monster_hitzones", {
                "id": sid("hitzone", _id), "monster_id": sid("monster", monster_id),
                "part_en": part_en, "part_fr": part_fr, "state": state, "state_fr": state_fr,
                "cut": cut, "impact": impact, "shot": shot, "fire": fire, "water": water,
                "thunder": thunder, "ice": ice, "dragon": dragon,
                "ko": ko if ko is not None and ko >= 0 else None,
            })

    def statuses(self) -> None:
        rows = self.ghs.execute("SELECT _id, monster_id, status, initial, increase, max, duration, damage "
                                "FROM monster_status")
        for _id, monster_id, status, initial, increase, max_, duration, damage in rows:
            code, label = self.maps.status(status)
            self.insert("monster_status", {
                "id": sid("status", _id), "monster_id": sid("monster", monster_id), "status": code,
                "status_fr": label, "initial": to_int(initial), "increase": to_int(increase),
                "max": to_int(max_), "duration": to_int(duration), "damage": to_int(damage),
            })

    def weaknesses(self) -> None:
        cols = ("fire", "water", "thunder", "ice", "dragon", "poison", "paralysis", "sleep", "pitfall_trap",
                "shock_trap", "flash_bomb", "sonic_bomb", "dung_bomb", "meat")
        rows = self.ghs.execute(f"SELECT _id, monster_id, state, {', '.join(cols)} FROM monster_weakness")
        for _id, monster_id, state, *values in rows:
            self.insert("monster_weakness", {
                "id": sid("weakness", _id), "monster_id": sid("monster", monster_id),
                "state": self.maps.state(state)[0], **dict(zip(cols, values)),
            })

    def drops(self) -> None:
        rows = self.ghs.execute("SELECT _id, monster_id, rank, condition, item_id, percentage, stack_size "
                                "FROM hunting_rewards")
        for _id, monster_id, rank, condition, item_id, percentage, stack_size in rows:
            code, label = self.maps.condition(condition)
            self.insert("monster_drops", {
                "id": sid("drop", _id), "monster_id": sid("monster", monster_id), "rank": rank,
                "condition": code, "condition_fr": label, "item_id": sid("item", item_id),
                "percentage": percentage, "quantity": stack_size,
            })

    def quests(self) -> None:
        rows = self.ghs.execute("SELECT _id, name, goal, hub, type, stars, location_id, time_limit, fee, reward, "
                                "hrp, sub_goal, sub_reward, sub_hrp FROM quests ORDER BY _id").fetchall()
        ghs_keys = [(r[3], r[5]) for r in rows]
        kiranico_keys = [(HUB_SLUGS.get(q.hub_slug), q.stars) for q in self.fr.quests]
        aligned = ghs_keys == kiranico_keys
        if not aligned:
            self.report.error(
                f"Liste des quêtes Kiranico FR non alignée avec la base GHS "
                f"({len(kiranico_keys)} quêtes Kiranico, {len(ghs_keys)} GHS ; ordre lieu/étoiles différent)"
            )
        for index, (_id, name, goal, hub, type_, stars, location_id, time_limit, fee, reward, hrp,
                    sub_goal, sub_reward, sub_hrp) in enumerate(rows):
            row_id = sid("quest", _id)
            kiranico = self.fr.quests[index] if aligned else None
            self.insert("quests", {
                "id": row_id,
                "name_fr": self.name_fr("quests", row_id, name, None, kiranico.name if kiranico else None),
                "name_en": name, "hub": HUB_CODES[hub], "category": CATEGORY_CODES[type_],
                "rank": self.maps.quest_rank(hub, stars), "stars": stars,
                "location_id": sid("location", location_id),
                "goal_fr": kiranico.goal if kiranico else None, "goal_en": goal, "sub_goal_en": sub_goal,
                "time_limit": time_limit, "fee": fee, "reward_z": reward, "hrp": hrp,
                "sub_reward_z": sub_reward, "sub_hrp": sub_hrp,
            })

    def quest_links(self) -> None:
        rows = self.ghs.execute("SELECT quest_id, monster_id, COUNT(*), MAX(unstable = 'yes') FROM monster_to_quest "
                                "GROUP BY quest_id, monster_id")
        for quest_id, monster_id, count, unstable in rows:
            self.insert("quest_monsters", {"quest_id": sid("quest", quest_id), "monster_id": sid("monster", monster_id),
                                           "quantity": count, "unstable": int(bool(unstable))})
        rows = self.ghs.execute("SELECT _id, quest_id, reward_slot, item_id, percentage, stack_size FROM quest_rewards")
        for _id, quest_id, slot, item_id, percentage, stack_size in rows:
            self.insert("quest_rewards", {
                "id": sid("qreward", _id), "quest_id": sid("quest", quest_id), "slot": SLOT_CODES[slot],
                "item_id": sid("item", item_id), "percentage": percentage, "quantity": stack_size,
            })
        for quest_id, prereq_id in self.ghs.execute("SELECT quest_id, prereq_id FROM quest_prereqs"):
            self.insert("quest_prereqs", {"quest_id": sid("quest", quest_id), "prereq_quest_id": sid("quest", prereq_id)})

    def weapons(self) -> None:
        rows = self.ghs.execute(
            "SELECT w._id, i.name, i.name_fr, i.rarity, w.parent_id, w.wtype, w.creation_cost, w.upgrade_cost, "
            "w.attack, w.max_attack, w.element, w.element_attack, w.element_2, w.element_2_attack, w.awaken, "
            "w.awaken_attack, w.defense, w.sharpness, w.affinity, w.horn_notes, w.shelling_type, w.phial, "
            "w.charges, w.coatings, w.recoil, w.reload_speed, w.rapid_fire, w.deviation, w.ammo, w.special_ammo, "
            "w.num_slots, w.final FROM weapons w JOIN items i ON i._id = w._id ORDER BY w._id"
        )
        for (_id, name, name_fr, rarity, parent_id, wtype, creation_cost, upgrade_cost, attack, max_attack,
             element, element_attack, element_2, element_2_attack, awaken, awaken_attack, defense, sharpness,
             affinity, horn_notes, shelling_type, phial, charges, coatings, recoil, reload_speed, rapid_fire,
             deviation, ammo, special_ammo, num_slots, final) in rows:
            row_id = sid("weapon", _id)
            type_code = self.maps.weapon_types[wtype].code
            kiranico = self.fr.weapons.get((type_code, norm_key(name)))
            affinity_base, affinity_virus = parse_affinity(affinity)
            sharp = parse_sharpness(sharpness)
            self.insert("weapons", {
                "id": row_id,
                "name_fr": self.name_fr("weapons", row_id, name, name_fr, kiranico["fr"] if kiranico else None),
                "name_en": name, "weapon_type": type_code,
                "parent_id": sid("weapon", parent_id) if parent_id else None,
                "rarity": rarity, "attack": attack, "affinity": affinity_base,
                "elements": json.dumps(parse_elements([
                    (element, element_attack, False), (element_2, element_2_attack, False),
                    (awaken, awaken_attack, True)])),
                "sharpness": json.dumps(sharp) if sharp else None,
                "slots": num_slots or 0, "defense": to_int(defense),
                "creation_cost": to_int(creation_cost), "upgrade_cost": to_int(upgrade_cost),
                "is_final": int(bool(final)),
                "extra": json.dumps(weapon_extra({
                    "phial": phial, "shelling_type": shelling_type, "horn_notes": horn_notes,
                    "charges": charges, "coatings": coatings, "recoil": recoil, "reload_speed": reload_speed,
                    "rapid_fire": rapid_fire, "deviation": deviation, "ammo": ammo, "special_ammo": special_ammo,
                    "max_attack": to_int(max_attack), "affinity_virus": affinity_virus,
                }), ensure_ascii=False),
            })
        # Les armes existent aussi comme objets (recettes) : même nom FR.
        self.out.execute(
            "UPDATE items SET name_fr = (SELECT w.name_fr FROM weapons w "
            "WHERE w.id = 'mh4u:weapon:' || substr(items.id, 11)) WHERE type = 'Weapon'"
        )

    def recipes(self) -> None:
        rows = self.ghs.execute("SELECT x._id, x.created_item_id, x.component_item_id, x.quantity, x.type "
                                "FROM components x JOIN weapons w ON w._id = x.created_item_id ORDER BY x._id")
        for _id, weapon_id, item_id, quantity, kind in rows:
            if kind not in RECIPE_KINDS:
                self.report.error(f"Type de recette inconnu « {kind} » (components {_id})")
                continue
            self.insert("weapon_recipes", {"id": sid("recipe", _id), "weapon_id": sid("weapon", weapon_id),
                                           "kind": RECIPE_KINDS[kind], "item_id": sid("item", item_id),
                                           "quantity": quantity})

    def skills(self) -> None:
        for _id, name, name_fr in self.ghs.execute("SELECT _id, name, name_fr FROM skill_trees"):
            row_id = sid("skilltree", _id)
            self.insert("skill_trees", {"id": row_id, "name_fr": self.name_fr("skill_trees", row_id, name, name_fr, None),
                                        "name_en": name})
        rows = self.ghs.execute("SELECT _id, skill_tree_id, required_skill_tree_points, name, name_fr, description, "
                                "description_fr FROM skills")
        for _id, tree_id, points, name, name_fr, description, description_fr in rows:
            row_id = sid("skill", _id)
            self.insert("skills", {
                "id": row_id, "skill_tree_id": sid("skilltree", tree_id), "points": points,
                "name_fr": self.name_fr("skills", row_id, name, name_fr, None), "name_en": name,
                "description_fr": description_fr or None, "description_en": description or None,
            })

    def armor_and_decorations(self) -> None:
        rows = self.ghs.execute(
            "SELECT a._id, i.name, i.name_fr, i.rarity, a.slot, a.defense, a.max_defense, a.fire_res, a.water_res, "
            "a.thunder_res, a.ice_res, a.dragon_res, a.gender, a.hunter_type, a.num_slots "
            "FROM armor a JOIN items i ON i._id = a._id"
        )
        for (_id, name, name_fr, rarity, slot, defense, max_defense, fire_res, water_res, thunder_res, ice_res,
             dragon_res, gender, hunter_type, num_slots) in rows:
            row_id = sid("armor", _id)
            self.insert("armor", {
                "id": row_id, "name_fr": self.name_fr("armor", row_id, name, name_fr, self.fr.items.get(norm_key(name))),
                "name_en": name, "slot": slot, "rarity": rarity, "defense": defense, "max_defense": max_defense,
                "fire_res": fire_res, "water_res": water_res, "thunder_res": thunder_res, "ice_res": ice_res,
                "dragon_res": dragon_res, "gender": gender, "hunter_type": hunter_type, "slots": num_slots or 0,
            })
        rows = self.ghs.execute("SELECT d._id, i.name, i.name_fr, i.rarity, d.num_slots "
                                "FROM decorations d JOIN items i ON i._id = d._id")
        for _id, name, name_fr, rarity, num_slots in rows:
            row_id = sid("decoration", _id)
            self.insert("decorations", {
                "id": row_id,
                "name_fr": self.name_fr("decorations", row_id, name, name_fr, self.fr.items.get(norm_key(name))),
                "name_en": name, "rarity": rarity, "slots": num_slots,
            })
        rows = self.ghs.execute("SELECT t.item_id, t.skill_tree_id, SUM(t.point_value), i.type "
                                "FROM item_to_skill_tree t JOIN items i ON i._id = t.item_id "
                                "WHERE i.type IN ('Armor', 'Decoration') GROUP BY t.item_id, t.skill_tree_id")
        for item_id, tree_id, points, type_ in rows:
            if type_ == "Armor":
                self.insert("armor_skills", {"armor_id": sid("armor", item_id),
                                             "skill_tree_id": sid("skilltree", tree_id), "points": points})
            else:
                self.insert("decoration_skills", {"decoration_id": sid("decoration", item_id),
                                                  "skill_tree_id": sid("skilltree", tree_id), "points": points})

    def run(self) -> None:
        self.locations()
        self.items()
        self.monsters()
        self.hitzones()
        self.statuses()
        self.weaknesses()
        self.drops()
        self.quests()
        self.quest_links()
        self.weapons()
        self.recipes()
        self.skills()
        self.armor_and_decorations()
        if self.fallbacks:
            self.report.warn(f"{len(self.fallbacks)} nom(s) FR introuvable(s), nom anglais affiché :")
            for entry in self.fallbacks:
                self.report.warn(f"Nom FR manquant : {entry}")


def load_ghs(ghs: sqlite3.Connection, out: sqlite3.Connection, fr: FrNames, maps: Mh4uMappings,
             report: Report) -> None:
    _Loader(ghs, out, fr, maps, report).run()
    out.commit()
```

- [ ] **Step 6 : Vérifier que les tests passent**

Run: `.venv/Scripts/python -m pytest pipeline/tests/test_ghs_loader.py -v`
Expected: 16 passed

- [ ] **Step 7 : Lancer toute la suite**

Run: `.venv/Scripts/python -m pytest -v`
Expected: tous les tests passent

- [ ] **Step 8 : Commit**

```bash
git add pipeline/importers/mh4u/ghs.py pipeline/tests/fixtures/ghs_mini.sql pipeline/tests/conftest.py pipeline/tests/test_ghs_loader.py
git commit -m "feat(pipeline): chargement de la base GHS MH4U vers le schéma commun

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 8 : Corrections manuelles

**Files:**
- Create: `pipeline/corrections.py`, `pipeline/corrections/mh4u.yaml`, `pipeline/tests/test_corrections.py`

**Interfaces:**
- Consumes: `Report`, fixture `loaded` (Task 7)
- Produces: `Fix(table, id, field, value, comment)`, `Corrections(missing_fr_allowed: set[str], fixes: list[Fix])`, `load_corrections(path) -> Corrections`, `apply_corrections(conn, corrections, report) -> None`

- [ ] **Step 1 : Créer `pipeline/corrections/mh4u.yaml`**

```yaml
# Corrections manuelles MH4U — prioritaires sur toutes les sources.
#
# fixes : liste de corrections ponctuelles, par exemple :
#   - table: monster_drops
#     id: "mh4u:drop:1234"
#     field: percentage
#     value: 40
#     comment: "Vérifié en jeu le 2026-11-12 (Kiranico affiche 38)"
#
# missing_fr_allowed : identifiants autorisés à ne pas avoir de nom FR.

missing_fr_allowed: []
fixes: []
```

- [ ] **Step 2 : Écrire les tests**

`pipeline/tests/test_corrections.py` :

```python
from pipeline.corrections import Corrections, Fix, apply_corrections, load_corrections
from pipeline.report import Report


def test_load_corrections(tmp_path):
    path = tmp_path / "c.yaml"
    path.write_text(
        "missing_fr_allowed: ['mh4u:quest:3']\n"
        "fixes:\n"
        "  - {table: monster_drops, id: 'mh4u:drop:3', field: percentage, value: 50, comment: test}\n",
        encoding="utf-8",
    )
    corrections = load_corrections(path)
    assert corrections.missing_fr_allowed == {"mh4u:quest:3"}
    assert corrections.fixes == [Fix("monster_drops", "mh4u:drop:3", "percentage", 50, "test")]


def test_missing_file_gives_empty_corrections(tmp_path):
    assert load_corrections(tmp_path / "absent.yaml") == Corrections()


def test_apply_updates_value_and_records_source(loaded):
    conn, _ = loaded
    report = Report()
    apply_corrections(conn, Corrections(fixes=[Fix("monster_drops", "mh4u:drop:3", "percentage", 50, "vu en jeu")]), report)
    assert report.ok
    assert conn.execute("SELECT percentage FROM monster_drops WHERE id='mh4u:drop:3'").fetchone()[0] == 50
    assert conn.execute("SELECT ref FROM sources WHERE row_id='mh4u:drop:3' AND source='manual'").fetchone()[0] == \
        "percentage: vu en jeu"


def test_orphan_correction_is_an_error(loaded):
    conn, _ = loaded
    report = Report()
    apply_corrections(conn, Corrections(fixes=[Fix("monster_drops", "mh4u:drop:999", "percentage", 1, "")]), report)
    assert "introuvable" in report.errors[0] and "mh4u:drop:999" in report.errors[0]


def test_unknown_table_or_column_is_an_error(loaded):
    conn, _ = loaded
    report = Report()
    apply_corrections(conn, Corrections(fixes=[
        Fix("nope", "x", "y", 1, ""),
        Fix("monster_drops", "mh4u:drop:3", "nope", 1, ""),
        Fix("quest_monsters", "x", "quantity", 1, ""),
    ]), report)
    assert len(report.errors) == 3
```

- [ ] **Step 3 : Vérifier que les tests échouent**

Run: `.venv/Scripts/python -m pytest pipeline/tests/test_corrections.py -v`
Expected: FAIL avec `ModuleNotFoundError`

- [ ] **Step 4 : Implémenter**

`pipeline/corrections.py` :

```python
"""Corrections manuelles versionnées (pipeline/corrections/<jeu>.yaml)."""
import json
import sqlite3
from dataclasses import dataclass, field
from pathlib import Path

import yaml

from pipeline.report import Report


@dataclass(frozen=True)
class Fix:
    table: str
    id: str
    field: str
    value: object
    comment: str


@dataclass
class Corrections:
    missing_fr_allowed: set[str] = field(default_factory=set)
    fixes: list[Fix] = field(default_factory=list)


def load_corrections(path: Path) -> Corrections:
    path = Path(path)
    if not path.exists():
        return Corrections()
    raw = yaml.safe_load(path.read_text(encoding="utf-8")) or {}
    return Corrections(
        missing_fr_allowed=set(raw.get("missing_fr_allowed") or []),
        fixes=[Fix(f["table"], f["id"], f["field"], f["value"], f.get("comment", "")) for f in raw.get("fixes") or []],
    )


def _tables(conn: sqlite3.Connection) -> set[str]:
    return {r[0] for r in conn.execute("SELECT name FROM sqlite_master WHERE type = 'table'")}


def _columns(conn: sqlite3.Connection, table: str) -> set[str]:
    return {r[1] for r in conn.execute(f"PRAGMA table_info({table})")}


def apply_corrections(conn: sqlite3.Connection, corrections: Corrections, report: Report) -> None:
    tables = _tables(conn)
    for fix in corrections.fixes:
        where = f"{fix.table}.{fix.field} ({fix.id})"
        if fix.table not in tables:
            report.error(f"Correction invalide, table inconnue : {where}")
            continue
        columns = _columns(conn, fix.table)
        if "id" not in columns or fix.field not in columns or fix.field == "id":
            report.error(f"Correction invalide, colonne inconnue ou table sans identifiant : {where}")
            continue
        value = json.dumps(fix.value, ensure_ascii=False) if isinstance(fix.value, (dict, list)) else fix.value
        cursor = conn.execute(f'UPDATE {fix.table} SET "{fix.field}" = ? WHERE id = ?', (value, fix.id))
        if cursor.rowcount == 0:
            report.error(f"Correction orpheline, entité introuvable : {where}")
            continue
        conn.execute(
            "INSERT OR REPLACE INTO sources (table_name, row_id, source, ref) VALUES (?, ?, 'manual', ?)",
            (fix.table, fix.id, f"{fix.field}: {fix.comment}"),
        )
    conn.commit()
```

- [ ] **Step 5 : Vérifier que les tests passent**

Run: `.venv/Scripts/python -m pytest pipeline/tests/test_corrections.py -v`
Expected: 5 passed

- [ ] **Step 6 : Commit**

```bash
git add pipeline/corrections.py pipeline/corrections/mh4u.yaml pipeline/tests/test_corrections.py
git commit -m "feat(pipeline): corrections manuelles versionnées

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 9 : Validation

**Files:**
- Create: `pipeline/validate.py`, `pipeline/tests/test_validate.py`

**Interfaces:**
- Consumes: `Report`, fixture `loaded`
- Produces: `validate(conn, allowed_missing_fr: set[str], report) -> None`, constante `DISPLAYED_TABLES`

- [ ] **Step 1 : Écrire les tests**

`pipeline/tests/test_validate.py`. Chaque test casse une règle sur la base de test et vérifie le message.

```python
from pipeline.report import Report
from pipeline.validate import validate


def run(conn, allowed=frozenset()):
    report = Report()
    validate(conn, set(allowed), report)
    return report


def test_clean_fixture_has_no_errors(loaded):
    conn, _ = loaded
    report = run(conn)
    assert report.errors == []


def test_orphan_reference_is_an_error(loaded):
    conn, _ = loaded
    conn.execute("UPDATE monster_drops SET item_id = 'mh4u:item:999' WHERE id = 'mh4u:drop:3'")
    report = run(conn)
    assert any("orpheline" in e and "monster_drops" in e and "mh4u:drop:3" in e for e in report.errors)


def test_missing_french_name_is_an_error_unless_allowed(loaded):
    conn, _ = loaded
    conn.execute("UPDATE quests SET name_fr = '' WHERE id = 'mh4u:quest:2'")
    assert any("mh4u:quest:2" in e for e in run(conn).errors)
    assert run(conn, {"mh4u:quest:2"}).errors == []


def test_missing_label_is_an_error(loaded):
    conn, _ = loaded
    conn.execute("UPDATE monster_hitzones SET part_fr = NULL WHERE id = 'mh4u:hitzone:507'")
    assert any("part_fr" in e and "Head" in e for e in run(conn).errors)


def test_percentage_out_of_bounds_is_an_error(loaded):
    conn, _ = loaded
    conn.execute("UPDATE quest_rewards SET percentage = 120 WHERE id = 'mh4u:qreward:1'")
    assert any("mh4u:qreward:1" in e and "120" in e for e in run(conn).errors)


def test_weapon_tree_cycle_is_an_error(loaded):
    conn, _ = loaded
    conn.execute("UPDATE weapons SET parent_id = 'mh4u:weapon:6635' WHERE id = 'mh4u:weapon:6634'")
    assert any("Cycle" in e for e in run(conn).errors)


def test_drop_pool_sum_is_only_a_warning(loaded):
    conn, _ = loaded
    report = run(conn)
    assert report.errors == []
    assert any("break_head" in w and "60" in w for w in report.warnings)


def test_untranslated_names_are_counted_in_notes(loaded):
    conn, _ = loaded
    assert any("monsters" in n for n in run(conn).notes)
```

- [ ] **Step 2 : Vérifier que les tests échouent**

Run: `.venv/Scripts/python -m pytest pipeline/tests/test_validate.py -v`
Expected: FAIL avec `ModuleNotFoundError`

- [ ] **Step 3 : Implémenter**

`pipeline/validate.py` :

```python
"""Règles de validation : erreurs bloquantes et avertissements."""
import sqlite3

from pipeline.report import Report

DISPLAYED_TABLES = ("items", "locations", "monsters", "quests", "weapons", "skill_trees", "skills", "armor",
                    "decorations")
REQUIRED_LABELS = (  # (table, colonne obligatoire, colonne affichée dans le message)
    ("monster_hitzones", "part_fr", "part_en"),
    ("monster_hitzones", "state_fr", "state"),
    ("monster_drops", "condition_fr", "condition"),
    ("monster_status", "status_fr", "status"),
)
PERCENT_TABLES = ("monster_drops", "quest_rewards")


def _foreign_keys(conn: sqlite3.Connection, report: Report) -> None:
    for table, rowid, parent, _ in conn.execute("PRAGMA foreign_key_check").fetchall():
        row = conn.execute(f"SELECT * FROM {table} WHERE rowid = ?", (rowid,)).fetchone()
        label = row[0] if row else f"rowid {rowid}"
        report.error(f"Référence orpheline : {table} {label} → {parent}")


def _names(conn: sqlite3.Connection, allowed: set[str], report: Report) -> None:
    for table in DISPLAYED_TABLES:
        for row_id, name_en in conn.execute(
            f"SELECT id, name_en FROM {table} WHERE COALESCE(TRIM(name_fr), '') = ''"
        ):
            if row_id not in allowed:
                report.error(f"Nom FR manquant : {table} {row_id} « {name_en} »")


def _labels(conn: sqlite3.Connection, report: Report) -> None:
    for table, column, shown in REQUIRED_LABELS:
        for (value,) in conn.execute(
            f"SELECT DISTINCT {shown} FROM {table} WHERE COALESCE(TRIM({column}), '') = ''"
        ):
            report.error(f"Libellé FR manquant : {table}.{column} pour « {value} » (à ajouter dans mappings)")


def _percentages(conn: sqlite3.Connection, report: Report) -> None:
    for table in PERCENT_TABLES:
        for row_id, percentage in conn.execute(
            f"SELECT id, percentage FROM {table} WHERE percentage < 0 OR percentage > 100"
        ):
            report.error(f"Pourcentage hors bornes : {table} {row_id} = {percentage}")


def _weapon_tree(conn: sqlite3.Connection, report: Report) -> None:
    parents = dict(conn.execute("SELECT id, parent_id FROM weapons"))
    in_reported_cycle: set[str] = set()
    for start in parents:
        if start in in_reported_cycle:
            continue
        path: list[str] = []
        current = start
        while current is not None:
            if current in path:
                cycle = path[path.index(current):]
                in_reported_cycle.update(cycle)
                report.error(f"Cycle dans l'arbre des armes : {' → '.join(cycle + [current])}")
                break
            path.append(current)
            current = parents.get(current)


def _drop_sums(conn: sqlite3.Connection, report: Report) -> None:
    rows = conn.execute(
        "SELECT monster_id, rank, condition, SUM(percentage) FROM monster_drops "
        "GROUP BY monster_id, rank, condition HAVING ABS(SUM(percentage) - 100) > 1"
    )
    for monster_id, rank, condition, total in rows:
        report.warn(f"Somme des % ≠ 100 : {monster_id} {rank} {condition} = {total}")


def _untranslated(conn: sqlite3.Connection, report: Report) -> None:
    for table in DISPLAYED_TABLES:
        count, total = conn.execute(f"SELECT SUM(name_fr = name_en), COUNT(*) FROM {table}").fetchone()
        if total:
            report.note(f"{table} : {count or 0}/{total} noms FR identiques au nom anglais")


def validate(conn: sqlite3.Connection, allowed_missing_fr: set[str], report: Report) -> None:
    _foreign_keys(conn, report)
    _names(conn, allowed_missing_fr, report)
    _labels(conn, report)
    _percentages(conn, report)
    _weapon_tree(conn, report)
    _drop_sums(conn, report)
    _untranslated(conn, report)
```

- [ ] **Step 4 : Vérifier que les tests passent**

Run: `.venv/Scripts/python -m pytest pipeline/tests/test_validate.py -v`
Expected: 8 passed

- [ ] **Step 5 : Commit**

```bash
git add pipeline/validate.py pipeline/tests/test_validate.py
git commit -m "feat(pipeline): règles de validation de la base de jeu

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 10 : Vérification croisée GHS ↔ Kiranico

**Files:**
- Create: `pipeline/crosscheck.py`, `pipeline/tests/test_crosscheck.py`

**Interfaces:**
- Consumes: `Report`, `norm_key`, fixture `loaded`
- Produces: `in_sample(entity_id: str, percent: int = 10) -> bool`, `crosscheck_weapons(conn, kiranico_weapons: dict[tuple[str, str], dict], report, percent=10)`, `crosscheck_hitzones(conn, kiranico_monsters: dict[str, dict], report)`

- [ ] **Step 1 : Écrire les tests**

`pipeline/tests/test_crosscheck.py` :

```python
from pipeline.crosscheck import crosscheck_hitzones, crosscheck_weapons, in_sample
from pipeline.report import Report


def test_in_sample_is_deterministic_and_bounded():
    ids = [f"mh4u:weapon:{n}" for n in range(1000)]
    picked = [i for i in ids if in_sample(i, 10)]
    assert picked == [i for i in ids if in_sample(i, 10)]
    assert 50 < len(picked) < 150
    assert all(in_sample(i, 100) for i in ids)


def test_weapon_divergence_is_reported(loaded):
    conn, _ = loaded
    kiranico = {("charge_blade", "elite blade"): {"fr": "x", "attack": 260, "rarity": 1},
                ("charge_blade", "elite blade+"): {"fr": "x", "attack": 324, "rarity": 2}}
    report = Report()
    crosscheck_weapons(conn, kiranico, report, percent=100)
    assert report.errors == []
    assert any("attaque" in w and "252" in w and "260" in w for w in report.warnings)
    assert any("2 comparées, 1 divergence" in n for n in report.notes)


def test_hitzone_divergence_is_reported(loaded):
    conn, _ = loaded
    monster = {"monsterbodyparts": [
        {"local_name": "Head", "pivot": {"res_cut": 65, "res_impact": 65, "res_shot": 50, "res_fire": 0,
                                          "res_water": 10, "res_thunder": 15, "res_ice": 10, "res_dragon": 20}},
    ]}
    report = Report()
    crosscheck_hitzones(conn, {"rathalos": monster}, report)
    assert any("shot" in w and "55" in w and "50" in w for w in report.warnings)
    assert any("hitzones" in n and "1 divergence" in n for n in report.notes)


def test_missing_kiranico_monster_is_a_warning(loaded):
    conn, _ = loaded
    report = Report()
    crosscheck_hitzones(conn, {}, report)
    assert any("Rathalos" in w for w in report.warnings)
```

- [ ] **Step 2 : Vérifier que les tests échouent**

Run: `.venv/Scripts/python -m pytest pipeline/tests/test_crosscheck.py -v`
Expected: FAIL avec `ModuleNotFoundError`

- [ ] **Step 3 : Implémenter**

`pipeline/crosscheck.py` :

```python
"""Vérification croisée de la base générée avec Kiranico (avertissements uniquement)."""
import hashlib
import sqlite3

from pipeline.report import Report
from pipeline.text import norm_key

HITZONE_FIELDS = (("cut", "res_cut"), ("impact", "res_impact"), ("shot", "res_shot"), ("fire", "res_fire"),
                  ("water", "res_water"), ("thunder", "res_thunder"), ("ice", "res_ice"), ("dragon", "res_dragon"))


def in_sample(entity_id: str, percent: int = 10) -> bool:
    """Échantillon déterministe : même résultat à chaque build."""
    return int(hashlib.sha1(entity_id.encode("utf-8")).hexdigest(), 16) % 100 < percent


def _plural(n: int, word: str) -> str:
    return f"{n} {word}" + ("s" if n > 1 else "")


def crosscheck_weapons(conn: sqlite3.Connection, kiranico_weapons: dict[tuple[str, str], dict], report: Report,
                       percent: int = 10) -> None:
    checked = diffs = 0
    rows = conn.execute("SELECT id, weapon_type, name_en, attack, rarity FROM weapons ORDER BY id")
    for weapon_id, weapon_type, name_en, attack, rarity in rows:
        if not in_sample(weapon_id, percent):
            continue
        kiranico = kiranico_weapons.get((weapon_type, norm_key(name_en)))
        if kiranico is None:
            report.warn(f"Vérif. croisée : arme absente de Kiranico {weapon_id} « {name_en} »")
            continue
        checked += 1
        for label, ours, theirs in (("attaque", attack, kiranico["attack"]), ("rareté", rarity, kiranico["rarity"])):
            if ours != theirs:
                diffs += 1
                report.warn(f"Divergence {label} {weapon_id} « {name_en} » : GHS {ours} / Kiranico {theirs}")
    report.note(f"Vérif. croisée armes : {checked} comparées, {_plural(diffs, 'divergence')}")


def crosscheck_hitzones(conn: sqlite3.Connection, kiranico_monsters: dict[str, dict], report: Report) -> None:
    """kiranico_monsters : norm_key(nom EN) → objet js_vars['monster'] de la page Kiranico."""
    checked = diffs = 0
    for monster_id, name_en in conn.execute("SELECT id, name_en FROM monsters WHERE size = 'large' ORDER BY id"):
        kiranico = kiranico_monsters.get(norm_key(name_en))
        if kiranico is None:
            report.warn(f"Vérif. croisée : monstre absent de Kiranico {monster_id} « {name_en} »")
            continue
        parts: dict[str, dict] = {}
        for body_part in kiranico.get("monsterbodyparts", []):
            parts.setdefault(norm_key(body_part["local_name"]), body_part["pivot"])
        rows = conn.execute(
            "SELECT part_en, cut, impact, shot, fire, water, thunder, ice, dragon FROM monster_hitzones "
            "WHERE monster_id = ? AND state = 'normal'", (monster_id,))
        for part_en, *ours in rows:
            pivot = parts.get(norm_key(part_en))
            if pivot is None:
                continue
            checked += 1
            for (column, kiranico_column), value in zip(HITZONE_FIELDS, ours):
                if pivot.get(kiranico_column) != value:
                    diffs += 1
                    report.warn(f"Divergence hitzone {name_en} / {part_en} / {column} : "
                                f"GHS {value} / Kiranico {pivot.get(kiranico_column)}")
    report.note(f"Vérif. croisée hitzones : {checked} parties comparées, {_plural(diffs, 'divergence')}")
```

- [ ] **Step 4 : Vérifier que les tests passent**

Run: `.venv/Scripts/python -m pytest pipeline/tests/test_crosscheck.py -v`
Expected: 4 passed

- [ ] **Step 5 : Commit**

```bash
git add pipeline/crosscheck.py pipeline/tests/test_crosscheck.py
git commit -m "feat(pipeline): vérification croisée armes et hitzones avec Kiranico

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 11 : Importeur MH4U, orchestration du build et CLI

**Files:**
- Create: `pipeline/importers/base.py`, `pipeline/importers/mh4u/importer.py`, `pipeline/build.py`, `pipeline/__main__.py`, `pipeline/tests/test_build.py`, `pipeline/tests/test_cli.py`
- Modify: `pipeline/importers/__init__.py`

**Interfaces:**
- Consumes: tout ce qui précède
- Produces:
  - `Importer` (Protocol) : `game: str`, `fetch() -> None`, `load(conn, report) -> None`, `crosscheck(conn, report) -> None`, `source_versions() -> dict[str, str]`
  - `Mh4uImporter(pipeline_dir: Path, client, download=...)`
  - `IMPORTERS: dict[str, type]`
  - `write_meta(conn, game, source_versions, now=None)`, `write_atomic(conn, target: Path)`, `build_game(importer, pipeline_dir: Path, data_dir: Path, report) -> Path | None`
  - `main(argv=None) -> int` dans `pipeline/__main__.py`

- [ ] **Step 1 : Écrire les tests**

`pipeline/tests/test_build.py` :

```python
import json
import sqlite3

from pipeline.build import build_game, write_atomic
from pipeline.report import Report
from pipeline.schema import SCHEMA_VERSION


class FakeImporter:
    game = "test"

    def __init__(self, broken=False):
        self.broken = broken
        self.crosschecked = False

    def load(self, conn, report):
        conn.execute("INSERT INTO locations VALUES ('test:location:1', 'Forêt', 'Forest')")
        conn.execute("INSERT INTO monsters (id, name_fr, name_en, size) VALUES ('test:monster:1', 'Rathalos', 'Rathalos', 'large')")
        if self.broken:
            conn.execute("INSERT INTO monster_hitzones (id, monster_id, part_en, part_fr, state, state_fr) "
                         "VALUES ('h', 'test:monster:404', 'Head', 'Tête', 'normal', 'Normal')")

    def crosscheck(self, conn, report):
        self.crosschecked = True

    def source_versions(self):
        return {"source": "v1"}


def test_successful_build_writes_db_meta_and_report(tmp_path):
    importer = FakeImporter()
    report = Report()
    target = build_game(importer, tmp_path / "pipeline", tmp_path / "data", report)
    assert target == tmp_path / "data" / "test.game.db"
    assert importer.crosschecked
    conn = sqlite3.connect(target)
    meta = dict(conn.execute("SELECT key, value FROM meta"))
    assert meta["game"] == "test"
    assert meta["schema_version"] == str(SCHEMA_VERSION)
    assert json.loads(meta["source_versions"]) == {"source": "v1"}
    assert json.loads(meta["row_counts"])["monsters"] == 1
    assert (tmp_path / "data" / "test.report.md").read_text(encoding="utf-8").startswith("# Rapport d'import test")


def test_failed_build_writes_report_but_no_db(tmp_path):
    report = Report()
    target = build_game(FakeImporter(broken=True), tmp_path / "pipeline", tmp_path / "data", report)
    assert target is None
    assert not (tmp_path / "data" / "test.game.db").exists()
    assert "orpheline" in (tmp_path / "data" / "test.report.md").read_text(encoding="utf-8")


def test_corrections_file_is_applied(tmp_path):
    corrections = tmp_path / "pipeline" / "corrections"
    corrections.mkdir(parents=True)
    (corrections / "test.yaml").write_text(
        "fixes:\n  - {table: monsters, id: 'test:monster:1', field: name_fr, value: 'Rathalos (corrigé)', comment: x}\n",
        encoding="utf-8")
    target = build_game(FakeImporter(), tmp_path / "pipeline", tmp_path / "data", Report())
    name = sqlite3.connect(target).execute("SELECT name_fr FROM monsters").fetchone()[0]
    assert name == "Rathalos (corrigé)"


def test_write_atomic_replaces_existing_file(tmp_path):
    target = tmp_path / "x.db"
    target.write_bytes(b"ancien")
    conn = sqlite3.connect(":memory:")
    conn.execute("CREATE TABLE t (v)")
    conn.execute("INSERT INTO t VALUES (42)")
    conn.commit()
    write_atomic(conn, target)
    assert sqlite3.connect(target).execute("SELECT v FROM t").fetchone()[0] == 42
    assert not (tmp_path / "x.db.tmp").exists()
```

`pipeline/tests/test_cli.py` :

```python
import pytest

from pipeline.__main__ import main
from pipeline.importers import IMPORTERS


def test_mh4u_is_registered():
    assert "mh4u" in IMPORTERS


def test_unknown_game_is_rejected():
    with pytest.raises(SystemExit):
        main(["build", "mhfu"])


def test_build_without_sources_fails_cleanly(tmp_path, monkeypatch, capsys):
    import pipeline.__main__ as cli
    monkeypatch.setattr(cli, "PIPELINE_DIR", tmp_path / "pipeline")
    monkeypatch.setattr(cli, "DATA_DIR", tmp_path / "data")
    (tmp_path / "pipeline" / "mappings").mkdir(parents=True)
    (tmp_path / "pipeline" / "mappings" / "mh4u.yaml").write_text(
        (cli.ROOT / "pipeline" / "mappings" / "mh4u.yaml").read_text(encoding="utf-8"), encoding="utf-8")
    assert main(["build", "mh4u", "--offline"]) == 1
    assert "fetch mh4u" in capsys.readouterr().out
```

- [ ] **Step 2 : Vérifier que les tests échouent**

Run: `.venv/Scripts/python -m pytest pipeline/tests/test_build.py pipeline/tests/test_cli.py -v`
Expected: FAIL avec `ModuleNotFoundError`

- [ ] **Step 3 : Implémenter**

`pipeline/importers/base.py` :

```python
"""Contrat commun des importeurs (un par jeu)."""
import sqlite3
from typing import Protocol

from pipeline.report import Report


class Importer(Protocol):
    game: str

    def fetch(self) -> None:
        """Télécharge les sources brutes (réseau autorisé)."""

    def load(self, conn: sqlite3.Connection, report: Report) -> None:
        """Remplit la base (schéma commun déjà créé) depuis les sources locales."""

    def crosscheck(self, conn: sqlite3.Connection, report: Report) -> None:
        """Compare un échantillon de la base générée à une source secondaire."""

    def source_versions(self) -> dict[str, str]:
        """Empreintes des sources, enregistrées dans meta.source_versions."""
```

`pipeline/importers/mh4u/importer.py` :

```python
"""Importeur MH4U : base GHS + Kiranico FR."""
import hashlib
import io
import sqlite3
import urllib.request
import zipfile
from pathlib import Path
from typing import Callable

from pipeline.crosscheck import crosscheck_hitzones, crosscheck_weapons
from pipeline.kiranico.parse import parse_js_vars
from pipeline.report import Report
from pipeline.text import norm_key

from .ghs import load_ghs
from .mappings import Mh4uMappings
from .names import FrNames, collect_fr_names
from .pages import monster_page_fr

GHS_URL = ("https://raw.githubusercontent.com/gatheringhallstudios/MonsterHunter4UDatabase/master/"
           "app/src/main/assets/databases/mh4u.db.zip")


def _download(url: str) -> bytes:
    with urllib.request.urlopen(url, timeout=60) as resp:
        return resp.read()


class Mh4uImporter:
    game = "mh4u"

    def __init__(self, pipeline_dir: Path, client, download: Callable[[str], bytes] = _download):
        self.pipeline_dir = Path(pipeline_dir)
        self.client = client
        self._download = download
        self.sources_dir = self.pipeline_dir / "sources" / "mh4u"
        self.ghs_path = self.sources_dir / "mh4u.db"
        self.maps = Mh4uMappings.load(self.pipeline_dir / "mappings" / "mh4u.yaml")
        self._fr: FrNames | None = None

    def fetch(self) -> None:
        self.sources_dir.mkdir(parents=True, exist_ok=True)
        if not self.ghs_path.exists():
            with zipfile.ZipFile(io.BytesIO(self._download(GHS_URL))) as archive:
                self.ghs_path.write_bytes(archive.read("mh4u.db"))
        names = collect_fr_names(self.client, self.maps, Report())
        for slug in names.monster_pages.values():
            self.client.get(monster_page_fr(slug))

    def load(self, conn: sqlite3.Connection, report: Report) -> None:
        if not self.ghs_path.exists():
            raise FileNotFoundError(f"{self.ghs_path} absent : lancer « python -m pipeline fetch mh4u »")
        self._fr = collect_fr_names(self.client, self.maps, report)
        ghs = sqlite3.connect(self.ghs_path)
        try:
            load_ghs(ghs, conn, self._fr, self.maps, report)
        finally:
            ghs.close()

    def crosscheck(self, conn: sqlite3.Connection, report: Report) -> None:
        assert self._fr is not None, "load() doit être appelé avant crosscheck()"
        crosscheck_weapons(conn, self._fr.weapons, report)
        monsters = {}
        for (name_en,) in conn.execute("SELECT name_en FROM monsters WHERE size = 'large'"):
            slug = self._fr.monster_pages.get(norm_key(name_en))
            if slug:
                monsters[norm_key(name_en)] = parse_js_vars(self.client.get(monster_page_fr(slug)))["monster"]
        crosscheck_hitzones(conn, monsters, report)

    def source_versions(self) -> dict[str, str]:
        return {
            "ghs_mh4u_db_sha1": hashlib.sha1(self.ghs_path.read_bytes()).hexdigest(),
            "kiranico_pages_en_cache": str(self.client.cached_page_count),
        }
```

`pipeline/importers/__init__.py` :

```python
from pipeline.importers.mh4u.importer import Mh4uImporter

IMPORTERS = {"mh4u": Mh4uImporter}
```

`pipeline/build.py` :

```python
"""Étapes communes du build : corrections, validation, écriture."""
import datetime
import json
import os
import sqlite3
from pathlib import Path

from pipeline.corrections import apply_corrections, load_corrections
from pipeline.report import Report
from pipeline.schema import SCHEMA_VERSION, create_schema
from pipeline.validate import validate

ROW_COUNT_TABLES = ("items", "monsters", "monster_hitzones", "monster_drops", "quests", "quest_rewards", "weapons",
                    "weapon_recipes", "skills", "armor", "decorations")


def write_meta(conn: sqlite3.Connection, game: str, source_versions: dict[str, str],
               now: datetime.datetime | None = None) -> None:
    now = now or datetime.datetime.now(datetime.timezone.utc)
    counts = {t: conn.execute(f"SELECT COUNT(*) FROM {t}").fetchone()[0] for t in ROW_COUNT_TABLES}
    rows = {
        "game": game,
        "schema_version": str(SCHEMA_VERSION),
        "built_at": now.isoformat(timespec="seconds"),
        "source_versions": json.dumps(source_versions, ensure_ascii=False),
        "row_counts": json.dumps(counts),
    }
    conn.executemany("INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)", rows.items())
    conn.commit()


def write_atomic(conn: sqlite3.Connection, target: Path) -> None:
    target = Path(target)
    target.parent.mkdir(parents=True, exist_ok=True)
    tmp = target.with_name(target.name + ".tmp")
    if tmp.exists():
        tmp.unlink()
    dest = sqlite3.connect(tmp)
    try:
        conn.backup(dest)
    finally:
        dest.close()
    os.replace(tmp, target)


def build_game(importer, pipeline_dir: Path, data_dir: Path, report: Report) -> Path | None:
    conn = sqlite3.connect(":memory:")
    try:
        create_schema(conn)
        importer.load(conn, report)
        corrections = load_corrections(Path(pipeline_dir) / "corrections" / f"{importer.game}.yaml")
        apply_corrections(conn, corrections, report)
        validate(conn, corrections.missing_fr_allowed, report)
        if report.ok:
            importer.crosscheck(conn, report)
        conn.commit()
        data_dir = Path(data_dir)
        data_dir.mkdir(parents=True, exist_ok=True)
        target = None
        if report.ok:
            write_meta(conn, importer.game, importer.source_versions())
            target = data_dir / f"{importer.game}.game.db"
            write_atomic(conn, target)
        (data_dir / f"{importer.game}.report.md").write_text(
            report.to_markdown(f"Rapport d'import {importer.game}"), encoding="utf-8")
        return target
    finally:
        conn.close()
```

`pipeline/__main__.py` :

```python
"""CLI : python -m pipeline fetch|build <jeu> [--offline]"""
import argparse
import sys
from pathlib import Path

from pipeline.build import build_game
from pipeline.importers import IMPORTERS
from pipeline.kiranico.client import KiranicoClient
from pipeline.report import Report

ROOT = Path(__file__).resolve().parents[1]
PIPELINE_DIR = ROOT / "pipeline"
DATA_DIR = ROOT / "data"


def make_importer(game: str, offline: bool):
    client = KiranicoClient(PIPELINE_DIR / "sources" / game / "kiranico", offline=offline)
    return IMPORTERS[game](PIPELINE_DIR, client)


def main(argv: list[str] | None = None) -> int:
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    parser = argparse.ArgumentParser(prog="python -m pipeline")
    parser.add_argument("command", choices=["fetch", "build"])
    parser.add_argument("game", choices=sorted(IMPORTERS))
    parser.add_argument("--offline", action="store_true", help="échoue si une page Kiranico n'est pas en cache")
    args = parser.parse_args(argv)
    importer = make_importer(args.game, args.offline)

    if args.command == "fetch":
        importer.fetch()
        print("Sources téléchargées.")
        return 0

    report = Report()
    try:
        target = build_game(importer, PIPELINE_DIR, DATA_DIR, report)
    except FileNotFoundError as exc:
        print(f"Erreur : {exc}")
        return 1
    print(f"{len(report.errors)} erreur(s), {len(report.warnings)} avertissement(s). "
          f"Rapport : {DATA_DIR / (args.game + '.report.md')}")
    if target is None:
        for error in report.errors[:20]:
            print(f"  - {error}")
        return 1
    print(f"Base générée : {target}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
```

- [ ] **Step 4 : Vérifier que les tests passent**

Run: `.venv/Scripts/python -m pytest -v`
Expected: tous les tests passent (les tests `real` n'existent pas encore)

- [ ] **Step 5 : Commit**

```bash
git add pipeline/importers pipeline/build.py pipeline/__main__.py pipeline/tests/test_build.py pipeline/tests/test_cli.py
git commit -m "feat(pipeline): importeur MH4U, orchestration du build et CLI

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 12 : Build réel MH4U, valeurs de référence et couverture

**Files:**
- Create: `pipeline/tests/golden/mh4u.yaml`, `pipeline/tests/test_real_mh4u.py`
- Modify (si le build réel le demande) : `pipeline/mappings/mh4u.yaml`, `pipeline/corrections/mh4u.yaml`

**Interfaces:**
- Consumes: CLI (Task 11), `data/mh4u.game.db`

- [ ] **Step 1 : Télécharger les sources (réseau, environ 3 minutes)**

Run: `.venv/Scripts/python -m pipeline fetch mh4u`
Expected: `Sources téléchargées.` Ensuite, `pipeline/sources/mh4u/mh4u.db` existe et `pipeline/sources/mh4u/kiranico/` contient environ 140 fichiers `.html`.

- [ ] **Step 2 : Lancer le build hors-ligne**

Run: `.venv/Scripts/python -m pipeline build mh4u --offline`
Expected: `0 erreur(s), N avertissement(s)` puis `Base générée : ...data/mh4u.game.db`.

Si des erreurs apparaissent, lire `data/mh4u.report.md` et corriger **à la source** :
- `Libellé FR manquant : monster_hitzones.part_fr pour « X »` : ajouter l'atome manquant dans `part_atoms` de `pipeline/mappings/mh4u.yaml`. Idem pour `states`, `conditions` et `statuses`.
- `Nom FR manquant` : ajouter un `fix` (`field: name_fr`) dans `pipeline/corrections/mh4u.yaml`, ou l'identifiant dans `missing_fr_allowed` avec un commentaire YAML expliquant pourquoi.
- `Référence orpheline` : analyser la ligne GHS en cause. Ne pas affaiblir la règle.

Relancer jusqu'à obtenir 0 erreur. Commiter chaque changement de mappings/corrections avec un message qui explique la raison.

- [ ] **Step 3 : Relire les avertissements**

Ouvrir `data/mh4u.report.md` et vérifier :
- environ 72 quêtes événement en « Nom FR manquant » (attendu, absentes de Kiranico FR) ;
- 33 « Somme des % ≠ 100 », toutes sur `mh4u:monster:103` (attendu) ;
- les divergences de la vérification croisée (armes et hitzones). En noter le nombre ; une divergence systématique sur un champ trahit un bug de parsing à corriger avant de continuer.

- [ ] **Step 4 : Écrire les valeurs de référence**

`pipeline/tests/golden/mh4u.yaml`. Les valeurs ont été relevées dans la base GHS le 2026-11-09, et les noms FR sur Kiranico FR.

```yaml
drops:
  - {monster_en: Rathalos, rank: G, condition: tail_carve, item_en: Rathalos Lash, percentage: 48}
  - {monster_en: Rathalos, rank: G, condition: body_carve, item_en: Rathalos Shard, percentage: 38}
  - {monster_en: Rathalos, rank: G, condition: break_wing, item_en: Rath Wingtalon+, percentage: 75}
  - {monster_en: Rathalos, rank: HR, condition: break_back, item_en: Rathalos Carapace, percentage: 69}
  - {monster_en: Tigrex, rank: G, condition: break_claw, item_en: Tigrex Hardclaw, percentage: 80}
  - {monster_en: Seregios, rank: HR, condition: break_claw, item_en: Seregios Carver, percentage: 80}
  - {monster_en: Gore Magala, rank: G, condition: break_antenna, item_en: Gore Magala Sensor, percentage: 75}
  - {monster_en: Brachydios, rank: G, condition: break_head, item_en: Brach Crown, percentage: 76}
hitzones:   # partie Head, état normal
  - {monster_en: Rathalos, field: cut, value: 65}
  - {monster_en: Rathalos, field: thunder, value: 15}
  - {monster_en: Tigrex, field: impact, value: 55}
  - {monster_en: Seregios, field: cut, value: 32}
  - {monster_en: Gore Magala, field: fire, value: 15}
  - {monster_en: Brachydios, field: water, value: 20}
weapon_parents:
  - {weapon_en: Elite Blade+, parent_en: Elite Blade}
  - {weapon_en: Iron Gospel, parent_en: Iron Grace}
  - {weapon_en: Eager Cleaver, parent_en: Iron Gospel}
quests:
  - {name_en: Steak Your Ground, hub: caravan, category: key, rank: LR, stars: 1, name_fr: Quête du steak}
  - {name_en: Operation Swordbreaker, hub: guild, category: urgent, rank: G, stars: 10}
  - {name_en: "Advanced: Wake-up Call", hub: guild, category: normal, rank: HR, stars: 6}
quest_rewards:
  - {quest_en: Bnahabra Bloodbath, slot: A, item_en: Godbug, percentage: 20}
names_fr:
  - {table: items, name_en: Rathalos Lash, name_fr: Fouet Rathalos}
  - {table: items, name_en: Rathalos Shard, name_fr: Éclat Rathalos}
  - {table: weapons, name_en: Elite Blade, name_fr: Lame garde d'élite}
```

- [ ] **Step 5 : Écrire les tests sur la vraie base**

`pipeline/tests/test_real_mh4u.py` :

```python
import sqlite3
from pathlib import Path

import pytest
import yaml

ROOT = Path(__file__).resolve().parents[2]
DB = ROOT / "data" / "mh4u.game.db"
GOLDEN = yaml.safe_load((Path(__file__).parent / "golden" / "mh4u.yaml").read_text(encoding="utf-8"))

pytestmark = [pytest.mark.real, pytest.mark.skipif(not DB.exists(), reason="data/mh4u.game.db non générée")]


@pytest.fixture(scope="module")
def db():
    conn = sqlite3.connect(DB)
    yield conn
    conn.close()


def one(db, sql, *args):
    row = db.execute(sql, args).fetchone()
    assert row is not None, f"aucune ligne pour {args}"
    return row


@pytest.mark.parametrize("g", GOLDEN["drops"], ids=lambda g: f"{g['monster_en']}-{g['condition']}")
def test_drops(db, g):
    (pct,) = one(db, "SELECT d.percentage FROM monster_drops d JOIN monsters m ON m.id = d.monster_id "
                     "JOIN items i ON i.id = d.item_id WHERE m.name_en = ? AND d.rank = ? AND d.condition = ? "
                     "AND i.name_en = ?", g["monster_en"], g["rank"], g["condition"], g["item_en"])
    assert pct == g["percentage"]


@pytest.mark.parametrize("g", GOLDEN["hitzones"], ids=lambda g: f"{g['monster_en']}-{g['field']}")
def test_hitzones(db, g):
    (value,) = one(db, f"SELECT h.{g['field']} FROM monster_hitzones h JOIN monsters m ON m.id = h.monster_id "
                       "WHERE m.name_en = ? AND h.part_en = 'Head' AND h.state = 'normal'", g["monster_en"])
    assert value == g["value"]


@pytest.mark.parametrize("g", GOLDEN["weapon_parents"], ids=lambda g: g["weapon_en"])
def test_weapon_parents(db, g):
    (parent,) = one(db, "SELECT p.name_en FROM weapons w JOIN weapons p ON p.id = w.parent_id WHERE w.name_en = ?",
                    g["weapon_en"])
    assert parent == g["parent_en"]


@pytest.mark.parametrize("g", GOLDEN["quests"], ids=lambda g: g["name_en"])
def test_quests(db, g):
    hub, category, rank, stars, name_fr = one(
        db, "SELECT hub, category, rank, stars, name_fr FROM quests WHERE name_en = ?", g["name_en"])
    assert (hub, category, rank, stars) == (g["hub"], g["category"], g["rank"], g["stars"])
    if "name_fr" in g:
        assert name_fr == g["name_fr"]


@pytest.mark.parametrize("g", GOLDEN["quest_rewards"], ids=lambda g: g["quest_en"])
def test_quest_rewards(db, g):
    (pct,) = one(db, "SELECT r.percentage FROM quest_rewards r JOIN quests q ON q.id = r.quest_id "
                     "JOIN items i ON i.id = r.item_id WHERE q.name_en = ? AND r.slot = ? AND i.name_en = ?",
                 g["quest_en"], g["slot"], g["item_en"])
    assert pct == g["percentage"]


@pytest.mark.parametrize("g", GOLDEN["names_fr"], ids=lambda g: g["name_en"])
def test_names_fr(db, g):
    (name_fr,) = one(db, f"SELECT name_fr FROM {g['table']} WHERE name_en = ?", g["name_en"])
    assert name_fr == g["name_fr"]


@pytest.mark.parametrize("table, expected", [
    ("monsters", 106), ("quests", 569), ("weapons", 2324), ("armor", 3087), ("decorations", 289),
    ("items", 7324), ("monster_drops", 4336), ("quest_rewards", 10300), ("monster_hitzones", 986),
])
def test_coverage_matches_source(db, table, expected):
    assert db.execute(f"SELECT COUNT(*) FROM {table}").fetchone()[0] == expected


def test_no_empty_french_name(db):
    for table in ("items", "monsters", "quests", "weapons", "skills", "armor", "decorations", "locations"):
        assert db.execute(f"SELECT COUNT(*) FROM {table} WHERE COALESCE(TRIM(name_fr), '') = ''").fetchone()[0] == 0


def test_meta(db):
    meta = dict(db.execute("SELECT key, value FROM meta"))
    assert meta["game"] == "mh4u" and meta["schema_version"] == "1"
```

- [ ] **Step 6 : Lancer toute la suite**

Run: `.venv/Scripts/python -m pytest -v`
Expected: tous les tests passent, y compris ceux marqués `real`.

Si une valeur de référence échoue : comparer avec Kiranico FR (page du monstre ou de la quête). Si la base est fausse, ajouter une correction dans `pipeline/corrections/mh4u.yaml`. Ne jamais modifier la valeur de référence pour faire passer le test sans l'avoir vérifiée.

- [ ] **Step 7 : Commit**

```bash
git add pipeline/tests/golden pipeline/tests/test_real_mh4u.py pipeline/mappings pipeline/corrections
git commit -m "test(pipeline): valeurs de référence et couverture sur la vraie base MH4U

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

## Couverture de la spec (auto-relecture)

| Exigence de la spec | Tâche |
|---|---|
| Schéma commun, identifiants stables, `schema_version` | 2, 7 |
| Extraction GHS + Kiranico avec cache, ≥ 1 s, build hors-ligne | 3, 11, 12 |
| Correspondance GHS ↔ Kiranico, ambiguïtés signalées | 6, 7 |
| Normalisation (conditions, hub, catégorie, rang, parties/états) | 5, 7 |
| Corrections prioritaires, correction orpheline = échec | 8 |
| Validation : FK, noms FR (+ exceptions), % bornés, arbre sans cycle, ids uniques | 2, 9 |
| Sommes des tirages et divergences = avertissements | 9, 10 |
| Vérification croisée échantillonnée de façon déterministe | 10 |
| Écriture atomique + `meta` | 11 |
| Rapport `data/<jeu>.report.md` | 2, 11 |
| Tests : unitaires, validateurs cassés, valeurs de référence, couverture, fixtures sans réseau | 1-12 |

Écarts assumés par rapport à la spec, faute de données sources :
- `quest_monsters.quantity` = nombre de lignes GHS.
- `items.description_fr` est vide : GHS n'a que l'anglais.
- `monster_hitzones` et `monster_status` gagnent des colonnes `state_fr` et `status_fr` pour l'affichage.
- La table `sources` ne trace que les données **non** issues de GHS (une absence de ligne signifie « GHS »).
- Ajout de `decoration_skills`, nécessaire au futur constructeur de build.
