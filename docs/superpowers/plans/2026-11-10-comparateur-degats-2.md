# Comparateur de dégâts (sous-projet 2) — Plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Un écran « Comparateur » qui calcule, pour 1 à 4 configurations d'armes de corps à corps (arme, tranchant, mécanique, talents, objets, repas), les dégâts moyens par coup sur chaque partie d'un monstre, avec configurations nommées et comparaison mémorisée.

**Architecture:** Les chiffres de jeu (multiplicateurs, combos de référence, modificateurs, mécaniques) sont saisis avec leur source dans `pipeline/rules/mh4u.yaml`, validés et écrits dans la base de jeu (schéma v4). L'appli les lit par des requêtes typées, calcule avec un moteur pur (`app/src/domain/damage.ts`) et affiche le résultat dans `app/src/modules/comparator/`. L'état du comparateur est un module pur, enregistré en JSON par jeu dans `user.db`.

**Tech Stack:** Python 3.14 (pipeline, pytest, PyYAML), Tauri 2, React 19, TypeScript 6, Vitest 5, Playwright 1.65 (WebView2 CDP), `node:sqlite` dans les tests.

**Spec :** [docs/superpowers/specs/2026-11-10-comparateur-degats-design.md](../specs/2026-11-10-comparateur-degats-design.md) ; contrat de données : [pipeline/schema/LIRE_LES_DONNEES.md](../../../pipeline/schema/LIRE_LES_DONNEES.md).

## Global Constraints

