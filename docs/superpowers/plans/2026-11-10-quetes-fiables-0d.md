# Quêtes fiables (0d) — Plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Récompenses de quête issues de Kiranico (repli GHS), quêtes absentes de la version FR signalées (`not_in_fr`), monstres manquants ajoutés manuellement, document de lecture des données.

**Architecture:** Un nouveau module `pipeline/importers/mh4u/rewards.py` charge les récompenses depuis les pages quêtes Kiranico en cache. `ghs.py` n'insère plus les récompenses. L'importeur associe chaque quête à sa page Kiranico (vérification par identifiant) et applique les ajouts manuels de monstres avant le calcul de `drop_rank`.

**Tech Stack:** Python 3.14, sqlite3, PyYAML, pytest (`.venv`).

**Spec :** [docs/superpowers/specs/2026-11-10-quetes-fiables-design.md](../specs/2026-11-10-quetes-fiables-design.md)

## Global Constraints

- Windows, Git Bash, commandes lancées depuis `E:\Dev\MonsterHunterAppli`, interpréteur `.venv/Scripts/python`.
- Messages en français ; tests unitaires sans réseau.
- `schema_version` reste `2` : on ajoute seulement la colonne `quests.not_in_fr`, et aucune appli ne lit encore la base.
- Identifiant d'une récompense : `mh4u:qreward:{quest_id}:{slot}:{item_id}:{quantité}:{pourcentage}`, avec le suffixe `:{n}` à partir du deuxième doublon.
- Boîtes : Kiranico `A` → `A`, `B` → `B`, `C` → `sub` (section `reward_types` de `mappings/mh4u.yaml`).
- Une page Kiranico de quête n'est utilisée que si `js_vars.quest.id` vaut l'`_id` GHS de la quête. Sinon, on reprend les récompenses GHS de la quête (repli).
- Chaque message de commit se termine par `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Faits établis (2026-11-10)

- Page quête Kiranico : `js_vars.quest` contient `id` (= `_id` GHS), `monsters[]` et `items[]`. Chaque item porte `id`, `local_name` et `pivot` : `quest_id`, `item_id`, `quantity`, `percentage`, `type` ∈ A, B, C.
- La liste FR (`parse_quest_paths`) donne 569 chemins dans l'ordre GHS, dont 74 en doublon : les 72 quêtes « #N/A » ont le chemin `.../na`, et deux quêtes Guilde ★7 partagent `avance-rajang-enrage`.
- Quête 180 « Duel With the Devil » : la boîte C (Kiranico) contient l'objet 727 à 100 %, alors que la boîte Sub de GHS ne l'a pas.
- Quêtes 524 (« Hunt a Silver Rathalos ») et 525 (« Hunt a Gold Rathian ») : aucun monstre, ni dans GHS ni dans Kiranico. Kiranico a leurs récompenses, GHS n'en a aucune. Monstres GHS : Silver Rathalos `_id` 74, Gold Rathian `_id` 71.
- Les 12 quêtes nommées « #N/A » sur Kiranico FR (514–517, 521, 522, 552, 553, 561, 712–714 ; la 548 « Gravios May Cry » a bien un nom FR, identique à l'anglais) ont un nom et du contenu dans GHS.

---

### Task 1 : Récompenses de quête depuis Kiranico (repli GHS)

**Files:**
- Create: `pipeline/importers/mh4u/rewards.py`, `pipeline/tests/test_rewards.py`
- Modify: `pipeline/mappings/mh4u.yaml` (`reward_types`), `pipeline/importers/mh4u/mappings.py` (champ `reward_types`), `pipeline/importers/mh4u/ghs.py` (`quest_links` n'insère plus les récompenses), `pipeline/importers/mh4u/importer.py` (`fetch`, `load`, `crosscheck`), `pipeline/crosscheck.py` (`crosscheck_rewards`), `pipeline/validate.py` (avertissement « quête sans récompense »), `pipeline/tests/conftest.py`, et les tests qui utilisent les anciens identifiants `mh4u:qreward:<n>`

**Interfaces:**
- Produces:
  - `load_quest_rewards(out, pages: dict[int, dict | None], ghs: sqlite3.Connection, maps, report) -> None`. `pages` associe l'`_id` GHS de chaque quête importée à son objet `js_vars["quest"]` Kiranico, ou à `None` si la page est inutilisable.
  - `crosscheck_rewards(conn, ghs_rewards: dict[str, dict[tuple[str, str, int], int]], report)`. La clé de `ghs_rewards` est un id de quête ; sa valeur associe `(slot, item_id, quantité)` au pourcentage cumulé.
  - `Mh4uMappings.reward_types: dict[str, str]`.

- [ ] **Step 1 : YAML**

`mappings/mh4u.yaml` :

```yaml
reward_types:            # pivot.type des récompenses Kiranico → boîte du schéma
  A: A
  B: B
  C: sub
