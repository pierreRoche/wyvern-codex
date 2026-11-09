# Qualité des données MH4U (0c) — Plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Passer la base MH4U en schéma v2 avec des drops issus de Kiranico, un rang de drop par quête, le contenu japonais marqué, les quêtes vides exclues, les points de récolte, et une vérification croisée complète.

**Architecture:** On étend le pipeline existant (`pipeline/`) sans le restructurer. Les drops quittent `ghs.py` pour un nouveau module `importers/mh4u/drops.py` alimenté par les pages monstres Kiranico déjà en cache. Les vocabulaires propres au jeu passent des CHECK SQL vers `mappings/mh4u.yaml`, et la validation les contrôle.

**Tech Stack:** Python 3.14, sqlite3, PyYAML, pytest (environnement `.venv` existant).

**Spec :** [docs/superpowers/specs/2026-11-09-qualite-donnees-design.md](../specs/2026-11-09-qualite-donnees-design.md)

## Global Constraints

- Plateforme : Windows, Git Bash. Toutes les commandes se lancent depuis la racine `E:\Dev\MonsterHunterAppli`, avec l'interpréteur `.venv/Scripts/python`.
- `SCHEMA_VERSION` passe à `2`.
- Messages du rapport et des erreurs en français.
- Les tests unitaires n'accèdent jamais au réseau. Les sources réelles sont déjà téléchargées (`pipeline/sources/mh4u/`, ignoré par git).
- Identifiant d'un drop : `mh4u:drop:{monster_id}:{rang}:{method_id}:{item_id}:{quantité}`. Si un doublon existe, on ajoute `:{n}` à partir du deuxième.
- Correspondance Kiranico ↔ GHS **par identifiant** : les `id` Kiranico des objets, monstres et quêtes valent les `_id` GHS (vérifié le 2026-11-09 sur les 4 336 drops, 106 monstres et la quête 180). Ce choix remplace la correspondance par nom FR envisagée dans la spec : il est plus fiable et évite les 38 noms ambigus. Le nom FR sert seulement de contrôle (avertissement en cas d'écart).
- Codes de condition : on garde les codes actuels, dérivés des libellés GHS (`body_carve`, `tail_carve`, `break_head`…), pour que les valeurs de référence restent valables.
- Empreinte GHS attendue : `462a97adcf034f428f5fa416fbb82a01fee01288`.
- Chaque message de commit se termine par la ligne `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Faits établis (2026-11-09)

- Kiranico, page monstre : `js_vars.monster` contient `id` et `items[]`. Chaque entrée porte `id` (objet), `local_name` (nom FR) et `pivot` : `item_id`, `quantity`, `percentage`, `rank_id` (1 = `LR`, 2 = `HR`, 3 = `G`), `monsteritemmethod_id` et `monsteritemmethod.local_name` (libellé FR, parfois vide).
- On compte 4 336 drops, et les 1 245 tirages (monstre, rang, méthode) font tous 100 %. 94 couples (monstre, rang, méthode, objet) apparaissent en double, avec des quantités différentes. 52 méthodes sont utilisées (voir Task 3).
- Kiranico, page quête : `js_vars.quest` contient `id` (= `_id` GHS), `rank_id`, `monsters[]` et `items[]`. `items[]` correspond aux récompenses de quête, avec `pivot.type` ∈ A, B, C.
- La liste FR des quêtes donne, dans l'ordre GHS, les liens `/fr/mh4u/qu%C3%AAte/<hub>/<étoiles>/<slug>`.
- La table GHS `gathering` a les colonnes `_id, item_id, location_id, area ('Camp', 'Area N'), site ('Fish', 'Gather', 'Bug', 'Mine'), rank, quantity, percentage` (7 419 lignes).
- 60 quêtes GHS ont `name = ''` et `goal = ''`. Ce sont toutes des quêtes Événement, sans récompense ni monstre.
- MHGU confirme les hitzones foudre/glace : Fatalis foudre 5, glace 10 (Kiranico juste) ; Diablos et Zinogre comme GHS.

## Structure des fichiers

```
pipeline/report.py                       (modifié) avertissements catégorisés
pipeline/kiranico/client.py              (modifié) refuse les pages vides
pipeline/kiranico/parse.py               (modifié) parse_quest_paths()
pipeline/schema/__init__.py              (modifié) SCHEMA_VERSION = 2
pipeline/schema/game_schema.sql          (modifié) schéma v2
pipeline/mappings/mh4u.yaml              (modifié) vocabularies, kiranico_methods, gathering, ghs_sha1
pipeline/importers/mh4u/mappings.py      (modifié) champs et méthodes associés
pipeline/importers/mh4u/drops.py         (nouveau) drops Kiranico + drop_rank
pipeline/importers/mh4u/ghs.py           (modifié) sans drops ; state_fr, jp_only, quêtes vides, récolte
pipeline/importers/mh4u/importer.py      (modifié) pages monstres/quêtes, sha1, vocabulaires
pipeline/validate.py                     (modifié) vocabulaires
pipeline/crosscheck.py                   (modifié) hitzones multi-états, drops
pipeline/build.py                        (modifié) vocabulaires, row_counts
pipeline/corrections/mh4u.yaml           (modifié) Fatalis ; Gogmazios retiré ; quêtes vides retirées
pipeline/tests/...                       nouveaux tests + mises à jour
pipeline/tests/fixtures/kiranico/        (nouveau) pages réelles raccourcies
```

---

### Task 1 : Rapport catégorisé et client Kiranico plus strict

**Files:**
- Modify: `pipeline/report.py`, `pipeline/kiranico/client.py`, `pipeline/validate.py` (`_drop_sums`), `pipeline/crosscheck.py` (les `report.warn`), `pipeline/importers/mh4u/ghs.py` (`int_field`, fin de `run`)
- Test: `pipeline/tests/test_report.py`, `pipeline/tests/test_kiranico_client.py`

**Interfaces:**
- Produces: `Report.warn(msg: str, category: str = "Divers")`. `to_markdown` regroupe les avertissements par catégorie, avec une sous-section `### {catégorie} ({n})` par catégorie, dans l'ordre de première apparition. Exception `KiranicoBadPage(Exception)` dans `client.py`.

- [ ] **Step 1 : Tests**

Ajouter à `pipeline/tests/test_report.py` :

```python
def test_warnings_are_grouped_by_category():
    report = Report()
    report.warn("a1", "Noms FR manquants")
    report.warn("b1")
    report.warn("a2", "Noms FR manquants")
    md = report.to_markdown("R")
    assert "## Avertissements (3)" in md
    assert "### Noms FR manquants (2)" in md and "### Divers (1)" in md
    assert md.index("### Noms FR manquants") < md.index("- a2") < md.index("### Divers")
    assert report.warnings == ["a1", "b1", "a2"]
```

Dans `pipeline/tests/test_kiranico_client.py` :
- `FakeHttp.__call__` renvoie `"<html><p>Qu\u00eate</p></html>".encode("utf-8")`. Les deux assertions `== "<p>Quête</p>"` deviennent `== "<html><p>Quête</p></html>"`.
- Ajouter :

```python
from pipeline.kiranico.client import KiranicoBadPage


def test_empty_or_non_html_page_is_rejected_and_not_cached(tmp_path):
    for body in (b"", b"   ", b"Too Many Requests"):
        client = KiranicoClient(tmp_path, http_get=lambda url, b=body: b, sleep=lambda s: None)
        with pytest.raises(KiranicoBadPage):
            client.get("/x")
        assert not client.cache_path("/x").exists()
```

- [ ] **Step 2 : Vérifier l'échec**

Run: `.venv/Scripts/python -m pytest pipeline/tests/test_report.py pipeline/tests/test_kiranico_client.py -v`
Expected: FAIL (`TypeError: warn() takes 2 positional arguments` et `ImportError: KiranicoBadPage`)

- [ ] **Step 3 : Implémenter**

`pipeline/report.py` : remplacer la classe par :

```python
@dataclass
class Report:
    errors: list[str] = field(default_factory=list)
    warnings: list[str] = field(default_factory=list)
    notes: list[str] = field(default_factory=list)
    warning_categories: list[str] = field(default_factory=list)

    def error(self, msg: str) -> None:
        self.errors.append(msg)

    def warn(self, msg: str, category: str = "Divers") -> None:
        self.warnings.append(msg)
        self.warning_categories.append(category)

    def note(self, msg: str) -> None:
        self.notes.append(msg)

    @property
    def ok(self) -> bool:
        return not self.errors

    def _warning_lines(self) -> list[str]:
        groups: dict[str, list[str]] = {}
        for msg, category in zip(self.warnings, self.warning_categories):
            groups.setdefault(category, []).append(msg)
        lines: list[str] = []
        for category, items in groups.items():
            lines += [f"### {category} ({len(items)})", ""] + [f"- {item}" for item in items] + [""]
        return lines

    def to_markdown(self, title: str) -> str:
        lines = [f"# {title}", "", f"## Erreurs ({len(self.errors)})", ""]
        lines += [f"- {e}" for e in self.errors] + [""]
        lines += [f"## Avertissements ({len(self.warnings)})", ""] + self._warning_lines()
        lines += [f"## Notes ({len(self.notes)})", ""] + [f"- {n}" for n in self.notes] + [""]
        return "\n".join(lines)
```

`pipeline/kiranico/client.py` :
- ajouter `class KiranicoBadPage(Exception): """Réponse vide ou non HTML : jamais mise en cache."""` ;
- dans `get`, juste après `data = self._http_get(BASE_URL + path)` et `self._last_request = self._clock()`, insérer :

```python
        if not data.strip() or b"<html" not in data[:4096].lower():
            raise KiranicoBadPage(f"Page Kiranico vide ou non HTML : {path}")
```

Catégoriser les avertissements existants (2e argument de `report.warn`) :
- `validate._drop_sums` → `"Sommes des tirages"` ;
- `crosscheck.crosscheck_weapons` → `"Vérification croisée : armes"`, et `crosscheck_hitzones` → `"Vérification croisée : hitzones"` ;
- `ghs._Loader.int_field` → `"Valeurs numériques invalides"` ;
- les avertissements de noms FR en fin de `_Loader.run` → `"Noms FR manquants"`.

- [ ] **Step 4 : Vérifier**

Run: `.venv/Scripts/python -m pytest -q`
Expected: tous les tests passent.

- [ ] **Step 5 : Commit**

```bash
git add pipeline/report.py pipeline/kiranico/client.py pipeline/validate.py pipeline/crosscheck.py pipeline/importers/mh4u/ghs.py pipeline/tests/test_report.py pipeline/tests/test_kiranico_client.py
git commit -m "feat(pipeline): rapport catégorisé, pages Kiranico vides refusées" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2 : Schéma v2 et vocabulaires par jeu

**Files:**
- Modify: `pipeline/schema/game_schema.sql`, `pipeline/schema/__init__.py`, `pipeline/mappings/mh4u.yaml`, `pipeline/importers/mh4u/mappings.py`, `pipeline/importers/mh4u/ghs.py` (`weaknesses`), `pipeline/importers/mh4u/importer.py`, `pipeline/validate.py`, `pipeline/build.py`
- Test: `pipeline/tests/test_schema.py`, `pipeline/tests/test_validate.py`, `pipeline/tests/test_mappings.py`, `pipeline/tests/test_ghs_loader.py`, `pipeline/tests/test_build.py`

**Interfaces:**
- Produces:
  - `SCHEMA_VERSION = 2` ;
  - `Mh4uMappings.vocabularies: dict[str, list[str]]` ;
  - `Mh4uImporter.vocabularies() -> dict[str, list[str]]` ;
  - `validate(conn, allowed_missing_fr, report, vocabularies: dict[str, list[str]] | None = None)` ;
  - constante `VOCABULARY_COLUMNS` dans `validate.py`.

- [ ] **Step 1 : Schéma**

Dans `pipeline/schema/game_schema.sql` :
- retirer les CHECK de `quests.hub`, `quests.category`, `quests.rank`, `monster_drops.rank` et `quest_rewards.slot` (garder `TEXT NOT NULL`) ;
- `items` et `quests` : ajouter `extra TEXT NOT NULL DEFAULT '{}'` ;
- `items`, `weapons`, `armor`, `decorations` : ajouter `jp_only INTEGER NOT NULL DEFAULT 0` ;
- `monster_drops` : ajouter `condition_kind TEXT` après `condition_fr` ;
- `quest_monsters` : ajouter `drop_rank TEXT` ;
- `monster_weakness` : ajouter `state_fr TEXT` après `state` ;
- ajouter la table :

```sql
CREATE TABLE gathering_points (
  id TEXT PRIMARY KEY,
  location_id TEXT NOT NULL REFERENCES locations(id),
  area_fr TEXT NOT NULL,
  area_en TEXT NOT NULL,
  kind TEXT NOT NULL,
  kind_fr TEXT,
  rank TEXT NOT NULL,
  item_id TEXT NOT NULL REFERENCES items(id),
  percentage INTEGER,
  quantity INTEGER
);
CREATE INDEX idx_gathering_item ON gathering_points(item_id);
```

Mettre à jour le commentaire d'en-tête (« version 2 ») et `SCHEMA_VERSION = 2`.

- [ ] **Step 2 : Vocabulaires**

Ajouter en tête de `pipeline/mappings/mh4u.yaml` :

```yaml
vocabularies:            # valeurs autorisées, contrôlées par la validation (erreur sinon)
  hub: [caravan, guild, event]
  category: [normal, key, urgent]
  rank: [LR, HR, G]
  slot: [A, B, sub]
  condition_kind: [carve, break, capture, shiny, reward, other]
  gathering_kind: [fish, gather, bug, mine]
```

`Mh4uMappings` : nouveau champ `vocabularies: dict[str, list[str]]`, chargé depuis `raw["vocabularies"]`.

`pipeline/validate.py` :

```python
VOCABULARY_COLUMNS = (  # (table, colonne, vocabulaire)
    ("quests", "hub", "hub"), ("quests", "category", "category"), ("quests", "rank", "rank"),
    ("monster_drops", "rank", "rank"), ("monster_drops", "condition_kind", "condition_kind"),
    ("quest_monsters", "drop_rank", "rank"), ("quest_rewards", "slot", "slot"),
    ("gathering_points", "rank", "rank"), ("gathering_points", "kind", "gathering_kind"),
)


def _vocabularies(conn: sqlite3.Connection, vocabularies: dict[str, list[str]], report: Report) -> None:
    for table, column, vocab in VOCABULARY_COLUMNS:
        allowed = vocabularies.get(vocab)
        if allowed is None:
            continue
        marks = ", ".join("?" for _ in allowed)
        rows = conn.execute(f'SELECT DISTINCT "{column}" FROM "{table}" WHERE "{column}" IS NOT NULL '
                            f'AND "{column}" NOT IN ({marks})', allowed)
        for (value,) in rows:
            report.error(f"Valeur hors vocabulaire « {value} » : {table}.{column} (attendu : {', '.join(allowed)})")
```

`validate(...)` reçoit un paramètre `vocabularies: dict[str, list[str]] | None = None` et appelle `_vocabularies(conn, vocabularies or {}, report)` juste après `_labels`.

`Mh4uImporter.vocabularies(self) -> dict[str, list[str]]` renvoie `self.maps.vocabularies`. Dans `build_game`, on passe `vocabularies=getattr(importer, "vocabularies", dict)()` à `validate`. On ajoute `"gathering_points"` à `ROW_COUNT_TABLES`, et `vocabularies()` au Protocol `Importer` de `importers/base.py`, avec une docstring.

`ghs._Loader.weaknesses` : `state, state_fr = self.maps.state(state)`, puis insérer `"state": state, "state_fr": state_fr`. Ajouter `("monster_weakness", "state_fr", "state")` à `REQUIRED_LABELS`.

- [ ] **Step 3 : Tests**

- `test_schema.py` :
  - `SCHEMA_VERSION == 2` ;
  - `"gathering_points"` ajouté à `EXPECTED_TABLES` ;
  - `test_game_specific_values_are_not_sql_checks` : on peut insérer une quête `hub='village'` sans IntegrityError (insérer d'abord une location).
- `test_mappings.py` : `test_vocabularies_loaded`, qui vérifie `maps.vocabularies["rank"] == ["LR", "HR", "G"]`.
- `test_validate.py` :

```python
VOCAB = {"hub": ["caravan", "guild", "event"], "rank": ["LR", "HR", "G"]}


def test_value_outside_vocabulary_is_an_error(loaded):
    conn, _ = loaded
    conn.execute("UPDATE quests SET hub = 'village' WHERE id = 'mh4u:quest:2'")
    report = Report()
    validate(conn, set(), report, VOCAB)
    assert any("village" in e and "quests.hub" in e for e in report.errors)


def test_clean_fixture_respects_vocabularies(loaded, maps):
    conn, _ = loaded
    report = Report()
    validate(conn, set(), report, maps.vocabularies)
    assert report.errors == []
```

- `test_ghs_loader.py` : la faiblesse `mh4u:weakness:1` a `state_fr = "Normal"`.
- `test_build.py` : `FakeImporter` gagne `def vocabularies(self): return {"rank": ["LR", "HR", "G"]}`.

Run: `.venv/Scripts/python -m pytest -q`
Expected: d'abord des échecs (schéma, vocabulaires, `state_fr`), puis tous les tests passent après l'implémentation.

- [ ] **Step 4 : Commit**

```bash
git add pipeline
git commit -m "feat(pipeline): schéma v2 et vocabulaires contrôlés par jeu" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3 : Table des méthodes de drop Kiranico

**Files:**
- Modify: `pipeline/mappings/mh4u.yaml`, `pipeline/importers/mh4u/mappings.py`
- Test: `pipeline/tests/test_mappings.py`

**Interfaces:**
- Produces: `KiranicoMethod(code: str, kind: str, fr: str)` (frozen dataclass), `Mh4uMappings.kiranico_methods: dict[int, KiranicoMethod]`, `Mh4uMappings.method(method_id: int, label_fr: str) -> tuple[str, str, str] | None` → `(code, kind, libellé FR)`, avec le libellé Kiranico s'il est non vide, sinon `fr` ; `None` si la méthode est inconnue.

- [ ] **Step 1 : YAML**

Ajouter à `pipeline/mappings/mh4u.yaml`. Les codes reprennent les conditions GHS correspondantes (relevé du 2026-11-09). `fr` sert de repli quand Kiranico donne un libellé vide.

```yaml
kiranico_methods:        # monsteritemmethod_id → code (= condition GHS), famille, libellé FR de repli
  1: {code: shiny_drop, kind: shiny, fr: Étoile scintillante}
  3: {code: body_carve, kind: carve, fr: Dépecer}
  4: {code: shiny_drop_blue, kind: shiny, fr: Étoile (bleu)}
  5: {code: shiny_drop_orange, kind: shiny, fr: Étoile (orange)}
  6: {code: shiny_drop_green, kind: shiny, fr: Étoile (vert)}
  7: {code: shiny_drop_gold, kind: shiny, fr: Étoile (doré)}
  8: {code: shiny_drop_gray, kind: shiny, fr: Étoile (gris)}
  14: {code: body_carve_ko, kind: carve, fr: Dépecer (KO)}
  15: {code: body_carve_ko_large_kelbi, kind: carve, fr: Dépecer grand (KO)}
  23: {code: shiny_drop_egg, kind: shiny, fr: Étoile (œuf)}
  24: {code: shiny_drop_gold_egg, kind: shiny, fr: Étoile (œuf doré)}
  36: {code: capture, kind: capture, fr: Capturer}
  37: {code: virus_reward, kind: other, fr: Virus}
  38: {code: break_horn, kind: break, fr: Casser cornes}
  48: {code: break_head, kind: break, fr: Blesser tête}
  49: {code: break_claw, kind: break, fr: Blesser griffe}
  50: {code: break_leg, kind: break, fr: Blesser patte}
  51: {code: break_tail, kind: break, fr: Blesser queue}
  65: {code: break_poison_stinger, kind: break, fr: Blesser dard empoisonné}
  66: {code: break_cover_skin, kind: break, fr: Blesser protection}
  78: {code: break_fin, kind: break, fr: Blesser nageoire}
  105: {code: break_ear, kind: break, fr: Blesser oreille}
  113: {code: body_carve_apparent_death, kind: carve, fr: Dépecer (feint la mort)}
  124: {code: tail_carve, kind: carve, fr: Dépecer queue}
  128: {code: break_beak, kind: break, fr: Blesser bec}
  130: {code: break_talon, kind: break, fr: Blesser serre}
  131: {code: break_back, kind: break, fr: Blesser dos}
  136: {code: break_shell, kind: break, fr: Blesser carapace}
  164: {code: shiny_drop_bone, kind: shiny, fr: Étoile (os)}
  165: {code: shiny_drop_mushroom, kind: shiny, fr: Étoile (champignon)}
  166: {code: shiny_drop_ore, kind: shiny, fr: Étoile (minerai)}
  199: {code: break_jaw, kind: break, fr: Casser mâchoire}
  200: {code: break_back_leg, kind: break, fr: Blesser pattes arrière}
  211: {code: shiny_drop_breaking_ice, kind: shiny, fr: Étoile (glace)}
  216: {code: break_front_leg, kind: break, fr: Blesser pattes avant}
  285: {code: break_body, kind: break, fr: Blesser corps}
  295: {code: mining_back, kind: other, fr: Miner sur le dos}
  299: {code: break_belly, kind: break, fr: Blesser ventre}
  304: {code: mining_ore, kind: other, fr: Miner cristaux}
  317: {code: break_wing, kind: break, fr: Blesser aile}
  465: {code: break_antenna, kind: break, fr: Blesser antenne}
  467: {code: break_wing_leg, kind: break, fr: Blesser patte ailée}
  495: {code: bug_catching_back, kind: other, fr: Attraper insecte (dos)}
  534: {code: mouth_carve, kind: carve, fr: Dépecer bouche}
  537: {code: break_blowhole, kind: break, fr: Blesser évent}
  559: {code: head_carve, kind: carve, fr: Dépecer tête}
  560: {code: upper_body_carve, kind: carve, fr: Dépecer (haut du corps)}
  561: {code: lower_body_carve, kind: carve, fr: Dépecer (bas du corps)}
  563: {code: mining_scale, kind: other, fr: Miner écaille}
  565: {code: break_chest, kind: break, fr: Blesser torse}
  583: {code: shiny_drop_ballista, kind: shiny, fr: Étoile (baliste)}
  591: {code: break_eye, kind: break, fr: Blesser œil}
```

- [ ] **Step 2 : Tests puis code**

`test_mappings.py` :

```python
def test_kiranico_method_uses_kiranico_label_when_present(maps):
    assert maps.method(48, "Blesser tête") == ("break_head", "break", "Blesser tête")


def test_kiranico_method_falls_back_to_yaml_label(maps):
    assert maps.method(591, "") == ("break_eye", "break", "Blesser œil")


def test_unknown_kiranico_method_is_none(maps):
    assert maps.method(9999, "x") is None


def test_all_method_kinds_are_in_vocabulary(maps):
    assert {m.kind for m in maps.kiranico_methods.values()} <= set(maps.vocabularies["condition_kind"])
    assert len(maps.kiranico_methods) == 51
```

Dans `mappings.py`, ajouter :

```python
@dataclass(frozen=True)
class KiranicoMethod:
    code: str
    kind: str
    fr: str
```

Ajouter aussi le champ `kiranico_methods: dict[int, KiranicoMethod]`, chargé avec `{int(k): KiranicoMethod(**v) for k, v in raw["kiranico_methods"].items()}`, et la méthode :

```python
    def method(self, method_id: int, label_fr: str) -> tuple[str, str, str] | None:
        entry = self.kiranico_methods.get(method_id)
        if entry is None:
            return None
        return entry.code, entry.kind, (label_fr or "").strip() or entry.fr
```

Run: `.venv/Scripts/python -m pytest pipeline/tests/test_mappings.py -v` (FAIL, puis PASS), puis `.venv/Scripts/python -m pytest -q`.

- [ ] **Step 3 : Commit**

```bash
git add pipeline/mappings/mh4u.yaml pipeline/importers/mh4u/mappings.py pipeline/tests/test_mappings.py
git commit -m "feat(pipeline): table des méthodes de drop Kiranico" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4 : Drops importés depuis Kiranico et rang de drop par quête

**Files:**
- Create: `pipeline/importers/mh4u/drops.py`, `pipeline/tests/test_drops.py`
- Modify: `pipeline/importers/mh4u/ghs.py` (supprimer `drops()` et son appel dans `run`), `pipeline/importers/mh4u/importer.py` (`load`), `pipeline/tests/conftest.py` (fixture `loaded`, nouvelle fixture `kiranico_monsters`), `pipeline/tests/test_ghs_loader.py` (supprimer `test_drops`), `pipeline/tests/test_validate.py` et `pipeline/tests/test_corrections.py` (identifiant de drop)

**Interfaces:**
- Produces:
  - `load_kiranico_drops(out: sqlite3.Connection, monsters: list[dict], maps: Mh4uMappings, report: Report) -> None`, où `monsters` est la liste des objets `js_vars["monster"]` ;
  - `compute_drop_ranks(out: sqlite3.Connection, report: Report) -> None` ;
  - constante `RANKS = {1: "LR", 2: "HR", 3: "G"}` et `RANK_ORDER = ("LR", "HR", "G")`.

- [ ] **Step 1 : Fixture Kiranico (conftest)**

Ajouter à `pipeline/tests/conftest.py`. Les valeurs reproduisent les drops de l'ancienne mini base GHS :

```python
def _k(item_id, name, pct, rank_id, method_id, label, qty=1):
    return {"id": item_id, "local_name": name,
            "pivot": {"item_id": item_id, "quantity": qty, "percentage": pct, "rank_id": rank_id,
                      "monsteritemmethod_id": method_id, "monsteritemmethod": {"id": method_id, "local_name": label}}}


@pytest.fixture
def kiranico_monsters() -> list[dict]:
    return [{"id": 72, "local_name": "Rathalos", "items": [
        _k(1, "Éclat Rathalos", 38, 3, 3, "Dépecer"),
        _k(2, "Fouet Rathalos", 62, 3, 3, "Dépecer"),
        _k(2, "Fouet Rathalos", 48, 3, 124, "Dépecer queue"),
        _k(1, "Éclat Rathalos", 52, 3, 124, "Dépecer queue"),
        _k(3, "Minerai de fer (K)", 60, 3, 48, "Blesser tête", qty=2),
    ]}]
```

La fixture `loaded` prend aussi `kiranico_monsters` et appelle, après `load_ghs(...)`, `load_kiranico_drops(out, kiranico_monsters, maps, report)` puis `compute_drop_ranks(out, report)`.

L'ancien drop `mh4u:drop:3` (Fouet Rathalos, découpe de la queue, G) devient `mh4u:drop:72:G:124:2:1`. Remplacer **toutes** les occurrences de `mh4u:drop:3` par `mh4u:drop:72:G:124:2:1` dans `test_validate.py` et `test_corrections.py`. Supprimer `test_drops` de `test_ghs_loader.py`, car cette couverture passe dans `test_drops.py`.

- [ ] **Step 2 : Tests**

`pipeline/tests/test_drops.py` :

```python
import sqlite3

from pipeline.importers.mh4u.drops import compute_drop_ranks, load_kiranico_drops
from pipeline.report import Report
from pipeline.schema import create_schema

DROP = "mh4u:drop:72:G:124:2:1"


def one(conn, sql, *args):
    return conn.execute(sql, args).fetchone()


def test_drop_from_kiranico(loaded):
    conn, report = loaded
    assert one(conn, "SELECT monster_id, rank, condition, condition_fr, condition_kind, item_id, percentage, quantity "
                     "FROM monster_drops WHERE id = ?", DROP) == (
        "mh4u:monster:72", "G", "tail_carve", "Dépecer queue", "carve", "mh4u:item:2", 48, 1)
    assert one(conn, "SELECT COUNT(*) FROM monster_drops")[0] == 5


def test_quantity_kept(loaded):
    conn, _ = loaded
    assert one(conn, "SELECT quantity FROM monster_drops WHERE id = 'mh4u:drop:72:G:48:3:2'")[0] == 2


def test_unknown_method_is_an_error(ghs_conn, fr_names, maps, kiranico_monsters, loaded):
    conn, _ = loaded
    conn.execute("DELETE FROM monster_drops")
    kiranico_monsters[0]["items"][0]["pivot"]["monsteritemmethod_id"] = 9999
    report = Report()
    load_kiranico_drops(conn, kiranico_monsters, maps, report)
    assert any("9999" in e and "inconnue" in e for e in report.errors)


def test_duplicate_key_gets_suffix(loaded, maps, kiranico_monsters):
    conn, _ = loaded
    conn.execute("DELETE FROM monster_drops")
    kiranico_monsters[0]["items"].append(kiranico_monsters[0]["items"][0])
    load_kiranico_drops(conn, kiranico_monsters, maps, Report())
    assert one(conn, "SELECT COUNT(*) FROM monster_drops WHERE id LIKE 'mh4u:drop:72:G:3:1:1%'")[0] == 2
    assert one(conn, "SELECT 1 FROM monster_drops WHERE id = 'mh4u:drop:72:G:3:1:1:2'") is not None


def test_name_mismatch_is_a_warning(loaded, maps, kiranico_monsters):
    conn, _ = loaded
    conn.execute("DELETE FROM monster_drops")
    kiranico_monsters[0]["items"][0]["local_name"] = "Autre nom"
    report = Report()
    load_kiranico_drops(conn, kiranico_monsters, maps, report)
    assert report.errors == []
    assert any("Autre nom" in w for w in report.warnings)


def test_drop_rank_same_rank_when_available(loaded):
    conn, _ = loaded
    # Quête 2 : Guilde 8★ = G ; Rathalos a des drops G.
    assert one(conn, "SELECT drop_rank FROM quest_monsters WHERE quest_id = 'mh4u:quest:2'")[0] == "G"


def test_drop_rank_falls_back_to_lowest_rank_with_drops(loaded):
    conn, _ = loaded
    conn.execute("UPDATE quests SET rank = 'LR' WHERE id = 'mh4u:quest:2'")
    compute_drop_ranks(conn, Report())
    assert one(conn, "SELECT drop_rank FROM quest_monsters WHERE quest_id = 'mh4u:quest:2'")[0] == "G"


def test_drop_rank_null_and_warning_for_large_monster_without_drops(loaded):
    conn, _ = loaded
    conn.execute("DELETE FROM monster_drops")
    report = Report()
    compute_drop_ranks(conn, report)
    assert one(conn, "SELECT drop_rank FROM quest_monsters WHERE quest_id = 'mh4u:quest:2'")[0] is None
    assert any("mh4u:quest:2" in w and "mh4u:monster:72" in w for w in report.warnings)
```

Run: `.venv/Scripts/python -m pytest pipeline/tests/test_drops.py -v`
Expected: FAIL (`ModuleNotFoundError: pipeline.importers.mh4u.drops`)

- [ ] **Step 3 : Implémenter**

`pipeline/importers/mh4u/drops.py` :

```python
"""Drops des monstres depuis Kiranico (source principale) et rang de drop par quête."""
import sqlite3

from pipeline.report import Report
from pipeline.text import norm_key

from .mappings import Mh4uMappings

GAME = "mh4u"
RANKS = {1: "LR", 2: "HR", 3: "G"}
RANK_ORDER = ("LR", "HR", "G")


def load_kiranico_drops(out: sqlite3.Connection, monsters: list[dict], maps: Mh4uMappings, report: Report) -> None:
    item_names = dict(out.execute("SELECT id, name_fr FROM items"))
    seen: dict[str, int] = {}
    for monster in monsters:
        monster_id = f"{GAME}:monster:{monster['id']}"
        for entry in monster.get("items", []):
            pivot = entry["pivot"]
            rank = RANKS.get(pivot["rank_id"])
            method = maps.method(pivot["monsteritemmethod_id"], pivot["monsteritemmethod"].get("local_name", ""))
            if rank is None or method is None:
                report.error(f"Méthode ou rang Kiranico inconnue : méthode {pivot['monsteritemmethod_id']}, "
                             f"rang {pivot['rank_id']} ({monster_id}, objet {entry['id']})")
                continue
            code, kind, label = method
            item_id = f"{GAME}:item:{entry['id']}"
            known = item_names.get(item_id)
            if known is not None and norm_key(known) != norm_key(entry["local_name"]):
                report.warn(f"Nom d'objet différent : {item_id} « {known} » (base) / « {entry['local_name']} » "
                            f"(Kiranico)", "Drops Kiranico")
            base = f"{GAME}:drop:{monster['id']}:{rank}:{pivot['monsteritemmethod_id']}:{entry['id']}:{pivot['quantity']}"
            seen[base] = seen.get(base, 0) + 1
            drop_id = base if seen[base] == 1 else f"{base}:{seen[base]}"
            out.execute(
                "INSERT INTO monster_drops (id, monster_id, rank, condition, condition_fr, condition_kind, item_id, "
                "percentage, quantity) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
                (drop_id, monster_id, rank, code, label, kind, item_id, pivot["percentage"], pivot["quantity"]))
    out.commit()


def compute_drop_ranks(out: sqlite3.Connection, report: Report) -> None:
    ranks_by_monster: dict[str, set[str]] = {}
    for monster_id, rank in out.execute("SELECT DISTINCT monster_id, rank FROM monster_drops"):
        ranks_by_monster.setdefault(monster_id, set()).add(rank)
    rows = out.execute("SELECT qm.quest_id, qm.monster_id, q.rank, m.size FROM quest_monsters qm "
                       "JOIN quests q ON q.id = qm.quest_id JOIN monsters m ON m.id = qm.monster_id").fetchall()
    for quest_id, monster_id, quest_rank, size in rows:
        available = ranks_by_monster.get(monster_id, set())
        if quest_rank in available:
            drop_rank = quest_rank
        else:
            drop_rank = next((r for r in RANK_ORDER if r in available), None)
        if drop_rank is None and size == "large":
            report.warn(f"Grand monstre sans drops : {monster_id} dans {quest_id}", "Rang de drop")
        out.execute("UPDATE quest_monsters SET drop_rank = ? WHERE quest_id = ? AND monster_id = ?",
                    (drop_rank, quest_id, monster_id))
    out.commit()
```

`ghs.py` : supprimer la méthode `drops` et l'appel `self.drops()` dans `run`.

`importer.py`, `load` : après `load_ghs(...)`, construire la liste des monstres Kiranico, charger les drops et calculer les rangs :

```python
        monsters = []
        for slug in self._fr.monster_pages.values():
            js_vars = parse_js_vars(self.client.get(monster_page_fr(slug)))
            if "monster" in js_vars:
                monsters.append(js_vars["monster"])
            else:
                report.error(f"Page Kiranico du monstre « {slug} » sans données « monster »")
        load_kiranico_drops(conn, monsters, self.maps, report)
        compute_drop_ranks(conn, report)
```

Conserver `monsters` dans `self._kiranico_monsters` : `crosscheck` le réutilise au lieu de recharger les pages. Adapter `crosscheck` pour construire son dict `norm_key(nom EN) → monstre` ainsi : pour chaque monstre Kiranico, lire `name_en` dans la base générée avec `SELECT name_en FROM monsters WHERE id = 'mh4u:monster:<id>'` (les identifiants Kiranico et GHS coïncident), en ignorant les monstres absents.

- [ ] **Step 4 : Vérifier**

Run: `.venv/Scripts/python -m pytest -q`
Expected: tous les tests passent (test_drops : 8 nouveaux).

- [ ] **Step 5 : Commit**

```bash
git add pipeline
git commit -m "feat(pipeline): drops importés depuis Kiranico et rang de drop par quête" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 5 : Vérification croisée (drops, hitzones multi-états) et pages de quêtes

**Files:**
- Modify: `pipeline/crosscheck.py`, `pipeline/kiranico/parse.py`, `pipeline/importers/mh4u/importer.py` (`fetch`, `crosscheck`)
- Test: `pipeline/tests/test_crosscheck.py`, `pipeline/tests/test_kiranico_parse.py`, `pipeline/tests/test_mh4u_importer.py`

**Interfaces:**
- Produces:
  - `crosscheck_drops(conn, ghs_pools: dict[tuple[str, str, str], dict[str, int]], report, percent=10)` : la clé `ghs_pools` est `(monster_id, rank, condition)`, la valeur `{item_id: pourcentage cumulé}` ;
  - `crosscheck_hitzones` accepte plusieurs entrées Kiranico par partie ;
  - `parse_quest_paths(html) -> list[tuple[str, int, str]]` renvoie `(hub_slug, étoiles, chemin)` dans l'ordre du document ;
  - `Mh4uImporter.fetch` télécharge en plus les pages des quêtes Caravane ★6 et ★10.

- [ ] **Step 1 : Tests**

`test_kiranico_parse.py` :

```python
from pipeline.kiranico.parse import parse_quest_paths


def test_parse_quest_paths():
    assert parse_quest_paths(QUEST_LIST) == [
        ("caravane", 1, "/fr/mh4u/qu%C3%AAte/caravane/1/quete-du-steak"),
        ("evenement", 10, "/fr/mh4u/qu%C3%AAte/evenement/10/na"),
    ]
```

`test_crosscheck.py` :

```python
def test_hitzone_matching_any_kiranico_state_is_not_a_divergence(loaded):
    conn, _ = loaded
    head = {"res_cut": 65, "res_impact": 65, "res_shot": 55, "res_fire": 0, "res_water": 10,
            "res_thunder": 15, "res_ice": 10, "res_dragon": 20}
    other_state = dict(head, res_cut=99)
    monster = {"monsterbodyparts": [{"local_name": "Head", "pivot": other_state},
                                    {"local_name": "Head", "pivot": head}]}
    report = Report()
    crosscheck_hitzones(conn, {"rathalos": monster}, report)
    assert not any("Head" in w for w in report.warnings)


def test_drop_pool_divergence_is_reported(loaded):
    conn, _ = loaded
    ghs = {("mh4u:monster:72", "G", "tail_carve"): {"mh4u:item:2": 40, "mh4u:item:1": 60}}
    report = Report()
    crosscheck_drops(conn, ghs, report, percent=100)
    assert any("tail_carve" in w and "mh4u:item:2" in w and "40" in w and "48" in w for w in report.warnings)
    assert report.errors == []


def test_ghs_pool_summing_to_zero_is_always_checked(loaded):
    conn, _ = loaded
    ghs = {("mh4u:monster:72", "G", "body_carve"): {"mh4u:item:1": 0, "mh4u:item:2": 0}}
    report = Report()
    crosscheck_drops(conn, ghs, report, percent=0)
    assert any("body_carve" in w for w in report.warnings)
```

(Ajouter `crosscheck_drops` à l'import en tête du fichier.)

`test_mh4u_importer.py` : un test qui vérifie que `fetch` appelle `client.get` sur chaque chemin Caravane ★6 et ★10 renvoyé par la liste FR. Le faux client renvoie une liste de quêtes à 3 entrées (`caravane/6`, `caravane/10`, `guilde/6`) et `<html></html>` pour le reste. On vérifie que seuls les deux premiers chemins de quête ont été demandés.

Run: FAIL attendu.

- [ ] **Step 2 : Implémenter**

`parse.py` :

```python
_QUEST_PATH = re.compile(r'href="https://kiranico\.com(/fr/mh4u/qu%C3%AAte/([a-z]+)/(\d+)/[^"]+)"')


def parse_quest_paths(html: str) -> list[tuple[str, int, str]]:
    return [(hub, int(stars), path) for path, hub, stars in _QUEST_PATH.findall(html)]
```

`crosscheck.py`, `crosscheck_hitzones` : remplacer le `setdefault` par une liste de pivots par partie :

```python
        parts: dict[str, list[dict]] = {}
        for body_part in kiranico.get("monsterbodyparts", []):
            parts.setdefault(norm_key(body_part["local_name"]), []).append(body_part["pivot"])
```

Pour chaque partie GHS, on cherche un pivot dont les 8 valeurs correspondent toutes. S'il y en a un, rien n'est signalé. Sinon, on compare au **premier** pivot comme avant (même format de message) : un avertissement par champ divergent.

Ajouter :

```python
def crosscheck_drops(conn: sqlite3.Connection, ghs_pools: dict[tuple[str, str, str], dict[str, int]],
                     report: Report, percent: int = 10) -> None:
    ours: dict[tuple[str, str, str], dict[str, int]] = {}
    for monster_id, rank, condition, item_id, pct in conn.execute(
            "SELECT monster_id, rank, condition, item_id, percentage FROM monster_drops"):
        pool = ours.setdefault((monster_id, rank, condition), {})
        pool[item_id] = pool.get(item_id, 0) + (pct or 0)
    checked = diffs = 0
    for key in sorted(set(ours) | set(ghs_pools)):
        ghs = ghs_pools.get(key, {})
        if not (in_sample(":".join(key), percent) or abs(sum(ghs.values()) - 100) > 1):
            continue
        checked += 1
        kiranico = ours.get(key, {})
        for item_id in sorted(set(ghs) | set(kiranico)):
            if ghs.get(item_id) != kiranico.get(item_id):
                diffs += 1
                report.warn(f"Divergence drop {' / '.join(key)} / {item_id} : GHS {ghs.get(item_id)} / "
                            f"Kiranico {kiranico.get(item_id)}", "Vérification croisée : drops")
    report.note(f"Vérif. croisée drops : {checked} tirages comparés, {_plural(diffs, 'divergence')}")
```

`importer.py` :
- `fetch` : après le chargement des pages monstres, parcourir `parse_quest_paths(self.client.get(PAGES["quests_fr"]))` et appeler `self.client.get(path)` pour chaque `hub == "caravane"` et `stars in (6, 10)`.
- `crosscheck` : construire `ghs_pools` à partir de `hunting_rewards` dans la base GHS (`self.ghs_path`). La clé est `(f"mh4u:monster:{monster_id}", rank, self.maps.condition(condition)[0])`, la valeur s'accumule par `f"mh4u:item:{item_id}"` (pourcentage `int` ou 0 si vide). Ensuite, appeler `crosscheck_drops(conn, ghs_pools, report)`.

- [ ] **Step 3 : Vérifier puis commit**

Run: `.venv/Scripts/python -m pytest -q` → tous les tests passent.

```bash
git add pipeline
git commit -m "feat(pipeline): vérification croisée des drops et hitzones multi-états" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 6 : Contenu japonais, quêtes vides et points de récolte

**Files:**
- Modify: `pipeline/importers/mh4u/ghs.py`, `pipeline/mappings/mh4u.yaml`, `pipeline/importers/mh4u/mappings.py`, `pipeline/tests/fixtures/ghs_mini.sql`, `pipeline/validate.py` (`REQUIRED_LABELS`)
- Test: `pipeline/tests/test_ghs_loader.py`, `pipeline/tests/test_mappings.py`

**Interfaces:**
- Produces:
  - `is_jp(text: str) -> bool` dans `ghs.py` (regex `[\u3040-\u30ff\u4e00-\u9fff]`) ;
  - `Mh4uMappings.gathering_kinds: dict[str, dict[str, str]]` ;
  - `Mh4uMappings.gathering_area(area_en: str) -> str` (`"Camp"` → `"Camp"`, `"Area 3"` → `"Zone 3"`).

- [ ] **Step 1 : YAML et fixture**

Ajouter à `mh4u.yaml` :

```yaml
gathering_kinds:         # gathering.site GHS → code et libellé FR
  Fish: {code: fish, fr: Pêche}
  Gather: {code: gather, fr: Cueillette}
  Bug: {code: bug, fr: Insectes}
  Mine: {code: mine, fr: Minage}
```

Ajouter à la fin de `ghs_mini.sql` :

```sql
INSERT INTO items VALUES (7000, 'ホウマノツルギ', 'ホウマノツルギ', 'Weapon', 3, 0, 0, '');
INSERT INTO weapons VALUES
  (7000, 0, 'Charge Blade', 1000, NULL, 200, NULL, '', NULL, '', NULL, '', NULL, 0,
   '', '', '', '', 'Impact', '', '', '', '', '', '', '', '', 0, 0);
INSERT INTO quests VALUES (4, '', '', 'Event', 'Normal', 10, 2, 50, 0, 0, 0, NULL, NULL, NULL);
CREATE TABLE gathering (_id INTEGER PRIMARY KEY, item_id INTEGER, location_id INTEGER, area TEXT, site TEXT,
  rank TEXT, quantity INTEGER, percentage INTEGER);
INSERT INTO gathering VALUES (1, 3, 1, 'Area 3', 'Mine', 'LR', 1, 36), (2, 4, 1, 'Camp', 'Gather', 'HR', 2, '');
```

Ajouter `QuestRow("evenement", 10, None, None)` en 4e position de `fr_names.quests` dans `conftest.py`, pour garder l'alignement. Ajuster les tests de comptage concernés : objets +1 (`test_items_keep_all_types...` : 9 → 10) ; armes +1 si un test compte les armes.

- [ ] **Step 2 : Tests**

`test_ghs_loader.py` :

```python
def test_japanese_only_content_is_flagged(loaded):
    conn, report = loaded
    assert one(conn, "SELECT jp_only FROM weapons WHERE id = 'mh4u:weapon:7000'")[0] == 1
    assert one(conn, "SELECT jp_only FROM items WHERE id = 'mh4u:item:7000'")[0] == 1
    assert one(conn, "SELECT jp_only FROM weapons WHERE id = 'mh4u:weapon:6635'")[0] == 0
    assert any("mh4u:weapon:7000" in w for w in report.warnings)


def test_empty_quests_are_excluded(loaded):
    conn, report = loaded
    assert one(conn, "SELECT COUNT(*) FROM quests WHERE id = 'mh4u:quest:4'")[0] == 0
    assert any("1 quête(s) vide(s) exclue(s)" in n for n in report.notes)


def test_gathering_points(loaded):
    conn, _ = loaded
    assert one(conn, "SELECT location_id, area_fr, area_en, kind, kind_fr, rank, item_id, percentage, quantity "
                     "FROM gathering_points WHERE id = 'mh4u:gathering:1'") == (
        "mh4u:location:1", "Zone 3", "Area 3", "mine", "Minage", "LR", "mh4u:item:3", 36, 1)
    assert one(conn, "SELECT area_fr, percentage FROM gathering_points WHERE id = 'mh4u:gathering:2'") == ("Camp", None)
```

`test_mappings.py` : `maps.gathering_area("Area 10") == "Zone 10"`, `maps.gathering_area("Camp") == "Camp"`.

Run: FAIL attendu.

- [ ] **Step 3 : Implémenter (`ghs.py`)**

- `JP = re.compile(r"[\u3040-\u30ff\u4e00-\u9fff]")` et `def is_jp(text): return bool(text and JP.search(text))`.
- `items`, `weapons`, `armor`, `decorations` : `"jp_only": int(is_jp(<name_fr calculé>))`. Pour une arme `jp_only` : `self.report.warn(f"Contenu japonais : {row_id} « {name} »", "Contenu japonais")`. Pour les objets, armures et joyaux : un seul avertissement récapitulatif par table (`f"{n} {table} marqués jp_only"`, catégorie `"Contenu japonais"`). Après le chargement des armes, émettre un avertissement pour chaque arme `jp_only` qui est le parent d'une arme non-JP (même catégorie).
- `quests` : avant l'insertion, ignorer une quête si `name == ''` et `goal == ''` et si elle n'a ni ligne `monster_to_quest` ni ligne `quest_rewards`. Mémoriser les identifiants exclus dans `self.excluded_quests` et ajouter en fin de `quests` : `self.report.note(f"{len(self.excluded_quests)} quête(s) vide(s) exclue(s)")`. L'alignement Kiranico reste calculé sur la liste complète, avant exclusion.
- `quest_links` : ignorer toute ligne (monstres, récompenses, prérequis des deux côtés) qui référence une quête exclue.
- Nouvelle méthode `gathering()`, appelée dans `run` après `locations` et `items` :

```python
    def gathering(self) -> None:
        rows = self.ghs.execute("SELECT _id, item_id, location_id, area, site, rank, quantity, percentage "
                                "FROM gathering")
        for _id, item_id, location_id, area, site, rank, quantity, percentage in rows:
            kind = self.lookup("gathering", _id, "Type de récolte", self.maps.gathering_kinds, site)
            if kind is None:
                continue
            row_id = sid("gathering", _id)
            self.insert("gathering_points", {
                "id": row_id,
                "location_id": sid("location", location_id),
                "area_fr": self.maps.gathering_area(area),
                "area_en": area,
                "kind": kind["code"],
                "kind_fr": kind["fr"],
                "rank": rank,
                "item_id": sid("item", item_id),
                **self.ints("gathering_points", row_id, percentage=percentage, quantity=quantity),
            })
```

`mappings.py` : champ `gathering_kinds` et :

```python
    def gathering_area(self, area_en: str) -> str:
        match = re.fullmatch(r"Area (\d+)", area_en.strip())
        return f"Zone {match.group(1)}" if match else area_en.strip()
```

`validate.py` : `PERCENT_TABLES` inclut `"gathering_points"`, et `REQUIRED_LABELS` inclut `("gathering_points", "kind_fr", "kind")`.

- [ ] **Step 4 : Vérifier puis commit**

Run: `.venv/Scripts/python -m pytest -q` → tous les tests passent.

```bash
git add pipeline
git commit -m "feat(pipeline): contenu japonais marqué, quêtes vides exclues, points de récolte" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 7 : Corrections (Fatalis, Gogmazios, quêtes vides) et épinglage GHS

**Files:**
- Modify: `pipeline/corrections/mh4u.yaml`, `pipeline/mappings/mh4u.yaml`, `pipeline/importers/mh4u/mappings.py`, `pipeline/importers/mh4u/importer.py`
- Test: `pipeline/tests/test_mh4u_importer.py`, `pipeline/tests/test_mappings.py`

**Interfaces:**
- Produces: `Mh4uMappings.ghs_sha1: str`. `Mh4uImporter.load` lève `ValueError("Empreinte GHS inattendue ...")` si le sha1 ne correspond pas. `fetch` affiche le sha1 obtenu.

- [ ] **Step 1 : Corrections**

Dans `pipeline/corrections/mh4u.yaml` :
- supprimer les 4 corrections Gogmazios `mh4u:drop:42xx`, devenues obsolètes : les drops viennent de Kiranico, qui a les valeurs ;
- vider `missing_fr_allowed`, puisque les 60 quêtes vides sont exclues ;
- ajouter les corrections Fatalis. Pour chaque identifiant, interroger d'abord la base générée (`SELECT h.id FROM monster_hitzones h JOIN monsters m ON m.id = h.monster_id WHERE m.name_en = 'Fatalis' AND h.part_en = ? AND h.state = 'normal'`, pour Face, Neck, Chest, Head, Wing). Créer ensuite deux corrections par partie, avec ce commentaire commun :

```yaml
  # Fatalis : foudre/glace inversées dans GHS. Kiranico (foudre 5, glace 10) est confirmé par MH Generations
  # Ultimate (base GHS MHGU : foudre 5, glace 10 sur toutes les parties). Décision du 2026-11-09.
  - {table: monster_hitzones, id: "<id Face>", field: thunder, value: 5, comment: "Fatalis Face : Kiranico + MHGU"}
  - {table: monster_hitzones, id: "<id Face>", field: ice, value: 10, comment: "Fatalis Face : Kiranico + MHGU"}
```

  Faire de même pour Neck, Chest, Head et Wing, en remplaçant `<id …>` par les identifiants réels.
- Ajouter le commentaire de décision (sans correction) :

```yaml
  # Pas de correction (GHS gardé) : Diablos et Diablos noir (pattes, queue) et Zinogre (queue) concordent avec MHGU ;
  # Gogmazios (tête), absent de MHGU, concorde avec MH Wilds (foudre > glace).
```

- [ ] **Step 2 : Épinglage**

`mappings/mh4u.yaml` : `ghs_sha1: 462a97adcf034f428f5fa416fbb82a01fee01288`. `Mh4uMappings` : champ `ghs_sha1: str`.

`importer.py` :
- dans `load`, après la vérification d'existence du fichier :

```python
        actual = hashlib.sha1(self.ghs_path.read_bytes()).hexdigest()
        if actual != self.maps.ghs_sha1:
            raise ValueError(f"Empreinte GHS inattendue : {actual} (attendu {self.maps.ghs_sha1}). La base source a "
                             "changé : vérifier les corrections et valeurs de référence, puis mettre à jour ghs_sha1.")
```

- `fetch` affiche `print(f"Base GHS : sha1 {actual}")`.

Test (`test_mh4u_importer.py`) : on écrit un faux `mh4u.db` (octets quelconques) dans le dossier sources, et `load` lève `ValueError` avec « Empreinte GHS inattendue ».

- [ ] **Step 3 : Vérifier puis commit**

Run: `.venv/Scripts/python -m pytest -q` → tous les tests passent.

```bash
git add pipeline
git commit -m "fix(corrections): hitzones Fatalis d'après MHGU ; épinglage de la base GHS" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 8 : Fixtures Kiranico réelles, tests réels stricts, build réel et valeurs de référence

**Files:**
- Create: `pipeline/tests/fixtures/kiranico/quest_list_excerpt.html`, `weapon_chargeblade_fr.html`, `monster_rathalos_fr.html`, `pipeline/tests/make_kiranico_fixtures.py`
- Modify: `pipeline/tests/test_kiranico_parse.py`, `pipeline/tests/test_real_mh4u.py`, `pipeline/tests/golden/mh4u.yaml`

- [ ] **Step 1 : Fixtures réelles raccourcies**

`pipeline/tests/make_kiranico_fixtures.py`. Le script régénère les fixtures depuis le cache local ; il n'est pas lancé par pytest (nom sans préfixe `test_`).

```python
"""Régénère les fixtures Kiranico raccourcies depuis le cache local (python -m pipeline.tests.make_kiranico_fixtures)."""
import json
import re
from pathlib import Path

from pipeline.kiranico.client import KiranicoClient
from pipeline.kiranico.parse import parse_js_vars

ROOT = Path(__file__).resolve().parents[2]
OUT = Path(__file__).parent / "fixtures" / "kiranico"


def _page(js_vars: dict) -> str:
    return f"<html><body><script>var js_vars = {json.dumps(js_vars, ensure_ascii=False)};</script></body></html>"


def main() -> None:
    client = KiranicoClient(ROOT / "pipeline" / "sources" / "mh4u" / "kiranico", offline=True)
    OUT.mkdir(parents=True, exist_ok=True)
    quests = client.get("/fr/mh4u/qu%C3%AAte")
    start = quests.index('<h2>Caravane</h2>')
    rows = re.findall(r"<tr>.*?</tr>", quests[start:], re.S)[:6]
    (OUT / "quest_list_excerpt.html").write_text(
        "<html><body><h2>Caravane</h2><table>" + "".join(rows) + "</table></body></html>", encoding="utf-8")
    weapons = parse_js_vars(client.get("/fr/mh4u/arme/voltohache"))["weapons"][:3]
    (OUT / "weapon_chargeblade_fr.html").write_text(_page({"weapons": weapons}), encoding="utf-8")
    monster = parse_js_vars(client.get("/fr/mh4u/monstre/rathalos"))["monster"]
    keep = {k: monster[k] for k in ("id", "local_name", "monsterbodyparts", "items")}
    (OUT / "monster_rathalos_fr.html").write_text(_page({"monster": keep}), encoding="utf-8")


if __name__ == "__main__":
    main()
```

Run: `.venv/Scripts/python -m pipeline.tests.make_kiranico_fixtures`. Les 3 fichiers sont créés.

Ajouter à `test_kiranico_parse.py`. Ces tests utilisent de vraies pages et ne touchent pas le réseau.

```python
from pathlib import Path

REAL = Path(__file__).parent / "fixtures" / "kiranico"


def test_real_quest_list_excerpt():
    rows = parse_quest_list((REAL / "quest_list_excerpt.html").read_text(encoding="utf-8"))
    assert rows[0] == QuestRow("caravane", 1, "Quête du steak", "Livrer 1 steak à point ou 1 steak saignant")
    assert len(rows) == 3


def test_real_weapon_page():
    weapons = parse_js_vars((REAL / "weapon_chargeblade_fr.html").read_text(encoding="utf-8"))["weapons"]
    assert weapons[0]["local_name"] == "Lame garde d'élite"


def test_real_monster_page():
    monster = parse_js_vars((REAL / "monster_rathalos_fr.html").read_text(encoding="utf-8"))["monster"]
    assert monster["id"] == 72
    assert {"rank_id", "percentage", "monsteritemmethod_id"} <= set(monster["items"][0]["pivot"])
```

- [ ] **Step 2 : Tests réels stricts**

Dans `test_real_mh4u.py`, remplacer `pytestmark` par :

```python
pytestmark = pytest.mark.real


@pytest.fixture(scope="module", autouse=True)
def _require_db(request):
    if not DB.exists():
        if "real" in (request.config.getoption("-m") or ""):
            pytest.fail("data/mh4u.game.db absente alors que -m real est demandé : lancer le build")
        pytest.skip("data/mh4u.game.db non générée")
```

Mettre à jour les tests existants :
- `test_coverage_matches_source` : `("quests", 509)`, et ajouter `("gathering_points", 7419)`. `monster_drops` reste à 4 336.
- `test_no_empty_french_name` : l'ensemble des quêtes sans nom FR doit être **vide**.
- `test_only_nameless_event_quests_lack_names` : on vérifie à la place que **aucune** quête n'a `name_en = ''`.
- `test_meta` : `schema_version == "2"`.

Ajouter :

```python
def test_no_zero_or_missing_drop(db):
    assert db.execute("SELECT COUNT(*) FROM monster_drops WHERE percentage IS NULL OR percentage = 0").fetchone()[0] == 0


def test_every_large_monster_in_a_quest_has_a_drop_rank(db):
    assert db.execute("SELECT COUNT(*) FROM quest_monsters qm JOIN monsters m ON m.id = qm.monster_id "
                      "WHERE m.size = 'large' AND qm.drop_rank IS NULL").fetchone()[0] == 0


def test_jp_only_counted(db):
    total = sum(db.execute(f"SELECT COUNT(*) FROM {t} WHERE jp_only = 1").fetchone()[0]
                for t in ("items", "weapons", "armor", "decorations"))
    assert total > 0


def test_fallback_drop_rank_matches_kiranico_quest_rewards(db):
    """Pour chaque quête Caravane ★6/★10 dont le rang de drop diffère : ses récompenses Kiranico contiennent au moins
    un objet que le monstre donne au rang de drop calculé."""
    from pipeline.importers.mh4u.pages import PAGES
    from pipeline.kiranico.client import KiranicoClient
    from pipeline.kiranico.parse import parse_js_vars, parse_quest_paths
    client = KiranicoClient(ROOT / "pipeline" / "sources" / "mh4u" / "kiranico", offline=True)
    rewards = {}
    for hub, stars, path in parse_quest_paths(client.get(PAGES["quests_fr"])):
        if hub == "caravane" and stars in (6, 10):
            quest = parse_js_vars(client.get(path))["quest"]
            rewards[f"mh4u:quest:{quest['id']}"] = {f"mh4u:item:{i['id']}" for i in quest["items"]}
    rows = db.execute("SELECT qm.quest_id, qm.monster_id, qm.drop_rank FROM quest_monsters qm "
                      "JOIN quests q ON q.id = qm.quest_id JOIN monsters m ON m.id = qm.monster_id "
                      "WHERE m.size = 'large' AND qm.drop_rank <> q.rank").fetchall()
    assert len(rows) == 17
    for quest_id, monster_id, drop_rank in rows:
        drops = {r[0] for r in db.execute("SELECT item_id FROM monster_drops WHERE monster_id = ? AND rank = ?",
                                          (monster_id, drop_rank))}
        assert rewards[quest_id] & drops, f"{quest_id} {monster_id} : aucune récompense au rang {drop_rank}"
```

- [ ] **Step 3 : Sources et build réels**

Run: `.venv/Scripts/python -m pipeline fetch mh4u`. Ça télécharge environ 60 pages de quêtes Caravane, soit environ 1 minute. Expected : `Base GHS : sha1 462a97ad...` puis `Sources téléchargées.`

Run: `.venv/Scripts/python -m pipeline build mh4u --offline`. Expected : `0 erreur(s)`. En cas d'erreur, on corrige **uniquement** via `mappings/` ou `corrections/` (méthode Kiranico manquante, libellé manquant). On ne modifie jamais une règle, et une modification de code nécessaire doit être signalée.

Relire `data/mh4u.report.md` et noter les catégories d'avertissements et leurs comptes, en particulier « Vérification croisée : drops » et « Vérification croisée : hitzones » (on attend une forte baisse par rapport à 62).

- [ ] **Step 4 : Valeurs de référence**

Dans `pipeline/tests/golden/mh4u.yaml`, ajouter les valeurs ci-dessous **après les avoir vérifiées** dans `data/mh4u.game.db` **et** dans la page Kiranico en cache. Reporter dans le rapport de tâche la requête et la valeur Kiranico de chacune.

```yaml
drops_extra:            # Fatalis, rang HR, découpe du corps (Kiranico : premier objet à 62 %)
  - {monster_en: Fatalis, rank: HR, condition: body_carve, percentage: 62}
drop_ranks:
  - {quest_en: Wasteland Warrior, monster_en: Desert Seltas, drop_rank: G}
  - {quest_en: "Advanced: Deep Trouble", monster_en: Teostra, drop_rank: HR}
condition_labels:
  - {condition: break_head, condition_fr: Blesser tête}
hitzones_extra:
  - {monster_en: Fatalis, part_en: Head, field: thunder, value: 5}
  - {monster_en: Fatalis, part_en: Head, field: ice, value: 10}
  - {monster_en: Zinogre, part_en: Tail, field: ice, value: 5}
```

Ajouter les tests paramétrés correspondants à `test_real_mh4u.py`, sur le modèle des tests existants. Pour `drops_extra` : `MAX(percentage)` du tirage = valeur attendue. Pour `condition_labels` : `SELECT DISTINCT condition_fr FROM monster_drops WHERE condition = ?` contient la valeur.

Ajouter aussi trois points de récolte : prendre les `_id` 1, 2 et 3 de la table GHS `gathering`, et vérifier `area_fr`, `kind`, `rank`, `item_id` et `percentage` contre la table GHS (test qui lit les deux bases).

- [ ] **Step 5 : Suite complète et commit**

Run: `.venv/Scripts/python -m pytest -q` puis `.venv/Scripts/python -m pytest -m real -q`. Expected : tous les tests passent.

```bash
git add pipeline
git commit -m "test(pipeline): fixtures Kiranico réelles, tests réels stricts, valeurs de référence 0c" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

## Couverture de la spec (auto-relecture)

| Exigence (spec 0c) | Tâche |
|---|---|
| 3.1 Drops Kiranico, méthodes, libellés officiels, id stable, corrections Gogmazios retirées | 3, 4, 7 |
| 3.1 Vérification croisée des drops (échantillon + tirages GHS ≠ 100) | 5 |
| 3.2 `drop_rank` + vérification sur les pages de quêtes | 4, 5, 8 |
| 3.3 `jp_only` + rapport + parents JP | 6 |
| 3.4 Quêtes vides exclues, `missing_fr_allowed` vidé, 509 quêtes | 6, 7, 8 |
| 3.5 Hitzones Fatalis corrigées, décisions tracées, croisement multi-états, `state_fr` faiblesses | 2, 5, 7 |
| 3.6 `condition_kind` | 3, 4 |
| 3.7 `gathering_points` | 2, 6 |
| 4 Schéma v2, vocabulaires, `extra` | 2 |
| 5 Épinglage sha1, pages vides refusées, rapport catégorisé | 1, 7 |
| 6 Fixtures réelles, unitaires, valeurs de référence, couverture, tests réels stricts | 1-8 |

Écart assumé avec la spec : la correspondance des objets Kiranico se fait **par identifiant** et non par nom FR (voir Global Constraints), donc la section `item_aliases` est inutile.