- Windows. Commandes npm dans `app/`, pipeline à la racine avec `.venv/Scripts/python`. Si `cargo` n'est pas dans le PATH (e2e) : `export PATH="/c/Users/Pierre Roche/.cargo/bin:$PATH"` (Git Bash).
- Textes de l'interface, messages et commentaires en français. Noms français des armes : la **volto-hache** est `charge_blade`, la **morpho-hache** est `switch_axe`.
- Requêtes SQL : paramètres numérotés `?1`, `?2`… (jamais `$1`). La base de jeu n'est jamais écrite par l'appli.
- `schema_version` après ce plan : `4`.
- Armes concernées : les 11 types de corps à corps `great_sword, long_sword, sword_and_shield, dual_blades, hammer, hunting_horn, lance, gunlance, switch_axe, charge_blade, insect_glaive`. Arcs et fusarbalètes hors périmètre.
- Toute valeur de règle a une source (`ref`) ; une valeur non confirmée a `estimate: true` et l'appli l'affiche avec un badge « estimation ».
- Dégâts « par coup moyen du combo de référence », hors défense de quête, sans recharge de tranchant : ces limites sont affichées sous le tableau.
- Les configurations enregistrées ne référencent que des identifiants stables (`mh4u:weapon:…`, identifiants de modificateurs et d'options).
- Chaque message de commit se termine par `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Ne jamais commiter `.superpowers/`, `data/` ni `pipeline/sources/`. `app/tests/fixtures/test.game.db` est versionnée (régénérée par `python -m pipeline build-fixture app/tests/fixtures/test.game.db`).

## Carte des fichiers

| Fichier | Rôle |
|---|---|
| `pipeline/schema/game_schema.sql`, `pipeline/schema/__init__.py` | schéma v4 : colonnes de règles, table `weapon_options` |
| `pipeline/rules.py` | chargement, validation et écriture des règles |
| `pipeline/rules/mh4u.yaml` | règles MH4U sourcées |
| `pipeline/tests/fixtures/rules_mini.yaml`, `pipeline/fixture_db.py` | règles et armes de la base de test |
| `app/src/domain/damageTypes.ts` | types partagés (règles, arme, entrées et sorties du moteur) |
| `app/src/domain/modifierStack.ts` | règles de cumul |
| `app/src/domain/damage.ts` | moteur de dégâts pur |
| `app/src/domain/comparatorState.ts` | état du comparateur et configurations nommées (pur) |
| `app/src/data/queries/damageRules.ts` | lecture des règles |
| `app/src/data/queries/weapon.ts` | statistiques d'une arme, liste des armes de corps à corps |
| `app/src/modules/comparator/*` | écran Comparateur |

## Modèle des règles (référence pour toutes les tâches)

Fichier YAML (`pipeline/rules/<jeu>.yaml`) :

```yaml
constants:        # chaque entrée : {value, ref, estimate?}
  display_multiplier: {value: {great_sword: 4.8, ...}, ref: "…"}
  sharpness_raw: {value: [rouge, orange, jaune, vert, bleu, blanc, violet], ref: "…"}
  sharpness_element: {value: [7 valeurs], ref: "…"}
  crit_multiplier: {value: 1.25, ref: "…"}
  negative_crit_multiplier: {value: 0.75, ref: "…"}
  element_divisor: {value: 10, ref: "…"}
  weakness_exploit: {value: {threshold: 45, hitzone_add: 5}, ref: "…"}   # clés optionnelles : hitzone_add, affinity
combos:           # un combo `reference: true` par type d'arme présent
  - {id: charge_blade_sword, weapon_type: charge_blade, reference: true, name_fr: "…", name_en: "…",
     hits: [{mv: 20, type: cut}, …], element_mult: 1.0, ref: "…", estimate: false}
modifiers:        # kind : skill | item | food | felyne | other
  - {id: attack_up_s, kind: skill, skill_id: "mh4u:skill:50", name_fr: "Attaque +1", group: attack_skill, rank: 1,
     effects: {attack_add: 10}, ref: "…", estimate: false}
options:          # mécaniques d'armes
  - {id: cb_element_phial, name_fr: "…", weapon_types: [charge_blade], condition: {phial: Element},
     effects: {combo: charge_blade_axe, element_mult: 1.3}, ref: "…", estimate: true}
```

Clés d'effets autorisées : `attack_add`, `attack_mult`, `affinity_add`, `element_add`, `element_mult`, `element_types` (liste d'éléments auxquels s'appliquent `element_add`/`element_mult` ; absent = tous), `sharpness_plus`, `awaken`, `weakness_exploit`, `combo` (option : combo utilisé à la place du combo de référence), `fixed_damage_table` (option : dégâts fixes par type d'obus, ex. `{"Normal 4": 30}`), `fixed_share` (option : part des coups qui déclenchent les dégâts fixes). Conditions d'option : `phial` (comparé à `weapons.extra.phial`) et `shelling_type` (préfixe comparé à `weapons.extra.shelling_type`, ex. `Normal`).

Écriture en base : `rules_constants(key, value JSON, estimate, ref)` ; `motion_values` (id `<jeu>:combo:<id>`, `"values"` = liste JSON des coups `{mv, type}`, `damage_type` = type commun ou `mixed`, `element_mult`, `is_reference`, `estimate`, `ref`) ; `modifiers` (id `<jeu>:modifier:<id>`, `source_kind` = kind, `source_id` = skill_id, `name_fr`, `effects` JSON, `stack_group`, `stack_rank`, `estimate`, `ref`) ; `weapon_options` (id `<jeu>:option:<id>`, `name_fr`, `weapon_types` JSON, `condition` JSON, `effects` JSON, `estimate`, `ref`).

## Formules du moteur (référence)

Cette section fait foi : les extraits de code plus bas peuvent montrer l'ancien ordre de calcul de l'attaque (remplacé).

- Attaque réelle = (attaque affichée ÷ `display_multiplier[type]` + somme des `attack_add`) × produit des `attack_mult` (modificateurs retenus et option). Ordre confirmé par le calculateur MH4U-Tool (correctif après la Task 2). Le produit des `element_mult` des **modificateurs** est plafonné par la constante optionnelle `element_mult_cap` (MH4U : 1,2) ; le multiplicateur d'une option n'est pas plafonné.
- Affinité = affinité de l'arme + somme des `affinity_add`. Point faible (un modificateur avec `weakness_exploit`) : pour un coup dont la hitzone brute (tranchant/contondant) est ≥ `threshold`, la hitzone gagne `weakness_exploit.hitzone_add` (MH4U : +5) et l'affinité gagne `weakness_exploit.affinity` (absent dans MH4U) ; les deux clés sont optionnelles.
- Facteur critique = `1 + min(aff, 100) / 100 × (crit_multiplier − 1)` si aff ≥ 0, sinon `1 − min(−aff, 100) / 100 × (1 − negative_crit_multiplier)`.
- Élément (par élément de dégâts `fire, water, thunder, ice, dragon` ; les statuts sont ignorés ; un élément `awaken` n'est actif qu'avec un effet `awaken`) = valeur ÷ `element_divisor` × produit des `element_mult` applicables + somme des `element_add` applicables.
- Tranchant : barre `plus1` si somme des `sharpness_plus` ≥ 1, sinon `base` ; couleur maximale = dernier indice de valeur > 0 ; couleur choisie (ou maximale) qui doit avoir une valeur > 0 ; arme sans barre : multiplicateurs 1 et avertissement.
- Pour une partie : brut d'un coup = attaque × mv/100 × tranchant brut × facteur critique × hitzone[type du coup]/100 ; brut = moyenne des coups du combo ; élément = somme sur les éléments actifs, divisée par le nombre d'emplacements d'élément de l'arme (statut compris), de (élément × tranchant élément × hitzone élémentaire/100) × `element_mult` du combo ; dégâts fixes = `fixed_damage_table[shelling_type] × fixed_share` ; total = brut + élément + fixes. Une hitzone `NULL` vaut 0.

---

### Task 1 : Pipeline — schéma v4 et module des règles

**Files:**
- Modify: `pipeline/schema/game_schema.sql`, `pipeline/schema/__init__.py`, `pipeline/build.py`, `pipeline/fixture_db.py`, `pipeline/schema/LIRE_LES_DONNEES.md`, `app/src/data/gameDb.ts`, `app/scripts/prepare-game-db.mjs`
- Create: `pipeline/rules.py`, `pipeline/tests/fixtures/rules_mini.yaml`, `pipeline/tests/test_rules.py`
- Test: `pipeline/tests/test_schema.py`, `pipeline/tests/test_fixture_db.py`, `pipeline/tests/test_real_mh4u.py`, `app/tests/unit/gameDb.test.ts`, `app/tests/e2e/errors.spec.ts`
- Regenerate: `app/tests/fixtures/test.game.db`

**Interfaces:**
- Produces (Python) : `Rules` (dataclass : `constants`, `combos`, `modifiers`, `options`), `load_rules(path) -> Rules | None`, `validate_rules(rules, conn, report) -> None`, `write_rules(conn, rules, game) -> None`, `MELEE_TYPES`.
- Produces (base de test) : armes `mh4u:weapon:9000` (lames doubles, feu 200 + glace 200) et `mh4u:weapon:9001` (volto-hache, glace 300 à éveiller, fiole Element) ; combos `mh4u:combo:charge_blade_sword` (référence, coups 20 et 30 tranchants), `mh4u:combo:charge_blade_axe` (coup 40), `mh4u:combo:dual_blades_combo` (référence, coups 10 et 10, `element_mult` 0,7, estimation) ; modificateurs `mh4u:modifier:attack_up_s`, `:demondrug`, `:mega_demondrug`, `:awaken`, `:weakness_exploit` ; option `mh4u:option:cb_element_phial`.

- [ ] **Step 1 : schéma v4**

Dans `pipeline/schema/game_schema.sql`, remplacer les tables `motion_values`, `rules_constants` et `modifiers` par :

```sql
CREATE TABLE motion_values (
  id TEXT PRIMARY KEY,
  weapon_type TEXT NOT NULL,
  attack_fr TEXT NOT NULL,
  attack_en TEXT NOT NULL,
  "values" TEXT NOT NULL,
  damage_type TEXT NOT NULL,
  element_mult REAL,
  extra TEXT NOT NULL DEFAULT '{}',
  is_reference INTEGER NOT NULL DEFAULT 0,
  estimate INTEGER NOT NULL DEFAULT 0,
  ref TEXT NOT NULL DEFAULT ''
);

CREATE TABLE rules_constants (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  estimate INTEGER NOT NULL DEFAULT 0,
  ref TEXT NOT NULL DEFAULT ''
);

CREATE TABLE modifiers (
  id TEXT PRIMARY KEY,
  source_kind TEXT NOT NULL CHECK (source_kind IN ('skill', 'item', 'food', 'felyne', 'other')),
  source_id TEXT,
  name_fr TEXT NOT NULL,
  effects TEXT NOT NULL,
  stack_group TEXT NOT NULL,
  stack_rank INTEGER NOT NULL DEFAULT 0,
  estimate INTEGER NOT NULL DEFAULT 0,
  ref TEXT NOT NULL DEFAULT ''
);

-- Mécaniques d'armes (fioles, extraits, jauge, obus) proposées comme option d'une configuration.
CREATE TABLE weapon_options (
  id TEXT PRIMARY KEY,
  name_fr TEXT NOT NULL,
  weapon_types TEXT NOT NULL,
  condition TEXT NOT NULL DEFAULT '{}',
  effects TEXT NOT NULL,
  estimate INTEGER NOT NULL DEFAULT 0,
  ref TEXT NOT NULL DEFAULT ''
);
```

`pipeline/schema/__init__.py` : `SCHEMA_VERSION = 4`. Mettre à jour les attentes de version : `pipeline/tests/test_schema.py` (`test_schema_version_is_4`, `== 4`), `pipeline/tests/test_fixture_db.py` (`== "4"`), `pipeline/tests/test_real_mh4u.py` (`meta["schema_version"] == "4"`), `app/src/data/gameDb.ts` (`SUPPORTED_SCHEMA_VERSION = "4"`), `app/tests/unit/gameDb.test.ts` (`toBe("4")`), `app/scripts/prepare-game-db.mjs` (`SUPPORTED = "4"`), `app/tests/e2e/errors.spec.ts` (`"attendu 4"`). Ajouter `"weapon_options"` à `EXPECTED_TABLES` dans `test_schema.py`.

- [ ] **Step 2 : règles de test**

```yaml
# pipeline/tests/fixtures/rules_mini.yaml — règles minimales pour la base de test (valeurs de test)
constants:
  display_multiplier: {value: {charge_blade: 3.6, dual_blades: 1.4}, ref: "test"}
  sharpness_raw: {value: [0.5, 0.75, 1.0, 1.05, 1.2, 1.32, 1.45], ref: "test"}
  sharpness_element: {value: [0.25, 0.5, 0.75, 1.0, 1.0625, 1.125, 1.2], ref: "test"}
  crit_multiplier: {value: 1.25, ref: "test"}
  negative_crit_multiplier: {value: 0.75, ref: "test"}
  element_divisor: {value: 10, ref: "test"}
  weakness_exploit: {value: {threshold: 45, affinity: 50}, ref: "test"}
combos:
  - {id: charge_blade_sword, weapon_type: charge_blade, reference: true, name_fr: "Épée : combo test",
     name_en: "Sword: test combo", hits: [{mv: 20, type: cut}, {mv: 30, type: cut}], ref: "test"}
  - {id: charge_blade_axe, weapon_type: charge_blade, name_fr: "Hache : combo test", name_en: "Axe: test combo",
     hits: [{mv: 40, type: cut}], ref: "test"}
  - {id: dual_blades_combo, weapon_type: dual_blades, reference: true, name_fr: "Combo test", name_en: "Test combo",
     hits: [{mv: 10, type: cut}, {mv: 10, type: cut}], element_mult: 0.7, ref: "test", estimate: true}
modifiers:
  - {id: attack_up_s, kind: skill, skill_id: "mh4u:skill:1", name_fr: "Attaque +1", group: attack_skill, rank: 1,
     effects: {attack_add: 10}, ref: "test"}
  - {id: demondrug, kind: item, name_fr: "Démoniaque", group: demondrug, rank: 1, effects: {attack_add: 3}, ref: "test"}
  - {id: mega_demondrug, kind: item, name_fr: "Méga démoniaque", group: demondrug, rank: 2, effects: {attack_add: 5},
     ref: "test"}
  - {id: awaken, kind: other, name_fr: "Réveil", group: awaken, rank: 1, effects: {awaken: true}, ref: "test"}
  - {id: weakness_exploit, kind: other, name_fr: "Point faible", group: weakness_exploit, rank: 1,
     effects: {weakness_exploit: true}, ref: "test"}
options:
  - {id: cb_element_phial, name_fr: "Hache, fiole Élément", weapon_types: [charge_blade], condition: {phial: Element},
     effects: {combo: charge_blade_axe, element_mult: 1.3}, ref: "test", estimate: true}
```

- [ ] **Step 3 : tests du module**

```python
# pipeline/tests/test_rules.py
import json
import sqlite3
from pathlib import Path

import pytest

from pipeline.report import Report
from pipeline.rules import MELEE_TYPES, Rules, load_rules, validate_rules, write_rules
from pipeline.schema import create_schema

MINI = Path(__file__).parent / "fixtures" / "rules_mini.yaml"


@pytest.fixture
def conn():
    c = sqlite3.connect(":memory:")
    create_schema(c)
    c.execute("INSERT INTO skill_trees (id, name_fr, name_en) VALUES ('mh4u:skill_tree:1', 'Attaque', 'Attack')")
    c.execute("INSERT INTO skills (id, skill_tree_id, points, name_fr, name_en) "
              "VALUES ('mh4u:skill:1', 'mh4u:skill_tree:1', 10, 'Attaque +1', 'Attack Up (S)')")
    for wid, wtype in (("mh4u:weapon:1", "charge_blade"), ("mh4u:weapon:2", "dual_blades")):
        c.execute("INSERT INTO weapons (id, name_fr, name_en, weapon_type, attack) VALUES (?, 'A', 'A', ?, 100)",
                  (wid, wtype))
    yield c
    c.close()


def test_load_absent(tmp_path):
    assert load_rules(tmp_path / "absent.yaml") is None


def test_mini_valide(conn):
    report = Report()
    validate_rules(load_rules(MINI), conn, report)
    assert report.errors == []


def test_types_corps_a_corps():
    assert len(MELEE_TYPES) == 11 and "charge_blade" in MELEE_TYPES and "bow" not in MELEE_TYPES


def test_constante_manquante_ou_sans_source(conn):
    rules = load_rules(MINI)
    del rules.constants["crit_multiplier"]
    rules.constants["element_divisor"]["ref"] = ""
    report = Report()
    validate_rules(rules, conn, report)
    assert any("crit_multiplier" in e for e in report.errors)
    assert any("element_divisor" in e and "source" in e for e in report.errors)


def test_tranchant_7_valeurs(conn):
    rules = load_rules(MINI)
    rules.constants["sharpness_raw"]["value"] = [1, 2]
    report = Report()
    validate_rules(rules, conn, report)
    assert any("sharpness_raw" in e for e in report.errors)


def test_combo_de_reference_manquant(conn):
    rules = load_rules(MINI)
    rules.combos = [c for c in rules.combos if c["weapon_type"] != "dual_blades"]
    report = Report()
    validate_rules(rules, conn, report)
    assert any("dual_blades" in e for e in report.errors)


def test_coups_invalides_et_doublon(conn):
    rules = load_rules(MINI)
    rules.combos.append({"id": "charge_blade_axe", "weapon_type": "charge_blade", "hits": [], "ref": "x"})
    rules.combos.append({"id": "x", "weapon_type": "charge_blade", "hits": [{"mv": "a", "type": "cut"}], "ref": "x"})
    report = Report()
    validate_rules(rules, conn, report)
    assert any("double" in e for e in report.errors)
    assert any("« x »" in e and "coups" in e for e in report.errors)


def test_modificateur_invalide(conn):
    rules = load_rules(MINI)
    rules.modifiers.append({"id": "bad", "kind": "skill", "skill_id": "mh4u:skill:999", "name_fr": "X",
                            "group": "g", "rank": 1, "effects": {"inconnu": 1}, "ref": "x"})
    rules.modifiers.append({"id": "nogroup", "kind": "item", "name_fr": "Y", "effects": {}, "ref": "x"})
    report = Report()
    validate_rules(rules, conn, report)
    assert any("talent inconnu" in e for e in report.errors)
    assert any("inconnu" in e and "effet" in e for e in report.errors)
    assert any("nogroup" in e and "group" in e for e in report.errors)


def test_option_invalide(conn):
    rules = load_rules(MINI)
    rules.options.append({"id": "o", "name_fr": "O", "weapon_types": ["bow"], "effects": {"combo": "absent"},
                          "ref": "x"})
    report = Report()
    validate_rules(rules, conn, report)
    assert any("« o »" in e and "bow" in e for e in report.errors)
    assert any("« o »" in e and "absent" in e for e in report.errors)


def test_ecriture(conn):
    write_rules(conn, load_rules(MINI), "mh4u")
    value, estimate, ref = conn.execute(
        "SELECT value, estimate, ref FROM rules_constants WHERE key = 'weakness_exploit'").fetchone()
    assert json.loads(value) == {"threshold": 45, "affinity": 50} and estimate == 0 and ref == "test"
    row = conn.execute("SELECT weapon_type, \"values\", damage_type, element_mult, is_reference, estimate "
                       "FROM motion_values WHERE id = 'mh4u:combo:dual_blades_combo'").fetchone()
    assert row[0] == "dual_blades" and json.loads(row[1]) == [{"mv": 10, "type": "cut"}, {"mv": 10, "type": "cut"}]
    assert row[2:] == ("cut", 0.7, 1, 1)
    mod = conn.execute("SELECT source_kind, source_id, stack_group, stack_rank, effects FROM modifiers "
                       "WHERE id = 'mh4u:modifier:attack_up_s'").fetchone()
    assert mod[:4] == ("skill", "mh4u:skill:1", "attack_skill", 1) and json.loads(mod[4]) == {"attack_add": 10}
    opt = conn.execute("SELECT weapon_types, condition, effects, estimate FROM weapon_options "
                       "WHERE id = 'mh4u:option:cb_element_phial'").fetchone()
    assert json.loads(opt[0]) == ["charge_blade"] and json.loads(opt[1]) == {"phial": "Element"}
    assert json.loads(opt[2])["combo"] == "charge_blade_axe" and opt[3] == 1


def test_type_mixte(conn):
    rules = Rules(combos=[{"id": "m", "weapon_type": "hammer", "name_fr": "M", "name_en": "M",
                           "hits": [{"mv": 10, "type": "cut"}, {"mv": 10, "type": "impact"}], "ref": "x"}])
    write_rules(conn, rules, "mh4u")
    assert conn.execute("SELECT damage_type FROM motion_values").fetchone()[0] == "mixed"
```

Ajouter à `pipeline/tests/test_fixture_db.py` :

```python
def test_fixture_regles_et_armes(tmp_path):
    out = tmp_path / "t.db"
    build_fixture_db(out)
    conn = sqlite3.connect(out)
    assert conn.execute("SELECT COUNT(*) FROM motion_values WHERE is_reference = 1").fetchone()[0] == 2
    assert conn.execute("SELECT COUNT(*) FROM modifiers").fetchone()[0] == 5
    assert conn.execute("SELECT weapon_type FROM weapons WHERE id = 'mh4u:weapon:9000'").fetchone()[0] == "dual_blades"
    assert conn.execute("SELECT extra FROM weapons WHERE id = 'mh4u:weapon:9001'").fetchone()[0] == '{"phial": "Element"}'
    conn.close()
```

Run: `.venv/Scripts/python -m pytest pipeline/tests/test_rules.py pipeline/tests/test_fixture_db.py -q` → FAIL (module `pipeline.rules` absent).

- [ ] **Step 4 : module des règles**

```python
# pipeline/rules.py
"""Règles de calcul des dégâts (pipeline/rules/<jeu>.yaml) : chargement, validation, écriture en base."""
import json
import sqlite3
from dataclasses import dataclass, field
from pathlib import Path

import yaml

from pipeline.report import Report

MELEE_TYPES = ("great_sword", "long_sword", "sword_and_shield", "dual_blades", "hammer", "hunting_horn",
               "lance", "gunlance", "switch_axe", "charge_blade", "insect_glaive")
CONSTANT_KEYS = ("display_multiplier", "sharpness_raw", "sharpness_element", "crit_multiplier",
                 "negative_crit_multiplier", "element_divisor", "weakness_exploit")
EFFECT_KEYS = {"attack_add", "attack_mult", "affinity_add", "element_add", "element_mult", "element_types",
               "sharpness_plus", "awaken", "weakness_exploit", "combo", "fixed_damage_table", "fixed_share"}
CONDITION_KEYS = {"phial", "shelling_type"}
MODIFIER_KINDS = ("skill", "item", "food", "felyne", "other")
HIT_TYPES = ("cut", "impact")


@dataclass
class Rules:
    constants: dict = field(default_factory=dict)
    combos: list = field(default_factory=list)
    modifiers: list = field(default_factory=list)
    options: list = field(default_factory=list)


def load_rules(path: Path) -> Rules | None:
    path = Path(path)
    if not path.exists():
        return None
    raw = yaml.safe_load(path.read_text(encoding="utf-8")) or {}
    return Rules(constants=dict(raw.get("constants") or {}), combos=list(raw.get("combos") or []),
                 modifiers=list(raw.get("modifiers") or []), options=list(raw.get("options") or []))


def _has_ref(entry: dict) -> bool:
    return isinstance(entry.get("ref"), str) and entry["ref"].strip() != ""


def _check_effects(where: str, effects, combo_ids: set, report: Report) -> None:
    if not isinstance(effects, dict):
        report.error(f"Règles : {where} : effects doit être un dictionnaire")
        return
    for key in effects:
        if key not in EFFECT_KEYS:
            report.error(f"Règles : {where} : effet inconnu « {key} »")
    if "combo" in effects and effects["combo"] not in combo_ids:
        report.error(f"Règles : {where} : combo inconnu « {effects['combo']} »")


def validate_rules(rules: Rules, conn: sqlite3.Connection, report: Report) -> None:
    for key in CONSTANT_KEYS:
        entry = rules.constants.get(key)
        if not isinstance(entry, dict) or "value" not in entry:
            report.error(f"Règles : constante manquante « {key} »")
        elif not _has_ref(entry):
            report.error(f"Règles : constante « {key} » sans source (ref)")
    for key in ("sharpness_raw", "sharpness_element"):
        value = (rules.constants.get(key) or {}).get("value")
        if value is not None and (not isinstance(value, list) or len(value) != 7):
            report.error(f"Règles : « {key} » doit avoir 7 valeurs (rouge → violet)")

    combo_ids: set = set()
    references: dict = {}
    for combo in rules.combos:
        cid = combo.get("id")
        if not cid or cid in combo_ids:
            report.error(f"Règles : combo sans identifiant ou en double « {cid} »")
            continue
        combo_ids.add(cid)
        if not _has_ref(combo):
            report.error(f"Règles : combo « {cid} » sans source (ref)")
        hits = combo.get("hits") or []
        if not hits or any(not isinstance(h, dict) or not isinstance(h.get("mv"), (int, float))
                           or h.get("type") not in HIT_TYPES for h in hits):
            report.error(f"Règles : combo « {cid} » : coups invalides (mv numérique, type cut ou impact)")
        if combo.get("reference"):
            wtype = combo.get("weapon_type")
            if wtype in references:
                report.error(f"Règles : deux combos de référence pour « {wtype} »")
            references[wtype] = cid

    present = {r[0] for r in conn.execute("SELECT DISTINCT weapon_type FROM weapons")}
    multipliers = (rules.constants.get("display_multiplier") or {}).get("value") or {}
    for wtype in MELEE_TYPES:
        if wtype not in present:
            continue
        if wtype not in references:
            report.error(f"Règles : pas de combo de référence pour « {wtype} »")
        if wtype not in multipliers:
            report.error(f"Règles : pas de multiplicateur d'affichage pour « {wtype} »")

    skills = {r[0] for r in conn.execute("SELECT id FROM skills")}
    modifier_ids: set = set()
    for mod in rules.modifiers:
        mid = mod.get("id")
        if not mid or mid in modifier_ids:
            report.error(f"Règles : modificateur sans identifiant ou en double « {mid} »")
            continue
        modifier_ids.add(mid)
        where = f"modificateur « {mid} »"
        if mod.get("kind") not in MODIFIER_KINDS:
            report.error(f"Règles : {where} : type inconnu « {mod.get('kind')} »")
        if not mod.get("group") or not isinstance(mod.get("rank"), int):
            report.error(f"Règles : {where} : group et rank (entier) obligatoires")
        if mod.get("kind") == "skill" and mod.get("skill_id") not in skills:
            report.error(f"Règles : {where} : talent inconnu « {mod.get('skill_id')} »")
        _check_effects(where, mod.get("effects"), combo_ids, report)
        if not _has_ref(mod):
            report.error(f"Règles : {where} sans source (ref)")

    option_ids: set = set()
    for opt in rules.options:
        oid = opt.get("id")
        if not oid or oid in option_ids:
            report.error(f"Règles : option sans identifiant ou en double « {oid} »")
            continue
        option_ids.add(oid)
        where = f"option « {oid} »"
        types = opt.get("weapon_types")
        if not isinstance(types, list) or not types or any(t not in MELEE_TYPES for t in types):
            report.error(f"Règles : {where} : weapon_types invalide {types}")
        condition = opt.get("condition") or {}
        if not isinstance(condition, dict) or any(k not in CONDITION_KEYS for k in condition):
            report.error(f"Règles : {where} : condition invalide {condition}")
        _check_effects(where, opt.get("effects"), combo_ids, report)
        if not _has_ref(opt):
            report.error(f"Règles : {where} sans source (ref)")


def _flag(entry: dict) -> int:
    return 1 if entry.get("estimate") else 0


def write_rules(conn: sqlite3.Connection, rules: Rules, game: str) -> None:
    for key, entry in rules.constants.items():
        conn.execute("INSERT INTO rules_constants (key, value, estimate, ref) VALUES (?, ?, ?, ?)",
                     (key, json.dumps(entry.get("value"), ensure_ascii=False), _flag(entry), entry.get("ref", "")))
    for combo in rules.combos:
        hits = combo.get("hits") or []
        types = {h.get("type") for h in hits}
        conn.execute(
            'INSERT INTO motion_values (id, weapon_type, attack_fr, attack_en, "values", damage_type, element_mult, '
            "is_reference, estimate, ref) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
            (f"{game}:combo:{combo['id']}", combo.get("weapon_type"), combo.get("name_fr", ""), combo.get("name_en", ""),
             json.dumps(hits, ensure_ascii=False), types.pop() if len(types) == 1 else "mixed",
             combo.get("element_mult"), 1 if combo.get("reference") else 0, _flag(combo), combo.get("ref", "")))
    for mod in rules.modifiers:
        conn.execute(
            "INSERT INTO modifiers (id, source_kind, source_id, name_fr, effects, stack_group, stack_rank, estimate, ref) "
            "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
            (f"{game}:modifier:{mod['id']}", mod.get("kind"), mod.get("skill_id"), mod.get("name_fr", ""),
             json.dumps(mod.get("effects") or {}, ensure_ascii=False), mod.get("group", ""), mod.get("rank", 0),
             _flag(mod), mod.get("ref", "")))
    for opt in rules.options:
        conn.execute(
            "INSERT INTO weapon_options (id, name_fr, weapon_types, condition, effects, estimate, ref) "
            "VALUES (?, ?, ?, ?, ?, ?, ?)",
            (f"{game}:option:{opt['id']}", opt.get("name_fr", ""), json.dumps(opt.get("weapon_types") or []),
             json.dumps(opt.get("condition") or {}, ensure_ascii=False),
             json.dumps(opt.get("effects") or {}, ensure_ascii=False), _flag(opt), opt.get("ref", "")))
    conn.commit()
```

- [ ] **Step 5 : intégration au build et à la base de test**

Dans `pipeline/build.py`, `build_game`, juste après `apply_corrections(conn, corrections, report)` :

```python
            rules = load_rules(Path(pipeline_dir) / "rules" / f"{importer.game}.yaml")
            if rules is not None:
                validate_rules(rules, conn, report)
                write_rules(conn, rules, importer.game)
```

(import : `from pipeline.rules import load_rules, validate_rules, write_rules`). Sans fichier de règles, rien n'est écrit (comportement actuel conservé pour les tests de build existants).

Dans `pipeline/fixture_db.py`, ajouter à `APP_STATEMENTS` :

```python
    "INSERT INTO weapons (id, name_fr, name_en, weapon_type, attack, affinity, elements, sharpness, extra) VALUES "
    "('mh4u:weapon:9000', 'Lames jumelles test', 'Twin test', 'dual_blades', 280, -10, "
    "'[{\"type\": \"fire\", \"value\": 200, \"awaken\": false}, {\"type\": \"ice\", \"value\": 200, \"awaken\": false}]', "
    "'{\"base\": [5, 5, 5, 5, 5, 0, 0], \"plus1\": [5, 5, 5, 5, 5, 5, 0]}', '{}'), "
    "('mh4u:weapon:9001', 'Volto test', 'Blade test', 'charge_blade', 720, 10, "
    "'[{\"type\": \"ice\", \"value\": 300, \"awaken\": true}]', "
    "'{\"base\": [5, 5, 5, 5, 5, 0, 0], \"plus1\": [5, 5, 5, 5, 5, 5, 0]}', '{\"phial\": \"Element\"}')",
```

puis, dans `build_fixture_db`, après `add_app_cases(conn)` :

```python
    rules = load_rules(PIPELINE_DIR / "tests" / "fixtures" / "rules_mini.yaml")
    validate_rules(rules, conn, report)
    write_rules(conn, rules, "mh4u")
```

(import : `from pipeline.rules import load_rules, validate_rules, write_rules`). Si l'insertion des armes échoue (colonne obligatoire), lire `CREATE TABLE weapons` et ajouter la colonne manquante avec une valeur neutre, sans changer les valeurs attendues.

- [ ] **Step 6 : documentation**

Dans `pipeline/schema/LIRE_LES_DONNEES.md`, ajouter une section « Règles de dégâts » qui reprend le paragraphe « Écriture en base » de ce plan (tables, identifiants, colonnes `estimate`/`ref`, clés d'effets et de conditions) et remplacer la mention du schéma 3 par 4.

- [ ] **Step 7 : vérifier**

Run: `.venv/Scripts/python -m pytest pipeline -q -m "not real"` → PASS. Puis `.venv/Scripts/python -m pipeline build-fixture app/tests/fixtures/test.game.db`, et dans `app/` : `npm test`, `npm run typecheck` → PASS. Les tests sur la vraie base (pytest `-m real`, `app/tests/unit/realDb.test.ts`) et les e2e passeront après la Task 2 (vraie base reconstruite en v4) ; ne pas les lancer ici.

- [ ] **Step 8 : commit**

```bash
git add pipeline app/src/data/gameDb.ts app/scripts/prepare-game-db.mjs app/tests
git commit -m "feat(pipeline): règles de dégâts sourcées (schéma v4)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2 : Recherche et règles MH4U

**Files:**
- Create: `pipeline/rules/mh4u.yaml`
- Modify: `pipeline/tests/test_real_mh4u.py`

**Interfaces:**
- Consumes: format du fichier de règles (section « Modèle des règles » ; Task 1).
- Produces: `data/mh4u.game.db` reconstruite en v4 avec les règles MH4U ; identifiants de modificateurs et d'options stables (`mh4u:modifier:<id>`, `mh4u:option:<id>`) utilisés par l'appli.

- [ ] **Step 1 : rechercher et remplir**

Rechercher chaque valeur pour **MH4U** (Monster Hunter 4 Ultimate ; à défaut MH4G si la source dit que la valeur est identique) sur des sources publiques : Kiranico (mh4u), monsterhunterwiki.org, monsterhunter.fandom.com, tableurs et guides communautaires (GameFAQs). Au moins 1 s entre deux requêtes vers un même site ; aucune donnée personnelle envoyée. Écrire dans `ref` la source (titre + URL). Une valeur trouvée dans une source lisible : `estimate` absent. Une valeur seulement trouvée dans un résumé non vérifiable, ou déduite : `estimate: true` et la raison dans `ref`.

Contenu obligatoire de `pipeline/rules/mh4u.yaml` :

1. **constants** : les 7 entrées du modèle. Valeurs de départ connues (à confirmer, garder si la recherche les confirme) : `display_multiplier` = `{great_sword: 4.8, long_sword: 3.3, sword_and_shield: 1.4, dual_blades: 1.4, hammer: 5.2, hunting_horn: 5.2, lance: 2.3, gunlance: 2.3, switch_axe: 5.4, charge_blade: 3.6, insect_glaive: 3.1}` ; `sharpness_raw` = `[0.5, 0.75, 1.0, 1.05, 1.2, 1.32, 1.45]` ; `sharpness_element` = `[0.25, 0.5, 0.75, 1.0, 1.0625, 1.125, 1.2]` ; `crit_multiplier` 1.25 ; `negative_crit_multiplier` 0.75 ; `element_divisor` 10 ; `weakness_exploit` `{threshold: 45, affinity: 50}`.
2. **combos** : un combo `reference: true` pour **chacun des 11 types** (un combo de base usuel du type, ex. volto-hache : combo du mode épée ; morpho-hache : combo du mode épée ; lancecanon : combo de coups d'estoc), avec la valeur de chaque coup et son type (`cut`, ou `impact` pour marteau et corne de chasse) ; plus les combos alternatifs utilisés par les options (ex. `charge_blade_axe` : décharges en mode hache ; `switch_axe_axe` si une fiole ne s'applique qu'en mode épée, le combo de référence de la morpho-hache est en mode épée).
3. **modifiers** (identifiants de talents de la vraie base, vérifiés par `SELECT id, name_en FROM skills`) :
   - Attaque +1/+2/+3/+4 (`mh4u:skill:50`, `49`, `48`, `47`) : groupe `attack_skill`, rangs 1–4, `attack_add` 10/15/20/25 ;
   - Œil critique +1/+2/+3 (`80`, `79`, `78`) et Vision critique (`76`) : groupe `expert`, rangs 1–4, `affinity_add` 10/20/30 et la valeur de Vision critique trouvée ;
   - Point faible (`45`) : `weakness_exploit: true` ;
   - Réveil (`18`) : `awaken: true` ;
   - Tranchant +1 (`21`) : `sharpness_plus: 1` ;
   - Élémentaire + (`172`) et Attaque Feu/Eau/Foudre/Glace/Dragon +1/+2/+3 (`154/153/152`, `158/157/156`, `162/161/160`, `166/165/164`, `170/169/168`) : `element_mult`/`element_add` avec `element_types`, groupes selon la règle de cumul trouvée (un groupe par élément si Élémentaire + ne se cumule pas avec l'attaque élémentaire, sinon groupes séparés) ;
   - Force latente +1/+2 (`38`, `37`), Challenger +1/+2 (`40`, `39`), Perfection (`120`), Adrénaline +2 (`105`), Ténacité (`198`, deux modificateurs : « 1 évanouissement », « 2 évanouissements », même groupe) : effets trouvés, nom indiquant la condition (ex. « Challenger +2 (monstre enragé) ») ;
   - objets : Démoniaque, Méga démoniaque (groupe `demondrug`), Charme de puissance, Griffe de puissance (groupes séparés s'ils se cumulent), Graine de puissance, Poudre démoniaque (groupe selon la règle trouvée) ;
   - repas : bonus d'attaque des repas de la cantine (petit/moyen/grand, groupe `food`) ;
   - talents Félyne qui augmentent les dégâts s'ils existent dans MH4U (ex. Félyne héroïque).
   Un modificateur dont aucune source ne donne l'effet chiffré n'est **pas** ajouté ; le lister dans le rapport.
4. **options** :
   - morpho-hache : fiole de puissance (`condition: {phial: Power}`) et fiole élémentaire (`{phial: Element}`) en mode épée ;
   - volto-hache : mode hache avec décharges, fiole Impact (`{phial: Impact}`) et fiole Élément (`{phial: Element}`), plus le bouclier chargé si la source donne un effet chiffré ;
   - insecto-glaive : extrait rouge, extraits rouge + blanc (+ orange) ;
   - épée longue : jauge pleine, jauge blanche/jaune/rouge selon MH4U ;
   - lancecanon : obus (`fixed_damage_table` pour chaque type et niveau d'obus présent en base, `SELECT DISTINCT json_extract(extra, '$.shelling_type') FROM weapons`, et `fixed_share` = part des coups du combo de référence qui tirent un obus si le combo en contient, sinon une option « Combo avec obus » avec son propre combo).

- [ ] **Step 2 : tests sur la vraie base**

Ajouter à `pipeline/tests/test_real_mh4u.py` :

```python
MELEE = ("great_sword", "long_sword", "sword_and_shield", "dual_blades", "hammer", "hunting_horn",
         "lance", "gunlance", "switch_axe", "charge_blade", "insect_glaive")


def test_regles_combos_de_reference(db):
    refs = {r[0] for r in db.execute("SELECT weapon_type FROM motion_values WHERE is_reference = 1")}
    assert set(MELEE) <= refs


def test_regles_tranchant_toutes_armes_de_corps_a_corps(db):
    rows = db.execute("SELECT id, sharpness FROM weapons WHERE weapon_type IN (%s) AND sharpness IS NOT NULL"
                      % ",".join("?" * len(MELEE)), MELEE).fetchall()
    assert rows
    for wid, sharp in rows:
        bar = json.loads(sharp)
        assert len(bar["base"]) == 7 and len(bar["plus1"]) == 7, wid


def test_regles_sources(db):
    for table in ("rules_constants", "motion_values", "modifiers", "weapon_options"):
        (empty,) = one(db, f"SELECT COUNT(*) FROM {table} WHERE TRIM(ref) = ''")
        assert empty == 0, table


def test_regles_modificateurs_cles(db):
    ids = {r[0] for r in db.execute("SELECT id FROM modifiers")}
    for mid in ("mh4u:modifier:attack_up_s", "mh4u:modifier:critical_eye_1", "mh4u:modifier:weakness_exploit",
                "mh4u:modifier:awaken", "mh4u:modifier:sharpness_plus_1", "mh4u:modifier:demondrug",
                "mh4u:modifier:mega_demondrug"):
        assert mid in ids, mid
```

(ajouter `import json` en tête si absent). Les identifiants YAML correspondants sont donc `attack_up_s`, `critical_eye_1`, `weakness_exploit`, `awaken`, `sharpness_plus_1`, `demondrug`, `mega_demondrug` ; les autres suivent la même convention (`attack_up_m`, `critical_eye_2`, `ice_atk_1`…).

- [ ] **Step 3 : reconstruire et vérifier**

Run: `.venv/Scripts/python -m pipeline build mh4u --offline` → 0 erreur. Puis `.venv/Scripts/python -m pytest pipeline -q` (vraie base comprise), et dans `app/` : `npm test`, `npm run typecheck`, `npm run test:e2e` → PASS (la vraie base est maintenant en v4).

- [ ] **Step 4 : commit**

```bash
git add pipeline/rules/mh4u.yaml pipeline/tests/test_real_mh4u.py
git commit -m "feat(pipeline): règles de dégâts MH4U (combos de référence, modificateurs, mécaniques)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Le rapport liste, pour chaque valeur : source, et si elle est `estimate` ; ainsi que les modificateurs écartés faute de source.

---

### Task 3 : Moteur de dégâts (domaine pur)

**Files:**
- Create: `app/src/domain/damageTypes.ts`, `app/src/domain/modifierStack.ts`, `app/src/domain/damage.ts`
- Test: `app/tests/unit/modifierStack.test.ts`, `app/tests/unit/damage.test.ts`

**Interfaces:**
- Produces (`damageTypes.ts`) :

```ts
export type HitType = "cut" | "impact";
export const DAMAGE_ELEMENTS = ["fire", "water", "thunder", "ice", "dragon"] as const;
export type DamageElement = (typeof DAMAGE_ELEMENTS)[number];
export interface DamageConstants { displayMultiplier: Record<string, number>; sharpnessRaw: number[]; sharpnessElement: number[]; critMultiplier: number; negativeCritMultiplier: number; elementDivisor: number; weaknessExploit: { threshold: number; affinity?: number; hitzone_add?: number } }
export interface ComboHit { mv: number; type: HitType }
export interface Combo { id: string; weaponType: string; nameFr: string; hits: ComboHit[]; elementMult: number; isReference: boolean; estimate: boolean }
export interface Effects { attack_add?: number; attack_mult?: number; affinity_add?: number; element_add?: number; element_mult?: number; element_types?: string[]; sharpness_plus?: number; awaken?: boolean; weakness_exploit?: boolean; combo?: string; fixed_damage_table?: Record<string, number>; fixed_share?: number }
export type ModifierKind = "skill" | "item" | "food" | "felyne" | "other";
export interface ModifierDef { id: string; kind: ModifierKind; skillId: string | null; nameFr: string; group: string; rank: number; effects: Effects; estimate: boolean }
export interface WeaponOption { id: string; nameFr: string; weaponTypes: string[]; condition: { phial?: string; shelling_type?: string }; effects: Effects; estimate: boolean }
export interface DamageRules { constants: DamageConstants; constantsEstimate: boolean; combos: Combo[]; modifiers: ModifierDef[]; options: WeaponOption[] }
export interface WeaponElement { type: string; value: number; awaken: boolean }
export interface WeaponStats { id: string; nameFr: string; type: string; displayAttack: number; affinity: number; elements: WeaponElement[]; sharpness: { base: number[]; plus1: number[] } | null; phial: string | null; shellingType: string | null }
export type PartKey = "cut" | "impact" | DamageElement;
export interface PartHitzones { part: string; values: Record<PartKey, number | null> }
export interface DamageInput { sharpness: number | null; optionId: string | null; modifierIds: string[] }
export interface PartDamage { part: string; raw: number; element: number; fixed: number; total: number; affinity: number }
export interface DamageTotals { raw: number; element: number; fixed: number; total: number }
export interface RejectedModifier { modifier: ModifierDef; reason: string }
export type DamageResult =
  | { ok: true; combo: Combo; option: WeaponOption | null; attack: number; affinity: number; elements: { type: string; value: number }[]; sharpness: number | null; maxSharpness: number | null; parts: PartDamage[]; average: DamageTotals; applied: ModifierDef[]; rejected: RejectedModifier[]; warnings: string[]; estimate: boolean }
  | { ok: false; error: string };
```

- Produces (`modifierStack.ts`) : `stackModifiers(selected: ModifierDef[]): { applied: ModifierDef[]; rejected: RejectedModifier[] }` ; `optionApplies(option: WeaponOption, weapon: WeaponStats): boolean`.
- Produces (`damage.ts`) : `computeDamage(weapon: WeaponStats, input: DamageInput, parts: PartHitzones[], rules: DamageRules): DamageResult` ; `availableSharpness(weapon: WeaponStats, plus: boolean): number[]` (indices de couleur disponibles).

- [ ] **Step 1 : tests**

```ts
// app/tests/unit/modifierStack.test.ts
import { describe, expect, it } from "vitest";
import type { ModifierDef, WeaponOption, WeaponStats } from "../../src/domain/damageTypes";
import { optionApplies, stackModifiers } from "../../src/domain/modifierStack";

const mod = (id: string, group: string, rank: number, nameFr = id): ModifierDef =>
  ({ id, kind: "item", skillId: null, nameFr, group, rank, effects: {}, estimate: false });

describe("règles de cumul", () => {
  it("garde le plus fort d'un groupe et explique le rejet", () => {
    const r = stackModifiers([mod("a", "demon", 1, "Démoniaque"), mod("b", "demon", 2, "Méga démoniaque"), mod("c", "charm", 1)]);
    expect(r.applied.map((m) => m.id)).toEqual(["b", "c"]);
    expect(r.rejected).toEqual([{ modifier: mod("a", "demon", 1, "Démoniaque"), reason: "Méga démoniaque plus fort (même groupe)" }]);
  });
  it("à rang égal, garde le premier", () => {
    expect(stackModifiers([mod("x", "g", 1), mod("y", "g", 1)]).applied.map((m) => m.id)).toEqual(["x"]);
  });
});

describe("options d'arme", () => {
  const weapon: WeaponStats = { id: "w", nameFr: "W", type: "charge_blade", displayAttack: 720, affinity: 0, elements: [], sharpness: null, phial: "Element", shellingType: "Normal 4" };
  const opt = (weaponTypes: string[], condition: WeaponOption["condition"]): WeaponOption =>
    ({ id: "o", nameFr: "O", weaponTypes, condition, effects: {}, estimate: false });
  it("type d'arme et conditions", () => {
    expect(optionApplies(opt(["charge_blade"], {}), weapon)).toBe(true);
    expect(optionApplies(opt(["switch_axe"], {}), weapon)).toBe(false);
    expect(optionApplies(opt(["charge_blade"], { phial: "Element" }), weapon)).toBe(true);
    expect(optionApplies(opt(["charge_blade"], { phial: "Impact" }), weapon)).toBe(false);
    expect(optionApplies(opt(["charge_blade"], { shelling_type: "Normal" }), weapon)).toBe(true);
    expect(optionApplies(opt(["charge_blade"], { shelling_type: "Long" }), weapon)).toBe(false);
  });
});
```

```ts
// app/tests/unit/damage.test.ts
import { describe, expect, it } from "vitest";
import { availableSharpness, computeDamage } from "../../src/domain/damage";
import type { DamageInput, DamageRules, ModifierDef, PartHitzones, WeaponOption, WeaponStats } from "../../src/domain/damageTypes";

const m = (id: string, effects: ModifierDef["effects"], group = id, rank = 1, nameFr = id): ModifierDef =>
  ({ id, kind: "other", skillId: null, nameFr, group, rank, effects, estimate: false });
const phialOpt: WeaponOption = { id: "phial", nameFr: "Hache, fiole Élément", weaponTypes: ["charge_blade"], condition: { phial: "Element" }, effects: { combo: "cb_axe", element_mult: 1.3 }, estimate: false };
const shellOpt: WeaponOption = { id: "shell", nameFr: "Obus", weaponTypes: ["charge_blade"], condition: {}, effects: { fixed_damage_table: { "Normal 4": 30 }, fixed_share: 0.5 }, estimate: false };

const RULES: DamageRules = {
  constants: {
    displayMultiplier: { charge_blade: 3.6, dual_blades: 1.4 },
    sharpnessRaw: [0.5, 0.75, 1.0, 1.05, 1.2, 1.32, 1.45],
    sharpnessElement: [0.25, 0.5, 0.75, 1.0, 1.0625, 1.125, 1.2],
    critMultiplier: 1.25, negativeCritMultiplier: 0.75, elementDivisor: 10, weaknessExploit: { threshold: 45, affinity: 50 },
  },
  constantsEstimate: false,
  combos: [
    { id: "cb_sword", weaponType: "charge_blade", nameFr: "Épée", hits: [{ mv: 20, type: "cut" }, { mv: 30, type: "cut" }], elementMult: 1, isReference: true, estimate: false },
    { id: "cb_axe", weaponType: "charge_blade", nameFr: "Hache", hits: [{ mv: 40, type: "cut" }], elementMult: 1, isReference: false, estimate: false },
    { id: "db", weaponType: "dual_blades", nameFr: "Combo", hits: [{ mv: 10, type: "cut" }], elementMult: 0.7, isReference: true, estimate: true },
  ],
  modifiers: [
    m("aff40", { affinity_add: 40 }), m("affm20", { affinity_add: -20 }), m("we", { weakness_exploit: true }),
    m("sharp", { sharpness_plus: 1 }), m("atk", { attack_add: 10 }), m("mult", { attack_mult: 1.2 }),
    m("demon", { attack_add: 3 }, "demondrug", 1, "Démoniaque"), m("mega", { attack_add: 5 }, "demondrug", 2, "Méga démoniaque"),
    m("awaken", { awaken: true }), m("fireUp", { element_mult: 1.1, element_add: 4, element_types: ["fire"] }),
    { ...m("est", { attack_add: 1 }), estimate: true },
  ],
  options: [phialOpt, shellOpt],
};

const cb = (over: Partial<WeaponStats> = {}): WeaponStats => ({
  id: "w", nameFr: "Volto", type: "charge_blade", displayAttack: 720, affinity: 0,
  elements: [{ type: "ice", value: 300, awaken: false }],
  sharpness: { base: [5, 5, 5, 5, 5, 0, 0], plus1: [5, 5, 5, 5, 5, 5, 0] }, phial: "Element", shellingType: "Normal 4", ...over,
});
const hz = (part: string, cut: number | null, ice: number | null, fire: number | null = 0): PartHitzones =>
  ({ part, values: { cut, impact: cut, fire, water: 0, thunder: 0, ice, dragon: 0 } });
const HEAD = hz("Tête", 65, 10, 10);
const TAIL = hz("Queue", 40, 20, 20);
const input = (over: Partial<DamageInput> = {}): DamageInput => ({ sharpness: null, optionId: null, modifierIds: [], ...over });

function ok(r: ReturnType<typeof computeDamage>) {
  if (!r.ok) throw new Error(r.error);
  return r;
}

describe("moteur de dégâts", () => {
  it("cas de base : attaque réelle, meilleure couleur, brut et élément", () => {
    const r = ok(computeDamage(cb(), input(), [HEAD], RULES));
    expect(r.attack).toBeCloseTo(200);
    expect(r.sharpness).toBe(4);
    expect(r.parts[0].raw).toBeCloseTo(39);
    expect(r.parts[0].element).toBeCloseTo(3.1875);
    expect(r.parts[0].total).toBeCloseTo(42.1875);
    expect(r.combo.id).toBe("cb_sword");
  });
  it("couleur plus basse choisie ; couleur indisponible refusée", () => {
    const r = ok(computeDamage(cb(), input({ sharpness: 3 }), [HEAD], RULES));
    expect(r.parts[0].raw).toBeCloseTo(34.125);
    expect(r.parts[0].element).toBeCloseTo(3);
    expect(computeDamage(cb(), input({ sharpness: 5 }), [HEAD], RULES)).toEqual({ ok: false, error: "Couleur de tranchant indisponible pour cette arme." });
  });
  it("Tranchant +1 : barre plus1, couleur blanche", () => {
    const r = ok(computeDamage(cb(), input({ modifierIds: ["sharp"] }), [HEAD], RULES));
    expect(r.sharpness).toBe(5);
    expect(r.parts[0].raw).toBeCloseTo(42.9);
    expect(r.parts[0].element).toBeCloseTo(3.375);
    expect(availableSharpness(cb(), true)).toEqual([0, 1, 2, 3, 4, 5]);
  });
  it("affinité positive et négative", () => {
    expect(ok(computeDamage(cb(), input({ modifierIds: ["aff40"] }), [HEAD], RULES)).parts[0].raw).toBeCloseTo(42.9);
    const neg = ok(computeDamage(cb(), input({ modifierIds: ["affm20"] }), [HEAD], RULES));
    expect(neg.parts[0].raw).toBeCloseTo(37.05);
    expect(neg.parts[0].affinity).toBe(-20);
  });
  it("Point faible : seulement si la hitzone atteint le seuil", () => {
    const r = ok(computeDamage(cb(), input({ modifierIds: ["we"] }), [HEAD, TAIL], RULES));
    expect(r.parts[0].raw).toBeCloseTo(43.875);
    expect(r.parts[0].affinity).toBe(50);
    expect(r.parts[1].raw).toBeCloseTo(200 * 0.25 * 1.2 * 0.4);
    expect(r.parts[1].affinity).toBe(0);
  });
  it("Point faible façon MH4U : +5 de hitzone au-dessus du seuil", () => {
    const mh4u = { ...RULES, constants: { ...RULES.constants, weaknessExploit: { threshold: 45, hitzone_add: 5 } } };
    const r = ok(computeDamage(cb(), input({ modifierIds: ["we"] }), [HEAD, TAIL], mh4u));
    expect(r.parts[0].raw).toBeCloseTo(200 * 0.25 * 1.2 * 0.70);
    expect(r.parts[0].affinity).toBe(0);
    expect(r.parts[1].raw).toBeCloseTo(200 * 0.25 * 1.2 * 0.4);
  });
  it("multiplicateurs puis additions sur l'attaque", () => {
    const r = ok(computeDamage(cb(), input({ modifierIds: ["atk", "mult"] }), [HEAD], RULES));
    expect(r.attack).toBeCloseTo(250);
    expect(r.parts[0].raw).toBeCloseTo(48.75);
  });
  it("cumul : seul le Méga démoniaque compte", () => {
    const r = ok(computeDamage(cb(), input({ modifierIds: ["demon", "mega"] }), [HEAD], RULES));
    expect(r.attack).toBeCloseTo(205);
    expect(r.rejected[0].reason).toBe("Méga démoniaque plus fort (même groupe)");
  });
  it("élément à éveiller : ignoré sans Réveil, compté avec", () => {
    const w = cb({ elements: [{ type: "ice", value: 300, awaken: true }] });
    const off = ok(computeDamage(w, input(), [HEAD], RULES));
    expect(off.parts[0].element).toBe(0);
    expect(off.warnings).toContain("Élément à éveiller ignoré (talent Réveil absent).");
    expect(ok(computeDamage(w, input({ modifierIds: ["awaken"] }), [HEAD], RULES)).parts[0].element).toBeCloseTo(3.1875);
  });
  it("double élément : moyenne des deux, × élément du combo", () => {
    const db: WeaponStats = { id: "d", nameFr: "Lames", type: "dual_blades", displayAttack: 280, affinity: 0, elements: [{ type: "fire", value: 200, awaken: false }, { type: "ice", value: 200, awaken: false }], sharpness: { base: [5, 5, 5, 5, 5, 0, 0], plus1: [5, 5, 5, 5, 5, 5, 0] }, phial: null, shellingType: null };
    const r = ok(computeDamage(db, input(), [hz("P", 50, 20, 10)], RULES));
    expect(r.parts[0].element).toBeCloseTo(((20 * 1.0625 * 0.1) + (20 * 1.0625 * 0.2)) / 2 * 0.7);
    expect(r.estimate).toBe(true);
  });
  it("élément de statut ignoré", () => {
    const r = ok(computeDamage(cb({ elements: [{ type: "paralysis", value: 300, awaken: false }] }), input(), [HEAD], RULES));
    expect(r.parts[0].element).toBe(0);
    expect(r.elements).toEqual([]);
  });
  it("bonus élémentaire limité à son élément", () => {
    expect(ok(computeDamage(cb(), input({ modifierIds: ["fireUp"] }), [HEAD], RULES)).parts[0].element).toBeCloseTo(3.1875);
    const fire = cb({ elements: [{ type: "fire", value: 300, awaken: false }] });
    expect(ok(computeDamage(fire, input({ modifierIds: ["fireUp"] }), [HEAD], RULES)).elements[0].value).toBeCloseTo(30 * 1.1 + 4);
  });
  it("option : combo de remplacement et multiplicateur d'élément ; condition non remplie ignorée", () => {
    const r = ok(computeDamage(cb(), input({ optionId: "phial" }), [HEAD], RULES));
    expect(r.combo.id).toBe("cb_axe");
    expect(r.parts[0].raw).toBeCloseTo(62.4);
    expect(r.parts[0].element).toBeCloseTo(4.14375);
    const impact = ok(computeDamage(cb({ phial: "Impact" }), input({ optionId: "phial" }), [HEAD], RULES));
    expect(impact.option).toBeNull();
    expect(impact.warnings).toContain("Option « Hache, fiole Élément » non disponible pour cette arme : ignorée.");
  });
  it("dégâts fixes (obus)", () => {
    const r = ok(computeDamage(cb(), input({ optionId: "shell" }), [HEAD], RULES));
    expect(r.parts[0].fixed).toBeCloseTo(15);
    expect(r.parts[0].total).toBeCloseTo(42.1875 + 15);
  });
  it("arme sans tranchant : multiplicateurs neutres et avertissement", () => {
    const r = ok(computeDamage(cb({ sharpness: null }), input(), [HEAD], RULES));
    expect(r.sharpness).toBeNull();
    expect(r.parts[0].raw).toBeCloseTo(200 * 0.25 * 0.65);
    expect(r.warnings).toContain("Tranchant inconnu : calcul sans multiplicateur de tranchant.");
  });
  it("modificateur inconnu signalé ; hitzone NULL = 0 ; moyenne des parties ; estimation propagée", () => {
    const wing: PartHitzones = { part: "Aile", values: { cut: null, impact: null, fire: null, water: null, thunder: null, ice: null, dragon: null } };
    const r = ok(computeDamage(cb(), input({ modifierIds: ["absent", "est"] }), [HEAD, wing], RULES));
    expect(r.warnings).toContain("Modificateur inconnu ignoré : absent.");
    expect(r.parts[1].total).toBe(0);
    expect(r.average.total).toBeCloseTo(r.parts[0].total / 2);
    expect(r.estimate).toBe(true);
  });
  it("type d'arme non pris en charge ; pas de combo", () => {
    expect(computeDamage(cb({ type: "bow" }), input(), [HEAD], RULES)).toEqual({ ok: false, error: "Type d'arme non pris en charge par le comparateur." });
    expect(computeDamage(cb(), input(), [HEAD], { ...RULES, combos: [] })).toEqual({ ok: false, error: "Aucun combo de référence pour ce type d'arme." });
  });
});
```

Run: `npm test -- modifierStack damage` → FAIL (modules absents).

- [ ] **Step 2 : implémentation**

```ts
// app/src/domain/damageTypes.ts
// (coller ici exactement les déclarations du bloc « Produces (damageTypes.ts) » ci-dessus)
```

```ts
// app/src/domain/modifierStack.ts
import type { ModifierDef, RejectedModifier, WeaponOption, WeaponStats } from "./damageTypes";

/** Dans chaque groupe de cumul, seul le modificateur de rang le plus élevé s'applique (à égalité : le premier). */
export function stackModifiers(selected: ModifierDef[]): { applied: ModifierDef[]; rejected: RejectedModifier[] } {
  const winners = new Map<string, ModifierDef>();
  for (const m of selected) {
    const current = winners.get(m.group);
    if (!current || m.rank > current.rank) winners.set(m.group, m);
  }
  const applied: ModifierDef[] = [];
  const rejected: RejectedModifier[] = [];
  for (const m of selected) {
    const winner = winners.get(m.group)!;
    if (winner === m) applied.push(m);
    else rejected.push({ modifier: m, reason: `${winner.nameFr} plus fort (même groupe)` });
  }
  return { applied, rejected };
}

export function optionApplies(option: WeaponOption, weapon: WeaponStats): boolean {
  if (!option.weaponTypes.includes(weapon.type)) return false;
  if (option.condition.phial !== undefined && option.condition.phial !== weapon.phial) return false;
  if (option.condition.shelling_type !== undefined && !(weapon.shellingType ?? "").startsWith(option.condition.shelling_type)) return false;
  return true;
}
```

```ts
// app/src/domain/damage.ts
import {
  DAMAGE_ELEMENTS, type DamageInput, type DamageResult, type DamageRules, type Effects, type ModifierDef,
  type PartDamage, type PartHitzones, type WeaponOption, type WeaponStats,
} from "./damageTypes";
import { optionApplies, stackModifiers } from "./modifierStack";

/** Indices de couleur (0 = rouge … 6 = violet) présents dans la barre de tranchant. */
export function availableSharpness(weapon: WeaponStats, plus: boolean): number[] {
  if (!weapon.sharpness) return [];
  const bar = plus ? weapon.sharpness.plus1 : weapon.sharpness.base;
  return bar.map((v, i) => (v > 0 ? i : -1)).filter((i) => i >= 0);
}

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const product = (xs: number[]) => xs.reduce((a, b) => a * b, 1);
const appliesTo = (e: Effects, element: string) => !e.element_types || e.element_types.includes(element);

export function computeDamage(weapon: WeaponStats, input: DamageInput, parts: PartHitzones[], rules: DamageRules): DamageResult {
  const c = rules.constants;
  const display = c.displayMultiplier[weapon.type];
  if (display === undefined) return { ok: false, error: "Type d'arme non pris en charge par le comparateur." };
  const warnings: string[] = [];

  // Modificateurs cochés (inconnus signalés) puis règles de cumul.
  const byId = new Map(rules.modifiers.map((m) => [m.id, m]));
  const selected: ModifierDef[] = [];
  for (const id of input.modifierIds) {
    const def = byId.get(id);
    if (def) selected.push(def);
    else warnings.push(`Modificateur inconnu ignoré : ${id}.`);
  }
  const { applied, rejected } = stackModifiers(selected);

  // Option de mécanique.
  let option: WeaponOption | null = null;
  if (input.optionId) {
    const def = rules.options.find((o) => o.id === input.optionId);
    if (!def) warnings.push(`Option inconnue ignorée : ${input.optionId}.`);
    else if (!optionApplies(def, weapon)) warnings.push(`Option « ${def.nameFr} » non disponible pour cette arme : ignorée.`);
    else option = def;
  }
  const effects: Effects[] = [...applied.map((m) => m.effects), ...(option ? [option.effects] : [])];

  // Combo : celui de l'option, sinon le combo de référence du type.
  const comboId = option?.effects.combo;
  const combo = comboId
    ? rules.combos.find((k) => k.id === comboId)
    : rules.combos.find((k) => k.weaponType === weapon.type && k.isReference);
  if (!combo) return { ok: false, error: "Aucun combo de référence pour ce type d'arme." };

  // Attaque : multiplicateurs sur l'attaque de base, puis additions.
  const attack = (weapon.displayAttack / display) * product(effects.map((e) => e.attack_mult ?? 1)) + sum(effects.map((e) => e.attack_add ?? 0));
  const affinity = weapon.affinity + sum(effects.map((e) => e.affinity_add ?? 0));
  const awaken = effects.some((e) => e.awaken);
  const weaknessExploit = effects.some((e) => e.weakness_exploit);

  // Éléments de dégâts actifs.
  const elements: { type: string; value: number }[] = [];
  for (const el of weapon.elements) {
    if (!(DAMAGE_ELEMENTS as readonly string[]).includes(el.type)) continue;
    if (el.awaken && !awaken) {
      warnings.push("Élément à éveiller ignoré (talent Réveil absent).");
      continue;
    }
    const mods = effects.filter((e) => appliesTo(e, el.type));
    elements.push({
      type: el.type,
      value: (el.value / c.elementDivisor) * product(mods.map((e) => e.element_mult ?? 1)) + sum(mods.map((e) => e.element_add ?? 0)),
    });
  }

  // Tranchant.
  const plus = sum(effects.map((e) => e.sharpness_plus ?? 0)) >= 1;
  const colors = availableSharpness(weapon, plus);
  let sharpness: number | null = null;
  let maxSharpness: number | null = null;
  let sharpRaw = 1;
  let sharpElem = 1;
  if (!weapon.sharpness) {
    warnings.push("Tranchant inconnu : calcul sans multiplicateur de tranchant.");
  } else {
    maxSharpness = colors.length ? colors[colors.length - 1] : null;
    sharpness = input.sharpness ?? maxSharpness;
    if (sharpness === null || !colors.includes(sharpness)) return { ok: false, error: "Couleur de tranchant indisponible pour cette arme." };
    sharpRaw = c.sharpnessRaw[sharpness];
    sharpElem = c.sharpnessElement[sharpness];
  }

  const crit = (aff: number) =>
    aff >= 0 ? 1 + (Math.min(aff, 100) / 100) * (c.critMultiplier - 1) : 1 - (Math.min(-aff, 100) / 100) * (1 - c.negativeCritMultiplier);
  const fixedTable = option?.effects.fixed_damage_table;
  let fixed = 0;
  if (fixedTable) {
    const value = weapon.shellingType ? fixedTable[weapon.shellingType] : undefined;
    if (value === undefined) warnings.push("Dégâts fixes inconnus pour cet obus.");
    else fixed = value * (option?.effects.fixed_share ?? 1);
  }

  const out: PartDamage[] = parts.map((p) => {
    const raws = combo.hits.map((hit) => {
      const base = p.values[hit.type] ?? 0;
      const weak = weaknessExploit && base >= c.weaknessExploit.threshold;
      const zone = base + (weak ? (c.weaknessExploit.hitzone_add ?? 0) : 0);
      const aff = affinity + (weak ? (c.weaknessExploit.affinity ?? 0) : 0);
      return attack * (hit.mv / 100) * sharpRaw * crit(aff) * (zone / 100);
    });
    const firstZone = p.values[combo.hits[0].type] ?? 0;
    const partAffinity = affinity + (weaknessExploit && firstZone >= c.weaknessExploit.threshold ? (c.weaknessExploit.affinity ?? 0) : 0);
    const element = elements.length
      ? (sum(elements.map((el) => el.value * sharpElem * ((p.values[el.type as keyof typeof p.values] ?? 0) / 100))) / elements.length) * combo.elementMult
      : 0;
    const raw = sum(raws) / raws.length;
    return { part: p.part, raw, element, fixed, total: raw + element + fixed, affinity: partAffinity };
  });
  const n = out.length || 1;
  const average = {
    raw: sum(out.map((x) => x.raw)) / n,
    element: sum(out.map((x) => x.element)) / n,
    fixed: sum(out.map((x) => x.fixed)) / n,
    total: sum(out.map((x) => x.total)) / n,
  };
  const estimate = rules.constantsEstimate || combo.estimate || (option?.estimate ?? false) || applied.some((m) => m.estimate);
  return {
    ok: true, combo, option, attack, affinity, elements, sharpness, maxSharpness, parts: out, average,
    applied, rejected, warnings: [...new Set(warnings)], estimate,
  };
}
```

- [ ] **Step 3 : vérifier**

Run: `npm test -- modifierStack damage` → PASS ; `npm test`, `npm run typecheck` → PASS.

- [ ] **Step 4 : commit**

```bash
git add app/src/domain/damageTypes.ts app/src/domain/modifierStack.ts app/src/domain/damage.ts app/tests/unit/modifierStack.test.ts app/tests/unit/damage.test.ts
git commit -m "feat(app): moteur de dégâts (tranchant, critique, élément, cumul des bonus)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4 : Requêtes des règles et des armes

**Files:**
- Create: `app/src/data/queries/damageRules.ts`, `app/src/data/queries/weapon.ts`
- Test: `app/tests/unit/damageQueries.test.ts`

**Interfaces:**
- Consumes: types de `app/src/domain/damageTypes.ts` (Task 3) ; base de test (Task 1).
- Produces:

```ts
// damageRules.ts
export async function loadDamageRules(db: Pick<GameDb, "select">): Promise<DamageRules | null>; // null si aucune règle en base
// weapon.ts
export const MELEE_TYPES: string[]; // les 11 types, dans l'ordre de la contrainte globale
export const WEAPON_TYPE_LABELS: Record<string, string>; // libellés FR : Grande épée, Épée longue, Épée et bouclier, Lames doubles, Marteau, Corne de chasse, Lance, Lancecanon, Morpho-hache, Volto-hache, Insectoglaive
export interface WeaponListEntry { id: string; nameFr: string; type: string; label: string } // label = « <nom> · <type FR> »
export async function loadWeapon(db: Pick<GameDb, "select">, id: string): Promise<WeaponStats | null>;
export async function listMeleeWeapons(db: Pick<GameDb, "select">, showHidden: boolean): Promise<WeaponListEntry[]>;
export function partHitzones(rows: HitzoneRow[], state: string): PartHitzones[]; // depuis loadMonsterPage().hitzones
```

- [ ] **Step 1 : test**

```ts
// app/tests/unit/damageQueries.test.ts
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { openGameDb, type GameDb } from "../../src/data/gameDb";
import { loadDamageRules } from "../../src/data/queries/damageRules";
import { loadMonsterPage } from "../../src/data/queries/monster";
import { listMeleeWeapons, loadWeapon, MELEE_TYPES, partHitzones, WEAPON_TYPE_LABELS } from "../../src/data/queries/weapon";
import { openNodeDb } from "../support/nodeExecutor";
import { nodeFileOps } from "../support/nodeFileOps";

const FIXTURE = join(import.meta.dirname, "..", "fixtures", "test.game.db");

describe("requêtes du comparateur", () => {
  let db: GameDb;
  beforeAll(async () => {
    db = await openGameDb(FIXTURE, nodeFileOps, async (p) => openNodeDb(p, { readOnly: true }));
  });
  afterAll(async () => {
    await db.close();
  });

  it("règles : constantes, combos, modificateurs, options", async () => {
    const r = (await loadDamageRules(db))!;
    expect(r.constants.displayMultiplier.charge_blade).toBe(3.6);
    expect(r.constants.sharpnessRaw).toHaveLength(7);
    expect(r.constants.weaknessExploit).toEqual({ threshold: 45, affinity: 50 });
    expect(r.constantsEstimate).toBe(false);
    const ref = r.combos.find((c) => c.weaponType === "charge_blade" && c.isReference)!;
    expect(ref).toMatchObject({ id: "mh4u:combo:charge_blade_sword", hits: [{ mv: 20, type: "cut" }, { mv: 30, type: "cut" }], elementMult: 1, estimate: false });
    expect(r.combos.find((c) => c.id === "mh4u:combo:dual_blades_combo")).toMatchObject({ elementMult: 0.7, estimate: true });
    expect(r.modifiers.find((m) => m.id === "mh4u:modifier:mega_demondrug")).toEqual({
      id: "mh4u:modifier:mega_demondrug", kind: "item", skillId: null, nameFr: "Méga démoniaque", group: "demondrug", rank: 2, effects: { attack_add: 5 }, estimate: false,
    });
    expect(r.options[0]).toEqual({
      id: "mh4u:option:cb_element_phial", nameFr: "Hache, fiole Élément", weaponTypes: ["charge_blade"], condition: { phial: "Element" },
      effects: { combo: "mh4u:combo:charge_blade_axe", element_mult: 1.3 }, estimate: true,
    });
  });

  it("arme : statistiques et tranchant décodés ; arme inconnue → null", async () => {
    expect(await loadWeapon(db, "mh4u:weapon:9001")).toEqual({
      id: "mh4u:weapon:9001", nameFr: "Volto test", type: "charge_blade", displayAttack: 720, affinity: 10,
      elements: [{ type: "ice", value: 300, awaken: true }], sharpness: { base: [5, 5, 5, 5, 5, 0, 0], plus1: [5, 5, 5, 5, 5, 5, 0] },
      phial: "Element", shellingType: null,
    });
    expect((await loadWeapon(db, "mh4u:weapon:7000"))!.sharpness).toBeNull();
    expect(await loadWeapon(db, "mh4u:weapon:404")).toBeNull();
  });

  it("liste des armes de corps à corps, contenu masqué filtré", async () => {
    expect(MELEE_TYPES).toHaveLength(11);
    expect(WEAPON_TYPE_LABELS.charge_blade).toBe("Volto-hache");
    const visible = await listMeleeWeapons(db, false);
    expect(visible.map((w) => w.id)).not.toContain("mh4u:weapon:7000");
    expect(visible.find((w) => w.id === "mh4u:weapon:9000")!.label).toBe("Lames jumelles test · Lames doubles");
    expect((await listMeleeWeapons(db, true)).map((w) => w.id)).toContain("mh4u:weapon:7000");
  });

  it("hitzones d'un état pour le moteur", async () => {
    const page = (await loadMonsterPage(db, "mh4u:monster:72"))!;
    const parts = partHitzones(page.hitzones, "normal");
    expect(parts.map((p) => p.part)).toEqual(["Tête", "Queue", "Aile"]);
    expect(parts[0].values).toEqual({ cut: 65, impact: 65, fire: 0, water: 10, thunder: 15, ice: 10, dragon: 20 });
    expect(partHitzones(page.hitzones, "enraged").map((p) => p.part)).toEqual(["Tête"]);
  });
});
```

Note : dans les règles chargées, l'identifiant d'un combo référencé par une option est préfixé comme les combos (`mh4u:combo:charge_blade_axe`) : `loadDamageRules` réécrit `effects.combo` avec le préfixe du jeu (`<jeu>:combo:<id>`), le jeu étant lu dans l'identifiant de l'option (`mh4u:option:…`).

Run: `npm test -- damageQueries` → FAIL.

- [ ] **Step 2 : implémentation**

```ts
// app/src/data/queries/damageRules.ts
import type { Combo, ComboHit, DamageConstants, DamageRules, Effects, ModifierDef, ModifierKind, WeaponOption } from "../../domain/damageTypes";
import type { GameDb } from "../gameDb";

type Db = Pick<GameDb, "select">;
type Raw = Record<string, unknown>;

const json = <T>(v: unknown, fallback: T): T => {
  try {
    return v === null || v === undefined ? fallback : (JSON.parse(String(v)) as T);
  } catch {
    return fallback;
  }
};

/** Préfixe du jeu (« mh4u ») d'un identifiant « mh4u:option:x ». */
const gameOf = (id: string) => id.split(":")[0];

export async function loadDamageRules(db: Db): Promise<DamageRules | null> {
  const constRows = await db.select<Raw>("SELECT key, value, estimate FROM rules_constants");
  if (constRows.length === 0) return null;
  const k = new Map(constRows.map((r) => [String(r.key), json<unknown>(r.value, null)]));
  const constants: DamageConstants = {
    displayMultiplier: (k.get("display_multiplier") as Record<string, number>) ?? {},
    sharpnessRaw: (k.get("sharpness_raw") as number[]) ?? [],
    sharpnessElement: (k.get("sharpness_element") as number[]) ?? [],
    critMultiplier: Number(k.get("crit_multiplier") ?? 1.25),
    negativeCritMultiplier: Number(k.get("negative_crit_multiplier") ?? 0.75),
    elementDivisor: Number(k.get("element_divisor") ?? 10),
    weaknessExploit: (k.get("weakness_exploit") as DamageConstants["weaknessExploit"]) ?? { threshold: 45 },
  };
  const combos: Combo[] = (await db.select<Raw>(
    'SELECT id, weapon_type, attack_fr, "values" AS hits, element_mult, is_reference, estimate FROM motion_values ORDER BY rowid',
  )).map((r) => ({
    id: String(r.id), weaponType: String(r.weapon_type), nameFr: String(r.attack_fr), hits: json<ComboHit[]>(r.hits, []),
    elementMult: r.element_mult === null || r.element_mult === undefined ? 1 : Number(r.element_mult),
    isReference: Number(r.is_reference) === 1, estimate: Number(r.estimate) === 1,
  }));
  const modifiers: ModifierDef[] = (await db.select<Raw>(
    "SELECT id, source_kind, source_id, name_fr, effects, stack_group, stack_rank, estimate FROM modifiers ORDER BY rowid",
  )).map((r) => ({
    id: String(r.id), kind: String(r.source_kind) as ModifierKind, skillId: r.source_id ? String(r.source_id) : null,
    nameFr: String(r.name_fr), group: String(r.stack_group), rank: Number(r.stack_rank), effects: json<Effects>(r.effects, {}),
    estimate: Number(r.estimate) === 1,
  }));
  const options: WeaponOption[] = (await db.select<Raw>(
    "SELECT id, name_fr, weapon_types, condition, effects, estimate FROM weapon_options ORDER BY rowid",
  )).map((r) => {
    const effects = json<Effects>(r.effects, {});
    if (effects.combo) effects.combo = `${gameOf(String(r.id))}:combo:${effects.combo}`;
    return {
      id: String(r.id), nameFr: String(r.name_fr), weaponTypes: json<string[]>(r.weapon_types, []),
      condition: json<WeaponOption["condition"]>(r.condition, {}), effects, estimate: Number(r.estimate) === 1,
    };
  });
  return { constants, constantsEstimate: constRows.some((r) => Number(r.estimate) === 1), combos, modifiers, options };
}
```

```ts
// app/src/data/queries/weapon.ts
import type { PartHitzones, WeaponElement, WeaponStats } from "../../domain/damageTypes";
import type { GameDb } from "../gameDb";
import type { HitzoneRow } from "./monster";

type Db = Pick<GameDb, "select">;
type Raw = Record<string, unknown>;

export const MELEE_TYPES = [
  "great_sword", "long_sword", "sword_and_shield", "dual_blades", "hammer", "hunting_horn",
  "lance", "gunlance", "switch_axe", "charge_blade", "insect_glaive",
];
export const WEAPON_TYPE_LABELS: Record<string, string> = {
  great_sword: "Grande épée", long_sword: "Épée longue", sword_and_shield: "Épée et bouclier", dual_blades: "Lames doubles",
  hammer: "Marteau", hunting_horn: "Corne de chasse", lance: "Lance", gunlance: "Lancecanon", switch_axe: "Morpho-hache",
  charge_blade: "Volto-hache", insect_glaive: "Insectoglaive",
};
export interface WeaponListEntry { id: string; nameFr: string; type: string; label: string }

const parse = <T>(v: unknown, fallback: T): T => {
  try {
    return v === null || v === undefined ? fallback : (JSON.parse(String(v)) as T);
  } catch {
    return fallback;
  }
};
const marks = MELEE_TYPES.map((_, i) => `?${i + 1}`).join(", ");

export async function loadWeapon(db: Db, id: string): Promise<WeaponStats | null> {
  const rows = await db.select<Raw>(
    "SELECT id, name_fr, weapon_type, attack, affinity, elements, sharpness, extra FROM weapons WHERE id = ?1", [id]);
  const r = rows[0];
  if (!r) return null;
  const extra = parse<Record<string, unknown>>(r.extra, {});
  const sharp = parse<{ base?: number[]; plus1?: number[] } | null>(r.sharpness, null);
  return {
    id: String(r.id), nameFr: String(r.name_fr), type: String(r.weapon_type), displayAttack: Number(r.attack),
    affinity: Number(r.affinity ?? 0), elements: parse<WeaponElement[]>(r.elements, []),
    sharpness: sharp && Array.isArray(sharp.base) && Array.isArray(sharp.plus1) ? { base: sharp.base, plus1: sharp.plus1 } : null,
    phial: typeof extra.phial === "string" ? extra.phial : null,
    shellingType: typeof extra.shelling_type === "string" ? extra.shelling_type : null,
  };
}

export async function listMeleeWeapons(db: Db, showHidden: boolean): Promise<WeaponListEntry[]> {
  const rows = await db.select<Raw>(
    `SELECT id, name_fr, weapon_type FROM weapons WHERE weapon_type IN (${marks})${showHidden ? "" : " AND jp_only = 0"}`,
    MELEE_TYPES,
  );
  return rows
    .map((r) => {
      const type = String(r.weapon_type);
      return { id: String(r.id), nameFr: String(r.name_fr), type, label: `${String(r.name_fr)} · ${WEAPON_TYPE_LABELS[type]}` };
    })
    .sort((a, b) => a.label.localeCompare(b.label, "fr"));
}

/** Hitzones d'un état, au format du moteur (`shot` et `ko` ne servent pas au corps à corps). */
export function partHitzones(rows: HitzoneRow[], state: string): PartHitzones[] {
  return rows.filter((r) => r.state === state).map((r) => ({
    part: r.part,
    values: { cut: r.values.cut, impact: r.values.impact, fire: r.values.fire, water: r.values.water, thunder: r.values.thunder, ice: r.values.ice, dragon: r.values.dragon },
  }));
}
```

- [ ] **Step 3 : vérifier**

Run: `npm test -- damageQueries` → PASS ; `npm test`, `npm run typecheck` → PASS.

- [ ] **Step 4 : commit**

```bash
git add app/src/data/queries/damageRules.ts app/src/data/queries/weapon.ts app/tests/unit/damageQueries.test.ts
git commit -m "feat(app): requêtes des règles de dégâts et des armes

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 5 : État du comparateur et configurations nommées (pur)

**Files:**
- Create: `app/src/domain/comparatorState.ts`
- Modify: `app/src/data/userDb.ts` (clés de réglages)
- Test: `app/tests/unit/comparatorState.test.ts`

**Interfaces:**
- Consumes: `ModifierDef` (Task 3).
- Produces:

```ts
export const MAX_CONFIGS = 4;
export interface DamageConfig { id: string; name: string; weaponId: string | null; sharpness: number | null; optionId: string | null; modifierIds: string[] }
export interface ComparatorState { monsterId: string | null; state: string; configs: DamageConfig[] }
export interface NamedConfig { name: string; config: DamageConfig }
export function newConfig(name: string, id?: string): DamageConfig;
export const DEFAULT_COMPARATOR: ComparatorState;
export function addConfig(s: ComparatorState, id?: string): ComparatorState;
export function duplicateConfig(s: ComparatorState, configId: string, id?: string): ComparatorState;
export function removeConfig(s: ComparatorState, configId: string): ComparatorState;
export function updateConfig(s: ComparatorState, configId: string, patch: Partial<Omit<DamageConfig, "id">>): ComparatorState;
export function toggleModifier(config: DamageConfig, modifierId: string, all: ModifierDef[]): DamageConfig;
export function saveNamed(list: NamedConfig[], name: string, config: DamageConfig): NamedConfig[];
export function fromNamed(named: NamedConfig, id?: string): DamageConfig;
export function parseComparator(raw: string | null): { value: ComparatorState; error: boolean };
export function parseNamedConfigs(raw: string | null): { value: NamedConfig[]; error: boolean };
// userDb.ts : GAME_SETTING_KEYS gagne comparison: "damage.comparison" et namedConfigs: "damage.namedConfigs"
```

- [ ] **Step 1 : test**

```ts
// app/tests/unit/comparatorState.test.ts
import { describe, expect, it } from "vitest";
import { GAME_SETTING_KEYS } from "../../src/data/userDb";
import {
  addConfig, DEFAULT_COMPARATOR, duplicateConfig, fromNamed, MAX_CONFIGS, newConfig, parseComparator, parseNamedConfigs,
  removeConfig, saveNamed, toggleModifier, updateConfig, type ComparatorState,
} from "../../src/domain/comparatorState";
import type { ModifierDef } from "../../src/domain/damageTypes";

const mod = (id: string, group: string): ModifierDef => ({ id, kind: "item", skillId: null, nameFr: id, group, rank: 1, effects: {}, estimate: false });
const MODS = [mod("demon", "demondrug"), mod("mega", "demondrug"), mod("charm", "charm")];

describe("état du comparateur", () => {
  it("défaut : une configuration vide", () => {
    expect(DEFAULT_COMPARATOR.monsterId).toBeNull();
    expect(DEFAULT_COMPARATOR.state).toBe("normal");
    expect(DEFAULT_COMPARATOR.configs).toEqual([{ id: "c1", name: "Configuration 1", weaponId: null, sharpness: null, optionId: null, modifierIds: [] }]);
    expect(GAME_SETTING_KEYS.comparison).toBe("damage.comparison");
    expect(GAME_SETTING_KEYS.namedConfigs).toBe("damage.namedConfigs");
  });
  it("ajouter jusqu'à 4, supprimer en gardant au moins 1", () => {
    let s: ComparatorState = DEFAULT_COMPARATOR;
    for (let i = 2; i <= 6; i++) s = addConfig(s, `c${i}`);
    expect(s.configs).toHaveLength(MAX_CONFIGS);
    expect(s.configs[1].name).toBe("Configuration 2");
    s = removeConfig(removeConfig(removeConfig(removeConfig(s, "c1"), "c2"), "c3"), "c4");
    expect(s.configs).toHaveLength(1);
  });
  it("dupliquer : copie juste après, nouveau nom et nouvel id ; refusé à 4", () => {
    const base = updateConfig(DEFAULT_COMPARATOR, "c1", { weaponId: "w1", modifierIds: ["charm"] });
    const s = duplicateConfig(base, "c1", "c2");
    expect(s.configs[1]).toEqual({ ...s.configs[0], id: "c2", name: "Configuration 1 (copie)" });
    const full = { ...s, configs: [s.configs[0], s.configs[1], newConfig("a", "a"), newConfig("b", "b")] };
    expect(duplicateConfig(full, "c1", "z")).toBe(full);
  });
  it("cocher un modificateur décoche l'autre du même groupe ; recocher décoche", () => {
    let c = newConfig("x", "x");
    c = toggleModifier(c, "demon", MODS);
    c = toggleModifier(c, "charm", MODS);
    c = toggleModifier(c, "mega", MODS);
    expect(c.modifierIds).toEqual(["charm", "mega"]);
    expect(toggleModifier(c, "mega", MODS).modifierIds).toEqual(["charm"]);
  });
  it("configurations nommées : remplacement par nom, tri, rappel", () => {
    let list = saveNamed([], "VH glace", newConfig("tmp", "t1"));
    list = saveNamed(list, "Arc", newConfig("tmp", "t2"));
    list = saveNamed(list, " vh glace ", { ...newConfig("tmp", "t3"), weaponId: "w" });
    expect(list.map((n) => n.name)).toEqual(["Arc", "vh glace"]);
    expect(list[1].config.weaponId).toBe("w");
    expect(fromNamed(list[1], "n1")).toEqual({ ...list[1].config, id: "n1", name: "vh glace" });
  });
  it("lecture du JSON enregistré", () => {
    expect(parseComparator(null)).toEqual({ value: DEFAULT_COMPARATOR, error: false });
    const s = { monsterId: "mh4u:monster:51", state: "normal", configs: [{ id: "a", name: "A", weaponId: "w", sharpness: 4, optionId: null, modifierIds: ["m"] }] };
    expect(parseComparator(JSON.stringify(s))).toEqual({ value: s, error: false });
    expect(parseComparator("{oups")).toEqual({ value: DEFAULT_COMPARATOR, error: true });
    expect(parseComparator(JSON.stringify({ ...s, configs: [] }))).toEqual({ value: DEFAULT_COMPARATOR, error: true });
    const bad = parseComparator(JSON.stringify({ ...s, configs: [{ id: "a", name: 3 }, s.configs[0]] }));
    expect(bad.error).toBe(true);
    expect(bad.value.configs).toEqual(s.configs);
    expect(parseNamedConfigs(null)).toEqual({ value: [], error: false });
    expect(parseNamedConfigs(JSON.stringify([{ name: "A", config: s.configs[0] }, { name: 1 }]))).toEqual({ value: [{ name: "A", config: s.configs[0] }], error: true });
  });
});
```

Run: `npm test -- comparatorState` → FAIL.

- [ ] **Step 2 : implémentation**

Dans `app/src/data/userDb.ts`, compléter `GAME_SETTING_KEYS` :

```ts
export const GAME_SETTING_KEYS = {
  assumptions: "dropChance.assumptions",
  filters: "materialSearch.filters",
  comparison: "damage.comparison",
  namedConfigs: "damage.namedConfigs",
} as const;
```

```ts
// app/src/domain/comparatorState.ts
import type { ModifierDef } from "./damageTypes";

export const MAX_CONFIGS = 4;

export interface DamageConfig {
  id: string;
  name: string;
  weaponId: string | null;
  sharpness: number | null;
  optionId: string | null;
  modifierIds: string[];
}
export interface ComparatorState { monsterId: string | null; state: string; configs: DamageConfig[] }
export interface NamedConfig { name: string; config: DamageConfig }

const makeId = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `c${Date.now()}${Math.random()}`);