```

- [ ] **Step 2 : Tests (`test_rewards.py`)**

Ajouter dans `conftest.py` une fixture `kiranico_quests`. Elle reproduit les récompenses de la mini base GHS pour la quête 2 et ajoute un garanti dans la boîte C :

```python
def _r(item_id, name, pct, type_, qty=1, quest_id=2):
    return {"id": item_id, "local_name": name,
            "pivot": {"quest_id": quest_id, "item_id": item_id, "quantity": qty, "percentage": pct, "type": type_}}


@pytest.fixture
def kiranico_quests() -> dict[int, dict | None]:
    return {
        1: None,  # page non identifiable → repli GHS
        2: {"id": 2, "monsters": [], "items": [
            _r(1, "Éclat Rathalos", 100, "A"), _r(2, "Fouet Rathalos", 20, "A"),
            _r(3, "Minerai de fer (K)", 80, "C", qty=2), _r(1, "Éclat Rathalos", 100, "C"),
        ]},
        3: {"id": 3, "monsters": [], "items": []},
    }
```

La fixture `loaded` appelle `load_quest_rewards(out, kiranico_quests, ghs_conn, maps, report)` après `load_ghs`, et avant `load_kiranico_drops` et `compute_drop_ranks`.

Mettre à jour les tests qui utilisaient les identifiants GHS `mh4u:qreward:1` et `mh4u:qreward:3` :
- `mh4u:qreward:1` (quête 2, A, objet 1, ×1, 100 %) devient `mh4u:qreward:2:A:1:1:100` ;
- l'ancien `mh4u:qreward:3` (Sub, objet 3, ×2, 80 %) devient `mh4u:qreward:2:sub:3:2:80`.

Tests à écrire :

```python
def one(conn, sql, *args):
    return conn.execute(sql, args).fetchone()


def test_rewards_from_kiranico_with_slot_mapping(loaded):
    conn, _ = loaded
    rows = conn.execute("SELECT id, slot, item_id, quantity, percentage FROM quest_rewards "
                        "WHERE quest_id = 'mh4u:quest:2' ORDER BY id").fetchall()
    assert ("mh4u:qreward:2:sub:1:1:100", "sub", "mh4u:item:1", 1, 100) in rows
    assert ("mh4u:qreward:2:sub:3:2:80", "sub", "mh4u:item:3", 2, 80) in rows
    assert len(rows) == 4


def test_unidentifiable_page_falls_back_to_ghs(loaded, ghs_conn):
    conn, report = loaded
    ghs_count = ghs_conn.execute("SELECT COUNT(*) FROM quest_rewards WHERE quest_id = 1").fetchone()[0]
    assert one(conn, "SELECT COUNT(*) FROM quest_rewards WHERE quest_id = 'mh4u:quest:1'")[0] == ghs_count
    if ghs_count:
        assert any("mh4u:quest:1" in w for w in report.warnings)


