# Progression (sous-projet 5) — Plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Un écran « Progression » (Caravane, Guilde) qui dit où en est le joueur, quoi faire pour ouvrir le niveau d'étoiles suivant, et, sur chaque fiche de quête, comment la débloquer et ce qu'elle débloque.

**Architecture:** Une recherche (agent dédié) produit `pipeline/rules/mh4u-unlocks.yaml` (règles d'ouverture des niveaux, conditions spéciales, une source par entrée). Le pipeline passe au schéma v6 : tables `quest_unlocks` (prérequis GHS + YAML) et `star_unlocks`, avec contrôles (références, sources, cycles) et avertissements dans le rapport. L'appli lit ces tables (`app/src/data/queries/progression.ts`), un module pur (`app/src/domain/progression.ts`) calcule niveaux, états, prochaine étape et chaîne de déblocage ; les quêtes faites sont stockées dans la table `progress` existante (`state = "done"`). L'appli accepte encore une base v5 et affiche alors « base à mettre à jour » dans la progression.

**Tech Stack:** Python 3.14, sqlite3, PyYAML, pytest (`.venv`) ; Tauri 2, React 19, TypeScript 6, Vitest 5, Playwright 1.65 (WebView2 CDP), `node:sqlite` dans les tests.

**Spec :** [docs/superpowers/specs/2026-11-11-progression-design.md](../specs/2026-11-11-progression-design.md).

## Global Constraints

- Ne jamais commiter `.superpowers/`, `data/` ni `pipeline/sources/`.
- Chaque message de commit se termine par `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Messages de commit et textes de l'interface en français, avec les noms de la version française du jeu.
- Accès à Kiranico : mis en cache, au moins 1 s entre requêtes, usage personnel, aucun contournement de protection anti-robot.
- Paramètres SQL de la forme `?1`, `?2`… (appli et nouveau code Python).
- L'appli ne lit que la base de jeu, jamais les fichiers du pipeline.
- Une ancienne base sans `quest_unlocks` affiche « base à mettre à jour » sans planter.
- Windows, Git Bash (syntaxe POSIX). Python : `.venv/Scripts/python` depuis la racine. Commandes npm dans `app/`. Si `cargo` n'est pas dans le PATH (e2e) : `export PATH="/c/Users/Pierre Roche/.cargo/bin:$PATH"`.
- `app/tests/fixtures/test.game.db` est versionnée (régénérée par `.venv/Scripts/python -m pipeline build-fixture app/tests/fixtures/test.game.db`).
- Réglages par jeu : `progression.hunterRank` (entier ou vide), `progression.hub` (`caravan` par défaut).

## Carte des fichiers

| Fichier | Rôle |
|---|---|
| `pipeline/rules/mh4u-unlocks.yaml` | règles d'ouverture et conditions spéciales (recherche) |
| `docs/research/mh4u-unlocks.md` | rapport de recherche |
| `pipeline/schema/game_schema.sql`, `pipeline/schema/__init__.py` | schéma v6 |
| `pipeline/unlocks.py` | lecture du YAML, import GHS + YAML, contrôles, avertissements |
| `pipeline/build.py`, `pipeline/fixture_db.py` | branchement de l'import |
| `pipeline/tests/fixtures/unlocks_mini.yaml` | déblocages de la base de test |
| `app/src/data/gameDb.ts` | schémas 5 et 6 acceptés |
| `app/src/data/queries/progression.ts` | quêtes, conditions, règles, cibles |
| `app/src/domain/progression.ts` | logique pure |
| `app/src/modules/progression/*` | écran Progression et sections de la fiche de quête |

---

### Task 1 : Recherche des règles de déblocage (agent dédié)

**Files:**
- Create: `pipeline/rules/mh4u-unlocks.yaml`
- Create: `docs/research/mh4u-unlocks.md`
- Outils jetables (non commités, `pipeline/sources/` est ignoré) : `pipeline/sources/mh4u/research/extract_kiranico.py`, `pipeline/sources/mh4u/research/fetch.py`, `pipeline/sources/mh4u/research/check_yaml.py`

**Interfaces:**
- Consumes: cache Kiranico FR `pipeline/sources/mh4u/kiranico/`, base GHS `pipeline/sources/mh4u/mh4u.db`, base de jeu actuelle `data/mh4u.game.db` (schéma 5).
- Produces: le fichier YAML ci-dessous (format exact, lu par la Task 2) et le rapport.

**Format exact de `pipeline/rules/mh4u-unlocks.yaml`** (les commentaires d'en-tête sont à recopier) :

```yaml
# Déblocage des quêtes — Monster Hunter 4 Ultimate (MH4U).
# Identifiants : numéros GHS (mh4u:quest:<n>, mh4u:monster:<n>), comme dans data/mh4u.game.db.
# Chaque entrée a une source (URL ou référence précise) ; verified: false si non confirmée (source alors facultative).
# Les prérequis GHS (quest_prereqs) sont repris automatiquement par le pipeline : ne pas les répéter ici.

star_rules:            # le niveau stars+1 du lieu s'ouvre quand toutes les quêtes listées sont faites
  - hub: caravan       # caravan | guild
    stars: 1           # niveau N (entier ≥ 1)
    quests: [1, 2]     # numéros GHS des quêtes clés ou urgentes de ce niveau qui ouvrent N+1
    source: "Kiranico FR, /fr/mh4u/qu%C3%AAte/caravane/1/une-combinaison-gagnante (questunlocks)"
    verified: true

conditions:            # conditions spéciales d'une quête
  - quest: 367         # numéro GHS de la quête concernée
    kind: quest        # quest | star | hunter_rank | monster | other
    value: 366         # quest : numéro de quête ; star : "guild:7" ; hunter_rank : entier ; monster : numéro de monstre ; other : absent
    label_fr: "Terminer « Nom FR de la quête 366 »"
    source: "URL ou référence précise"
    verified: true     # false : condition non confirmée (affichée « condition non vérifiée », ne verrouille jamais)
```

(Les valeurs de l'exemple illustrent le format : l'agent n'écrit que des entrées issues de ses sources.)

Règles de contenu :
- Une seule entrée `star_rules` par (lieu, niveau). Pour chaque lieu `caravan` et `guild`, viser une règle pour chaque niveau N de 1 à (plus haut niveau du lieu − 1), soit ★1 à ★9 ; un niveau sans règle trouvée est listé dans le rapport (« non trouvé »).
- La règle liste les quêtes dont la réussite ouvre le niveau suivant : en général la ou les quêtes urgentes du niveau ; s'il n'y a pas d'urgente, toutes les quêtes clés du niveau. Seulement des quêtes clés ou urgentes (`category` `key` ou `urgent`) ; si une source exige une quête normale, l'écrire quand même et le signaler en « contradictoire » dans le rapport.
- Si la quête urgente d'un niveau n'apparaît qu'après les quêtes clés et que GHS ne porte pas ce lien, ajouter une condition `kind: quest` par quête clé sur l'urgente.
- `hunter_rank` : rang de chasseur minimum (pas des points). Le champ Kiranico `hrp_required` est en points de rang : ne le convertir en rang que si une source donne la correspondance, sinon condition `other` avec `verified: false`.
- `monster` : seulement « avoir chassé ou capturé ce monstre » ; `star` : un niveau d'un **autre** lieu (ex. une quête de Guilde qui exige Caravane ★6) — le niveau propre d'une quête est implicite.
- `other` : quêtes cachées, conditions de texte libre (ex. « parler au … »).

- [ ] **Step 1 : extraire ce que dit le cache Kiranico FR (aucune requête réseau)**

Créer `pipeline/sources/mh4u/research/extract_kiranico.py` :

```python
"""Prérequis et rang requis des quêtes, lus dans le cache Kiranico FR (aucune requête réseau)."""
import json
import sqlite3
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[4]
sys.path.insert(0, str(ROOT))
from pipeline.importers.mh4u.pages import PAGES  # noqa: E402
from pipeline.kiranico.client import KiranicoCacheMiss, KiranicoClient  # noqa: E402
from pipeline.kiranico.parse import parse_js_vars, parse_quest_paths  # noqa: E402

client = KiranicoClient(ROOT / "pipeline" / "sources" / "mh4u" / "kiranico", offline=True)
ghs = sqlite3.connect(ROOT / "pipeline" / "sources" / "mh4u" / "mh4u.db")
game = sqlite3.connect(ROOT / "data" / "mh4u.game.db")
info = {r[0]: r[1:] for r in game.execute("SELECT id, hub, stars, category, name_fr FROM quests")}
ghs_ids = [r[0] for r in ghs.execute("SELECT _id FROM quests ORDER BY _id")]
paths = [p for _, _, p in parse_quest_paths(client.get(PAGES["quests_fr"]))]
pages: dict[int, dict | None] = {}
for ghs_id, path in zip(ghs_ids, paths):  # même alignement que l'importeur : ordre de la liste Kiranico
    try:
        pages[ghs_id] = parse_js_vars(client.get(path)).get("quest")
    except (KiranicoCacheMiss, ValueError):
        pages[ghs_id] = None
kir_to_ghs = {page["id"]: ghs_id for ghs_id, page in pages.items() if page}
ghs_prereqs: dict[int, set[int]] = {}
for quest_id, prereq_id in ghs.execute("SELECT quest_id, prereq_id FROM quest_prereqs"):
    ghs_prereqs.setdefault(quest_id, set()).add(prereq_id)
out = []
for ghs_id, page in pages.items():
    key = f"mh4u:quest:{ghs_id}"
    if key not in info:
        continue
    hub, stars, category, name = info[key]
    prereqs = (page or {}).get("questprerequisites") or []
    # identifiant Kiranico non retrouvé : rendu négatif pour le repérer
    kir = sorted(kir_to_ghs.get(p["quest_prerequisite_id"], -p["quest_prerequisite_id"]) for p in prereqs)
    out.append({"quest": ghs_id, "hub": hub, "stars": stars, "category": category, "name_fr": name,
                "kiranico_id": (page or {}).get("id"), "kiranico_prereqs": kir,
                "ghs_prereqs": sorted(ghs_prereqs.get(ghs_id, ())),
                "hrp_required": (page or {}).get("hrp_required"), "page": page is not None})
target = Path(__file__).with_name("kiranico_unlocks.json")
target.write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8")
diff = [o for o in out if o["kiranico_prereqs"] != o["ghs_prereqs"]]
print(f"{len(out)} quêtes ; {len(diff)} écarts de prérequis Kiranico/GHS ; "
      f"{sum(1 for o in out if o['hrp_required'])} avec hrp_required -> {target}")
```

Run: `.venv/Scripts/python -I pipeline/sources/mh4u/research/extract_kiranico.py`
Expected : une ligne « 509 quêtes ; N écarts … ; 20 avec hrp_required -> … » (N à reporter dans le rapport).

- [ ] **Step 2 : lister les trous connus à instruire**

Run :

```bash
.venv/Scripts/python -c "
import sqlite3
c = sqlite3.connect('data/mh4u.game.db')
print('Niveaux sans quête urgente :')
for hub, stars in c.execute(\"SELECT hub, stars FROM quests WHERE hub <> 'event' GROUP BY hub, stars HAVING SUM(category = 'urgent') = 0 ORDER BY hub, stars\"):
    print(' ', hub, stars)
print('Quêtes clés ou urgentes sans prérequis GHS :')
for row in c.execute(\"SELECT id, name_fr, hub, stars, category FROM quests WHERE hub <> 'event' AND category IN ('key', 'urgent') AND id NOT IN (SELECT quest_id FROM quest_prereqs) ORDER BY hub, stars, id\"):
    print(' ', *row)
"
```

Expected : niveaux sans urgente Caravane ★1, ★2 et Guilde ★1, ★4, ★8 ; la liste des quêtes clés sans prérequis GHS contient notamment les quêtes de Guilde ★8 `mh4u:quest:367`, `370`, `372`, `373`. Chacune de ces entrées doit être résolue (règle, condition) ou listée « non trouvée » dans le rapport.

- [ ] **Step 3 : sources web, poliment**

Créer `pipeline/sources/mh4u/research/fetch.py` (seul moyen de télécharger une page pendant la recherche) :

```python
"""Lecture polie d'une page web pour la recherche (usage personnel) : cache disque, 1 s d'attente avant chaque requête.
Usage : python -I pipeline/sources/mh4u/research/fetch.py <url> [<url>…]  → chemin du fichier en cache."""
import hashlib
import sys
import time
import urllib.request
from pathlib import Path

CACHE = Path(__file__).resolve().parent / "cache"
USER_AGENT = "MonsterHunterAppli-recherche/0.1 (usage personnel, requetes espacees et mises en cache)"


def fetch(url: str) -> Path:
    CACHE.mkdir(parents=True, exist_ok=True)
    path = CACHE / f"{hashlib.sha1(url.encode('utf-8')).hexdigest()}.html"
    if path.exists():
        return path
    time.sleep(1.0)
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(req, timeout=30) as resp:
        data = resp.read()
    path.write_bytes(data)
    with (CACHE / "index.tsv").open("a", encoding="utf-8") as index:
        index.write(f"{path.name}\t{url}\n")
    return path


if __name__ == "__main__":
    for url in sys.argv[1:]:
        print(fetch(url))
```

Méthode, dans cet ordre :
1. Kiranico FR en cache (Step 1) : `questprerequisites`, `hrp_required`, catégorie (`questpriority`).
2. Pages Kiranico absentes du cache (EN, autres pages de quête) : `fetch.py` avec l'URL complète `https://kiranico.com/…`.
3. Wikis et guides (Monster Hunter Wiki, guides de progression MH4U) : trouver les URL par recherche web, puis lire chaque page avec `fetch.py`. Une page refusée (403, 429, page de vérification anti-robot) : ne pas insister, ne rien contourner, noter « inaccessible » dans le rapport.
4. Croiser : une règle est `verified: true` quand une source explicite la donne (ou deux sources concordent) ; sinon `verified: false` avec la source la plus proche.

- [ ] **Step 4 : écrire le YAML puis le contrôler**

Écrire `pipeline/rules/mh4u-unlocks.yaml` au format ci-dessus. Créer `pipeline/sources/mh4u/research/check_yaml.py` :

```python
"""Contrôle rapide de pipeline/rules/mh4u-unlocks.yaml contre data/mh4u.game.db (avant la Task 2)."""
import sqlite3
import sys
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parents[4]
raw = yaml.safe_load((ROOT / "pipeline" / "rules" / "mh4u-unlocks.yaml").read_text(encoding="utf-8")) or {}
db = sqlite3.connect(ROOT / "data" / "mh4u.game.db")
quests = {r[0]: (r[1], r[2], r[3]) for r in db.execute("SELECT id, hub, stars, category FROM quests")}
monsters = {r[0] for r in db.execute("SELECT id FROM monsters")}
errors: list[str] = []


def sourced(entry: dict, where: str) -> None:
    if not isinstance(entry.get("verified"), bool):
        errors.append(f"{where} : verified manquant")
    elif entry["verified"] and not str(entry.get("source") or "").strip():
        errors.append(f"{where} : sans source")


for i, rule in enumerate(raw.get("star_rules") or [], 1):
    where = f"règle {i} ({rule.get('hub')} ★{rule.get('stars')})"
    sourced(rule, where)
    for n in rule.get("quests") or []:
        q = quests.get(f"mh4u:quest:{n}")
        if q is None:
            errors.append(f"{where} : quête inconnue {n}")
        elif (q[0], q[1]) != (rule.get("hub"), rule.get("stars")) or q[2] == "normal":
            print(f"attention : {where} : quête {n} = {q}")
for i, cond in enumerate(raw.get("conditions") or [], 1):
    where = f"condition {i} (quête {cond.get('quest')})"
    sourced(cond, where)
    if f"mh4u:quest:{cond.get('quest')}" not in quests:
        errors.append(f"{where} : quête inconnue")
    kind, value = cond.get("kind"), cond.get("value")
    if kind not in ("quest", "star", "hunter_rank", "monster", "other"):
        errors.append(f"{where} : type inconnu {kind}")
    elif kind == "quest" and f"mh4u:quest:{value}" not in quests:
        errors.append(f"{where} : quête requise inconnue {value}")
    elif kind == "monster" and f"mh4u:monster:{value}" not in monsters:
        errors.append(f"{where} : monstre inconnu {value}")
    if not str(cond.get("label_fr") or "").strip():
        errors.append(f"{where} : label_fr manquant")
print("\n".join(errors) or "OK")
sys.exit(1 if errors else 0)
```

Run: `.venv/Scripts/python -I pipeline/sources/mh4u/research/check_yaml.py`
Expected : `OK` (les lignes « attention » sont à expliquer dans le rapport).

- [ ] **Step 5 : rapport**

Écrire `docs/research/mh4u-unlocks.md` avec exactement ces sections :
1. `## Méthode et sources` — sources consultées (URL, date), pages inaccessibles, règle de vérification.
2. `## Règles d'ouverture` — tableau `| Lieu | Niveau | Quêtes requises (n° et nom FR) | Source | Vérifiée |`, une ligne par niveau ★1 à ★9 de Caravane et de Guilde (y compris les niveaux non trouvés).
3. `## Conditions spéciales` — tableau `| Quête | Type | Valeur | Libellé | Source | Vérifiée |`.
4. `## Trouvé / non trouvé / contradictoire` — trois listes.
5. `## Écarts Kiranico / GHS` — résumé du Step 1.
6. `## Quêtes clés sans prérequis GHS` — chacune (dont 367, 370, 372, 373) avec sa résolution.

- [ ] **Step 6 : commit**

```bash
git add pipeline/rules/mh4u-unlocks.yaml docs/research/mh4u-unlocks.md
git commit -m "docs: recherche des règles de déblocage des quêtes MH4U

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

- [ ] **Step 7 : POINT DE CONTRÔLE UTILISATEUR**

Le contrôleur montre `docs/research/mh4u-unlocks.md` au joueur (règles trouvées, non trouvées, contradictoires) et attend son accord ou ses corrections avant la Task 2. Les corrections demandées sont appliquées au YAML et au rapport, puis commitées (`docs: corrections de la recherche de déblocage` + trailer).

---

### Task 2 : Pipeline — schéma v6, `quest_unlocks`, `star_unlocks`, contrôles

**Files:**
- Modify: `pipeline/schema/game_schema.sql`, `pipeline/schema/__init__.py`
- Create: `pipeline/unlocks.py`, `pipeline/tests/test_unlocks.py`, `pipeline/tests/fixtures/unlocks_mini.yaml`
- Modify: `pipeline/build.py`, `pipeline/fixture_db.py`
- Modify (tests) : `pipeline/tests/test_schema.py`, `pipeline/tests/test_build.py`, `pipeline/tests/test_fixture_db.py`, `pipeline/tests/test_real_mh4u.py`
- Modify: `pipeline/schema/LIRE_LES_DONNEES.md`
- Modify (appli, imposé par le passage au schéma 6) : `app/src/data/gameDb.ts`, `app/tests/unit/gameDb.test.ts`, `app/tests/e2e/errors.spec.ts`
- Regenerate: `app/tests/fixtures/test.game.db` (commitée), `data/mh4u.game.db` (non commitée)

**Interfaces:**
- Consumes: `pipeline/rules/mh4u-unlocks.yaml` (Task 1) ; `Report` (`pipeline/report.py`) ; table `quest_prereqs`.
- Produces:

```python
# pipeline/unlocks.py
KINDS = ("quest", "star", "hunter_rank", "monster", "other")
STAR_HUBS = ("caravan", "guild")
CATEGORY = "Déblocage des quêtes"
@dataclass
class Unlocks: star_rules: list; conditions: list
def load_unlocks(path: Path) -> Unlocks | None
def import_unlocks(conn: sqlite3.Connection, unlocks: Unlocks | None, game: str, report: Report) -> None
def find_cycles(deps: dict[str, set[str]]) -> list[list[str]]
# schéma : SCHEMA_VERSION = 6 ; tables quest_unlocks, star_unlocks (colonnes ci-dessous)
```

```ts
// app/src/data/gameDb.ts
export const SUPPORTED_SCHEMA_VERSIONS: readonly string[]; // ["5", "6"]
export const SUPPORTED_SCHEMA_VERSION = "6"; // version attendue affichée en cas d'incompatibilité
```

- [ ] **Step 1 : tests du pipeline**

```python
# pipeline/tests/test_unlocks.py
from pathlib import Path

import yaml

from pipeline.report import Report
from pipeline.unlocks import Unlocks, find_cycles, import_unlocks, load_unlocks

KEY_99 = ("INSERT INTO quests (id, name_fr, name_en, hub, category, rank, stars, location_id, goal_en) "
          "VALUES ('mh4u:quest:99', 'Clé ★2', 'Key 2', 'caravan', 'key', 'LR', 2, 'mh4u:location:1', 'Goal')")


def _unlocks(tmp_path: Path, content: dict) -> Unlocks:
    path = tmp_path / "unlocks.yaml"
    path.write_text(yaml.safe_dump(content, allow_unicode=True), encoding="utf-8")
    return load_unlocks(path)


def _rows(conn):
    return conn.execute("SELECT quest_id, kind, value, label_fr, source, verified FROM quest_unlocks "
                        "ORDER BY quest_id, kind, value").fetchall()


def test_load_absent(tmp_path):
    assert load_unlocks(tmp_path / "absent.yaml") is None


def test_prerequis_ghs(loaded):
    conn, _ = loaded
    report = Report()
    import_unlocks(conn, None, "mh4u", report)
    assert report.errors == []
    assert _rows(conn) == [("mh4u:quest:2", "quest", "mh4u:quest:1", "Terminer « Quête du steak »", "GHS", 1)]
    assert conn.execute("SELECT COUNT(*) FROM star_unlocks").fetchone()[0] == 0


def test_yaml_importe(loaded, tmp_path):
    conn, _ = loaded
    unlocks = _unlocks(tmp_path, {
        "star_rules": [{"hub": "caravan", "stars": 1, "quests": [1], "source": "https://exemple/regles", "verified": True}],
        "conditions": [
            {"quest": 2, "kind": "hunter_rank", "value": 30, "label_fr": "Rang de chasseur 30",
             "source": "https://exemple/hr", "verified": True},
            {"quest": 2, "kind": "monster", "value": 72, "label_fr": "Avoir chassé un Rathalos",
             "source": "https://exemple/m", "verified": True},
            {"quest": 2, "kind": "star", "value": "guild:7", "label_fr": "Guilde ★7 ouverte",
             "source": "https://exemple/s", "verified": True},
            {"quest": 3, "kind": "other", "label_fr": "Télécharger la quête", "verified": False},
        ],
    })
    report = Report()
    import_unlocks(conn, unlocks, "mh4u", report)
    assert report.errors == []
    assert _rows(conn) == [
        ("mh4u:quest:2", "hunter_rank", "30", "Rang de chasseur 30", "https://exemple/hr", 1),
        ("mh4u:quest:2", "monster", "mh4u:monster:72", "Avoir chassé un Rathalos", "https://exemple/m", 1),
        ("mh4u:quest:2", "quest", "mh4u:quest:1", "Terminer « Quête du steak »", "GHS", 1),
        ("mh4u:quest:2", "star", "guild:7", "Guilde ★7 ouverte", "https://exemple/s", 1),
        ("mh4u:quest:3", "other", "", "Télécharger la quête", "", 0),
    ]
    assert conn.execute("SELECT hub, stars, quest_id, source, verified FROM star_unlocks").fetchall() == [
        ("caravan", 1, "mh4u:quest:1", "https://exemple/regles", 1)]


def test_references_inconnues(loaded, tmp_path):
    conn, _ = loaded
    unlocks = _unlocks(tmp_path, {
        "star_rules": [{"hub": "caravan", "stars": 1, "quests": [999], "source": "s", "verified": True},
                       {"hub": "village", "stars": 1, "quests": [1], "source": "s", "verified": True}],
        "conditions": [
            {"quest": 999, "kind": "other", "label_fr": "x", "source": "s", "verified": True},
            {"quest": 2, "kind": "quest", "value": 998, "label_fr": "x", "source": "s", "verified": True},
            {"quest": 2, "kind": "monster", "value": 997, "label_fr": "x", "source": "s", "verified": True},
            {"quest": 2, "kind": "star", "value": "guild:11", "label_fr": "x", "source": "s", "verified": True},
            {"quest": 2, "kind": "rang", "value": 3, "label_fr": "x", "source": "s", "verified": True},
        ],
    })
    report = Report()
    import_unlocks(conn, unlocks, "mh4u", report)
    assert len(report.errors) == 7
    for text in ("« 999 »", "« 998 »", "« 997 »", "« guild:11 »", "« rang »", "village"):
        assert any(text in e for e in report.errors), text
    assert conn.execute("SELECT COUNT(*) FROM quest_unlocks WHERE source <> 'GHS'").fetchone()[0] == 0
    assert conn.execute("SELECT COUNT(*) FROM star_unlocks").fetchone()[0] == 0


def test_source_obligatoire_sauf_non_verifiee(loaded, tmp_path):
    conn, _ = loaded
    unlocks = _unlocks(tmp_path, {
        "star_rules": [{"hub": "guild", "stars": 1, "quests": [2], "verified": True}],
        "conditions": [
            {"quest": 2, "kind": "hunter_rank", "value": 5, "label_fr": "RC 5", "verified": True},
            {"quest": 2, "kind": "other", "label_fr": "Sans statut", "source": "s"},
            {"quest": 2, "kind": "monster", "value": 72, "label_fr": "Rathalos", "verified": False},
        ],
    })
    report = Report()
    import_unlocks(conn, unlocks, "mh4u", report)
    assert len(report.errors) == 3
    assert sum("sans source" in e for e in report.errors) == 2
    assert any("verified" in e for e in report.errors)
    assert ("mh4u:quest:2", "monster", "mh4u:monster:72", "Rathalos", "", 0) in _rows(conn)


def test_doublon_avec_ghs(loaded, tmp_path):
    conn, _ = loaded
    unlocks = _unlocks(tmp_path, {"conditions": [
        {"quest": 2, "kind": "quest", "value": 1, "label_fr": "Steak", "source": "s", "verified": True}]})
    report = Report()
    import_unlocks(conn, unlocks, "mh4u", report)
    assert any("double" in e for e in report.errors)


def test_cycle_refuse(loaded, tmp_path):
    conn, _ = loaded
    unlocks = _unlocks(tmp_path, {"conditions": [
        {"quest": 1, "kind": "quest", "value": 2, "label_fr": "Seigneur du ciel", "source": "s", "verified": True},
        {"quest": 3, "kind": "quest", "value": 3, "label_fr": "Elle-même", "source": "s", "verified": True}]})
    report = Report()
    import_unlocks(conn, unlocks, "mh4u", report)
    assert any("Cycle" in e and "mh4u:quest:1" in e and "mh4u:quest:2" in e for e in report.errors)
    assert any("propre condition" in e for e in report.errors)


def test_cycle_par_les_niveaux(loaded, tmp_path):
    conn, _ = loaded
    conn.execute(KEY_99)
    # ★2 s'ouvrirait avec la quête 99, qui est elle-même au niveau ★2.
    unlocks = _unlocks(tmp_path, {"star_rules": [
        {"hub": "caravan", "stars": 1, "quests": [99], "source": "s", "verified": True}]})
    report = Report()
    import_unlocks(conn, unlocks, "mh4u", report)
    assert any("Cycle" in e and "mh4u:quest:99" in e for e in report.errors)


def test_find_cycles():
    assert find_cycles({"a": {"b"}, "b": {"c"}, "c": set()}) == []
    assert find_cycles({"a": {"b"}, "b": {"a"}}) == [["a", "b", "a"]]
    assert find_cycles({"a": {"a"}}) == [["a", "a"]]
    assert find_cycles({"a": {"z"}}) == []


def test_avertissements(loaded, tmp_path):
    conn, _ = loaded
    conn.execute(KEY_99)
    report = Report()
    import_unlocks(conn, _unlocks(tmp_path, {}), "mh4u", report)
    assert report.errors == []
    assert "Niveau sans règle d'ouverture : Caravane ★1 → ★2 (ouvert sans condition)" in report.warnings
    assert sum(w.startswith("Niveau sans règle") for w in report.warnings) == 1 + 7  # Caravane ★1 ; Guilde ★1 à ★7
    assert any("mh4u:quest:99" in w and "clé sans condition" in w for w in report.warnings)
    assert set(report.warning_categories) == {"Déblocage des quêtes"}


def test_pas_d_avertissement_avec_regle(loaded, tmp_path):
    conn, _ = loaded
    conn.execute(KEY_99)
    report = Report()
    unlocks = _unlocks(tmp_path, {"star_rules": [
        {"hub": "caravan", "stars": 1, "quests": [1], "source": "s", "verified": True}]})
    import_unlocks(conn, unlocks, "mh4u", report)
    assert report.errors == []
    assert not any("Caravane" in w for w in report.warnings)
```

Dans `pipeline/tests/test_schema.py` : ajouter `"quest_unlocks", "star_unlocks"` à `EXPECTED_TABLES`, remplacer `test_schema_version_is_5` par :

```python
def test_schema_version_is_6():
    assert SCHEMA_VERSION == 6


def test_quest_unlocks_kind_controle():
    conn = sqlite3.connect(":memory:")
    create_schema(conn)
    with pytest.raises(sqlite3.IntegrityError):
        conn.execute("INSERT INTO quest_unlocks (quest_id, kind, value, label_fr) VALUES ('q', 'rang', '', 'x')")
```

Ajouter à `pipeline/tests/test_build.py` :

```python
def test_build_cree_les_tables_de_deblocage(tmp_path):
    target = build_game(FakeImporter(), tmp_path / "pipeline", tmp_path / "data", Report())
    conn = sqlite3.connect(target)
    assert conn.execute("SELECT COUNT(*) FROM quest_unlocks").fetchone()[0] == 0
    assert conn.execute("SELECT COUNT(*) FROM star_unlocks").fetchone()[0] == 0


def test_deblocage_reference_inconnue_fait_echouer_le_build(tmp_path):
    rules = tmp_path / "pipeline" / "rules"
    rules.mkdir(parents=True)
    (rules / "test-unlocks.yaml").write_text(
        "conditions:\n  - {quest: 1, kind: other, label_fr: x, source: s, verified: true}\n", encoding="utf-8")
    report = Report()
    assert build_game(FakeImporter(), tmp_path / "pipeline", tmp_path / "data", report) is None
    assert "quête inconnue" in (tmp_path / "data" / "test.report.md").read_text(encoding="utf-8")
```

Dans `pipeline/tests/test_fixture_db.py`, `test_build_fixture_db` : remplacer `== "5"` par `== "6"`, et ajouter :

```python
def test_fixture_deblocage(tmp_path):
    out = tmp_path / "t.db"
    build_fixture_db(out)
    conn = sqlite3.connect(out)
    assert conn.execute("SELECT quest_id, kind, value, source, verified FROM quest_unlocks "
                        "ORDER BY quest_id, kind, value").fetchall() == [
        ("mh4u:quest:2", "other", "", "", 0),
        ("mh4u:quest:2", "quest", "mh4u:quest:1", "GHS", 1),
        ("mh4u:quest:2", "star", "caravan:2", "test", 1),
        ("mh4u:quest:5", "hunter_rank", "3", "test", 1),
        ("mh4u:quest:5", "monster", "mh4u:monster:72", "test", 1),
    ]
    assert conn.execute("SELECT hub, stars, quest_id FROM star_unlocks").fetchall() == [("caravan", 1, "mh4u:quest:1")]
    conn.close()
```

Dans `pipeline/tests/test_real_mh4u.py` : `test_meta` attend `meta["schema_version"] == "6"` ; ajouter :

```python
def test_deblocages_ghs_repris(db):
    ghs = db.execute("SELECT COUNT(*) FROM quest_unlocks WHERE source = 'GHS' AND kind = 'quest'").fetchone()[0]
    assert ghs == db.execute("SELECT COUNT(*) FROM quest_prereqs").fetchone()[0] == 319
```

Run: `.venv/Scripts/python -m pytest pipeline/tests/test_unlocks.py pipeline/tests/test_schema.py pipeline/tests/test_build.py pipeline/tests/test_fixture_db.py -q` → FAIL (`ModuleNotFoundError: pipeline.unlocks`).

- [ ] **Step 2 : schéma v6**

`pipeline/schema/__init__.py` : `SCHEMA_VERSION = 6`. `pipeline/schema/game_schema.sql` : première ligne `-- Schéma commun des bases <jeu>.game.db — version 6.` ; ajouter après la table `quest_prereqs` :

```sql
-- Déblocage des quêtes : prérequis GHS + pipeline/rules/<jeu>-unlocks.yaml (voir LIRE_LES_DONNEES.md §9).
CREATE TABLE quest_unlocks (
  quest_id TEXT NOT NULL REFERENCES quests(id),
  kind TEXT NOT NULL CHECK (kind IN ('quest', 'star', 'hunter_rank', 'monster', 'other')),
  value TEXT NOT NULL DEFAULT '',
  label_fr TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT '',
  verified INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (quest_id, kind, value, label_fr)
);

-- Le niveau stars+1 du lieu s'ouvre quand toutes les quêtes listées pour (hub, stars) sont faites.
CREATE TABLE star_unlocks (
  hub TEXT NOT NULL,
  stars INTEGER NOT NULL,
  quest_id TEXT NOT NULL REFERENCES quests(id),
  source TEXT NOT NULL DEFAULT '',
  verified INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (hub, stars, quest_id)
);
```

et, avec les autres index : `CREATE INDEX idx_quest_unlocks_value ON quest_unlocks(value);`

- [ ] **Step 3 : `pipeline/unlocks.py`**

```python
"""Déblocage des quêtes : prérequis GHS (quest_prereqs) et pipeline/rules/<jeu>-unlocks.yaml → quest_unlocks, star_unlocks."""
import sqlite3
from dataclasses import dataclass, field
from pathlib import Path

import yaml

from pipeline.report import Report

KINDS = ("quest", "star", "hunter_rank", "monster", "other")
STAR_HUBS = ("caravan", "guild")
HUB_FR = {"caravan": "Caravane", "guild": "Guilde"}
CATEGORY = "Déblocage des quêtes"


@dataclass
class Unlocks:
    star_rules: list = field(default_factory=list)
    conditions: list = field(default_factory=list)


def load_unlocks(path: Path) -> Unlocks | None:
    path = Path(path)
    if not path.exists():
        return None
    raw = yaml.safe_load(path.read_text(encoding="utf-8")) or {}
    return Unlocks(star_rules=list(raw.get("star_rules") or []), conditions=list(raw.get("conditions") or []))


def _is_int(value) -> bool:
    return isinstance(value, int) and not isinstance(value, bool)


def _sourced(entry: dict, where: str, report: Report) -> bool:
    verified = entry.get("verified")
    if not isinstance(verified, bool):
        report.error(f"Déblocage : {where} : verified (true ou false) obligatoire")
        return False
    source = entry.get("source")
    if verified and not (isinstance(source, str) and source.strip()):
        report.error(f"Déblocage : {where} : sans source (renseigner source, ou verified: false)")
        return False
    return True


def _star_rules(entries: list, game: str, quests: dict, report: Report) -> list[tuple]:
    rules: list[tuple] = []
    levels: set[tuple[str, int]] = set()
    for i, rule in enumerate(entries, 1):
        where = f"règle d'ouverture n° {i}"
        if not isinstance(rule, dict):
            report.error(f"Déblocage : {where} : entrée invalide")
            continue
        hub, stars, numbers = rule.get("hub"), rule.get("stars"), rule.get("quests")
        if hub not in STAR_HUBS or not _is_int(stars) or stars < 1:
            report.error(f"Déblocage : {where} : lieu « {hub} » ou niveau « {stars} » invalide "
                         "(caravan ou guild, entier ≥ 1)")
            continue
        where = f"règle d'ouverture {HUB_FR[hub]} ★{stars}"
        if (hub, stars) in levels:
            report.error(f"Déblocage : {where} en double")
            continue
        levels.add((hub, stars))
        if not isinstance(numbers, list) or not numbers:
            report.error(f"Déblocage : {where} : liste de quêtes vide ou absente")
            continue
        if not _sourced(rule, where, report):
            continue
        listed: set[str] = set()
        for n in numbers:
            qid = f"{game}:quest:{n}"
            if not _is_int(n) or qid not in quests:
                report.error(f"Déblocage : {where} : quête inconnue « {n} »")
                continue
            if qid in listed:
                continue
            listed.add(qid)
            if quests[qid][:2] != (hub, stars):
                report.warn(f"{where} : {qid} n'est pas une quête de ce niveau", CATEGORY)
            rules.append((hub, stars, qid, rule.get("source") or "", int(rule["verified"])))
    return rules


def _condition_value(kind, value, game: str, quests: dict, monsters: set, max_stars: dict,
                     where: str, report: Report) -> str | None:
    if kind == "quest":
        qid = f"{game}:quest:{value}"
        if _is_int(value) and qid in quests:
            return qid
        report.error(f"Déblocage : {where} : quête inconnue « {value} »")
    elif kind == "monster":
        mid = f"{game}:monster:{value}"
        if _is_int(value) and mid in monsters:
            return mid
        report.error(f"Déblocage : {where} : monstre inconnu « {value} »")
    elif kind == "hunter_rank":
        if _is_int(value) and value >= 1:
            return str(value)
        report.error(f"Déblocage : {where} : rang de chasseur invalide « {value} »")
    elif kind == "star":
        hub, _, stars = str(value).partition(":")
        if hub in STAR_HUBS and stars.isdigit() and 1 <= int(stars) <= max_stars.get(hub, 0):
            return f"{hub}:{int(stars)}"
        report.error(f"Déblocage : {where} : niveau inconnu « {value} »")
    elif kind == "other":
        if value is None:
            return ""
        report.error(f"Déblocage : {where} : une condition « other » n'a pas de value")
    else:
        report.error(f"Déblocage : {where} : type inconnu « {kind} » (attendu : {', '.join(KINDS)})")
    return None


def _conditions(entries: list, game: str, quests: dict, monsters: set, max_stars: dict, seen: set,
                report: Report) -> list[tuple]:
    rows: list[tuple] = []
    for i, cond in enumerate(entries, 1):
        if not isinstance(cond, dict):
            report.error(f"Déblocage : condition n° {i} : entrée invalide")
            continue
        number = cond.get("quest")
        where = f"condition n° {i} (quête {number})"
        qid = f"{game}:quest:{number}"
        if not _is_int(number) or qid not in quests:
            report.error(f"Déblocage : {where} : quête inconnue « {number} »")
            continue
        kind = cond.get("kind")
        value = _condition_value(kind, cond.get("value"), game, quests, monsters, max_stars, where, report)
        if value is None:
            continue
        if kind == "quest" and value == qid:
            report.error(f"Déblocage : {where} : une quête ne peut pas être sa propre condition")
            continue
        label = cond.get("label_fr")
        if not isinstance(label, str) or not label.strip():
            report.error(f"Déblocage : {where} : label_fr obligatoire")
            continue
        if not _sourced(cond, where, report):
            continue
        key = (qid, kind, label.strip() if kind == "other" else value)
        if key in seen:
            report.error(f"Déblocage : {where} : condition en double (déjà présente, GHS compris)")
            continue
        seen.add(key)
        rows.append((qid, kind, value, label.strip(), cond.get("source") or "", int(cond["verified"])))
    return rows


def find_cycles(deps: dict[str, set[str]]) -> list[list[str]]:
    """Cycles du graphe quête → quêtes dont elle dépend (parcours en profondeur itératif ; nœud inconnu ignoré)."""
    white, grey, black = 0, 1, 2
    color = {node: white for node in deps}
    cycles: list[list[str]] = []
    for start in sorted(deps):
        if color[start] != white:
            continue
        color[start] = grey
        path = [start]
        stack = [iter(sorted(deps[start]))]
        while stack:
            nxt = next(stack[-1], None)
            if nxt is None:
                color[path.pop()] = black
                stack.pop()
                continue
            state = color.get(nxt, black)
            if state == grey:
                cycles.append(path[path.index(nxt):] + [nxt])
            elif state == white:
                color[nxt] = grey
                path.append(nxt)
                stack.append(iter(sorted(deps.get(nxt, ()))))
    return cycles


def _dependencies(rows: list[tuple], rules: list[tuple], quests: dict) -> dict[str, set[str]]:
    """Quête → quêtes à faire avant : conditions `quest`, règles des niveaux inférieurs du lieu, conditions `star`."""
    by_level: dict[tuple[str, int], list[str]] = {}
    for hub, stars, qid, _, _ in rules:
        by_level.setdefault((hub, stars), []).append(qid)

    def below(hub: str, stars: int) -> set[str]:
        return {qid for (h, s), ids in by_level.items() if h == hub and s < stars for qid in ids}

    deps: dict[str, set[str]] = {qid: set() for qid in quests}
    for qid, (hub, stars, _, _) in quests.items():
        if hub in STAR_HUBS:
            deps[qid] |= below(hub, stars)
    for qid, kind, value, *_ in rows:
        if kind == "quest":
            deps.setdefault(qid, set()).add(value)
        elif kind == "star":
            hub, _, stars = value.partition(":")
            deps.setdefault(qid, set()).update(below(hub, int(stars)))
    return deps


def _warn_gaps(rows: list[tuple], rules: list[tuple], quests: dict, max_stars: dict, report: Report) -> None:
    levels = {(hub, stars) for hub, stars, *_ in rules}
    for hub in STAR_HUBS:
        for n in range(1, max_stars.get(hub, 0)):
            if (hub, n) not in levels:
                report.warn(f"Niveau sans règle d'ouverture : {HUB_FR[hub]} ★{n} → ★{n + 1} (ouvert sans condition)",
                            CATEGORY)
    with_condition = {row[0] for row in rows}
    for qid, (hub, stars, category, name) in sorted(quests.items()):
        if (hub in STAR_HUBS and category in ("key", "urgent") and qid not in with_condition and stars > 1
                and (hub, stars - 1) not in levels):
            label = "clé" if category == "key" else "urgente"
            report.warn(f"Quête {label} sans condition de déblocage : {qid} « {name} » ({HUB_FR[hub]} ★{stars})",
                        CATEGORY)


def import_unlocks(conn: sqlite3.Connection, unlocks: Unlocks | None, game: str, report: Report) -> None:
    """Écrit quest_unlocks (GHS + YAML) et star_unlocks ; erreurs et avertissements dans le rapport."""
    quests = {qid: (hub, stars, category, name) for qid, hub, stars, category, name
              in conn.execute("SELECT id, hub, stars, category, name_fr FROM quests")}
    monsters = {row[0] for row in conn.execute("SELECT id FROM monsters")}
    max_stars: dict[str, int] = {}
    for hub, stars, _, _ in quests.values():
        max_stars[hub] = max(max_stars.get(hub, 0), stars)

    rows: list[tuple] = []
    seen: set[tuple] = set()
    for quest_id, prereq_id in conn.execute(
            "SELECT quest_id, prereq_quest_id FROM quest_prereqs ORDER BY quest_id, prereq_quest_id").fetchall():
        name = quests[prereq_id][3] if prereq_id in quests else prereq_id
        rows.append((quest_id, "quest", prereq_id, f"Terminer « {name} »", "GHS", 1))
        seen.add((quest_id, "quest", prereq_id))

    rules: list[tuple] = []
    if unlocks is not None:
        rules = _star_rules(unlocks.star_rules, game, quests, report)
        rows += _conditions(unlocks.conditions, game, quests, monsters, max_stars, seen, report)

    conn.executemany("INSERT INTO quest_unlocks (quest_id, kind, value, label_fr, source, verified) "
                     "VALUES (?1, ?2, ?3, ?4, ?5, ?6)", rows)
    conn.executemany("INSERT INTO star_unlocks (hub, stars, quest_id, source, verified) "
                     "VALUES (?1, ?2, ?3, ?4, ?5)", rules)
    for cycle in find_cycles(_dependencies(rows, rules, quests)):
        report.error(f"Cycle de déblocage : {' → '.join(cycle)}")
    _warn_gaps(rows, rules, quests, max_stars, report)
    conn.commit()
```

- [ ] **Step 4 : branchements**

`pipeline/build.py` : ajouter `from pipeline.unlocks import import_unlocks, load_unlocks` et, dans `build_game`, juste après le bloc `if rules is not None: …` (avant `validate(...)`) :

```python
            unlocks = load_unlocks(Path(pipeline_dir) / "rules" / f"{importer.game}-unlocks.yaml")
            import_unlocks(conn, unlocks, importer.game, report)
```

`pipeline/tests/fixtures/unlocks_mini.yaml` :

```yaml
# pipeline/tests/fixtures/unlocks_mini.yaml — déblocages de la base de test (valeurs de test)
star_rules:
  - {hub: caravan, stars: 1, quests: [1], source: "test", verified: true}
conditions:
  - {quest: 2, kind: star, value: "caravan:2", label_fr: "Caravane ★2 ouverte", source: "test", verified: true}
  - {quest: 2, kind: other, label_fr: "Parler au chef de la Guilde", verified: false}
  - {quest: 5, kind: hunter_rank, value: 3, label_fr: "Rang de chasseur 3 minimum", source: "test", verified: true}
  - {quest: 5, kind: monster, value: 72, label_fr: "Avoir chassé un Rathalos", source: "test", verified: true}
```

`pipeline/fixture_db.py` : ajouter `from pipeline.unlocks import import_unlocks, load_unlocks` et, dans `build_fixture_db`, juste après `write_rules(conn, rules, "mh4u")` :

```python
    import_unlocks(conn, load_unlocks(PIPELINE_DIR / "tests" / "fixtures" / "unlocks_mini.yaml"), "mh4u", report)
```

Run: `.venv/Scripts/python -m pytest -q -m "not real"` → PASS (tous).

- [ ] **Step 5 : l'appli accepte les schémas 5 et 6**

`app/src/data/gameDb.ts` : remplacer `export const SUPPORTED_SCHEMA_VERSION = "5";` par :

```ts
/** Versions lisibles : la 5 n'a pas les tables de déblocage (écran Progression « base à mettre à jour »). */
export const SUPPORTED_SCHEMA_VERSIONS: readonly string[] = ["5", "6"];
/** Version attendue, affichée quand la base est incompatible. */
export const SUPPORTED_SCHEMA_VERSION = "6";
```

et le contrôle dans `openGameDb` :

```ts
  if (found === null || !SUPPORTED_SCHEMA_VERSIONS.includes(found)) {
    await db.close();
    throw new IncompatibleGameDb(found, SUPPORTED_SCHEMA_VERSION);
  }
```

`app/tests/unit/gameDb.test.ts` : dans « refuse une version de schéma différente », `expect(error.expected).toBe("6");` ; ajouter :

```ts
  it("accepte encore une base de schéma 5 (sans tables de déblocage)", async () => {
    const path = join(mkdtempSync(join(tmpdir(), "mh-")), "v5.game.db");
    copyFileSync(FIXTURE, path);
    const raw = new DatabaseSync(path);
    raw.exec("DROP TABLE quest_unlocks; DROP TABLE star_unlocks; UPDATE meta SET value = '5' WHERE key = 'schema_version'");
    raw.close();
    const db = await openGameDb(path, nodeFileOps, async (p) => openNodeDb(p, { readOnly: true }));
    expect(db.game).toBe("mh4u");
    await db.close();
  });
```

`app/tests/e2e/errors.spec.ts` : `toContainText("attendu 5")` → `toContainText("attendu 6")` (exécuté en Task 7).

- [ ] **Step 6 : reconstruire la vraie base et la base de test**

Run :

```bash
.venv/Scripts/python -m pipeline build mh4u --offline
.venv/Scripts/python -m pipeline build-fixture app/tests/fixtures/test.game.db
```

Expected : « 0 erreur(s), N avertissement(s) » puis « Base générée : …data/mh4u.game.db ». `data/mh4u.report.md` contient une section `### Déblocage des quêtes (…)`. Si le build échoue à cause de `pipeline/rules/mh4u-unlocks.yaml` (référence inconnue, source manquante, cycle) : corriger l'entrée (identifiant, ou `verified: false`) et consigner la correction dans `docs/research/mh4u-unlocks.md`.

Run : `.venv/Scripts/python -m pytest -q` → PASS (tests réels compris) ; dans `app/` : `npm test`, `npm run typecheck` → PASS.

- [ ] **Step 7 : documentation des données**

`pipeline/schema/LIRE_LES_DONNEES.md` : ligne 3, `version 5` → `version 6` ; ajouter à la fin :

```markdown
## 9. Déblocage des quêtes

- `quest_unlocks(quest_id, kind, value, label_fr, source, verified)` : une ligne par condition de déblocage d'une quête. `kind` :
  - `quest` : `value` = identifiant d'une quête à avoir terminée ;
  - `star` : `value` = `<lieu>:<étoiles>` (ex. `caravan:6`) : ce niveau d'un lieu doit être ouvert ;
  - `hunter_rank` : `value` = rang de chasseur minimum (entier écrit en texte) ;
  - `monster` : `value` = identifiant d'un monstre déjà chassé ou capturé, c'est-à-dire cible d'une quête terminée (les intrus, `quest_monsters.unstable = 1`, ne comptent pas) ;
  - `other` : condition en texte libre (`label_fr`), `value` vide.
- `source` = `GHS` pour les prérequis repris de `quest_prereqs` (tous `verified = 1`) ; sinon une URL ou une référence. `verified = 0` : condition non confirmée, à afficher « condition non vérifiée » ; elle ne verrouille jamais une quête (état « à vérifier »).
- `star_unlocks(hub, stars, quest_id, source, verified)` : le niveau `stars + 1` du lieu `hub` (`caravan` ou `guild`) s'ouvre quand toutes les quêtes listées pour (`hub`, `stars`) sont faites. ★1 est toujours ouvert ; un niveau est ouvert quand les règles de tous les niveaux inférieurs du lieu sont faites. Un niveau sans règle pour le niveau précédent s'ouvre dès que celui-ci est ouvert (signalé dans le rapport de build). Les quêtes d'événement n'ont pas de niveau à ouvrir. Le niveau propre d'une quête n'est pas répété dans `quest_unlocks`.
- `quest_prereqs` est conservée telle quelle (source GHS brute).
- Contenu : prérequis GHS + `pipeline/rules/<jeu>-unlocks.yaml` (une source par entrée). Le build échoue sur une quête, un monstre ou un niveau inconnu, une condition sans source non marquée `verified: false`, une condition en double, ou un cycle de prérequis (niveaux compris). Les niveaux sans règle et les quêtes clés ou urgentes sans condition dans un niveau sans règle sont listés en avertissement (« Déblocage des quêtes »).
- Une base de schéma 5 (sans ces tables) reste lisible par l'appli : l'écran Progression affiche « base à mettre à jour ».
```

- [ ] **Step 8 : commit**

```bash
git add pipeline app/src/data/gameDb.ts app/tests/unit/gameDb.test.ts app/tests/e2e/errors.spec.ts app/tests/fixtures/test.game.db
git commit -m "feat(pipeline): schéma v6, déblocage des quêtes (quest_unlocks, star_unlocks) et contrôles

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

(`git status` ne doit lister ni `data/` ni `pipeline/sources/`.)

---

### Task 3 : Données appli — requêtes, état « faite », clés de réglages

**Files:**
- Create: `app/src/data/queries/progression.ts`, `app/tests/unit/progressionQueries.test.ts`
- Modify: `app/src/domain/forgeTypes.ts`, `app/src/data/userDb.ts`, `app/tests/unit/userDb.test.ts`

**Interfaces:**
- Consumes: `GameDb` ; `Hub`, `Rank` (`app/src/domain/gameTerms.ts`) ; tables v6 (Task 2).
- Produces:

```ts
// app/src/data/queries/progression.ts
export type UnlockKind = "quest" | "star" | "hunter_rank" | "monster" | "other";
export type QuestCategory = "key" | "urgent" | "normal";
export interface ProgressionQuest { id: string; nameFr: string; hub: Hub; category: QuestCategory; rank: Rank; stars: number; notInFr: boolean }
export interface UnlockCondition { questId: string; kind: UnlockKind; value: string; labelFr: string; source: string; verified: boolean }
export interface StarRule { hub: Hub; stars: number; questId: string; source: string; verified: boolean }
export interface QuestTarget { questId: string; monsterId: string; unstable: boolean }
export interface ProgressionData { quests: ProgressionQuest[]; conditions: UnlockCondition[]; starRules: StarRule[]; targets: QuestTarget[] }
export function questNumber(id: string): number;
export async function hasUnlockTables(db: Pick<GameDb, "select">): Promise<boolean>;
export async function loadProgressionData(db: Pick<GameDb, "select">): Promise<ProgressionData | null>; // null : base v5
// forgeTypes.ts
export type ProgressState = "forged" | "goal" | "done";
// userDb.ts
GAME_SETTING_KEYS.hunterRank = "progression.hunterRank"; GAME_SETTING_KEYS.hub = "progression.hub";
```

- [ ] **Step 1 : tests**

```ts
// app/tests/unit/progressionQueries.test.ts
import { copyFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { openGameDb, type GameDb } from "../../src/data/gameDb";
import { loadProgressionData, questNumber } from "../../src/data/queries/progression";
import { GAME_SETTING_KEYS } from "../../src/data/userDb";
import { openNodeDb } from "../support/nodeExecutor";
import { nodeFileOps } from "../support/nodeFileOps";

const FIXTURE = join(import.meta.dirname, "..", "fixtures", "test.game.db");

describe("données de progression", () => {
  let db: GameDb;
  beforeAll(async () => {
    db = await openGameDb(FIXTURE, nodeFileOps, async (p) => openNodeDb(p, { readOnly: true }));
  });
  afterAll(async () => {
    await db.close();
  });

  it("quêtes, conditions, règles d'ouverture et cibles", async () => {
    const data = (await loadProgressionData(db))!;
    expect(data.quests.map((q) => q.id)).toEqual(["mh4u:quest:1", "mh4u:quest:5", "mh4u:quest:3", "mh4u:quest:2"]);
    expect(data.quests[0]).toEqual({ id: "mh4u:quest:1", nameFr: "Quête du steak", hub: "caravan", category: "key", rank: "LR", stars: 1, notInFr: false });
    expect(data.quests.find((q) => q.id === "mh4u:quest:3")!.notInFr).toBe(true);
    expect(data.conditions).toEqual([
      { questId: "mh4u:quest:2", kind: "other", value: "", labelFr: "Parler au chef de la Guilde", source: "", verified: false },
      { questId: "mh4u:quest:2", kind: "quest", value: "mh4u:quest:1", labelFr: "Terminer « Quête du steak »", source: "GHS", verified: true },
      { questId: "mh4u:quest:2", kind: "star", value: "caravan:2", labelFr: "Caravane ★2 ouverte", source: "test", verified: true },
      { questId: "mh4u:quest:5", kind: "hunter_rank", value: "3", labelFr: "Rang de chasseur 3 minimum", source: "test", verified: true },
      { questId: "mh4u:quest:5", kind: "monster", value: "mh4u:monster:72", labelFr: "Avoir chassé un Rathalos", source: "test", verified: true },
    ]);
    expect(data.starRules).toEqual([{ hub: "caravan", stars: 1, questId: "mh4u:quest:1", source: "test", verified: true }]);
    expect(data.targets).toContainEqual({ questId: "mh4u:quest:5", monsterId: "mh4u:monster:72", unstable: true });
    expect(data.targets).toContainEqual({ questId: "mh4u:quest:1", monsterId: "mh4u:monster:1", unstable: false });
    expect(questNumber("mh4u:quest:42")).toBe(42);
  });

  it("ancienne base sans tables de déblocage : null", async () => {
    const path = join(mkdtempSync(join(tmpdir(), "mh-")), "v5.game.db");
    copyFileSync(FIXTURE, path);
    const raw = new DatabaseSync(path);
    raw.exec("DROP TABLE quest_unlocks; DROP TABLE star_unlocks; UPDATE meta SET value = '5' WHERE key = 'schema_version'");
    raw.close();
    const old = await openGameDb(path, nodeFileOps, async (p) => openNodeDb(p, { readOnly: true }));
    expect(await loadProgressionData(old)).toBeNull();
    await old.close();
  });

  it("clés de réglages", () => {
    expect(GAME_SETTING_KEYS.hunterRank).toBe("progression.hunterRank");
    expect(GAME_SETTING_KEYS.hub).toBe("progression.hub");
  });
});
```

Ajouter à la fin de `app/tests/unit/userDb.test.ts` :

```ts
describe("progression des quêtes", () => {
  it("conserve l'état « faite » à côté des états de la collection", async () => {
    const { path } = tempDb();
    const { db } = await openUserDb(path, nodeFileOps, openNode);
    await db.setProgress("mh4u:quest:1", "done");
    await db.setProgress("mh4u:weapon:1", "forged");
    const all = await db.getAllProgress();
    expect(all.get("mh4u:quest:1")).toBe("done");
    expect(all.get("mh4u:weapon:1")).toBe("forged");
    await db.close();
  });
});
```

Run (dans `app/`) : `npm test -- progressionQueries userDb` → FAIL.

- [ ] **Step 2 : implémentation**

`app/src/domain/forgeTypes.ts` : `export type ProgressState = "forged" | "goal" | "done";`

`app/src/data/userDb.ts` :
- dans `getAllProgress`, remplacer le filtre par `rows.filter((r) => r.state === "forged" || r.state === "goal" || r.state === "done")` ;
- ajouter à `GAME_SETTING_KEYS` : `hunterRank: "progression.hunterRank",` et `hub: "progression.hub",`.

```ts
// app/src/data/queries/progression.ts
import type { GameDb } from "../gameDb";
import type { Hub, Rank } from "../../domain/gameTerms";

type Db = Pick<GameDb, "select">;
type Raw = Record<string, unknown>;

export type UnlockKind = "quest" | "star" | "hunter_rank" | "monster" | "other";
export type QuestCategory = "key" | "urgent" | "normal";
export interface ProgressionQuest { id: string; nameFr: string; hub: Hub; category: QuestCategory; rank: Rank; stars: number; notInFr: boolean }
export interface UnlockCondition { questId: string; kind: UnlockKind; value: string; labelFr: string; source: string; verified: boolean }
export interface StarRule { hub: Hub; stars: number; questId: string; source: string; verified: boolean }
export interface QuestTarget { questId: string; monsterId: string; unstable: boolean }
export interface ProgressionData { quests: ProgressionQuest[]; conditions: UnlockCondition[]; starRules: StarRule[]; targets: QuestTarget[] }

/** « mh4u:quest:42 » → 42. */
export function questNumber(id: string): number {
  return Number(id.slice(id.lastIndexOf(":") + 1));
}

/** Vrai si la base de jeu contient les tables de déblocage (schéma 6). */
export async function hasUnlockTables(db: Db): Promise<boolean> {
  const rows = await db.select<{ n: number }>(
    "SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'table' AND name IN (?1, ?2)",
    ["quest_unlocks", "star_unlocks"],
  );
  return Number(rows[0]?.n ?? 0) === 2;
}

/** Quêtes, conditions de déblocage, règles d'ouverture et cibles ; null si la base est trop ancienne. */
export async function loadProgressionData(db: Db): Promise<ProgressionData | null> {
  if (!(await hasUnlockTables(db))) return null;
  const quests = (await db.select<Raw>("SELECT id, name_fr, hub, category, rank, stars, not_in_fr FROM quests"))
    .map((r): ProgressionQuest => ({
      id: String(r.id), nameFr: String(r.name_fr), hub: String(r.hub) as Hub, category: String(r.category) as QuestCategory,
      rank: String(r.rank) as Rank, stars: Number(r.stars), notInFr: Number(r.not_in_fr) === 1,
    }))
    .sort((a, b) => a.hub.localeCompare(b.hub) || a.stars - b.stars || questNumber(a.id) - questNumber(b.id));
  const conditions = (await db.select<Raw>(
    "SELECT quest_id, kind, value, label_fr, source, verified FROM quest_unlocks ORDER BY quest_id, kind, value, label_fr",
  )).map((r): UnlockCondition => ({
    questId: String(r.quest_id), kind: String(r.kind) as UnlockKind, value: String(r.value), labelFr: String(r.label_fr),
    source: String(r.source), verified: Number(r.verified) === 1,
  }));
  const starRules = (await db.select<Raw>(
    "SELECT hub, stars, quest_id, source, verified FROM star_unlocks ORDER BY hub, stars, quest_id",
  )).map((r): StarRule => ({
    hub: String(r.hub) as Hub, stars: Number(r.stars), questId: String(r.quest_id), source: String(r.source),
    verified: Number(r.verified) === 1,
  }));
  const targets = (await db.select<Raw>("SELECT quest_id, monster_id, unstable FROM quest_monsters"))
    .map((r): QuestTarget => ({ questId: String(r.quest_id), monsterId: String(r.monster_id), unstable: Number(r.unstable) === 1 }));
  return { quests, conditions, starRules, targets };
}
```

- [ ] **Step 3 : vérifier et commiter**

Run : `npm test`, `npm run typecheck` → PASS.

```bash
git add app/src/data/queries/progression.ts app/src/domain/forgeTypes.ts app/src/data/userDb.ts app/tests/unit/progressionQueries.test.ts app/tests/unit/userDb.test.ts
git commit -m "feat(app): données de progression, état « faite » et clés de réglages

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4 : Logique de progression (domaine pur)

**Files:**
- Create: `app/src/domain/progression.ts`, `app/tests/unit/progression.test.ts`

**Interfaces:**
- Consumes: types de la Task 3 ; `ProgressMap` (`forgeTypes.ts`) ; `HUB_LABELS`, `Hub` (`gameTerms.ts`).
- Produces:

```ts
export type ProgressionHub = "caravan" | "guild";
export const PROGRESSION_HUBS: ProgressionHub[];          // ["caravan", "guild"]
export const DEFAULT_PROGRESSION_HUB: ProgressionHub;     // "caravan"
export type QuestStatus = "done" | "available" | "check" | "locked";
export type ConditionState = "met" | "unmet" | "check";
export const STATUS_LABELS: Record<QuestStatus, string>;
export const CATEGORY_LABELS: Record<QuestCategory, string>;
export const CHECK_NOTE: string;                          // "condition à vérifier en jeu"
export interface Progression { quests: ReadonlyMap<string, ProgressionQuest>; conditions: ReadonlyMap<string, UnlockCondition[]>; rules: ReadonlyMap<string, StarRule[]>; done: ReadonlySet<string>; hunted: ReadonlySet<string>; hunterRank: number | null; maxStars: ReadonlyMap<Hub, number> }
export interface Missing { label: string; questId: string | null; condition: UnlockCondition | null }
export interface QuestLine { quest: ProgressionQuest; status: QuestStatus; missing: Missing[]; toCheck: UnlockCondition[] }
export interface NextStep { level: number; maxLevel: number; keys: QuestLine[]; urgent: QuestLine[]; newlyUnlocked: QuestLine[]; near: QuestLine[] }
export type ChainStep = { type: "quest"; quest: ProgressionQuest; status: QuestStatus } | { type: "condition"; condition: UnlockCondition; state: "unmet" | "check" };
export interface Dependents { quests: ProgressionQuest[]; opens: { hub: Hub; stars: number }[] }
export interface LevelGroup { stars: number; open: boolean; lines: QuestLine[] }
export function levelLabel(hub: Hub, stars: number): string;     // "Caravane ★2"
export function createProgression(data: ProgressionData, progress: ProgressMap, hunterRank: number | null): Progression;
export function isLevelOpen(p: Progression, hub: Hub, stars: number): boolean;
export function currentLevel(p: Progression, hub: Hub): number;
export function conditionState(p: Progression, c: UnlockCondition): ConditionState;
export function questLine(p: Progression, questId: string): QuestLine | null;
export function nextStep(p: Progression, hub: ProgressionHub): NextStep;
export function unlockChain(p: Progression, questId: string): ChainStep[];
export function shortcutTargets(p: Progression, hub: ProgressionHub, level: number): string[];
export function dependents(p: Progression, questId: string): Dependents;
export function questsByLevel(p: Progression, hub: Hub): LevelGroup[];
export function parseHunterRank(raw: string | null): { value: number | null; error: boolean };
export function sanitizeHunterRank(text: string): number | null | "invalid";
export function parseProgressionHub(raw: string | null): { value: ProgressionHub; error: boolean };
```

Règles (spec §2) reprises par le code :
- Niveau ouvert : ★1 toujours ; ★N ouvert quand toutes les quêtes des règles des niveaux 1 à N−1 du lieu sont faites (une règle absente ne bloque rien) ; Événement toujours ouvert. Niveau actuel = plus haut niveau ouvert.
- Monstre chassé : cible non intruse d'une quête faite.
- Condition : non vérifiée ou `other` → « à vérifier » ; `hunter_rank` avec rang vide → « à vérifier » ; sinon remplie ou non remplie.
- État : faite ; verrouillée (niveau fermé ou condition non remplie, listées dans `missing`) ; à vérifier ; disponible.
- Prochaine étape : clés non faites du niveau actuel (disponibles et à vérifier d'abord) ; urgentes du niveau actuel avec leur état ; « nouvellement débloquées » = non faites, disponibles ou à vérifier, avec au moins une condition autre que `star` ; « proches » = verrouillées par une seule condition manquante, niveau ouvert. Les deux dernières listes excluent les quêtes déjà montrées en clés ou urgentes.
- Quête cochée inconnue de la base : ignorée.

- [ ] **Step 1 : tests (cas calculés à la main)**

```ts
// app/tests/unit/progression.test.ts
import { describe, expect, it } from "vitest";
import type { ProgressionData, ProgressionQuest, QuestCategory, UnlockCondition, UnlockKind } from "../../src/data/queries/progression";
import type { ProgressMap } from "../../src/domain/forgeTypes";
import type { Hub } from "../../src/domain/gameTerms";
import {
  conditionState, createProgression, currentLevel, dependents, isLevelOpen, nextStep, parseHunterRank, parseProgressionHub,
  questLine, questsByLevel, sanitizeHunterRank, shortcutTargets, unlockChain, type ChainStep, type Progression,
} from "../../src/domain/progression";

const id = (n: number) => `mh4u:quest:${n}`;
const q = (n: number, hub: Hub, stars: number, category: QuestCategory = "normal"): ProgressionQuest =>
  ({ id: id(n), nameFr: `Q${n}`, hub, category, rank: "LR", stars, notInFr: false });
const c = (n: number, kind: UnlockKind, value: string, verified = true): UnlockCondition =>
  ({ questId: id(n), kind, value, labelFr: `C${n}-${kind}`, source: verified ? "src" : "", verified });
const rule = (hub: Hub, stars: number, n: number) => ({ hub, stars, questId: id(n), source: "src", verified: true });

// Caravane : ★1 clés 1, 2 ; normales 3 (après 2), 9 (condition libre non vérifiée).
//            ★2 clés 4 (rang 9), 11 ; urgente 5 ; normale 6 (Rathalos chassé).
//            ★3 clé 7 (après 6, non vérifiée) ; normale 8 (rang 5).
// Guilde : ★1 clé 20 ; ★2 clé 21 (Caravane ★2 ouverte). Événement : 30.
// Règles : Caravane ★1 → 1, 2 ; Caravane ★2 → 4, 5 ; Guilde ★1 → 20.
const DATA: ProgressionData = {
  quests: [
    q(1, "caravan", 1, "key"), q(2, "caravan", 1, "key"), q(3, "caravan", 1), q(9, "caravan", 1),
    q(4, "caravan", 2, "key"), q(11, "caravan", 2, "key"), q(5, "caravan", 2, "urgent"), q(6, "caravan", 2),
    q(7, "caravan", 3, "key"), q(8, "caravan", 3),
    q(20, "guild", 1, "key"), q(21, "guild", 2, "key"),
    q(30, "event", 1),
  ],
  conditions: [
    c(3, "quest", id(2)), c(9, "other", "", false), c(4, "hunter_rank", "9"), c(6, "monster", "mh4u:monster:72"),
    c(7, "quest", id(6), false), c(8, "hunter_rank", "5"), c(21, "star", "caravan:2"),
  ],
  starRules: [rule("caravan", 1, 1), rule("caravan", 1, 2), rule("caravan", 2, 4), rule("caravan", 2, 5), rule("guild", 1, 20)],
  targets: [
    { questId: id(1), monsterId: "mh4u:monster:72", unstable: true },
    { questId: id(2), monsterId: "mh4u:monster:1", unstable: false },
    { questId: id(4), monsterId: "mh4u:monster:72", unstable: false },
  ],
};
const done = (...ns: number[]): ProgressMap => new Map(ns.map((n) => [id(n), "done" as const]));
const at = (ns: number[], hr: number | null = null) => createProgression(DATA, done(...ns), hr);
const ids = (lines: { quest: { id: string } }[]) => lines.map((l) => l.quest.id);
const status = (p: Progression, n: number) => questLine(p, id(n))!.status;

describe("ouverture des niveaux", () => {
  it("★1 toujours ouvert ; ★N+1 quand la règle de ★N est faite ; niveau actuel", () => {
    expect(isLevelOpen(at([]), "caravan", 1)).toBe(true);
    expect(isLevelOpen(at([]), "caravan", 2)).toBe(false);
    expect(isLevelOpen(at([1]), "caravan", 2)).toBe(false);
    expect(isLevelOpen(at([1, 2]), "caravan", 2)).toBe(true);
    expect(isLevelOpen(at([1, 2]), "caravan", 3)).toBe(false);
    expect(currentLevel(at([]), "caravan")).toBe(1);
    expect(currentLevel(at([]), "guild")).toBe(1);
    expect(currentLevel(at([1, 2]), "caravan")).toBe(2);
    expect(currentLevel(at([1, 2, 4, 5]), "caravan")).toBe(3);
    expect(currentLevel(at([20]), "guild")).toBe(2);
    expect(isLevelOpen(at([]), "event", 10)).toBe(true);
  });
  it("niveau sans règle : ouvert dès que le précédent l'est", () => {
    const noRule2 = { ...DATA, starRules: DATA.starRules.filter((r) => !(r.hub === "caravan" && r.stars === 2)) };
    expect(isLevelOpen(createProgression(noRule2, done(), null), "caravan", 3)).toBe(false);
    expect(isLevelOpen(createProgression(noRule2, done(1, 2), null), "caravan", 3)).toBe(true);
  });
  it("quête cochée inconnue de la base, ou autre état : ignorée", () => {
    const p = createProgression(DATA, new Map([[id(999), "done" as const], ["mh4u:weapon:1", "forged" as const], [id(1), "goal" as const]]), null);
    expect(p.done.size).toBe(0);
  });
});

describe("monstre chassé", () => {
  it("cible d'une quête faite, intrus exclus", () => {
    expect([...at([1]).hunted]).toEqual([]);
    expect([...at([1, 2]).hunted]).toEqual(["mh4u:monster:1"]);
    expect([...at([1, 4]).hunted]).toEqual(["mh4u:monster:72"]);
  });
});

describe("état des quêtes", () => {
  it("depuis zéro", () => {
    const p = at([]);
    expect(status(p, 1)).toBe("available");
    expect(questLine(p, id(3))).toMatchObject({ status: "locked", missing: [{ label: "C3-quest", questId: id(2) }] });
    expect(questLine(p, id(9))).toMatchObject({ status: "check", missing: [], toCheck: [{ kind: "other" }] });
    expect(status(p, 4)).toBe("locked");
    expect(questLine(p, id(4))!.missing.map((m) => m.label)).toEqual(["Caravane ★2 pas encore ouvert"]);
    expect(status(p, 30)).toBe("available");
    expect(questLine(p, id(21))!.missing.map((m) => m.label)).toEqual(["Guilde ★2 pas encore ouvert", "C21-star"]);
    expect(questLine(p, id(999))).toBeNull();
  });
  it("faite, rang de chasseur saisi ou vide, monstre chassé, niveau d'un autre lieu", () => {
    expect(status(at([1]), 1)).toBe("done");
    expect(status(at([1, 2], 1), 3)).toBe("available");
    expect(questLine(at([1, 2], 1), id(4))!.missing.map((m) => m.label)).toEqual(["C4-hunter_rank"]);
    expect(status(at([1, 2], null), 4)).toBe("check");
    expect(status(at([1, 2], 9), 4)).toBe("available");
    expect(status(at([1, 2]), 6)).toBe("locked");
    expect(status(at([1, 2, 4]), 6)).toBe("available");
    expect(status(at([1, 2, 4, 5], 4), 8)).toBe("locked");
    expect(status(at([1, 2, 4, 5], 5), 8)).toBe("available");
    expect(status(at([1, 2, 4, 5], null), 8)).toBe("check");
    expect(status(at([20]), 21)).toBe("locked");
    expect(status(at([20, 1, 2]), 21)).toBe("available");
  });
  it("condition non vérifiée : à vérifier, même remplie, jamais verrouillée", () => {
    expect(status(at([1, 2, 4, 5]), 7)).toBe("check");
    expect(status(at([1, 2, 4, 5, 6]), 7)).toBe("check");
    expect(conditionState(at([1, 2, 4, 5, 6]), DATA.conditions[4])).toBe("check");
    expect(conditionState(at([1, 2]), DATA.conditions[0])).toBe("met");
    expect(conditionState(at([1]), DATA.conditions[0])).toBe("unmet");
  });
});

describe("prochaine étape", () => {
  it("depuis zéro", () => {
    const s = nextStep(at([]), "caravan");
    expect(s.level).toBe(1);
    expect(s.maxLevel).toBe(3);
    expect(ids(s.keys)).toEqual([id(1), id(2)]);
    expect(s.urgent).toEqual([]);
    expect(ids(s.newlyUnlocked)).toEqual([id(9)]);
    expect(ids(s.near)).toEqual([id(3)]);
    expect(s.near[0].missing[0].label).toBe("C3-quest");
  });
  it("après les quêtes de ★1 : clés disponibles d'abord, urgente, débloquées et proches", () => {
    const s = nextStep(at([1, 2], 1), "caravan");
    expect(s.level).toBe(2);
    expect(s.keys.map((l) => [l.quest.id, l.status])).toEqual([[id(11), "available"], [id(4), "locked"]]);
    expect(s.urgent.map((l) => [l.quest.id, l.status])).toEqual([[id(5), "available"]]);
    expect(ids(s.newlyUnlocked)).toEqual([id(3), id(9)]);
    expect(ids(s.near)).toEqual([id(6)]);
  });
});

describe("chaîne de déblocage", () => {
  const steps = (s: ChainStep[]) => s.map((x) => (x.type === "quest" ? x.quest.id : `${x.condition.labelFr}:${x.state}`));
  it("ordonnée, sans doublons, en remontant les niveaux", () => {
    expect(steps(unlockChain(at([]), id(7)))).toEqual([id(1), id(2), "C4-hunter_rank:check", id(4), id(5), "C6-monster:unmet", id(6)]);
    expect(unlockChain(at([]), id(7)).find((s) => s.type === "quest" && s.quest.id === id(4))).toMatchObject({ status: "locked" });
    expect(steps(unlockChain(at([1]), id(3)))).toEqual([id(2)]);
    expect(steps(unlockChain(at([1, 2]), id(3)))).toEqual([]);
    expect(steps(unlockChain(at([1, 2, 4, 5], 4), id(8)))).toEqual(["C8-hunter_rank:unmet"]);
    expect(steps(unlockChain(at([20]), id(21)))).toEqual([id(1), id(2)]);
    expect(steps(unlockChain(at([1, 2, 4, 5, 6]), id(7)))).toEqual([]);
  });
  it("garde-fou contre les cycles", () => {
    const cyclic: ProgressionData = {
      quests: [q(1, "caravan", 1), q(2, "caravan", 1)],
      conditions: [c(1, "quest", id(2)), c(2, "quest", id(1))], starRules: [], targets: [],
    };
    expect(steps(unlockChain(createProgression(cyclic, done(), null), id(2)))).toEqual([id(1)]);
  });
});

describe("raccourci « J'en suis à »", () => {
  it("coche clés et urgentes de ★1 à ★N−1, sans les normales ni les faites", () => {
    expect(shortcutTargets(at([]), "caravan", 3)).toEqual([id(1), id(2), id(4), id(5), id(11)]);
    expect(shortcutTargets(at([1]), "caravan", 2)).toEqual([id(2)]);
    expect(shortcutTargets(at([]), "caravan", 1)).toEqual([]);
    expect(shortcutTargets(at([]), "guild", 2)).toEqual([id(20)]);
  });
});

describe("débloque et quêtes par niveau", () => {
  it("quêtes dont celle-ci est une condition ; niveau qu'elle ouvre", () => {
    expect(dependents(at([]), id(2))).toEqual({ quests: [DATA.quests[2]], opens: [{ hub: "caravan", stars: 2 }] });
    expect(ids(dependents(at([]), id(6)).quests)).toEqual([id(7)]);
    expect(dependents(at([]), id(4)).opens).toEqual([{ hub: "caravan", stars: 3 }]);
  });
  it("toutes les quêtes d'un lieu par niveau", () => {
    expect(questsByLevel(at([1, 2]), "caravan").map((l) => [l.stars, l.open, ids(l.lines)])).toEqual([
      [1, true, [id(1), id(2), id(3), id(9)]],
      [2, true, [id(4), id(5), id(6), id(11)]],
      [3, false, [id(7), id(8)]],
    ]);
  });
});

describe("réglages", () => {
  it("rang de chasseur", () => {
    expect(parseHunterRank(null)).toEqual({ value: null, error: false });
    expect(parseHunterRank("12")).toEqual({ value: 12, error: false });
    expect(parseHunterRank("null")).toEqual({ value: null, error: false });
    expect(parseHunterRank("0")).toEqual({ value: null, error: true });
    expect(parseHunterRank("2.5")).toEqual({ value: null, error: true });
    expect(parseHunterRank('"abc"')).toEqual({ value: null, error: true });
    expect(parseHunterRank("{oups")).toEqual({ value: null, error: true });
    expect(sanitizeHunterRank("")).toBeNull();
    expect(sanitizeHunterRank(" 45 ")).toBe(45);
    expect(sanitizeHunterRank("999")).toBe(999);
    expect(sanitizeHunterRank("0")).toBe("invalid");
    expect(sanitizeHunterRank("1000")).toBe("invalid");
    expect(sanitizeHunterRank("12a")).toBe("invalid");
  });
  it("lieu affiché", () => {
    expect(parseProgressionHub(null)).toEqual({ value: "caravan", error: false });
    expect(parseProgressionHub('"guild"')).toEqual({ value: "guild", error: false });
    expect(parseProgressionHub('"event"')).toEqual({ value: "caravan", error: true });
  });
});
```

Run : `npm test -- progression.test` → FAIL (module absent).

- [ ] **Step 2 : implémentation**

```ts
// app/src/domain/progression.ts
import {
  questNumber, type ProgressionData, type ProgressionQuest, type QuestCategory, type StarRule, type UnlockCondition,
} from "../data/queries/progression";
import type { ProgressMap } from "./forgeTypes";
import { HUB_LABELS, type Hub } from "./gameTerms";

export type ProgressionHub = "caravan" | "guild";
export const PROGRESSION_HUBS: ProgressionHub[] = ["caravan", "guild"];
export const DEFAULT_PROGRESSION_HUB: ProgressionHub = "caravan";
export type QuestStatus = "done" | "available" | "check" | "locked";
export type ConditionState = "met" | "unmet" | "check";
export const STATUS_LABELS: Record<QuestStatus, string> = { done: "Faite", available: "Disponible", check: "À vérifier", locked: "Verrouillée" };
export const CATEGORY_LABELS: Record<QuestCategory, string> = { key: "Clé", urgent: "Urgente", normal: "Normale" };
export const CHECK_NOTE = "condition à vérifier en jeu";

export interface Progression {
  quests: ReadonlyMap<string, ProgressionQuest>;
  conditions: ReadonlyMap<string, UnlockCondition[]>;
  rules: ReadonlyMap<string, StarRule[]>;
  done: ReadonlySet<string>;
  hunted: ReadonlySet<string>;
  hunterRank: number | null;
  maxStars: ReadonlyMap<Hub, number>;
}
export interface Missing { label: string; questId: string | null; condition: UnlockCondition | null }
export interface QuestLine { quest: ProgressionQuest; status: QuestStatus; missing: Missing[]; toCheck: UnlockCondition[] }
export interface NextStep { level: number; maxLevel: number; keys: QuestLine[]; urgent: QuestLine[]; newlyUnlocked: QuestLine[]; near: QuestLine[] }
export type ChainStep =
  | { type: "quest"; quest: ProgressionQuest; status: QuestStatus }
  | { type: "condition"; condition: UnlockCondition; state: "unmet" | "check" };
export interface Dependents { quests: ProgressionQuest[]; opens: { hub: Hub; stars: number }[] }
export interface LevelGroup { stars: number; open: boolean; lines: QuestLine[] }

const ruleKey = (hub: string, stars: number) => `${hub}:${stars}`;
const byLevel = (a: ProgressionQuest, b: ProgressionQuest) => a.stars - b.stars || questNumber(a.id) - questNumber(b.id);

export function levelLabel(hub: Hub, stars: number): string {
  return `${HUB_LABELS[hub]} ★${stars}`;
}

export function createProgression(data: ProgressionData, progress: ProgressMap, hunterRank: number | null): Progression {
  const quests = new Map(data.quests.map((q) => [q.id, q]));
  const done = new Set([...progress].filter(([qid, s]) => s === "done" && quests.has(qid)).map(([qid]) => qid));
  const conditions = new Map<string, UnlockCondition[]>();
  for (const c of data.conditions) conditions.set(c.questId, [...(conditions.get(c.questId) ?? []), c]);
  const rules = new Map<string, StarRule[]>();
  for (const r of data.starRules) rules.set(ruleKey(r.hub, r.stars), [...(rules.get(ruleKey(r.hub, r.stars)) ?? []), r]);
  const hunted = new Set(data.targets.filter((t) => !t.unstable && done.has(t.questId)).map((t) => t.monsterId));
  const maxStars = new Map<Hub, number>();
  for (const q of data.quests) maxStars.set(q.hub, Math.max(maxStars.get(q.hub) ?? 0, q.stars));
  return { quests, conditions, rules, done, hunted, hunterRank, maxStars };
}

/** ★1 toujours ouvert ; ★N quand les règles de ★1 à ★N−1 du lieu sont faites (règle absente : rien à faire). */
export function isLevelOpen(p: Progression, hub: Hub, stars: number): boolean {
  if (hub === "event") return true;
  for (let k = 1; k < stars; k++) {
    for (const r of p.rules.get(ruleKey(hub, k)) ?? []) if (!p.done.has(r.questId)) return false;
  }
  return true;
}

export function currentLevel(p: Progression, hub: Hub): number {
  const max = p.maxStars.get(hub) ?? 1;
  let level = 1;
  for (let s = 2; s <= max && isLevelOpen(p, hub, s); s++) level = s;
  return level;
}

/** Condition remplie (true), non remplie (false) ou impossible à évaluer (null). */
function evaluate(p: Progression, c: UnlockCondition): boolean | null {
  switch (c.kind) {
    case "quest":
      return p.done.has(c.value);
    case "monster":
      return p.hunted.has(c.value);
    case "star": {
      const [hub, stars] = c.value.split(":");
      return isLevelOpen(p, hub as Hub, Number(stars));
    }
    case "hunter_rank":
      return p.hunterRank === null ? null : p.hunterRank >= Number(c.value);
    default:
      return null;
  }
}

export function conditionState(p: Progression, c: UnlockCondition): ConditionState {
  if (!c.verified) return "check";
  const met = evaluate(p, c);
  return met === null ? "check" : met ? "met" : "unmet";
}

export function questLine(p: Progression, questId: string): QuestLine | null {
  const quest = p.quests.get(questId);
  if (!quest) return null;
  if (p.done.has(questId)) return { quest, status: "done", missing: [], toCheck: [] };
  const missing: Missing[] = [];
  const toCheck: UnlockCondition[] = [];
  if (!isLevelOpen(p, quest.hub, quest.stars)) {
    missing.push({ label: `${levelLabel(quest.hub, quest.stars)} pas encore ouvert`, questId: null, condition: null });
  }
  for (const c of p.conditions.get(questId) ?? []) {
    const state = conditionState(p, c);
    if (state === "unmet") missing.push({ label: c.labelFr, questId: c.kind === "quest" ? c.value : null, condition: c });
    else if (state === "check") toCheck.push(c);
  }
  const status: QuestStatus = missing.length ? "locked" : toCheck.length ? "check" : "available";
  return { quest, status, missing, toCheck };
}

const isOpenStatus = (l: QuestLine) => l.status === "available" || l.status === "check";

function hubLines(p: Progression, hub: Hub): QuestLine[] {
  return [...p.quests.values()].filter((q) => q.hub === hub).sort(byLevel).map((q) => questLine(p, q.id)!);
}

export function nextStep(p: Progression, hub: ProgressionHub): NextStep {
  const level = currentLevel(p, hub);
  const lines = hubLines(p, hub);
  const atLevel = lines.filter((l) => l.quest.stars === level);
  const keys = atLevel
    .filter((l) => l.quest.category === "key" && l.status !== "done")
    .sort((a, b) => Number(!isOpenStatus(a)) - Number(!isOpenStatus(b)));
  const urgent = atLevel.filter((l) => l.quest.category === "urgent");
  const shown = new Set([...keys, ...urgent].map((l) => l.quest.id));
  const rest = lines.filter((l) => !shown.has(l.quest.id));
  const newlyUnlocked = rest.filter((l) => isOpenStatus(l) && (p.conditions.get(l.quest.id) ?? []).some((c) => c.kind !== "star"));
  const near = rest.filter((l) => l.status === "locked" && l.missing.length === 1 && l.missing[0].condition !== null);
  return { level, maxLevel: p.maxStars.get(hub) ?? 1, keys, urgent, newlyUnlocked, near };
}

/** Ce qu'il reste à faire avant une quête, dans l'ordre : quêtes requises (et leurs propres conditions), niveaux compris. */
export function unlockChain(p: Progression, questId: string): ChainStep[] {
  const steps: ChainStep[] = [];
  const visited = new Set<string>([questId]);
  const seenConditions = new Set<string>();
  const ruleQuestsBelow = (hub: Hub, stars: number): string[] => {
    const out: string[] = [];
    for (let k = 1; k < stars; k++) for (const r of p.rules.get(ruleKey(hub, k)) ?? []) out.push(r.questId);
    return out;
  };
  const visit = (current: string) => {
    const quest = p.quests.get(current);
    if (!quest) return;
    const deps = quest.hub === "event" ? [] : ruleQuestsBelow(quest.hub, quest.stars);
    const own: UnlockCondition[] = [];
    for (const c of p.conditions.get(current) ?? []) {
      if (c.kind === "quest") deps.push(c.value);
      else if (c.kind === "star") {
        const [hub, stars] = c.value.split(":");
        deps.push(...ruleQuestsBelow(hub as Hub, Number(stars)));
      } else if (evaluate(p, c) !== true) own.push(c);
    }
    for (const d of deps) {
      if (p.done.has(d) || visited.has(d)) continue;
      visited.add(d); // garde-fou : une quête n'est parcourue qu'une fois, même en cas de cycle
      visit(d);
      const dq = p.quests.get(d);
      if (dq) steps.push({ type: "quest", quest: dq, status: questLine(p, d)!.status });
    }
    for (const c of own) {
      const key = `${c.kind}|${c.value}|${c.labelFr}`;
      if (seenConditions.has(key)) continue;
      seenConditions.add(key);
      steps.push({ type: "condition", condition: c, state: conditionState(p, c) === "check" ? "check" : "unmet" });
    }
  };
  visit(questId);
  return steps;
}

/** Quêtes clés et urgentes de ★1 à ★(level−1), non faites : cochées par « J'en suis à ★level ». */
export function shortcutTargets(p: Progression, hub: ProgressionHub, level: number): string[] {
  return [...p.quests.values()]
    .filter((q) => q.hub === hub && q.stars < level && q.category !== "normal" && !p.done.has(q.id))
    .sort(byLevel)
    .map((q) => q.id);
}

export function dependents(p: Progression, questId: string): Dependents {
  const quests = [...p.quests.values()]
    .filter((q) => (p.conditions.get(q.id) ?? []).some((c) => c.kind === "quest" && c.value === questId))
    .sort(byLevel);
  const opens: { hub: Hub; stars: number }[] = [];
  for (const rules of p.rules.values()) for (const r of rules) if (r.questId === questId) opens.push({ hub: r.hub, stars: r.stars + 1 });
  return { quests, opens };
}

export function questsByLevel(p: Progression, hub: Hub): LevelGroup[] {
  const groups = new Map<number, QuestLine[]>();
  for (const line of hubLines(p, hub)) groups.set(line.quest.stars, [...(groups.get(line.quest.stars) ?? []), line]);
  return [...groups].sort(([a], [b]) => a - b).map(([stars, lines]) => ({ stars, open: isLevelOpen(p, hub, stars), lines }));
}

export function parseHunterRank(raw: string | null): { value: number | null; error: boolean } {
  if (raw === null) return { value: null, error: false };
  try {
    const v: unknown = JSON.parse(raw);
    if (v === null) return { value: null, error: false };
    if (typeof v === "number" && Number.isInteger(v) && v >= 1 && v <= 999) return { value: v, error: false };
  } catch {
    // valeur illisible : vide
  }
  return { value: null, error: true };
}

/** Saisie du rang : vide → null ; entier de 1 à 999 ; sinon "invalid". */
export function sanitizeHunterRank(text: string): number | null | "invalid" {
  const t = text.trim();
  if (t === "") return null;
  if (!/^\d{1,3}$/.test(t)) return "invalid";
  const n = Number(t);
  return n >= 1 ? n : "invalid";
}

export function parseProgressionHub(raw: string | null): { value: ProgressionHub; error: boolean } {
  if (raw === null) return { value: DEFAULT_PROGRESSION_HUB, error: false };
  try {
    const v: unknown = JSON.parse(raw);
    if (v === "caravan" || v === "guild") return { value: v, error: false };
  } catch {
    // valeur illisible : défaut
  }
  return { value: DEFAULT_PROGRESSION_HUB, error: true };
}
```

- [ ] **Step 3 : vérifier et commiter**

Run : `npm test -- progression.test` → PASS ; `npm test`, `npm run typecheck` → PASS.

```bash
git add app/src/domain/progression.ts app/tests/unit/progression.test.ts
git commit -m "feat(app): logique de progression (niveaux, états, prochaine étape, chaîne de déblocage)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 5 : Écran « Progression »

**Files:**
- Create: `app/src/modules/progression/useProgressionData.ts`, `app/src/modules/progression/QuestItem.tsx`, `app/src/modules/progression/ProgressionPage.tsx`
- Modify: `app/src/shell/history.ts`, `app/src/shell/Sidebar.tsx`, `app/src/App.tsx`, `app/src/styles.css`

**Interfaces:**
- Consumes: Task 3 (`loadProgressionData`, `ProgressionData`, `QuestLine` via Task 4) ; Task 4 (toutes les fonctions) ; `useGameJson`, `GAME_SETTING_KEYS.hunterRank`, `GAME_SETTING_KEYS.hub`.
- Produces:

```ts
export type ProgressionLoad = { status: "loading" } | { status: "outdated" } | { status: "error" } | { status: "ready"; data: ProgressionData };
export function useProgressionData(db: GameDb): ProgressionLoad;
export function QuestItem(props: { line: QuestLine; onProgress: (id: string, s: ProgressState | null) => void; onOpen: (id: string) => void }): JSX.Element;
export interface ProgressionPageProps { db: GameDb; progress: ProgressMap; onProgress: (id: string, s: ProgressState | null) => void; hunterRank: number | null; onHunterRank: (v: number | null) => void; hub: ProgressionHub; onHub: (h: ProgressionHub) => void; onOpen: (id: string) => void }
export function ProgressionPage(p: ProgressionPageProps): JSX.Element;
// history.ts : Route | { view: "progression" }
// Sidebar : props onProgression, progressionActive ; bouton data-testid="sidebar-progression"
```

Identifiants de test (repris par la Task 7) : `progression-page`, `progression-outdated`, `progression-error`, `progression-tab-caravan`, `progression-tab-guild`, `progression-hunter-rank`, `progression-shortcut-level`, `progression-shortcut`, `progression-shortcut-confirm`, `progression-shortcut-ok`, `progression-shortcut-cancel`, `progression-rules-toggle`, `progression-rules`, `progression-empty`, `progression-next`, `progression-level`, `progression-keys`, `progression-urgent`, `progression-newly`, `progression-near`, `progression-level-<N>`, et pour chaque quête `progression-quest` (attributs `data-id`, `data-status`) contenant `progression-done` (case), `progression-open` (lien), `progression-missing`.

- [ ] **Step 1 : chargement des données**

```ts
// app/src/modules/progression/useProgressionData.ts
import { useEffect, useState } from "react";
import { error } from "@tauri-apps/plugin-log";
import type { GameDb } from "../../data/gameDb";
import { loadProgressionData, type ProgressionData } from "../../data/queries/progression";

export type ProgressionLoad =
  | { status: "loading" }
  | { status: "outdated" }
  | { status: "error" }
  | { status: "ready"; data: ProgressionData };

/** Données de progression ; « outdated » si la base n'a pas les tables de déblocage (schéma 5). */
export function useProgressionData(db: GameDb): ProgressionLoad {
  const [load, setLoad] = useState<ProgressionLoad>({ status: "loading" });
  useEffect(() => {
    let cancelled = false;
    setLoad({ status: "loading" });
    loadProgressionData(db)
      .then((data) => {
        if (!cancelled) setLoad(data ? { status: "ready", data } : { status: "outdated" });
      })
      .catch((e) => {
        void error(`Progression : chargement impossible : ${String(e)}`).catch(() => {});
        if (!cancelled) setLoad({ status: "error" });
      });
    return () => {
      cancelled = true;
    };
  }, [db]);
  return load;
}
```

- [ ] **Step 2 : ligne de quête**

```tsx
// app/src/modules/progression/QuestItem.tsx
import type { ProgressState } from "../../domain/forgeTypes";
import { CATEGORY_LABELS, CHECK_NOTE, STATUS_LABELS, type QuestLine } from "../../domain/progression";

export function QuestItem({ line, onProgress, onOpen }: {
  line: QuestLine;
  onProgress: (id: string, s: ProgressState | null) => void;
  onOpen: (id: string) => void;
}) {
  const q = line.quest;
  return (
    <li className={`progression-quest status-${line.status}`} data-testid="progression-quest" data-id={q.id} data-status={line.status}>
      <input
        type="checkbox"
        data-testid="progression-done"
        aria-label={`${q.nameFr} : faite`}
        checked={line.status === "done"}
        onChange={(e) => onProgress(q.id, e.target.checked ? "done" : null)}
      />{" "}
      <button className="link" data-testid="progression-open" onClick={() => onOpen(q.id)}>{q.nameFr}</button>
      <span className="detail"> · {CATEGORY_LABELS[q.category]} · ★{q.stars} · {STATUS_LABELS[line.status]}</span>
      {line.status === "check" ? <span className="detail"> · {CHECK_NOTE}</span> : null}
      {line.missing.length ? (
        <span className="missing" data-testid="progression-missing"> — manque : {line.missing.map((m) => m.label).join(" ; ")}</span>
      ) : null}
    </li>
  );
}
```

- [ ] **Step 3 : écran**

```tsx
// app/src/modules/progression/ProgressionPage.tsx
import { useMemo, useState } from "react";
import type { GameDb } from "../../data/gameDb";
import type { StarRule } from "../../data/queries/progression";
import type { ProgressMap, ProgressState } from "../../domain/forgeTypes";
import { HUB_LABELS } from "../../domain/gameTerms";
import {
  createProgression, levelLabel, nextStep, PROGRESSION_HUBS, questsByLevel, sanitizeHunterRank, shortcutTargets,
  type Progression, type ProgressionHub, type QuestLine,
} from "../../domain/progression";
import { QuestItem } from "./QuestItem";
import { useProgressionData } from "./useProgressionData";

export interface ProgressionPageProps {
  db: GameDb;
  progress: ProgressMap;
  onProgress: (id: string, s: ProgressState | null) => void;
  hunterRank: number | null;
  onHunterRank: (v: number | null) => void;
  hub: ProgressionHub;
  onHub: (h: ProgressionHub) => void;
  onOpen: (id: string) => void;
}

function Lines({ lines, testId, empty, onProgress, onOpen }: {
  lines: QuestLine[]; testId: string; empty: string;
  onProgress: (id: string, s: ProgressState | null) => void; onOpen: (id: string) => void;
}) {
  return (
    <div data-testid={testId}>
      {lines.length === 0 ? (
        <p className="empty">{empty}</p>
      ) : (
        <ul>{lines.map((l) => <QuestItem key={l.quest.id} line={l} onProgress={onProgress} onOpen={onOpen} />)}</ul>
      )}
    </div>
  );
}

function RulesPanel({ hub, maxLevel, rules, progression, onOpen }: {
  hub: ProgressionHub; maxLevel: number; rules: StarRule[]; progression: Progression; onOpen: (id: string) => void;
}) {
  return (
    <section data-testid="progression-rules">
      <h3>Règles d'ouverture ({HUB_LABELS[hub]})</h3>
      <ul>
        {Array.from({ length: Math.max(0, maxLevel - 1) }, (_, i) => i + 1).map((n) => {
          const rs = rules.filter((r) => r.stars === n);
          const sources = [...new Set(rs.map((r) => r.source).filter((s) => s !== ""))].join(" ; ");
          return (
            <li key={n}>
              ★{n} → ★{n + 1} :{" "}
              {rs.length === 0 ? (
                <span className="detail">aucune règle connue (ouvert sans condition)</span>
              ) : (
                <>
                  {rs.map((r, i) => (
                    <span key={r.questId}>
                      {i > 0 ? ", " : ""}
                      <button className="link" onClick={() => onOpen(r.questId)}>{progression.quests.get(r.questId)?.nameFr ?? r.questId}</button>
                    </span>
                  ))}
                  <span className="detail">
                    {sources ? ` — source : ${sources}` : ""}
                    {rs.some((r) => !r.verified) ? " · non vérifiée" : ""}
                  </span>
                </>
              )}
            </li>
          );
        })}
      </ul>
      <p className="detail">Les conditions spéciales et leurs sources sont sur chaque fiche de quête (« Comment la débloquer »).</p>
    </section>
  );
}

export function ProgressionPage(p: ProgressionPageProps) {
  const load = useProgressionData(p.db);
  const progression = useMemo(
    () => (load.status === "ready" ? createProgression(load.data, p.progress, p.hunterRank) : null),
    [load, p.progress, p.hunterRank],
  );
  const [rankDraft, setRankDraft] = useState<string | null>(null);
  const [rankInvalid, setRankInvalid] = useState(false);
  const [shortcutLevel, setShortcutLevel] = useState<number | null>(null);
  const [pending, setPending] = useState<string[] | null>(null);
  const [rulesOpen, setRulesOpen] = useState(false);

  if (load.status === "loading") return <p>Chargement…</p>;
  if (load.status === "outdated") {
    return (
      <p className="empty" data-testid="progression-outdated">
        Base de jeu à mettre à jour : elle ne contient pas les règles de déblocage. Reconstruire la base avec
        « .venv/Scripts/python -m pipeline build mh4u --offline ».
      </p>
    );
  }
  if (load.status === "error" || progression === null) {
    return <p className="empty" data-testid="progression-error">Chargement de la progression impossible.</p>;
  }

  const hub = p.hub;
  const step = nextStep(progression, hub);
  const levels = questsByLevel(progression, hub);
  const level = shortcutLevel ?? step.level;
  const commitRank = (text: string) => {
    const v = sanitizeHunterRank(text);
    if (v === "invalid") {
      setRankInvalid(true);
      return;
    }
    setRankInvalid(false);
    setRankDraft(null);
    p.onHunterRank(v);
  };
  const confirmShortcut = () => {
    for (const qid of pending ?? []) p.onProgress(qid, "done");
    setPending(null);
    setShortcutLevel(null);
  };

  return (
    <article className="progression-page" data-testid="progression-page">
      <h2>Progression</h2>
      <div className="tabs" role="tablist">
        {PROGRESSION_HUBS.map((h) => (
          <button key={h} role="tab" aria-selected={hub === h} data-testid={`progression-tab-${h}`}
            onClick={() => {
              if (hub === h) return;
              p.onHub(h);
              setShortcutLevel(null);
              setPending(null);
            }}>
            {HUB_LABELS[h]}
          </button>
        ))}
      </div>
      <div className="filters-row">
        <label>
          Rang de chasseur{" "}
          <input
            data-testid="progression-hunter-rank"
            inputMode="numeric"
            size={4}
            aria-invalid={rankInvalid}
            value={rankDraft ?? (p.hunterRank === null ? "" : String(p.hunterRank))}
            onChange={(e) => setRankDraft(e.target.value)}
            onBlur={(e) => commitRank(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") commitRank(e.currentTarget.value);
            }}
          />
        </label>
        <label>
          J'en suis à {HUB_LABELS[hub]}{" "}
          <select data-testid="progression-shortcut-level" value={level}
            onChange={(e) => {
              setShortcutLevel(Number(e.target.value));
              setPending(null);
            }}>
            {Array.from({ length: step.maxLevel }, (_, i) => i + 1).map((n) => <option key={n} value={n}>★{n}</option>)}
          </select>
        </label>
        <button data-testid="progression-shortcut" onClick={() => setPending(shortcutTargets(progression, hub, level))}>Appliquer</button>
        <button className="link" data-testid="progression-rules-toggle" onClick={() => setRulesOpen(!rulesOpen)}>
          Règles d'ouverture et sources
        </button>
      </div>
      {pending !== null ? (
        <div className="shortcut-confirm" data-testid="progression-shortcut-confirm">
          <p>
            {pending.length === 0
              ? "Aucune quête à cocher."
              : `${pending.length} ${pending.length > 1 ? "quêtes clés et urgentes seront cochées" : "quête clé ou urgente sera cochée"} `
                + `(${levelLabel(hub, 1)} à ★${level - 1}). Les quêtes normales ne sont pas touchées ; rien n'est décoché.`}
          </p>
          <button data-testid="progression-shortcut-ok" disabled={pending.length === 0} onClick={confirmShortcut}>Confirmer</button>{" "}
          <button data-testid="progression-shortcut-cancel" onClick={() => setPending(null)}>Annuler</button>
        </div>
      ) : null}
      {rulesOpen ? (
        <RulesPanel hub={hub} maxLevel={step.maxLevel} rules={load.data.starRules.filter((r) => r.hub === hub)}
          progression={progression} onOpen={p.onOpen} />
      ) : null}
      {progression.done.size === 0 ? (
        <p className="empty" data-testid="progression-empty">
          Aucune quête cochée. Indique où tu en es avec « J'en suis à … » ci-dessus, ou coche les quêtes déjà faites.
        </p>
      ) : null}
      <section data-testid="progression-next">
        <h3>Prochaine étape</h3>
        <p className="meta" data-testid="progression-level">
          Niveau actuel : {levelLabel(hub, step.level)}{step.level === step.maxLevel ? " (dernier niveau)" : ""}
        </p>
        <h4>Quêtes clés restantes</h4>
        <Lines lines={step.keys} testId="progression-keys" empty="Toutes les quêtes clés de ce niveau sont faites."
          onProgress={p.onProgress} onOpen={p.onOpen} />
        <h4>Quête urgente</h4>
        <Lines lines={step.urgent} testId="progression-urgent" empty="Pas de quête urgente à ce niveau."
          onProgress={p.onProgress} onOpen={p.onOpen} />
        <h4>Nouvellement débloquées</h4>
        <Lines lines={step.newlyUnlocked} testId="progression-newly" empty="Aucune." onProgress={p.onProgress} onOpen={p.onOpen} />
        <h4>Proches</h4>
        <Lines lines={step.near} testId="progression-near" empty="Aucune." onProgress={p.onProgress} onOpen={p.onOpen} />
      </section>
      <section>
        <h3>Toutes les quêtes ({HUB_LABELS[hub]})</h3>
        {levels.map((lv) => (
          <details key={`${hub}-${lv.stars}`} data-testid={`progression-level-${lv.stars}`} open={lv.stars === step.level}>
            <summary>
              {levelLabel(hub, lv.stars)} — {lv.lines.filter((l) => l.status === "done").length} / {lv.lines.length} faites
              {lv.open ? "" : " · verrouillé"}
            </summary>
            <ul>{lv.lines.map((l) => <QuestItem key={l.quest.id} line={l} onProgress={p.onProgress} onOpen={p.onOpen} />)}</ul>
          </details>
        ))}
      </section>
    </article>
  );
}
```

- [ ] **Step 4 : branchements**

`app/src/shell/history.ts` : ajouter `| { view: "progression" }` au type `Route` (après `| { view: "farm" }`).

`app/src/shell/Sidebar.tsx` : ajouter `onProgression, progressionActive` à la déstructuration et au type des props (`onProgression: () => void; progressionActive: boolean;`), puis, juste après le bouton `sidebar-farm` :

```tsx
      <button
        data-testid="sidebar-progression"
        className={progressionActive ? "active" : ""}
        title="Progression"
        onClick={onProgression}
      >
        <span className="full">Progression</span>
        <span className="short">Prog.</span>
      </button>
```

`app/src/App.tsx` :
- imports : `import { ProgressionPage } from "./modules/progression/ProgressionPage";` et `import { DEFAULT_PROGRESSION_HUB, parseHunterRank, parseProgressionHub } from "./domain/progression";`
- après la ligne `const [margin, setMargin] = useGameJson(…);` :

```tsx
  const [hunterRank, setHunterRank] = useGameJson(data.gameSettings, GAME_SETTING_KEYS.hunterRank, parseHunterRank, null, data.notify);
  const [progressionHub, setProgressionHub] = useGameJson(
    data.gameSettings, GAME_SETTING_KEYS.hub, parseProgressionHub, DEFAULT_PROGRESSION_HUB, data.notify);
```

- après `const openFarm = …;` :

```tsx
  const openProgression = useCallback(
    () => setHistory((h) => (current(h).view === "progression" ? h : push(h, { view: "progression" }))), []);
```

- avant `else if (route.view === "list")` :

```tsx
  else if (route.view === "progression")
    content = <ProgressionPage db={data.gameDb} progress={progress} onProgress={setProgress} hunterRank={hunterRank}
      onHunterRank={setHunterRank} hub={progressionHub} onHub={setProgressionHub} onOpen={openEntity} />;
```

- dans `<Sidebar … />`, ajouter `onProgression={openProgression} progressionActive={route.view === "progression"}`.

Ajouter à la fin de `app/src/styles.css` :

```css
.progression-page h4 { margin: 10px 0 4px; color: var(--muted); font-weight: normal; }
.progression-page ul, .quest-unlock ul, .quest-unlock ol { margin: 4px 0; padding-left: 20px; }
.progression-page details summary { cursor: pointer; margin: 6px 0; }
.progression-page input[aria-invalid="true"] { border-color: #e5534b; }
.progression-quest.status-done .link { color: #8fd18f; }
.progression-quest.status-locked .link { color: var(--muted); }
.progression-quest .missing { color: #ffb4a8; }
.shortcut-confirm { background: var(--panel); border: 1px solid var(--accent); border-radius: 6px; padding: 8px 12px; margin: 8px 0; }
.quest-unlock .meta { color: var(--muted); font-size: 12px; }
```

- [ ] **Step 5 : vérifier et commiter**

Run (dans `app/`) : `npm run typecheck`, `npm test` → PASS. Contrôle visuel facultatif : `npm run tauri dev`, entrée « Progression » (onglets, rang, raccourci avec confirmation, prochaine étape, niveaux repliables).

```bash
git add app/src/modules/progression app/src/shell/history.ts app/src/shell/Sidebar.tsx app/src/App.tsx app/src/styles.css
git commit -m "feat(app): écran Progression (prochaine étape, raccourci, quêtes par niveau)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 6 : Fiche de quête — case « faite », « Comment la débloquer », « Débloque »

**Files:**
- Create: `app/src/modules/progression/QuestProgression.tsx`
- Modify: `app/src/modules/routes.tsx`, `app/src/App.tsx`

**Interfaces:**
- Consumes: `useProgressionData` (Task 5) ; `createProgression`, `questLine`, `unlockChain`, `dependents`, `conditionState`, `levelLabel`, `STATUS_LABELS`, `CATEGORY_LABELS`, `CHECK_NOTE` (Task 4).
- Produces:

```ts
export function QuestDoneBar(props: { id: string; progress: ProgressMap; onProgress: (id: string, s: ProgressState | null) => void }): JSX.Element;
export function QuestUnlockSections(props: { db: GameDb; id: string; progress: ProgressMap; hunterRank: number | null; onOpen: (id: string) => void }): JSX.Element | null;
// routes.tsx : EntityPageContext.hunterRank: number | null
```

Identifiants de test : `quest-done`, `quest-unlock`, `quest-unlock-status`, `quest-unlock-chain`, `quest-chain-quest` (`data-id`), `quest-chain-condition`, `quest-unlock-conditions`, `quest-unlocks-next`, `quest-opens-level`, `quest-dependent` (`data-id`), `quest-unlock-outdated`.

- [ ] **Step 1 : composants**

```tsx
// app/src/modules/progression/QuestProgression.tsx
import { useMemo } from "react";
import type { GameDb } from "../../data/gameDb";
import type { ProgressMap, ProgressState } from "../../domain/forgeTypes";
import {
  CATEGORY_LABELS, CHECK_NOTE, conditionState, createProgression, dependents, levelLabel, questLine, STATUS_LABELS, unlockChain,
} from "../../domain/progression";
import { useProgressionData } from "./useProgressionData";

const CONDITION_LABELS = { met: "remplie", unmet: "non remplie", check: CHECK_NOTE } as const;
const sourceText = (s: string) => (s ? ` · source : ${s}` : "");

/** Case « faite », pour toutes les quêtes (événements compris). */
export function QuestDoneBar({ id, progress, onProgress }: {
  id: string; progress: ProgressMap; onProgress: (id: string, s: ProgressState | null) => void;
}) {
  return (
    <div className="filters-row">
      <label>
        <input type="checkbox" data-testid="quest-done" checked={progress.get(id) === "done"}
          onChange={(e) => onProgress(id, e.target.checked ? "done" : null)} />{" "}
        Quête faite
      </label>
    </div>
  );
}

export function QuestUnlockSections({ db, id, progress, hunterRank, onOpen }: {
  db: GameDb; id: string; progress: ProgressMap; hunterRank: number | null; onOpen: (id: string) => void;
}) {
  const load = useProgressionData(db);
  const p = useMemo(
    () => (load.status === "ready" ? createProgression(load.data, progress, hunterRank) : null),
    [load, progress, hunterRank],
  );
  if (load.status === "loading") return null;
  if (load.status === "outdated") {
    return <p className="empty" data-testid="quest-unlock-outdated">Comment la débloquer : base de jeu à mettre à jour.</p>;
  }
  if (load.status === "error" || p === null) return <p className="empty">Comment la débloquer : informations indisponibles.</p>;
  const line = questLine(p, id);
  if (line === null) return null;
  const chain = unlockChain(p, id);
  const own = p.conditions.get(id) ?? [];
  const next = dependents(p, id);

  return (
    <>
      <section className="quest-unlock" data-testid="quest-unlock">
        <h3>Comment la débloquer</h3>
        <p className="meta" data-testid="quest-unlock-status">
          {levelLabel(line.quest.hub, line.quest.stars)} · {CATEGORY_LABELS[line.quest.category]} · {STATUS_LABELS[line.status]}
          {line.status === "check" ? ` (${CHECK_NOTE})` : ""}
        </p>
        {chain.length === 0 ? (
          <p className="empty">Rien à faire avant cette quête.</p>
        ) : (
          <ol data-testid="quest-unlock-chain">
            {chain.map((s) =>
              s.type === "quest" ? (
                <li key={s.quest.id} data-testid="quest-chain-quest" data-id={s.quest.id}>
                  <button className="link" onClick={() => onOpen(s.quest.id)}>{s.quest.nameFr}</button>
                  <span className="detail"> — {levelLabel(s.quest.hub, s.quest.stars)} · {CATEGORY_LABELS[s.quest.category]} · {STATUS_LABELS[s.status]}</span>
                </li>
              ) : (
                <li key={`${s.condition.questId}|${s.condition.kind}|${s.condition.value}|${s.condition.labelFr}`} data-testid="quest-chain-condition">
                  {s.condition.labelFr}
                  <span className="detail">
                    {" "}— {CONDITION_LABELS[s.state]}{s.condition.verified ? "" : " · condition non vérifiée"}{sourceText(s.condition.source)}
                  </span>
                </li>
              ),
            )}
          </ol>
        )}
        {own.length > 0 ? (
          <>
            <h4>Conditions de cette quête</h4>
            <ul data-testid="quest-unlock-conditions">
              {own.map((c) => (
                <li key={`${c.kind}|${c.value}|${c.labelFr}`}>
                  {c.kind === "quest" ? <button className="link" onClick={() => onOpen(c.value)}>{c.labelFr}</button> : c.labelFr}
                  <span className="detail">
                    {" "}— {CONDITION_LABELS[conditionState(p, c)]}{c.verified ? "" : " · condition non vérifiée"}{sourceText(c.source)}
                  </span>
                </li>
              ))}
            </ul>
          </>
        ) : null}
      </section>
      <section className="quest-unlock" data-testid="quest-unlocks-next">
        <h3>Débloque</h3>
        {next.quests.length === 0 && next.opens.length === 0 ? (
          <p className="empty">Aucune quête.</p>
        ) : (
          <ul>
            {next.opens.map((o) => (
              <li key={`${o.hub}:${o.stars}`} data-testid="quest-opens-level">
                Ouverture de {levelLabel(o.hub, o.stars)} (avec les autres quêtes de la règle d'ouverture)
              </li>
            ))}
            {next.quests.map((q) => (
              <li key={q.id} data-testid="quest-dependent" data-id={q.id}>
                <button className="link" onClick={() => onOpen(q.id)}>{q.nameFr}</button>
                <span className="detail"> — {levelLabel(q.hub, q.stars)} · {STATUS_LABELS[questLine(p, q.id)!.status]}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
```

- [ ] **Step 2 : branchements**

`app/src/modules/routes.tsx` :
- import : `import { QuestDoneBar, QuestUnlockSections } from "./progression/QuestProgression";`
- dans `EntityPageContext`, ajouter `hunterRank: number | null;`
- dans le `switch`, avant `case "weapon":` :

```tsx
    case "quest":
      return (
        <>
          <QuestDoneBar id={ctx.id} progress={ctx.progress} onProgress={ctx.onProgress} />
          <EntityPage key={ctx.id} db={ctx.db} id={ctx.id} onOpen={ctx.onOpen} />
          <QuestUnlockSections key={`unlock-${ctx.id}`} db={ctx.db} id={ctx.id} progress={ctx.progress}
            hunterRank={ctx.hunterRank} onOpen={ctx.onOpen} />
        </>
      );
```

`app/src/App.tsx` : dans l'appel `renderEntityPage({ … })`, remplacer `progress, onProgress: setProgress,` par `progress, onProgress: setProgress, hunterRank,`.

- [ ] **Step 3 : vérifier et commiter**

Run (dans `app/`) : `npm run typecheck`, `npm test` → PASS.

```bash
git add app/src/modules/progression/QuestProgression.tsx app/src/modules/routes.tsx app/src/App.tsx
git commit -m "feat(app): fiche de quête — case « faite », « Comment la débloquer » et « Débloque »

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 7 : Vraie base, bout en bout, documentation

**Files:**
- Modify: `app/tests/unit/realDb.test.ts`
- Create: `app/tests/e2e/progression.spec.ts`
- Modify: `README.md`, `docs/roadmap.md`, `docs/superpowers/specs/2026-11-11-progression-design.md` (section « Écarts d'implémentation »)

**Interfaces:**
- Consumes: tout ce qui précède ; `data/mh4u.game.db` reconstruite en Task 2.

- [ ] **Step 1 : vraie base**

Dans `app/tests/unit/realDb.test.ts`, ajouter les imports :

```ts
import { loadProgressionData, questNumber } from "../../src/data/queries/progression";
import { createProgression, currentLevel, isLevelOpen, unlockChain } from "../../src/domain/progression";
```

et dans le `describe` :

```ts
  it("progression : ★1 ouverts, ★2 après la règle de ★1, chaîne d'une quête G jusqu'à ★1", async () => {
    const data = (await loadProgressionData(db))!;
    expect(data).not.toBeNull();
    expect(data.conditions.filter((c) => c.source === "GHS")).toHaveLength(319);
    const empty = createProgression(data, new Map(), null);
    for (const hub of ["caravan", "guild"] as const) {
      expect(isLevelOpen(empty, hub, 1)).toBe(true);
      expect(currentLevel(empty, hub)).toBe(1);
      const rule = data.starRules.filter((r) => r.hub === hub && r.stars === 1).map((r) => r.questId);
      expect(rule.length).toBeGreaterThan(0);
      const after = createProgression(data, new Map(rule.map((qid) => [qid, "done" as const])), null);
      expect(isLevelOpen(after, hub, 2)).toBe(true);
    }
    const g = data.quests
      .filter((q) => q.hub === "guild" && q.rank === "G" && q.category === "key")
      .sort((a, b) => questNumber(a.id) - questNumber(b.id))[0];
    const chain = unlockChain(empty, g.id);
    expect(chain.some((s) => s.type === "quest" && s.quest.stars === 1)).toBe(true);
    const ids = chain.flatMap((s) => (s.type === "quest" ? [s.quest.id] : []));
    expect(new Set(ids).size).toBe(ids.length);
  });
```

Run (dans `app/`) : `npm test -- realDb` → PASS.

- [ ] **Step 2 : bout en bout**

```ts
// app/tests/e2e/progression.spec.ts
import { copyFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { expect, test, type Page } from "@playwright/test";
import { launchApp, makeTempDir, removeTempDirs } from "./harness";

test.afterEach(removeTempDirs);
const DATA = join(import.meta.dirname, "..", "..", "..", "data");
const TEST_DB = join(import.meta.dirname, "..", "fixtures", "test.game.db");
const q = (n: number) => `mh4u:quest:${n}`;

async function launch(userDir = makeTempDir("mhapp-user-")) {
  const app = await launchApp({ dataDir: DATA, userDir });
  await expect(app.page.locator(".home")).toBeVisible();
  return app;
}

async function openProgression(page: Page) {
  await page.getByTestId("sidebar-progression").click();
  await expect(page.getByTestId("progression-page")).toBeVisible();
}

test("progression : raccourci « J'en suis à » → prochaine étape", async () => {
  const app = await launch();
  try {
    await openProgression(app.page);
    await expect(app.page.getByTestId("progression-tab-caravan")).toHaveAttribute("aria-selected", "true");
    await expect(app.page.getByTestId("progression-empty")).toBeVisible();
    await expect(app.page.getByTestId("progression-level")).toContainText("Caravane ★1");
    await app.page.getByTestId("progression-shortcut-level").selectOption("3");
    await app.page.getByTestId("progression-shortcut").click();
    await expect(app.page.getByTestId("progression-shortcut-confirm")).toContainText("seront cochées");
    await app.page.getByTestId("progression-shortcut-ok").click();
    await expect(app.page.getByTestId("progression-level")).toContainText("Caravane ★3");
    await expect(app.page.getByTestId("progression-empty")).toHaveCount(0);
    await expect(app.page.getByTestId("progression-keys")).toBeVisible();
    await app.page.getByTestId("progression-rules-toggle").click();
    await expect(app.page.getByTestId("progression-rules")).toContainText("★1 → ★2");
  } finally {
    await app.close();
  }
});

test("progression : cocher une quête débloque les suivantes ; fiche de quête ; retrouvé au redémarrage", async () => {
  const userDir = makeTempDir("mhapp-user-");
  let app = await launch(userDir);
  try {
    await openProgression(app.page);
    // Fiche d'une leçon de Caravane ★1 : la chaîne remonte aux deux quêtes clés.
    await app.page
      .locator(`[data-testid="progression-level-1"] [data-testid="progression-quest"][data-id="${q(3)}"] [data-testid="progression-open"]`)
      .click();
    await expect(app.page.getByTestId("quest-unlock")).toBeVisible();
    const chain = app.page.getByTestId("quest-chain-quest");
    await expect(chain).toHaveCount(2);
    await expect(chain.nth(0)).toHaveAttribute("data-id", q(1));
    await expect(chain.nth(1)).toHaveAttribute("data-id", q(2));
    // Première quête cochée depuis sa fiche ; elle débloque la seconde.
    await chain.nth(0).getByRole("button").click();
    await expect(app.page.getByTestId("quest-done")).not.toBeChecked();
    await app.page.getByTestId("quest-done").check();
    await expect(app.page.getByTestId("quest-done")).toBeChecked();
    await expect(app.page.locator(`[data-testid="quest-dependent"][data-id="${q(2)}"]`)).toBeVisible();
    // Seconde quête cochée depuis la progression : la leçon apparaît dans « Nouvellement débloquées ».
    await openProgression(app.page);
    await expect(app.page.locator(`[data-testid="progression-newly"] [data-id="${q(3)}"]`)).toHaveCount(0);
    await app.page.locator(`[data-testid="progression-keys"] [data-id="${q(2)}"] [data-testid="progression-done"]`).check();
    await expect(app.page.locator(`[data-testid="progression-newly"] [data-id="${q(3)}"]`)).toBeVisible();
    const rank = app.page.getByTestId("progression-hunter-rank");
    await rank.fill("12");
    await rank.press("Enter");
    await app.page.getByTestId("progression-tab-guild").click();
    await expect(app.page.getByTestId("progression-level")).toContainText("Guilde ★1");
  } finally {
    await app.close();
  }
  app = await launch(userDir);
  try {
    await openProgression(app.page);
    await expect(app.page.getByTestId("progression-tab-guild")).toHaveAttribute("aria-selected", "true");
    await expect(app.page.getByTestId("progression-hunter-rank")).toHaveValue("12");
    await app.page.getByTestId("progression-tab-caravan").click();
    await expect(app.page.locator(`[data-testid="progression-quest"][data-id="${q(1)}"]`).first()).toHaveAttribute("data-status", "done");
    await expect(app.page.locator(`[data-testid="progression-newly"] [data-id="${q(3)}"]`)).toBeVisible();
  } finally {
    await app.close();
  }
});

test("ancienne base sans règles de déblocage → « base à mettre à jour », le reste fonctionne", async () => {
  const dataDir = makeTempDir("mhapp-data-");
  const dbPath = join(dataDir, "mh4u.game.db");
  copyFileSync(TEST_DB, dbPath);
  const db = new DatabaseSync(dbPath);
  try {
    db.exec("DROP TABLE quest_unlocks; DROP TABLE star_unlocks; UPDATE meta SET value = '5' WHERE key = 'schema_version'");
  } finally {
    db.close();
  }
  const app = await launchApp({ dataDir, userDir: makeTempDir("mhapp-user-") });
  try {
    await expect(app.page.locator(".home")).toBeVisible();
    await app.page.getByTestId("sidebar-progression").click();
    await expect(app.page.getByTestId("progression-outdated")).toContainText("à mettre à jour");
    await app.page.getByTestId("sidebar-collection").click();
    await expect(app.page.getByTestId("collection-page")).toBeVisible();
  } finally {
    await app.close();
  }
});
```

Run (dans `app/`) : `npm run test:e2e` → PASS (tous, `errors.spec.ts` compris avec « attendu 6 »).

- [ ] **Step 3 : documentation**

- `README.md`, nouvelle section après « ## Farm » :

```markdown
## Progression

Accès : entrée « Progression » de la barre latérale. Deux onglets, Caravane et Guilde (le dernier choisi est retenu) ; les quêtes d'événement n'y figurent pas. L'en-tête contient le rang de chasseur (facultatif), le raccourci « J'en suis à … ★N », qui coche après confirmation les quêtes clés et urgentes de ★1 à ★N−1 sans toucher aux quêtes normales ni rien décocher, et le lien « Règles d'ouverture et sources ».

« Prochaine étape » donne le niveau actuel, les quêtes clés restantes (les disponibles d'abord), la quête urgente, les quêtes nouvellement débloquées (disponibles grâce à une condition autre que le niveau) et les quêtes proches (bloquées par une seule condition, affichée). Toutes les quêtes du lieu sont listées par niveau. Une condition non vérifiée, de texte libre, ou un rang requis alors que le rang n'est pas saisi, donne l'état « à vérifier » (« condition à vérifier en jeu »).

Chaque fiche de quête a une case « Quête faite », une section « Comment la débloquer » (quêtes à faire dans l'ordre, conditions spéciales et sources) et une section « Débloque ».

Les quêtes faites sont enregistrées dans la table `progress` de `user.db` ; rang et onglet sont des réglages par jeu. Les règles viennent de `pipeline/rules/mh4u-unlocks.yaml` (recherche : `docs/research/mh4u-unlocks.md`) ; après une correction, reconstruire la base : `.venv/Scripts/python -m pipeline build mh4u --offline`. Une base de schéma 5 affiche « base à mettre à jour » dans cet écran.
```

  Dans la section « ## Tests », remplacer « Après le passage au schéma v3, la base doit être reconstruite » par « Après le passage au schéma v6, la base doit être reconstruite ».
- `docs/roadmap.md`, ligne du sous-projet 5 : remplacer `| À spécifier |` par `| ✅ Terminé (spec et plan 2026-11-11) |`.
- Spec, ajouter à la fin :

```markdown
## Écarts d'implémentation

- L'appli lit les bases de schéma 5 et 6 ; une base 5 affiche « base à mettre à jour » dans la progression et sur les fiches de quête.
- Un niveau sans règle d'ouverture s'ouvre dès que le niveau précédent l'est (avertissement dans le rapport de build).
- Une condition non vérifiée donne toujours l'état « à vérifier », même remplie ; elle reste listée dans la chaîne tant qu'elle n'est pas remplie.
- « Proches » ne compte pas le niveau fermé comme condition manquante (sinon tout le niveau suivant y figurerait) ; « Nouvellement débloquées » et « Proches » n'affichent pas les quêtes déjà montrées en clés ou urgentes.
- « Débloque » liste aussi l'ouverture du niveau suivant quand la quête fait partie d'une règle d'ouverture.
- Le raccourci et le rang de chasseur sont validés par confirmation (raccourci) ou à la sortie du champ / sur Entrée (rang).
```

- [ ] **Step 4 : vérification complète et commit**

Run : `.venv/Scripts/python -m pytest -q` ; dans `app/` : `npm test`, `npm run typecheck`, `npm run test:e2e` → tout passe.

```bash
git add app/tests README.md docs/roadmap.md docs/superpowers/specs/2026-11-11-progression-design.md
git commit -m "test: progression sur la vraie base et de bout en bout ; documentation

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

## Couverture de la spec (auto-relecture)

| Spec | Tâche |
|---|---|
| 1. `quest_unlocks` (kinds, value, label_fr, source, verified), `star_unlocks`, schéma v6 | 2 |
| 1. Prérequis GHS repris (`kind = quest`, `GHS`, vérifiés), `quest_prereqs` conservée | 2 |
| 1. YAML versionné rempli par la recherche, une source par entrée | 1, 2 |
| 1. Contrôles : références inconnues, source manquante, cycles → échec ; avertissements | 2 |
| 1. Base utilisateur : `progress` `done`, `progression.hunterRank`, `progression.hub` | 3, 5 |
| 2. Niveau ouvert, niveau actuel, monstre chassé (sans intrus) | 4 |
| 2. États (faite, verrouillée avec manques, à vérifier, disponible, rang vide) | 4 |
| 2. Prochaine étape (clés, urgente, nouvellement débloquées, proches) | 4, 5 |
| 2. Chaîne de déblocage ordonnée, sans doublons, garde-fou | 4, 6 |
| 2. Raccourci (clés et urgentes ★1 à ★N−1, rien décoché) | 4, 5 |
| 3. Écran : barre latérale, onglets, en-tête (rang, raccourci avec confirmation, hypothèses), prochaine étape, quêtes par niveau, cas vide | 5 |
| 3. Fiche de quête : case « faite » (événements compris), « Comment la débloquer », « Débloque » | 6 |
| 4. Architecture (fichiers et modules) | 2 à 6 |
| 5. Recherche par agent dédié, règles Kiranico, rapport montré au joueur | 1 |
| 6. Erreurs : build, rang illisible (notification via `useGameJson`), quête inconnue ignorée, ancienne base | 2, 4, 5, 6, 7 |
| 7. Tests pipeline, domaine, vraie base, bout en bout | 2, 4, 7 |