export function newConfig(name: string, id: string = makeId()): DamageConfig {
  return { id, name, weaponId: null, sharpness: null, optionId: null, modifierIds: [] };
}

export const DEFAULT_COMPARATOR: ComparatorState = { monsterId: null, state: "normal", configs: [newConfig("Configuration 1", "c1")] };

export function addConfig(s: ComparatorState, id: string = makeId()): ComparatorState {
  if (s.configs.length >= MAX_CONFIGS) return s;
  return { ...s, configs: [...s.configs, newConfig(`Configuration ${s.configs.length + 1}`, id)] };
}

export function duplicateConfig(s: ComparatorState, configId: string, id: string = makeId()): ComparatorState {
  const i = s.configs.findIndex((c) => c.id === configId);
  if (i < 0 || s.configs.length >= MAX_CONFIGS) return s;
  const copy = { ...s.configs[i], id, name: `${s.configs[i].name} (copie)`, modifierIds: [...s.configs[i].modifierIds] };
  return { ...s, configs: [...s.configs.slice(0, i + 1), copy, ...s.configs.slice(i + 1)] };
}

export function removeConfig(s: ComparatorState, configId: string): ComparatorState {
  if (s.configs.length <= 1) return s;
  return { ...s, configs: s.configs.filter((c) => c.id !== configId) };
}