def test_page_of_another_quest_is_not_used(loaded, maps, ghs_conn, kiranico_quests):
    conn, _ = loaded
    conn.execute("DELETE FROM quest_rewards")
    kiranico_quests[2] = dict(kiranico_quests[2], id=999)
    report = Report()
    load_quest_rewards(conn, kiranico_quests, ghs_conn, maps, report)
    ghs_rows = ghs_conn.execute("SELECT COUNT(*) FROM quest_rewards WHERE quest_id = 2").fetchone()[0]
    assert one(conn, "SELECT COUNT(*) FROM quest_rewards WHERE quest_id = 'mh4u:quest:2'")[0] == ghs_rows
    assert any("mh4u:quest:2" in w for w in report.warnings)


def test_unknown_reward_type_is_an_error(loaded, maps, ghs_conn, kiranico_quests):
    conn, _ = loaded
    conn.execute("DELETE FROM quest_rewards")
    kiranico_quests[2]["items"][0]["pivot"]["type"] = "Z"
    report = Report()
    load_quest_rewards(conn, kiranico_quests, ghs_conn, maps, report)
    assert any("« Z »" in e for e in report.errors)


def test_duplicate_reward_gets_suffix(loaded, maps, ghs_conn, kiranico_quests):
    conn, _ = loaded
    conn.execute("DELETE FROM quest_rewards")
    kiranico_quests[2]["items"].append(kiranico_quests[2]["items"][0])
    load_quest_rewards(conn, kiranico_quests, ghs_conn, maps, Report())
    assert one(conn, "SELECT 1 FROM quest_rewards WHERE id = 'mh4u:qreward:2:A:1:1:100:2'") is not None


def test_reward_crosscheck_reports_differences(loaded):
    conn, _ = loaded
    report = Report()
    crosscheck_rewards(conn, {"mh4u:quest:2": {("A", "mh4u:item:1", 1): 100, ("A", "mh4u:item:2", 1): 20,
                                                ("sub", "mh4u:item:3", 2): 80}}, report)
    assert any("mh4u:quest:2" in w and "sub" in w and "mh4u:item:1" in w for w in report.warnings)
```

(Imports : `from pipeline.importers.mh4u.rewards import load_quest_rewards`, `from pipeline.crosscheck import crosscheck_rewards`, `from pipeline.report import Report`.)

Dans `test_validate.py`, ajouter un test : après `DELETE FROM quest_rewards WHERE quest_id = 'mh4u:quest:2'`, `validate` produit un avertissement contenant « sans récompense » et `mh4u:quest:2`, et aucune erreur.

Run: `.venv/Scripts/python -m pytest pipeline/tests/test_rewards.py -v`. Expected: FAIL (`ModuleNotFoundError`).

- [ ] **Step 3 : Implémenter**

`pipeline/importers/mh4u/rewards.py` :

```python
"""Récompenses de quête depuis Kiranico (source principale), repli GHS si la page n'est pas identifiable."""
import sqlite3

from pipeline.report import Report

from .mappings import Mh4uMappings

GAME = "mh4u"
GHS_SLOTS = {"A": "A", "B": "B", "Sub": "sub"}


def _insert(out: sqlite3.Connection, seen: dict[str, int], quest_id: int, slot: str, item_id: int, quantity,
            percentage) -> None:
    base = f"{GAME}:qreward:{quest_id}:{slot}:{item_id}:{quantity}:{percentage}"
    seen[base] = seen.get(base, 0) + 1
    reward_id = base if seen[base] == 1 else f"{base}:{seen[base]}"
    out.execute("INSERT INTO quest_rewards (id, quest_id, slot, item_id, percentage, quantity) "
                "VALUES (?, ?, ?, ?, ?, ?)",
                (reward_id, f"{GAME}:quest:{quest_id}", slot, f"{GAME}:item:{item_id}", percentage, quantity))