export function updateConfig(s: ComparatorState, configId: string, patch: Partial<Omit<DamageConfig, "id">>): ComparatorState {
  return { ...s, configs: s.configs.map((c) => (c.id === configId ? { ...c, ...patch } : c)) };
}

/** Cocher décoche les autres modificateurs du même groupe de cumul ; décocher retire le modificateur. */
export function toggleModifier(config: DamageConfig, modifierId: string, all: ModifierDef[]): DamageConfig {
  if (config.modifierIds.includes(modifierId)) return { ...config, modifierIds: config.modifierIds.filter((m) => m !== modifierId) };
  const group = all.find((m) => m.id === modifierId)?.group;
  const sameGroup = new Set(all.filter((m) => group !== undefined && m.group === group).map((m) => m.id));
  return { ...config, modifierIds: [...config.modifierIds.filter((m) => !sameGroup.has(m)), modifierId] };
}

const norm = (s: string) => s.trim().toLocaleLowerCase("fr");

export function saveNamed(list: NamedConfig[], name: string, config: DamageConfig): NamedConfig[] {
  const clean = name.trim();
  const next = list.filter((n) => norm(n.name) !== norm(clean));
  next.push({ name: clean, config: { ...config, name: clean } });
  return next.sort((a, b) => a.name.localeCompare(b.name, "fr"));
}

export function fromNamed(named: NamedConfig, id: string = makeId()): DamageConfig {
  return { ...named.config, id, name: named.name, modifierIds: [...named.config.modifierIds] };
}

function isConfig(v: unknown): v is DamageConfig {
  if (typeof v !== "object" || v === null) return false;
  const c = v as Record<string, unknown>;
  return typeof c.id === "string" && typeof c.name === "string"
    && (c.weaponId === null || typeof c.weaponId === "string")
    && (c.sharpness === null || (Number.isInteger(c.sharpness) && (c.sharpness as number) >= 0 && (c.sharpness as number) <= 6))
    && (c.optionId === null || typeof c.optionId === "string")
    && Array.isArray(c.modifierIds) && c.modifierIds.every((m) => typeof m === "string");
}

export function parseComparator(raw: string | null): { value: ComparatorState; error: boolean } {
  if (raw === null) return { value: DEFAULT_COMPARATOR, error: false };
  try {
    const o = JSON.parse(raw) as Record<string, unknown>;
    if (typeof o !== "object" || o === null || !Array.isArray(o.configs)) return { value: DEFAULT_COMPARATOR, error: true };
    const configs = o.configs.filter(isConfig).slice(0, MAX_CONFIGS);
    if (configs.length === 0) return { value: DEFAULT_COMPARATOR, error: true };
    const monsterId = typeof o.monsterId === "string" ? o.monsterId : null;
    const state = typeof o.state === "string" ? o.state : "normal";
    const error = configs.length !== o.configs.length || (o.monsterId !== null && typeof o.monsterId !== "string") || typeof o.state !== "string";
    return { value: { monsterId, state, configs }, error };
  } catch {
    return { value: DEFAULT_COMPARATOR, error: true };
  }
}