def load_quest_rewards(out: sqlite3.Connection, pages: dict[int, dict | None], ghs: sqlite3.Connection,
                       maps: Mh4uMappings, report: Report) -> None:
    imported = {int(row_id.rsplit(":", 1)[1]) for (row_id,) in out.execute("SELECT id FROM quests")}
    seen: dict[str, int] = {}
    for quest_id in sorted(imported):
        page = pages.get(quest_id)
        if page is not None and page.get("id") == quest_id:
            for entry in page.get("items", []):
                pivot = entry["pivot"]
                slot = maps.reward_types.get(pivot["type"])
                if slot is None:
                    report.error(f"Type de récompense Kiranico inconnu « {pivot['type']} » "
                                 f"({GAME}:quest:{quest_id}, objet {entry['id']})")
                    continue
                _insert(out, seen, quest_id, slot, entry["id"], pivot["quantity"], pivot["percentage"])
            continue
        rows = ghs.execute("SELECT reward_slot, item_id, stack_size, percentage FROM quest_rewards "
                           "WHERE quest_id = ? ORDER BY _id", (quest_id,)).fetchall()
        for slot, item_id, quantity, percentage in rows:
            if slot not in GHS_SLOTS:
                report.error(f"Emplacement de récompense GHS inconnu « {slot} » ({GAME}:quest:{quest_id})")
                continue
            _insert(out, seen, quest_id, GHS_SLOTS[slot], item_id, quantity, percentage if percentage != "" else None)
        if rows:
            out.execute("INSERT OR IGNORE INTO sources (table_name, row_id, source, ref) VALUES (?, ?, 'ghs', ?)",
                        ("quests", f"{GAME}:quest:{quest_id}", "quest_rewards"))
            report.warn(f"Récompenses reprises de GHS : {GAME}:quest:{quest_id} (page Kiranico non identifiable)",
                        "Récompenses : repli GHS")
    out.commit()
```

Dans `ghs.py`, `quest_links` n'insère plus de récompenses (supprimer la boucle `quest_rewards` et `SLOT_CODES` s'il n'est plus utilisé). Les monstres et les prérequis restent.

Dans `crosscheck.py`, ajouter `crosscheck_rewards`, sur le modèle de `crosscheck_drops` : cumuler par (slot, item, quantité) côté base, en se limitant aux quêtes **sans** ligne `sources` (`ghs`, `quest_rewards`), puis comparer avec `ghs_rewards`. Chaque écart produit un avertissement, catégorie `"Vérification croisée : récompenses"`, au format `f"Divergence récompense {quest_id} / {slot} / {item_id} ×{qty} : GHS {a} / Kiranico {b}"`. Terminer par une note `f"Vérif. croisée récompenses : {n} quêtes comparées, {_plural(diffs, 'divergence')}"`.

Dans `validate.py`, ajouter un avertissement (catégorie `"Quêtes sans récompense"`) pour chaque quête sans aucune ligne dans `quest_rewards` : `f"Quête sans récompense : {quest_id} « {name_en} »"`.

Dans `importer.py` :
- `fetch` : récupérer `paths = parse_quest_paths(self.client.get(PAGES["quests_fr"]))` et faire `self.client.get(path)` pour **chaque** chemin, après avoir dédoublonné avec `dict.fromkeys(paths)`. On remplace ainsi le seul téléchargement des quêtes Caravane ★6/★10.
- `load` : après `load_ghs`, construire `pages`. On associe la liste GHS complète des `_id` (`SELECT _id FROM quests ORDER BY _id` sur la base GHS) aux chemins, position par position. Pour chaque quête importée :
  - `page = parse_js_vars(self.client.get(path)).get("quest")` ;
  - si `KiranicoCacheMiss` ou `ValueError` est levé, la valeur est `None`.

  Appeler ensuite `load_quest_rewards(conn, pages, ghs, self.maps, report)` avant `load_kiranico_drops`. Garder `ghs` ouvert jusque-là.
- `crosscheck` : construire `ghs_rewards` depuis `quest_rewards` GHS (slot via `GHS_SLOTS`, valeur `int(pct or 0)`), puis appeler `crosscheck_rewards`.

Run: `.venv/Scripts/python -m pytest -q`. Expected: tous les tests unitaires passent. Les tests réels peuvent échouer tant que la base n'est pas régénérée par Task 3 : les signaler sans les modifier.

- [ ] **Step 4 : Commit**

```bash
git add pipeline
git commit -m "feat(pipeline): récompenses de quête depuis Kiranico, repli GHS" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2 : Quêtes absentes de la version FR, ajouts manuels de monstres, objectif sans monstre