export function parseNamedConfigs(raw: string | null): { value: NamedConfig[]; error: boolean } {
  if (raw === null) return { value: [], error: false };
  try {
    const list = JSON.parse(raw) as unknown;
    if (!Array.isArray(list)) return { value: [], error: true };
    const value = list.filter((n): n is NamedConfig =>
      typeof n === "object" && n !== null && typeof (n as NamedConfig).name === "string" && isConfig((n as NamedConfig).config));
    return { value, error: value.length !== list.length };
  } catch {
    return { value: [], error: true };
  }
}
```

- [ ] **Step 3 : vérifier**

Run: `npm test -- comparatorState` → PASS ; `npm test`, `npm run typecheck` → PASS.

- [ ] **Step 4 : commit**

```bash
git add app/src/domain/comparatorState.ts app/src/data/userDb.ts app/tests/unit/comparatorState.test.ts
git commit -m "feat(app): état du comparateur et configurations nommées

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 6 : Écran Comparateur

**Files:**
- Create: `app/src/modules/comparator/ComparatorPage.tsx`, `app/src/modules/comparator/ConfigColumn.tsx`, `app/src/modules/comparator/ResultsTable.tsx`
- Modify: `app/src/shell/history.ts`, `app/src/shell/Sidebar.tsx`, `app/src/App.tsx`, `app/src/modules/routes.tsx`, `app/src/modules/monster/MonsterPage.tsx`, `app/src/styles.css`

**Interfaces:**
- Consumes: `loadDamageRules` (Task 4), `loadWeapon`, `listMeleeWeapons`, `partHitzones`, `WEAPON_TYPE_LABELS` (Task 4), `loadMonsterPage` (sous-projet 1), `listEntities` (`app/src/data/entities.ts`), `computeDamage`, `availableSharpness` (Task 3), `optionApplies` (Task 3), état et fonctions de `comparatorState.ts` (Task 5), `useGameJson`, `GAME_SETTING_KEYS` (Task 5).
- Produces: route `{ view: "comparator" }` ; `Sidebar` prop `onComparator: () => void` et `comparatorActive: boolean` ; `MonsterPage` prop optionnelle `onCompare?: (monsterId: string) => void` ; `EntityPageContext.onCompareMonster: (monsterId: string) => void`.

Identifiants de test : `sidebar-comparator`, `comparator-page`, `comparator-monster` (input), `comparator-state` (select), `config-column`, `config-name`, `config-weapon` (input), `config-sharpness-<i>` (boutons), `config-option` (select), `config-modifier-<id>` (cases), `config-duplicate`, `config-remove`, `config-save`, `config-save-name` (input), `config-save-confirm`, `config-load` (select), `config-add`, `config-warning`, `config-error`, `results-table`, `result-cell`, `result-best`, `result-detail`, `compare-monster` (bouton de la fiche monstre), `estimate-badge`.

- [ ] **Step 1 : route et barre latérale**

`app/src/shell/history.ts` : ajouter `| { view: "comparator" }` au type `Route`.

`app/src/shell/Sidebar.tsx` : props `{ active, onSelect, onAssumptions, onComparator, comparatorActive }` ; ajouter, avant le bouton des hypothèses :

```tsx
      <button
        data-testid="sidebar-comparator"
        className={comparatorActive ? "active" : ""}
        title="Comparateur de dégâts"
        onClick={onComparator}
      >
        <span className="full">Comparateur</span>
        <span className="short">Comp.</span>
      </button>
```

- [ ] **Step 2 : composants**

```tsx
// app/src/modules/comparator/ResultsTable.tsx
import { Fragment, useState } from "react";
import type { DamageResult } from "../../domain/damageTypes";
import type { DamageConfig } from "../../domain/comparatorState";

const fmt = (x: number) => new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 }).format(x);

export function ResultsTable({ configs, results }: { configs: DamageConfig[]; results: (DamageResult | null)[] }) {
  const [detail, setDetail] = useState<string | null>(null); // `${partIndex}:${configId}`
  const first = results.find((r): r is Extract<DamageResult, { ok: true }> => !!r && r.ok);
  if (!first) return <p className="empty">Choisir un monstre et au moins une arme pour voir les dégâts.</p>;
  const partNames = first.parts.map((p) => p.part);
  const rows = [...partNames.map((name, i) => ({ name, index: i })), { name: "Moyenne des parties", index: -1 }];

  return (
    <table className="grid results" data-testid="results-table">
      <thead>
        <tr>
          <th>Partie</th>
          {configs.map((c) => <th key={c.id} className="num">{c.name}</th>)}
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => {
          const values = results.map((r) => (r && r.ok ? (row.index < 0 ? r.average.total : r.parts[row.index]?.total ?? null) : null));
          const best = Math.max(...values.filter((v): v is number => v !== null));
          const open = configs.find((c) => detail === `${row.index}:${c.id}`);
          return (
            <Fragment key={row.name}>
              <tr className={row.index < 0 ? "average" : ""}>
                <td>{row.name}</td>
                {configs.map((c, ci) => {
                  const r = results[ci];
                  if (!r || !r.ok) return <td key={c.id} className="num">—</td>;
                  const p = row.index < 0 ? r.average : r.parts[row.index];
                  const isBest = values.filter((v) => v !== null).length > 1 && p.total === best;
                  return (
                    <td key={c.id} className={isBest ? "num best" : "num"} data-testid={isBest ? "result-best" : "result-cell"}
                      onClick={() => setDetail(detail === `${row.index}:${c.id}` ? null : `${row.index}:${c.id}`)}>
                      <b>{fmt(p.total)}</b>
                      <small> {fmt(p.raw)} + {fmt(p.element)}{p.fixed ? ` + ${fmt(p.fixed)}` : ""}</small>
                    </td>
                  );
                })}
              </tr>
              {open ? (() => {
                const r = results[configs.indexOf(open)];
                if (!r || !r.ok) return null;
                const p = row.index >= 0 ? r.parts[row.index] : null;
                return (
                  <tr className="detail-row">
                    <td colSpan={configs.length + 1} data-testid="result-detail">
                      <b>{open.name}</b> — combo « {r.combo.nameFr} », attaque réelle {fmt(r.attack)}
                      {p ? `, affinité ${p.affinity} %` : ""}
                      {r.elements.length ? `, élément ${r.elements.map((e) => `${e.type} ${fmt(e.value)}`).join(", ")}` : ""}.
                      {r.applied.length ? <div>Retenus : {r.applied.map((m) => m.nameFr).join(", ")}</div> : null}
                      {r.rejected.length ? <div>Écartés : {r.rejected.map((x) => `${x.modifier.nameFr} (${x.reason})`).join(", ")}</div> : null}
                    </td>
                  </tr>
                );
              })() : null}
            </Fragment>
          );
        })}
      </tbody>
    </table>
  );
}
```

```tsx
// app/src/modules/comparator/ConfigColumn.tsx
import { useEffect, useState } from "react";
import type { WeaponListEntry } from "../../data/queries/weapon";
import { WEAPON_TYPE_LABELS } from "../../data/queries/weapon";
import { availableSharpness } from "../../domain/damage";
import type { DamageResult, DamageRules, ModifierKind, WeaponStats } from "../../domain/damageTypes";
import { optionApplies } from "../../domain/modifierStack";
import { toggleModifier, type DamageConfig, type NamedConfig } from "../../domain/comparatorState";

const COLORS = ["Rouge", "Orange", "Jaune", "Vert", "Bleu", "Blanc", "Violet"];
const KIND_LABELS: Record<ModifierKind, string> = { skill: "Talents", item: "Objets", food: "Repas", felyne: "Talents Félyne", other: "Autres" };
const KIND_ORDER: ModifierKind[] = ["skill", "item", "food", "felyne", "other"];

export interface ConfigColumnProps {
  config: DamageConfig;
  weapons: WeaponListEntry[];
  weapon: WeaponStats | null | undefined; // undefined = pas d'arme choisie ; null = arme introuvable
  rules: DamageRules;
  result: DamageResult | null;
  named: NamedConfig[];
  canAdd: boolean;
  canRemove: boolean;
  onChange: (c: DamageConfig) => void;
  onDuplicate: () => void;
  onRemove: () => void;
  onSave: (name: string) => void;
  onLoad: (n: NamedConfig) => void;
}

export function ConfigColumn(p: ConfigColumnProps) {
  const c = p.config;
  const current = p.weapons.find((w) => w.id === c.weaponId);
  const [text, setText] = useState(current?.label ?? "");
  // La liste des armes arrive après le premier rendu : afficher le nom dès qu'elle est là.
  useEffect(() => {
    if (current) setText(current.label);
  }, [current?.label]); // eslint-disable-line react-hooks/exhaustive-deps
  const [saveName, setSaveName] = useState<string | null>(null);
  const plus = p.result && p.result.ok ? p.result.applied.some((m) => (m.effects.sharpness_plus ?? 0) >= 1) : false;
  const colors = p.weapon ? availableSharpness(p.weapon, plus) : [];
  const shown = p.result && p.result.ok ? p.result.sharpness : null;
  const options = p.weapon ? p.rules.options.filter((o) => optionApplies(o, p.weapon as WeaponStats)) : [];
  const listId = `weapons-${c.id}`;

  return (
    <section className="config-column" data-testid="config-column">
      <input className="config-name" data-testid="config-name" value={c.name} onChange={(e) => p.onChange({ ...c, name: e.target.value })} />
      <input
        data-testid="config-weapon"
        list={listId}
        placeholder="Arme…"
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          const w = p.weapons.find((x) => x.label === e.target.value);
          if (w) p.onChange({ ...c, weaponId: w.id, sharpness: null, optionId: null });
        }}
      />
      <datalist id={listId}>
        {p.weapons.map((w) => <option key={w.id} value={w.label} />)}
      </datalist>
      {p.weapon === null ? <p className="warn" data-testid="config-error">Arme introuvable.</p> : null}
      {p.weapon ? (
        <p className="meta">
          {WEAPON_TYPE_LABELS[p.weapon.type]} · attaque {p.weapon.displayAttack}
          {p.result && p.result.ok ? ` (réelle ${Math.round(p.result.attack)})` : ""}
          {p.weapon.affinity ? ` · affinité ${p.weapon.affinity} %` : ""}
          {p.weapon.elements.length ? ` · ${p.weapon.elements.map((e) => `${e.type} ${e.value}${e.awaken ? " (éveil)" : ""}`).join(", ")}` : ""}
        </p>
      ) : null}
      {colors.length ? (
        <div className="chips" role="group" aria-label="Tranchant">
          {colors.map((i) => (
            <button key={i} className={`chip sharp-${i}`} aria-pressed={shown === i} data-testid={`config-sharpness-${i}`}
              onClick={() => p.onChange({ ...c, sharpness: i })}>{COLORS[i]}</button>
          ))}
        </div>
      ) : null}
      {options.length ? (
        <select data-testid="config-option" value={c.optionId ?? ""} onChange={(e) => p.onChange({ ...c, optionId: e.target.value || null })}>
          <option value="">Sans mécanique</option>
          {options.map((o) => <option key={o.id} value={o.id}>{o.nameFr}</option>)}
        </select>
      ) : null}
      {KIND_ORDER.map((kind) => {
        const mods = p.rules.modifiers.filter((m) => m.kind === kind);
        if (mods.length === 0) return null;
        return (
          <details key={kind} open={kind === "skill"}>
            <summary>{KIND_LABELS[kind]}</summary>
            {mods.map((m) => (
              <label key={m.id} className="check">
                <input type="checkbox" data-testid={`config-modifier-${m.id}`} checked={c.modifierIds.includes(m.id)}
                  onChange={() => p.onChange(toggleModifier(c, m.id, p.rules.modifiers))} />
                {" "}{m.nameFr}{m.estimate ? <span className="badge">estimation</span> : null}
              </label>
            ))}
          </details>
        );
      })}
      {p.result && !p.result.ok ? <p className="warn" data-testid="config-error">{p.result.error}</p> : null}
      {p.result && p.result.ok ? p.result.warnings.map((w) => <p key={w} className="warn" data-testid="config-warning">{w}</p>) : null}
      {p.result && p.result.ok && p.result.estimate ? <span className="badge" data-testid="estimate-badge">estimation</span> : null}
      <div className="panel-actions">
        <button data-testid="config-duplicate" disabled={!p.canAdd} onClick={p.onDuplicate}>Dupliquer</button>
        <button data-testid="config-remove" disabled={!p.canRemove} onClick={p.onRemove}>Supprimer</button>
        <button data-testid="config-save" onClick={() => setSaveName(saveName === null ? c.name : null)}>Enregistrer sous…</button>
        <select data-testid="config-load" value="" onChange={(e) => {
          const n = p.named.find((x) => x.name === e.target.value);
          if (n) p.onLoad(n);
        }}>
          <option value="">Charger…</option>
          {p.named.map((n) => <option key={n.name} value={n.name}>{n.name}</option>)}
        </select>
      </div>
      {saveName !== null ? (
        <div className="panel-actions">
          <input data-testid="config-save-name" value={saveName} onChange={(e) => setSaveName(e.target.value)} />
          <button data-testid="config-save-confirm" disabled={!saveName.trim()} onClick={() => {
            p.onSave(saveName);
            setSaveName(null);
          }}>OK</button>
        </div>
      ) : null}
    </section>
  );
}
```