**Files:**
- Modify: `pipeline/schema/game_schema.sql` (`quests.not_in_fr`), `pipeline/importers/mh4u/ghs.py` (`quests`), `pipeline/corrections.py` (`Corrections.quest_monster_additions`), `pipeline/corrections/mh4u.yaml`, `pipeline/importers/mh4u/drops.py` (`apply_quest_monster_additions`), `pipeline/importers/mh4u/importer.py` (`load`), `pipeline/validate.py`
- Test: `pipeline/tests/test_ghs_loader.py`, `pipeline/tests/test_corrections.py`, `pipeline/tests/test_drops.py`, `pipeline/tests/test_validate.py`

**Interfaces:**
- Produces: `Corrections.quest_monster_additions: list[dict]` (clés `quest_id`, `monster_id`, `quantity`, `comment`), `apply_quest_monster_additions(out, additions: list[dict], report) -> None` dans `drops.py`.

- [ ] **Step 1 : Schéma**

Dans `quests`, ajouter `not_in_fr INTEGER NOT NULL DEFAULT 0`.

- [ ] **Step 2 : Tests**

- `test_ghs_loader.py` : la quête 3 de la fixture (Event, `QuestRow` sans nom) a `not_in_fr = 1`, `name_fr = name_en`. Le rapport contient un avertissement de catégorie « Quêtes absentes de la version FR » qui cite `mh4u:quest:3`, et **aucun** avertissement « Nom FR manquant » pour `mh4u:quest:3`. La quête 2 a `not_in_fr = 0`.
- `test_corrections.py` : `load_corrections` lit `quest_monster_additions` (liste vide si la section est absente).
- `test_drops.py` :

```python
from pipeline.importers.mh4u.drops import apply_quest_monster_additions


def test_quest_monster_addition_inserts_link(loaded):
    conn, _ = loaded
    report = Report()
    apply_quest_monster_additions(conn, [{"quest_id": "mh4u:quest:1", "monster_id": "mh4u:monster:72",
                                          "quantity": 1, "comment": "objectif"}], report)
    assert report.errors == []
    assert one(conn, "SELECT quantity, unstable FROM quest_monsters WHERE quest_id = 'mh4u:quest:1'") == (1, 0)


def test_quest_monster_addition_errors(loaded):
    conn, _ = loaded
    report = Report()
    apply_quest_monster_additions(conn, [
        {"quest_id": "mh4u:quest:999", "monster_id": "mh4u:monster:72", "quantity": 1, "comment": ""},
        {"quest_id": "mh4u:quest:2", "monster_id": "mh4u:monster:72", "quantity": 1, "comment": ""},
    ], report)
    assert any("mh4u:quest:999" in e for e in report.errors)
    assert any("déjà" in e and "mh4u:quest:2" in e for e in report.errors)
```

- `test_validate.py` : avec `UPDATE quests SET goal_en = 'Hunt a Rathalos' WHERE id = 'mh4u:quest:1'`, la quête 1 (sans monstre) déclenche un avertissement contenant « objectif » et `mh4u:quest:1`.

Run: FAIL attendu.

- [ ] **Step 3 : Implémenter**

- `ghs.quests` : quand la liste Kiranico est alignée et que `kiranico.name` est `None`, alors :
  - `not_in_fr = 1` ;
  - `name_fr = name` (anglais) ;
  - insérer une ligne `sources` (`fallback_en`, `name_fr`) ;
  - `report.warn(f"Quête absente de la version FR : {row_id} « {name} »", "Quêtes absentes de la version FR")`.

  Ne **pas** passer par `name_fr()` pour ces quêtes, sinon elles seraient comptées dans « Noms FR manquants ».