```tsx
// app/src/modules/comparator/ComparatorPage.tsx
import { useEffect, useMemo, useState } from "react";
import { error } from "@tauri-apps/plugin-log";
import { listEntities } from "../../data/entities";
import type { GameDb } from "../../data/gameDb";
import { loadDamageRules } from "../../data/queries/damageRules";
import { loadMonsterPage, type MonsterPageData } from "../../data/queries/monster";
import { listMeleeWeapons, loadWeapon, partHitzones, type WeaponListEntry } from "../../data/queries/weapon";
import {
  addConfig, duplicateConfig, fromNamed, MAX_CONFIGS, removeConfig, saveNamed, updateConfig,
  type ComparatorState, type NamedConfig,
} from "../../domain/comparatorState";
import { computeDamage } from "../../domain/damage";
import type { DamageRules, WeaponStats } from "../../domain/damageTypes";
import { ConfigColumn } from "./ConfigColumn";
import { ResultsTable } from "./ResultsTable";

export interface ComparatorPageProps {
  db: GameDb;
  showHidden: boolean;
  state: ComparatorState;
  onState: (s: ComparatorState) => void;
  named: NamedConfig[];
  onNamed: (n: NamedConfig[]) => void;
}

export function ComparatorPage(p: ComparatorPageProps) {
  const [rules, setRules] = useState<DamageRules | null | undefined>(undefined);
  const [monsters, setMonsters] = useState<{ id: string; nameFr: string }[]>([]);
  const [weapons, setWeapons] = useState<WeaponListEntry[]>([]);
  const [monster, setMonster] = useState<MonsterPageData | null>(null);
  const [weaponStats, setWeaponStats] = useState<Record<string, WeaponStats | null>>({});
  const [monsterText, setMonsterText] = useState("");

  useEffect(() => {
    let cancelled = false;
    Promise.all([loadDamageRules(p.db), listEntities(p.db, "monster", p.showHidden), listMeleeWeapons(p.db, p.showHidden)])
      .then(([r, m, w]) => {
        if (cancelled) return;
        setRules(r);
        setMonsters(m);
        setWeapons(w);
      })
      .catch((e) => {
        void error(`Comparateur : chargement impossible : ${String(e)}`).catch(() => {});
        if (!cancelled) setRules(null);
      });
    return () => {
      cancelled = true;
    };
  }, [p.db, p.showHidden]);

  useEffect(() => {
    const name = monsters.find((m) => m.id === p.state.monsterId)?.nameFr ?? "";
    setMonsterText(name);
  }, [monsters, p.state.monsterId]);

  useEffect(() => {
    let cancelled = false;
    if (!p.state.monsterId) {
      setMonster(null);
      return;
    }
    loadMonsterPage(p.db, p.state.monsterId)
      .then((m) => {
        if (!cancelled) setMonster(m);
      })
      .catch((e) => void error(`Comparateur : monstre illisible : ${String(e)}`).catch(() => {}));
    return () => {
      cancelled = true;
    };
  }, [p.db, p.state.monsterId]);

  const weaponIds = p.state.configs.map((c) => c.weaponId).filter((id): id is string => !!id);
  useEffect(() => {
    let cancelled = false;
    const missing = weaponIds.filter((id) => !(id in weaponStats));
    if (missing.length === 0) return;
    Promise.all(missing.map((id) => loadWeapon(p.db, id).then((w) => [id, w] as const)))
      .then((pairs) => {
        if (!cancelled) setWeaponStats((prev) => ({ ...prev, ...Object.fromEntries(pairs) }));
      })
      .catch((e) => void error(`Comparateur : arme illisible : ${String(e)}`).catch(() => {}));
    return () => {
      cancelled = true;
    };
  }, [p.db, weaponIds.join("|")]); // eslint-disable-line react-hooks/exhaustive-deps

  const states = useMemo(() => {
    const out: { state: string; stateFr: string }[] = [];
    for (const h of monster?.hitzones ?? []) if (!out.some((s) => s.state === h.state)) out.push({ state: h.state, stateFr: h.stateFr });
    return out;
  }, [monster]);
  const state = states.some((s) => s.state === p.state.state) ? p.state.state : (states[0]?.state ?? "normal");
  const parts = useMemo(() => (monster ? partHitzones(monster.hitzones, state) : []), [monster, state]);

  const results = p.state.configs.map((c) => {
    if (!rules || !c.weaponId || parts.length === 0) return null;
    const w = weaponStats[c.weaponId];
    if (!w) return null;
    return computeDamage(w, { sharpness: c.sharpness, optionId: c.optionId, modifierIds: c.modifierIds }, parts, rules);
  });

  if (rules === undefined) return <p>Chargement…</p>;
  if (rules === null) return <p className="empty">Règles de dégâts absentes de la base de jeu : reconstruire la base avec le pipeline.</p>;

  return (
    <article className="comparator-page" data-testid="comparator-page">
      <h2>Comparateur de dégâts</h2>
      <div className="filters-row">
        <label>
          Monstre{" "}
          <input data-testid="comparator-monster" list="comparator-monsters" value={monsterText}
            onChange={(e) => {
              setMonsterText(e.target.value);
              const m = monsters.find((x) => x.nameFr === e.target.value);
              if (m) p.onState({ ...p.state, monsterId: m.id, state: "normal" });
            }} />
          <datalist id="comparator-monsters">
            {monsters.map((m) => <option key={m.id} value={m.nameFr} />)}
          </datalist>
        </label>
        {states.length > 1 ? (
          <label>
            État{" "}
            <select data-testid="comparator-state" value={state} onChange={(e) => p.onState({ ...p.state, state: e.target.value })}>
              {states.map((s) => <option key={s.state} value={s.state}>{s.stateFr}</option>)}
            </select>
          </label>
        ) : null}
        <button data-testid="config-add" disabled={p.state.configs.length >= MAX_CONFIGS} onClick={() => p.onState(addConfig(p.state))}>
          Ajouter une configuration
        </button>
      </div>
      {monster && parts.length === 0 ? <p className="empty">Hitzones inconnues pour ce monstre.</p> : null}
      <div className="config-columns">
        {p.state.configs.map((c, i) => (
          <ConfigColumn
            key={c.id}
            config={c}
            weapons={weapons}
            weapon={c.weaponId ? (c.weaponId in weaponStats ? weaponStats[c.weaponId] : undefined) : undefined}
            rules={rules}
            result={results[i]}
            named={p.named}
            canAdd={p.state.configs.length < MAX_CONFIGS}
            canRemove={p.state.configs.length > 1}
            onChange={(next) => p.onState(updateConfig(p.state, c.id, next))}
            onDuplicate={() => p.onState(duplicateConfig(p.state, c.id))}
            onRemove={() => p.onState(removeConfig(p.state, c.id))}
            onSave={(name) => p.onNamed(saveNamed(p.named, name, c))}
            onLoad={(n) => p.onState(updateConfig(p.state, c.id, { ...fromNamed(n, c.id) }))}
          />
        ))}
      </div>
      <ResultsTable configs={p.state.configs} results={results} />
      <p className="meta">
        Dégâts par coup moyen du combo de référence de chaque arme, hors défense de la quête, sans usure du tranchant.
      </p>
    </article>
  );
}
```


- [ ] **Step 3 : branchements**

`app/src/modules/monster/MonsterPage.tsx` : signature `({ db, id, onOpen, onCompare }: { db: GameDb; id: string; onOpen: (id: string) => void; onCompare?: (monsterId: string) => void })` ; sous le sous-titre :

```tsx
      {onCompare ? (
        <button className="link" data-testid="compare-monster" onClick={() => onCompare(data.id)}>Comparer sur ce monstre</button>
      ) : null}
```

`app/src/modules/routes.tsx` : `EntityPageContext` gagne `onCompareMonster: (monsterId: string) => void` ; le cas `monster` passe `onCompare={ctx.onCompareMonster}`.

`app/src/App.tsx` :
- imports : `ComparatorPage` (`./modules/comparator/ComparatorPage`), `DEFAULT_COMPARATOR, parseComparator, parseNamedConfigs` (`./domain/comparatorState`) ;
- après les autres `useGameJson` :

```tsx
  const [comparator, setComparator] = useGameJson(
    data.gameSettings, GAME_SETTING_KEYS.comparison, parseComparator, DEFAULT_COMPARATOR, data.notify);
  const [namedConfigs, setNamedConfigs] = useGameJson(
    data.gameSettings, GAME_SETTING_KEYS.namedConfigs, parseNamedConfigs, [] as NamedConfig[], data.notify);
  const openComparator = useCallback(() => setHistory((h) => push(h, { view: "comparator" })), []);
```

(`NamedConfig` importé en type ; pour éviter un nouveau tableau à chaque rendu, déclarer `const NO_NAMED: NamedConfig[] = [];` au niveau du module et le passer en défaut) ;
- `renderEntityPage({ …, onCompareMonster: (monsterId) => { setComparator({ ...comparator, monsterId, state: "normal" }); openComparator(); } })` ;
- vue :

```tsx
  else if (route.view === "comparator")
    content = <ComparatorPage db={data.gameDb} showHidden={data.settings.showHidden} state={comparator}
      onState={setComparator} named={namedConfigs} onNamed={setNamedConfigs} />;
```

- `<Sidebar … onComparator={openComparator} comparatorActive={route.view === "comparator"} />`.

`app/src/styles.css`, ajouter :

```css
.config-columns { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 10px; margin: 10px 0; }
.config-column { background: var(--panel); border-radius: 6px; padding: 8px 10px; display: flex; flex-direction: column; gap: 6px; }
.config-column input, .config-column select, .filters-row input, .filters-row select { background: var(--bg); color: var(--text); border: 1px solid var(--line); border-radius: 4px; padding: 4px 6px; font: inherit; }
.config-name { font-weight: 600; }
.config-column details summary { cursor: pointer; color: var(--accent); }
.config-column .check { display: block; font-size: 12px; }
.config-column .meta { color: var(--muted); font-size: 12px; margin: 0; }
.config-column .warn { color: #ffb4a8; font-size: 12px; margin: 0; }
.chip.sharp-0 { border-left: 4px solid #d33; } .chip.sharp-1 { border-left: 4px solid #e8892b; } .chip.sharp-2 { border-left: 4px solid #e8d32b; }
.chip.sharp-3 { border-left: 4px solid #4caf50; } .chip.sharp-4 { border-left: 4px solid #3f7fe0; } .chip.sharp-5 { border-left: 4px solid #eee; }
.chip.sharp-6 { border-left: 4px solid #b05fe0; }
.results td { cursor: pointer; }
.results td small { color: var(--muted); }
.results tr.average td { font-weight: 600; border-top: 2px solid var(--line); }
.results .detail-row td { cursor: default; color: var(--muted); font-size: 12px; text-align: left; }
```

- [ ] **Step 4 : vérifier**

Run: `npm test`, `npm run typecheck`, `npm run build` → PASS ; `npm run test:e2e` → PASS (tests existants). Vérifier aussi, à travers le harnais e2e ou un test e2e temporaire non commité : ouvrir le comparateur, choisir « Tetsucabra féroce », « Casca Daora · Volto-hache » ; le tableau affiche une ligne par partie.

- [ ] **Step 5 : commit**

```bash
git add app/src
git commit -m "feat(app): écran Comparateur de dégâts (configurations, tableau par partie, configurations nommées)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 7 : Vraie base, bout en bout et documentation

**Files:**
- Create: `app/tests/e2e/comparator.spec.ts`
- Modify: `app/tests/unit/realDb.test.ts`, `docs/superpowers/specs/2026-11-10-comparateur-degats-design.md` (section « Écarts d'implémentation »), `README.md`, `docs/roadmap.md`

- [ ] **Step 1 : vraie base**

Ajouter à `app/tests/unit/realDb.test.ts` (dans le `describe.skipIf` existant ; imports `loadDamageRules`, `loadWeapon`, `partHitzones`, `computeDamage`) :

```ts
  it("comparateur : Casca Daora contre Galvanisecte sur le Tetsucabra féroce", async () => {
    const rules = (await loadDamageRules(db))!;
    const monster = (await loadMonsterPage(db, "mh4u:monster:51"))!;
    const parts = partHitzones(monster.hitzones, "normal");
    const casca = (await loadWeapon(db, "mh4u:weapon:6705"))!;
    const galva = (await loadWeapon(db, "mh4u:weapon:6695"))!;
    const input = { sharpness: null, optionId: null, modifierIds: [] };
    const a = computeDamage(casca, input, parts, rules);
    const b = computeDamage(galva, input, parts, rules);
    if (!a.ok || !b.ok) throw new Error("calcul impossible");
    expect(a.attack).toBeCloseTo(648 / 3.6);
    expect(b.attack).toBeCloseTo(792 / 3.6);
    const head = parts.findIndex((p) => p.part === "Tête");
    // Glace 30 sur la tête contre eau 10 : la part élémentaire de la Casca Daora est plus forte.
    expect(a.parts[head].element).toBeGreaterThan(b.parts[head].element);
    expect(a.parts[head].total).toBeGreaterThan(0);
  });

  it("comparateur : un combo de référence par type de corps à corps", async () => {
    const rules = (await loadDamageRules(db))!;
    for (const t of MELEE_TYPES) expect(rules.combos.some((c) => c.weaponType === t && c.isReference)).toBe(true);
  });
```

(import `MELEE_TYPES` depuis `../../src/data/queries/weapon`). Calculer une fois à la main les dégâts de la Casca Daora et du Galvanisecte sur la tête (attaque réelle, combo de référence, tranchant max, hitzones 52 / glace 30 / eau 10) et noter le calcul et les valeurs dans le rapport.

- [ ] **Step 2 : bout en bout**

```ts
// app/tests/e2e/comparator.spec.ts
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

async function setup(page: Page) {
  await page.getByTestId("sidebar-comparator").click();
  await expect(page.getByTestId("comparator-page")).toBeVisible();
  await page.getByTestId("comparator-monster").fill("Tetsucabra féroce");
  await page.getByTestId("config-weapon").first().fill("Casca Daora · Volto-hache");
  await expect(page.getByTestId("results-table")).toBeVisible();
}

test("comparateur : monstre, deux armes, meilleure case, détail", async () => {
  const app = await launch();
  try {
    await setup(app.page);
    await app.page.getByTestId("config-duplicate").first().click();
    await expect(app.page.getByTestId("config-column")).toHaveCount(2);
    await app.page.getByTestId("config-weapon").nth(1).fill("Galvanisecte · Volto-hache");
    await expect(app.page.getByTestId("result-best").first()).toBeVisible();
    await app.page.getByTestId("result-best").first().click();
    await expect(app.page.getByTestId("result-detail")).toBeVisible();
  } finally {
    await app.close();
  }
});

test("comparateur : configuration nommée et mémorisation après redémarrage", async () => {
  const userDir = makeTempDir("mhapp-user-");
  let app = await launch(userDir);
  try {
    await setup(app.page);
    await app.page.getByTestId("config-save").first().click();
    await app.page.getByTestId("config-save-name").fill("VH glace anti-Tetsu");
    await app.page.getByTestId("config-save-confirm").click();
    await expect(app.page.getByTestId("config-load").first().locator("option", { hasText: "VH glace anti-Tetsu" })).toHaveCount(1);
  } finally {
    await app.close();
  }
  app = await launch(userDir);
  try {
    await app.page.getByTestId("sidebar-comparator").click();
    await expect(app.page.getByTestId("comparator-monster")).toHaveValue("Tetsucabra féroce");
    await expect(app.page.getByTestId("config-weapon").first()).toHaveValue("Casca Daora · Volto-hache");
    await expect(app.page.getByTestId("results-table")).toBeVisible();
    await app.page.getByTestId("config-add").click();
    await app.page.getByTestId("config-load").nth(1).selectOption("VH glace anti-Tetsu");
    await expect(app.page.getByTestId("config-name").nth(1)).toHaveValue("VH glace anti-Tetsu");
  } finally {
    await app.close();
  }
});

test("fiche monstre → « Comparer sur ce monstre »", async () => {
  const app = await launch();
  try {
    await app.page.keyboard.press("Control+K");
    await app.page.getByTestId("search-input").fill("tetsucabra feroce");
    await app.page.keyboard.press("Enter");
    await expect(app.page.getByTestId("entity-name")).toHaveText("Tetsucabra féroce");
    await app.page.getByTestId("compare-monster").click();
    await expect(app.page.getByTestId("comparator-monster")).toHaveValue("Tetsucabra féroce");
  } finally {
    await app.close();
  }
});
```

Run (dans `app/`) : `npm run test:e2e` → PASS (tous les tests).

- [ ] **Step 3 : documentation**

- Spec : ajouter `## Écarts d'implémentation` (écarts constatés, valeurs `estimate` principales et modificateurs écartés faute de source, d'après le rapport de la Task 2 ; les avertissements de la colonne remplacent la notification pour les modificateurs inconnus).
- README : section Comparateur (accès, limites affichées, où corriger un chiffre : `pipeline/rules/mh4u.yaml` puis `python -m pipeline build mh4u --offline`).
- Roadmap : sous-projet 2 « ✅ Terminé ».

- [ ] **Step 4 : vérification complète**

Run : `.venv/Scripts/python -m pytest pipeline -q` (racine) ; dans `app/` : `npm test`, `npm run typecheck`, `npm run test:e2e` → tout passe.

- [ ] **Step 5 : commit**

```bash
git add app/tests docs README.md
git commit -m "test: comparateur sur la vraie base et de bout en bout ; documentation

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

## Couverture de la spec (auto-relecture)

| Spec | Tâche |
|---|---|
| Périmètre : 11 armes de corps à corps, combo de référence, cases à cocher, monstre + état, configurations nommées | 2, 3, 5, 6 |
| 1. Fichier de règles sourcé, tables, validation au build, recherche des chiffres | 1, 2 |
| 2. Moteur : cumul, tranchant, éveil, double élément, statuts ignorés, formule par partie, dégâts fixes, sortie détaillée, limites | 3, 6 |
| 3. Écran : accès (barre latérale, fiche monstre), monstre et état, 1 à 4 colonnes, tranchant, option, modificateurs groupés et exclusifs, Dupliquer/Supprimer/Enregistrer/Charger, tableau avec meilleure case, détail, moyenne, mémorisation | 5, 6 |
| 4. Architecture (fichiers) | 1 à 6 |
| 5. Erreurs : arme introuvable, modificateurs inconnus, tranchant inconnu, badge estimation, hitzones inconnues, réglages illisibles | 3, 5, 6 |
| 6. Tests : moteur, pipeline, requêtes, vraie base, bout en bout | 1 à 7 |