- `corrections.py` : champ `quest_monster_additions: list[dict] = field(default_factory=list)`, lu depuis `raw.get("quest_monster_additions") or []`.
- `drops.py` :

```python
def apply_quest_monster_additions(out: sqlite3.Connection, additions: list[dict], report: Report) -> None:
    for entry in additions:
        quest_id, monster_id = entry["quest_id"], entry["monster_id"]
        if out.execute("SELECT 1 FROM quests WHERE id = ?", (quest_id,)).fetchone() is None or \
                out.execute("SELECT 1 FROM monsters WHERE id = ?", (monster_id,)).fetchone() is None:
            report.error(f"Ajout de monstre invalide : quête ou monstre inconnu ({quest_id}, {monster_id})")
            continue
        if out.execute("SELECT 1 FROM quest_monsters WHERE quest_id = ? AND monster_id = ?",
                       (quest_id, monster_id)).fetchone() is not None:
            report.error(f"Ajout de monstre inutile : lien déjà présent ({quest_id}, {monster_id})")
            continue
        out.execute("INSERT INTO quest_monsters (quest_id, monster_id, quantity, unstable) VALUES (?, ?, ?, 0)",
                    (quest_id, monster_id, entry.get("quantity", 1)))
        out.execute("INSERT OR IGNORE INTO sources (table_name, row_id, source, ref) VALUES (?, ?, 'manual', ?)",
                    ("quest_monsters", f"{quest_id}|{monster_id}", entry.get("comment", "")))
    out.commit()
```

- `importer.load` : charger `load_corrections(self.pipeline_dir / "corrections" / "mh4u.yaml").quest_monster_additions` et appeler `apply_quest_monster_additions` juste avant `compute_drop_ranks`.
- `validate.py` : avertissement (catégorie `"Quêtes sans monstre"`) pour chaque quête dont `goal_en` commence par `Hunt`, `Slay` ou `Capture` et qui n'a aucune ligne `quest_monsters` : `f"Objectif de chasse sans monstre : {quest_id} « {goal_en} »"`.
- `corrections/mh4u.yaml` :

```yaml
quest_monster_additions:   # liens quête → monstre absents de GHS et de Kiranico, déduits de l'objectif
  - {quest_id: "mh4u:quest:524", monster_id: "mh4u:monster:74", quantity: 1, comment: "Tower of Trouble : « Hunt a Silver Rathalos »"}
  - {quest_id: "mh4u:quest:525", monster_id: "mh4u:monster:71", quantity: 1, comment: "Royal Restoration : « Hunt a Gold Rathian »"}
```

Run: `.venv/Scripts/python -m pytest -q`. Expected: les tests unitaires passent (même remarque que Task 1 sur les tests réels).

- [ ] **Step 4 : Commit**

```bash
git add pipeline
git commit -m "feat(pipeline): quêtes absentes de la version FR, ajouts manuels de monstres" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3 : Document de lecture, téléchargement, build réel et valeurs de référence

**Files:**
- Create: `pipeline/schema/LIRE_LES_DONNEES.md`
- Modify: `pipeline/tests/test_real_mh4u.py`, `pipeline/tests/golden/mh4u.yaml`

- [ ] **Step 1 : Téléchargement et build**

Run: `.venv/Scripts/python -m pipeline fetch mh4u` (≈ 9 minutes : ~450 nouvelles pages de quêtes, timeout Bash de 600000 ms ; relancer si besoin, le cache évite de tout retélécharger).
Run: `.venv/Scripts/python -m pipeline build mh4u --offline`. Expected : `0 erreur(s)`.

Relever dans `data/mh4u.report.md` :
- le nombre de quêtes en « Récompenses : repli GHS » (on attend les 12 quêtes `not_in_fr`, dont les pages FR sont `/na`, plus les deux quêtes Rajang en doublon, sauf si leur page correspond) ;
- « Quêtes absentes de la version FR » (12) ;
- « Quêtes sans récompense » ;
- « Quêtes sans monstre » ;
- la note de vérification croisée des récompenses.

Une quête réelle sans récompense dans **les deux** sources est signalée dans le rapport de tâche, sans être corrigée.

- [ ] **Step 2 : Tests réels**

Ajouter à `test_real_mh4u.py` :

```python
def test_duel_with_the_devil_sub_box_has_guaranteed_item(db):
    assert db.execute("SELECT percentage FROM quest_rewards WHERE quest_id = 'mh4u:quest:180' AND slot = 'sub' "
                      "AND item_id = 'mh4u:item:727' AND percentage = 100").fetchone() is not None


def test_completed_quests_have_monster_and_rewards(db):
    for quest_id, monster_id in (("mh4u:quest:524", "mh4u:monster:74"), ("mh4u:quest:525", "mh4u:monster:71")):
        assert db.execute("SELECT drop_rank FROM quest_monsters WHERE quest_id = ? AND monster_id = ?",
                          (quest_id, monster_id)).fetchone()[0] is not None
        assert db.execute("SELECT COUNT(*) FROM quest_rewards WHERE quest_id = ?", (quest_id,)).fetchone()[0] > 0


def test_not_in_fr_quests(db):
    ids = {r[0] for r in db.execute("SELECT id FROM quests WHERE not_in_fr = 1")}
    assert ids == {f"mh4u:quest:{n}" for n in (514, 515, 516, 517, 521, 522, 552, 553, 561, 712, 713, 714)}
```

Ajouter aussi :
- `test_no_quest_without_rewards` : aucune quête sans récompense. Si l'étape 1 en révèle qui n'ont de récompenses dans aucune source, les lister explicitement comme exceptions dans le test, avec un commentaire.
- `test_reward_ids_are_stable_format` : tous les `quest_rewards.id` commencent par `mh4u:qreward:` et ont au moins 7 segments séparés par `:`.

- [ ] **Step 3 : Document**

`pipeline/schema/LIRE_LES_DONNEES.md`, rédigé en français, avec une section par point :
1. **Drops** : jointure `quest_monsters.drop_rank = monster_drops.rank`, jamais `quests.rank`. `SUM(percentage)` par (monstre, rang, condition, objet), car un même objet peut apparaître plusieurs fois avec des quantités différentes. Chaque tirage (monstre, rang, condition) fait 100 %. Filtres par `condition_kind`. `quest_monsters.quantity` (nombre de monstres) et `unstable` (intrus non garanti).
2. **Récompenses de quête** : boîtes `A`, `B`, `sub`. Une boîte contient des objets garantis (100 %) et un tirage aléatoire : la somme d'une boîte peut dépasser 100. Afficher garanti et aléatoire séparément.
3. **Récolte** : jointure `gathering_points.location_id = quests.location_id` et `gathering_points.rank = quests.rank`. Les `percentage` vides ou à 0 sont à ignorer. Certaines zones n'ont aucune donnée de récolte.
4. **Valeurs vides** : `NULL` = inconnu, à afficher « — », jamais 0. C'est le cas des hitzones de Fatalis rouge et de Fatalis ancien.
5. **Masqués par défaut** : `jp_only = 1` (objets, armes, armures, joyaux) et `quests.not_in_fr = 1`.
6. **Vocabulaires** : renvoi à `pipeline/mappings/<jeu>.yaml` (`vocabularies`).
7. **Identifiants** : stables d'un build à l'autre (`<jeu>:<type>:<id source>`). Les données utilisateur de l'appli référencent des objets, monstres, quêtes et armes, **jamais** des drops ni des récompenses, dont l'identifiant dépend du contenu.

- [ ] **Step 4 : Suite complète et commit**

Run: `.venv/Scripts/python -m pytest -q` et `.venv/Scripts/python -m pytest -m real -q`. Expected : tous les tests passent.

```bash
git add pipeline
git commit -m "docs+test(pipeline): lecture des données, valeurs de référence 0d" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```
