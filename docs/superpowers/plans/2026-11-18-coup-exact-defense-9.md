# Comparateur : coup exact et défense de quête (sous-projet 9) — Plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Dans le comparateur, chaque colonne d'arme de corps à corps propose un sélecteur « Coup » (« Combinaison de référence (défaut) » puis tous les coups de l'arme, groupés par mode) ; l'en-tête propose une quête parmi celles où apparaît le monstre et un multiplicateur de défense modifiable (« valeur manuelle », « défense inconnue, saisis-la ») appliqué en dernier à tous les dégâts — brut, élémentaire et fixes, corps à corps et distance ; le tableau indique le coup choisi et « défense de quête ×0,70 » ; tout est enregistré et relu.

**Architecture:** Une recherche (agent dédié) ajoute à `pipeline/rules/mh4u.yaml` une section `moves` (tous les coups des 11 types d'armes de corps à corps : identifiant, mode, nom français, impacts `{mv, type}`, « à confirmer », source, « estimé ») et crée `pipeline/rules/mh4u-quest-mods.yaml` (défense, vie et attaque facultatives par couple quête × monstre, source par entrée), plus 0 à 2 exemples communautaires recalculés (`app/tests/fixtures/melee-community.json`). Le pipeline passe au schéma v9 : `motion_values` gagne `kind` (`combo` ou `move`), `mode_fr`, `sort_order`, `name_to_confirm` (les 15 combinaisons gardent leur marque de référence) ; nouveau module `pipeline/quest_mods.py` et nouvelle table `quest_monster_mods`, avec contrôles (quête, monstre ou couple inconnus, doublon, valeur hors bornes, source absente → échec du build). L'appli (bases v5 à v9) lit les coups d'un type d'arme (`loadMoves`, liste vide sur une base ancienne) et les quêtes d'un monstre avec leur défense (`loadQuestDefenses`, défense `null` sur une base ancienne) ; le calcul pur reçoit le coup choisi (somme de ses impacts) et un facteur de défense final appliqué par une fonction commune (`applyDefense`, `damageCommon.ts`) au corps à corps et au tir ; l'écran ajoute le sélecteur de coup, la quête et la défense ; le format enregistré gagne `moveId` (configuration), `questId` et `manualDefense` (écran), tous facultatifs.

**Tech Stack:** Python 3.14, sqlite3, PyYAML, pytest (`.venv`) ; Tauri 2, React 19, TypeScript 6, Vitest 5, Playwright 1.65 (WebView2 CDP), `node:sqlite` dans les tests.

**Spec :** [docs/superpowers/specs/2026-11-18-coup-exact-defense-design.md](../specs/2026-11-18-coup-exact-defense-design.md).

## Global Constraints

- Ne jamais commiter `.superpowers/`, `data/` ni `pipeline/sources/`.
- Chaque message de commit se termine par `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Messages de commit et textes de l'interface en français, avec les noms de la version française du jeu.
- Accès à Kiranico et aux sites communautaires : mis en cache, au moins 1 s entre requêtes, usage personnel, aucun contournement de protection anti-robot.
- Paramètres SQL de la forme `?1`, `?2`… (appli et nouveau code Python).
- L'appli ne lit que la base de jeu, jamais les fichiers du pipeline.
- Une ancienne base (schéma 5 à 8) reste lisible sans planter : le sélecteur de coup ne propose que la combinaison de référence, la défense de quête se saisit à la main (« défense inconnue, saisis-la »).
- Une configuration ou une comparaison enregistrée avant ce sous-projet est relue sans changement (`moveId`, `questId`, `manualDefense` absents = référence, aucune quête, aucune saisie).
- Défense saisie acceptée de 0,1 à 2 ; non numérique ou hors bornes : refusée, champ en rouge, dernière valeur valide conservée.
- Windows, Git Bash (syntaxe POSIX). Python : `.venv/Scripts/python` depuis la racine. Commandes npm dans `app/`. Si `npm` n'est pas dans le PATH : `export PATH="/c/Program Files/nodejs:$PATH"`. Si `cargo` n'est pas dans le PATH (e2e) : `export PATH="/c/Users/Pierre Roche/.cargo/bin:$PATH"`. Chemins Kiranico passés à `kiranico_get.py` : préfixer la commande par `MSYS_NO_PATHCONV=1` (sinon Git Bash convertit `/fr/mh4u/…` en chemin Windows).
- `app/tests/fixtures/test.game.db` est versionnée et régénérée par `.venv/Scripts/python -m pipeline build-fixture app/tests/fixtures/test.game.db`.
- Les tests du pipeline utilisent de petits YAML de test (`pipeline/tests/fixtures/rules_mini.yaml`, `pipeline/tests/fixtures/quest_mods_mini.yaml` ou des règles modifiées en mémoire), jamais le contenu de la recherche.

## Constat préalable (à connaître avant la Task 1)

Relevés faits sur `data/mh4u.game.db` (schéma 8), la base de test et le cache Kiranico, sans réseau :

- **Combinaisons actuelles** : `combos` de `mh4u.yaml` = 15 entrées écrites dans `motion_values` (`mh4u:combo:<id>`), dont 11 de référence (une par type de corps à corps) et 4 utilisées par des options (`gunlance_shelling`, `switch_axe_axe`, `charge_blade_axe`, `insect_glaive_red`, via l'effet `combo`). Format d'un impact : `{mv, type}` avec `type` `cut` ou `impact` ; `element_mult` facultatif par combinaison.
- **Calcul actuel du corps à corps** (`app/src/domain/damage.ts`) : brut = **moyenne** des impacts de la combinaison (« par coup moyen ») ; élément et dégâts fixes (obus) = valeur d'un coup ; aucun multiplicateur de défense. `loadDamageRules` lit toutes les lignes de `motion_values` dans `rules.combos`.
- **Kiranico en cache** : la page `/en/mh4u/wiki/weapons` (déjà citée par `mh4u.yaml`) contient un tableau par arme (« Attack Move | Power | Type | Hits | … »). Lecture automatique (Task 1, Step 1) : **198 coups** retenus (grande épée 19, épée longue 20, épée et bouclier 15, lames doubles 17, marteau 17, corne de chasse 21, lance 17, lancecanon 9, morpho-hache 21, volto-hache 24, insecto-glaive 18) et 54 lignes écartées (23 lignes sans nom, suite de la précédente ; 24 lignes de type `Fixed` ou vide — obus, coup de pied, kinsect ; 7 puissances non numériques, ex. Lames doubles « Blade Dance » `29, 4*(4+4), 6, 18+18`). Les valeurs de toutes les combinaisons existantes s'y retrouvent. « 12, 14+14 » = 3 impacts ; « Impact, Cut » = un type par impact. La page française `/fr/mh4u/wiki/weapons` n'est **pas** en cache.
- **Quêtes** : 509 quêtes, 910 lignes `quest_monsters`, **837 couples quête × gros monstre** sur 492 quêtes. Aucune donnée de défense, de vie ou d'attaque par quête dans GHS ni dans le cache Kiranico : tout vient de la recherche. Couverture partielle acceptée (l'appli demande alors une saisie).
- **Base de test** : Rathalos `mh4u:monster:72` (seul monstre avec hitzones ; tête tranchant 65) apparaît dans `mh4u:quest:2` « Seigneur du ciel » (Guilde ★8, G), `mh4u:quest:3` (événement, `not_in_fr = 1`) et `mh4u:quest:5` « Le dragon noir » (Caravane ★10, intrus `unstable = 1`) ; Fatalis `mh4u:monster:900` est aussi dans la quête 5. Volto-hache « Volto test » `mh4u:weapon:9001` : 720 (attaque réelle 200), affinité 10, glace 300 **à éveiller** (élément ignoré sans Réveil), tranchant bleu maximal.

## Choix d'interprétation (fixés par ce plan)

- **Coup choisi = le coup entier** : brut = somme des impacts, élément et dégâts fixes comptés à chaque impact (« les impacts d'un coup multiple s'additionnent »). La combinaison de référence garde son calcul « par coup moyen » : aucun résultat existant ne change. Le titre de colonne dit donc ce qui est mesuré (« combinaison de référence » ou le nom du coup).
- **Le coup choisi remplace aussi la combinaison d'une option** (mode hache, extrait rouge, combo avec obus) ; les autres effets de l'option (multiplicateurs, dégâts fixes par impact) restent.
- **Changer d'arme garde `moveId`** : même type d'arme → le coup reste valable ; autre type, ou coup disparu de la base → combinaison de référence avec le message « Coup enregistré introuvable pour cette arme : combinaison de référence utilisée. » (spec §5).
- **Défense** : la valeur saisie prime sur celle de la quête et vaut aussi sans quête ; changer de quête ou de monstre l'oublie ; un bouton « Valeur de la quête » l'efface. Quête sans donnée : facteur 1 tant que rien n'est saisi. Vie et attaque sont stockées (spec §1) mais pas affichées.
- **Quêtes proposées** : toutes celles où le monstre figure dans `quest_monsters` (intrus marqués « intrus »), triées Guilde, Caravane, Événement puis par étoiles ; quêtes absentes de la version française masquées sauf option « afficher le contenu masqué ».

## Modèle des données (référence pour toutes les tâches)

Ajout à `pipeline/rules/mh4u.yaml`, section `moves` placée juste après `combos` (les valeurs de l'exemple illustrent le format ; la recherche n'écrit que des valeurs sourcées) :

```yaml
moves:
  # Ordre du fichier = ordre d'affichage dans le type d'arme (sort_order 1, 2…), coups groupés par mode.
  - id: great_sword_overhead_slash      # unique ; base : mh4u:move:<id>
    weapon_type: great_sword            # un des 11 types de corps à corps
    mode_fr: "Coups de base"            # groupe affiché (ex. « Mode épée », « Mode hache », « Mode démon », « Coups chargés »)
    name_fr: "Frappe verticale"         # nom du jeu français ; sinon traduction avec name_to_confirm: true
    name_en: "Overhead Slash"           # nom Kiranico
    name_to_confirm: true               # facultatif (défaut false)
    hits: [{mv: 48, type: cut}]         # un élément par impact ; type cut ou impact
    element_mult: 1.0                   # facultatif (défaut 1) : multiplicateur d'élément de chaque impact
    estimate: true                      # facultatif : valeur non lue telle quelle pour MH4U/MH4G (raison dans ref)
    ref: "Kiranico, MH4U Wiki « Weapons », Great Sword (Overhead Slash 48) — https://kiranico.com/en/mh4u/wiki/weapons"
```

Clés autorisées : `id`, `weapon_type`, `mode_fr`, `name_fr`, `name_en`, `name_to_confirm`, `hits`, `element_mult`, `estimate`, `ref` (`reference` est refusée : un coup n'est jamais de référence).

Nouveau fichier `pipeline/rules/mh4u-quest-mods.yaml` :

```yaml
quest_mods:
  - quest: 361          # numéro GHS de la quête (mh4u:quest:361) — commentaire : nom FR, lieu, étoiles
    monster: 51         # numéro GHS du monstre (mh4u:monster:51) ; le couple doit être dans quest_monsters
    defense: 0.75       # multiplicateur des dégâts reçus (0,1 à 2)
    hp: 4200            # facultatif : points de vie (entier ≥ 1)
    attack: 2.6         # facultatif : multiplicateur d'attaque (> 0)
    estimate: true      # facultatif
    source: "…"         # obligatoire : URL ou référence précise
```

Schéma v9 (lu par les Tasks 3 à 6) : `motion_values.kind` (`combo` | `move`), `mode_fr` (coups ; `NULL` pour un combo), `sort_order` (coups : 1, 2… par type), `name_to_confirm` (0/1) ; `quest_monster_mods(quest_id, monster_id, defense, hp, attack, estimate, source)`, clé `(quest_id, monster_id)` liée à `quest_monsters`.

## Formules (référence)

- Combinaison (référence ou option), inchangée : brut = moyenne sur ses impacts de attaque réelle × `mv`/100 × tranchant × facteur critique × hitzone/100 ; élément = moyenne des emplacements (élément réel × tranchant élémentaire × hitzone/100) × `element_mult` ; fixe = dégâts fixes de l'option.
- Coup choisi (n impacts) : brut = **somme** des impacts ; élément = même valeur × `element_mult` du coup × n ; fixe = dégâts fixes de l'option × n.
- Défense de quête `d` (1 sans quête) : brut, élément, fixe et total de chaque partie × `d`, en dernier, au corps à corps comme au tir ; moyenne des parties calculée après.

## Carte des fichiers

| Fichier | Rôle |
|---|---|
| `pipeline/rules/mh4u.yaml` (section `moves`), `pipeline/rules/mh4u-quest-mods.yaml` | données (recherche) |
| `docs/research/mh4u-coups-defense.md`, `app/tests/fixtures/melee-community.json` | rapport et exemples communautaires (recherche) |
| `pipeline/schema/game_schema.sql`, `pipeline/schema/__init__.py` | schéma v9 |
| `pipeline/rules.py` | section `moves` : contrôles, écriture dans `motion_values` |
| `pipeline/quest_mods.py` (nouveau), `pipeline/build.py`, `pipeline/fixture_db.py` | défense de quête : lecture, contrôles, écriture |
| `pipeline/tests/fixtures/rules_mini.yaml`, `pipeline/tests/fixtures/quest_mods_mini.yaml` | données de test |
| `pipeline/tests/test_quest_mods.py` (nouveau), `test_rules.py`, `test_schema.py`, `test_fixture_db.py`, `test_real_mh4u.py` | tests du pipeline |
| `pipeline/schema/LIRE_LES_DONNEES.md` | contrat des données (§8, §12) |
| `app/src/data/gameDb.ts`, `app/scripts/prepare-game-db.mjs` | schémas 5 à 9 acceptés |
| `app/src/data/queries/moves.ts`, `app/src/data/queries/questDefense.ts` (nouveaux), `app/src/data/queries/damageRules.ts` | lecture des coups et des défenses ; combos seuls dans `rules.combos` |
| `app/src/domain/damageTypes.ts`, `app/src/domain/moves.ts` (nouveau), `app/src/domain/damageCommon.ts`, `app/src/domain/damage.ts`, `app/src/domain/rangedDamage.ts` | calcul pur |
| `app/src/domain/questDefense.ts` (nouveau), `app/src/domain/comparatorState.ts` | défense appliquée, saisie, format enregistré |
| `app/src/modules/comparator/*`, `app/src/App.tsx`, `app/src/styles.css` | écran |
| `app/tests/unit/movesQueries.test.ts`, `moveDefense.test.ts`, `questDefense.test.ts` (nouveaux), `gameDb.test.ts`, `realDb.test.ts`, `app/tests/e2e/comparator-defense.spec.ts` (nouveau), `errors.spec.ts` | tests |
| `README.md`, `docs/roadmap.md`, spec | documentation |

---

### Task 1 : Recherche des coups et de la défense de quête (agent dédié)

**Files:**
- Modify: `pipeline/rules/mh4u.yaml` (section `moves` seulement ; `combos` et le reste inchangés)
- Create: `pipeline/rules/mh4u-quest-mods.yaml`, `docs/research/mh4u-coups-defense.md`, `app/tests/fixtures/melee-community.json`
- Outils jetables (non commités, `pipeline/sources/` est ignoré) : `pipeline/sources/mh4u/research/extract_coups.py`, `pipeline/sources/mh4u/research/check_coups_yaml.py` ; outils existants `pipeline/sources/mh4u/research/fetch.py`, `pipeline/sources/mh4u/research/kiranico_get.py`

**Interfaces:**
- Consumes: base `data/mh4u.game.db` (schéma 8) ; cache Kiranico `pipeline/sources/mh4u/kiranico/` ; `combos` de `mh4u.yaml`.
- Produces: la section `moves` et `mh4u-quest-mods.yaml` au format de la section « Modèle des données » (lus par la Task 2) ; `app/tests/fixtures/melee-community.json` au format ci-dessous (lu par la Task 4 ; `[]` si aucun exemple fiable).

Format exact de `app/tests/fixtures/melee-community.json` (un exemple = un calcul de dégâts publié par une source communautaire pour **un coup** d'une arme de corps à corps sur **une partie**, avec une défense de quête — `1` si la source n'en applique pas —, recalculé avec ce modèle) :

```json
[
  {
    "title": "Grande épée 1104, frappe verticale chargée NV3 sur la tête (tranchant 65), défense 0,75",
    "source": "https://… (section ou ligne précise)",
    "weaponType": "great_sword",
    "displayAttack": 1104,
    "displayMultiplier": 4.8,
    "affinity": 0,
    "elements": [],
    "sharpness": 5,
    "move": {"hits": [{"mv": 110, "type": "cut"}], "elementMult": 1},
    "critMultiplier": 1.25,
    "elementDivisor": 10,
    "modifiers": [{"attack_add": 20}],
    "hitzone": {"cut": 65},
    "defense": 0.75,
    "expectedTotal": 213.2,
    "tolerance": 1
  }
]
```

`elements` : `[{"type": "fire", "value": 300, "awaken": false}]` (valeurs affichées) ; `sharpness` : indice de couleur 0 (rouge) à 6 (violet), multiplicateurs de `mh4u.yaml` ; `modifiers` : effets au format de `mh4u.yaml` ; `hitzone` : clés `cut`, `impact`, `fire`, `water`, `thunder`, `ice`, `dragon` (absentes = 0) ; `tolerance` couvre les arrondis de la source (le jeu tronque).

- [ ] **Step 1 : relever les coups Kiranico et les couples quête × monstre (aucune requête réseau)**

Créer `pipeline/sources/mh4u/research/extract_coups.py` :

```python
"""Coups des armes de corps à corps (Kiranico EN « Weapons », cache, sans réseau) et couples quête × monstre de la base
de jeu → coups_kiranico.json, quetes_monstres.json."""
import json
import re
import sqlite3
import sys
from html.parser import HTMLParser
from pathlib import Path

import yaml

ROOT = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(__file__).resolve().parents[4]
OUT = Path(sys.argv[2]) if len(sys.argv) > 2 else Path(__file__).parent
sys.path.insert(0, str(ROOT))
from pipeline.kiranico.client import KiranicoClient  # noqa: E402

SECTIONS = {"Great Sword": "great_sword", "Long Sword": "long_sword", "Sword": "sword_and_shield",
            "Dual Blades": "dual_blades", "Hammer": "hammer", "Hunting Horn": "hunting_horn", "Lance": "lance",
            "Gunlance": "gunlance", "Switch Axe": "switch_axe", "Charge Blade": "charge_blade",
            "Insect Glaive": "insect_glaive"}
TYPES = {"Cut": "cut", "Impact": "impact"}


class Tables(HTMLParser):
    """Lignes des tableaux, rangées sous le dernier titre h2/h3/h4 rencontré."""

    def __init__(self):
        super().__init__()
        self.section, self.title, self.in_title = None, "", False
        self.rows: dict[str, list[list[str]]] = {}
        self.row, self.cell = None, None

    def handle_starttag(self, tag, attrs):
        if tag in ("h2", "h3", "h4"):
            self.in_title, self.title = True, ""
        elif tag == "tr":
            self.row = []
        elif tag in ("td", "th"):
            self.cell = ""

    def handle_endtag(self, tag):
        if tag in ("h2", "h3", "h4"):
            self.in_title, self.section = False, self.title.strip()
        elif tag in ("td", "th") and self.row is not None and self.cell is not None:
            self.row.append(" ".join(self.cell.split()))
            self.cell = None
        elif tag == "tr" and self.row is not None:
            self.rows.setdefault(self.section, []).append(self.row)
            self.row = None

    def handle_data(self, data):
        if self.in_title:
            self.title += data
        if self.cell is not None:
            self.cell += data


def parse_row(row: list[str]) -> dict:
    """« 12, 14+14 » → 3 impacts ; « Impact, Cut » → un type par impact ; Fixed ou vide → non retenu (raison)."""
    name, power, kind, count = (row + ["", "", "", ""])[:4]
    out = {"name_en": name, "power": power, "type": kind, "hits_column": count, "hits": [], "skip": None}
    if not name:
        out["skip"] = "ligne sans nom (suite de la ligne précédente)"
        return out
    if not power or not re.fullmatch(r"[\d.]+(\s*[,+]\s*[\d.]+)*", power):
        out["skip"] = f"puissance non numérique « {power} »"
        return out
    values = [float(v) if "." in v else int(v) for v in re.split(r"\s*[,+]\s*", power)]
    kinds = [k.strip() for k in kind.split(",")]
    if any(k not in TYPES for k in kinds):
        out["skip"] = f"type « {kind} » (dégâts sans valeur de mouvement)"
        return out
    if len(kinds) == 1:
        kinds = kinds * len(values)
    if len(kinds) != len(values):
        out["skip"] = f"{len(values)} valeurs pour {len(kinds)} types"
        return out
    out["hits"] = [{"mv": v, "type": TYPES[k]} for v, k in zip(values, kinds)]
    return out


page = KiranicoClient(ROOT / "pipeline" / "sources" / "mh4u" / "kiranico", offline=True).get("/en/mh4u/wiki/weapons")
parser = Tables()
parser.feed(page)
moves: dict[str, list[dict]] = {}
for section, wtype in SECTIONS.items():
    rows = parser.rows.get(section) or []
    start = next((i for i, r in enumerate(rows) if r[:2] == ["Attack Move", "Power"]), None)
    moves[wtype] = [parse_row(r) for r in rows[start + 1:]] if start is not None else []

rules = yaml.safe_load((ROOT / "pipeline" / "rules" / "mh4u.yaml").read_text(encoding="utf-8")) or {}
references = []
for combo in rules.get("combos") or []:
    known = {h["mv"] for m in moves.get(combo["weapon_type"], []) for h in m["hits"]}
    missing = [h["mv"] for h in combo["hits"] if h["mv"] not in known]
    references.append({"id": combo["id"], "weapon_type": combo["weapon_type"], "reference": bool(combo.get("reference")),
                       "mv_absent_de_kiranico": missing})

game = sqlite3.connect(ROOT / "data" / "mh4u.game.db")
pairs = [dict(zip(("quest", "quest_fr", "quest_en", "hub", "stars", "rank", "not_in_fr", "monster", "monster_fr",
                   "monster_en", "unstable"), r)) for r in game.execute(
    "SELECT CAST(substr(q.id, 12) AS INTEGER), q.name_fr, q.name_en, q.hub, q.stars, q.rank, q.not_in_fr, "
    "CAST(substr(m.id, 14) AS INTEGER), m.name_fr, m.name_en, qm.unstable "
    "FROM quest_monsters qm JOIN quests q ON q.id = qm.quest_id JOIN monsters m ON m.id = qm.monster_id "
    "WHERE m.size = 'large' ORDER BY CAST(substr(q.id, 12) AS INTEGER), m.name_en")]

(OUT / "coups_kiranico.json").write_text(json.dumps({"moves": moves, "references": references}, ensure_ascii=False, indent=1),
                                         encoding="utf-8")
(OUT / "quetes_monstres.json").write_text(json.dumps(pairs, ensure_ascii=False, indent=1), encoding="utf-8")
kept = {t: sum(1 for m in ms if m["hits"]) for t, ms in moves.items()}
print(f"{sum(kept.values())} coups retenus ({', '.join(f'{t} {n}' for t, n in kept.items())}), "
      f"{sum(1 for ms in moves.values() for m in ms if m['skip'])} lignes écartées ; "
      f"références sans équivalent Kiranico : {[r['id'] for r in references if r['mv_absent_de_kiranico']]} ; "
      f"{len(pairs)} couples quête × gros monstre, {len({p['quest'] for p in pairs})} quêtes")
```

Run: `PYTHONIOENCODING=utf-8 .venv/Scripts/python -I pipeline/sources/mh4u/research/extract_coups.py`
Expected : `198 coups retenus (great_sword 19, long_sword 20, sword_and_shield 15, dual_blades 17, hammer 17, hunting_horn 21, lance 17, gunlance 9, switch_axe 21, charge_blade 24, insect_glaive 18), 54 lignes écartées ; références sans équivalent Kiranico : [] ; 837 couples quête × gros monstre, 492 quêtes`. `coups_kiranico.json` donne, par type d'arme, chaque ligne Kiranico (nom anglais, impacts lus, raison d'un écart) ; `quetes_monstres.json` les couples (numéros GHS, noms FR et EN, lieu, étoiles, rang, intrus).

- [ ] **Step 2 : noms français (Kiranico FR et manuel du jeu, poliment)**

Pour chaque coup retenu, chercher le nom de la version française, dans cet ordre : page française du wiki Kiranico, manuel officiel français, autres sources francophones. Pages absentes du cache : outil existant (cache disque + 1 s entre requêtes) :

Run : `MSYS_NO_PATHCONV=1 .venv/Scripts/python -I pipeline/sources/mh4u/research/kiranico_get.py /fr/mh4u/wiki/weapons`
Expected : un chemin de fichier en cache, ou « inaccessible : … » (ne pas insister).

Run : `.venv/Scripts/python -I pipeline/sources/mh4u/research/fetch.py https://game.capcom.com/manual/MH4U/fr/page-133.html` (puis les pages d'armes du même manuel, trouvées depuis son sommaire)
Expected : un chemin de fichier en cache par page ; une page refusée (403, 429, vérification anti-robot) : noter « inaccessible » dans le rapport, ne rien contourner.

Un nom introuvable reçoit une traduction fidèle du nom anglais et `name_to_confirm: true`. Les modes (`mode_fr`) suivent le vocabulaire du jeu français (« Mode épée », « Mode hache », « Mode démon »…).

- [ ] **Step 3 : coups particuliers et défense de quête (sources communautaires, poliment)**

Lire chaque page hors Kiranico avec `.venv/Scripts/python -I pipeline/sources/mh4u/research/fetch.py <url> [<url>…]` (cache, 1 s d'attente, agent « usage personnel »). URL trouvées par recherche web : tableurs communautaires MH4U (valeurs de mouvement, statistiques des monstres par quête), wikis MH4U/MH4G (Monster Hunter Wiki, MH4G@wiki `w.atwiki.jp/3dsmh4g`, モンスターハンター大辞典 Wiki* `wikiwiki.jp/nenaiko`, déjà cités par `mh4u.yaml`), pages de quêtes donnant 体力 (vie), 攻撃力 (attaque), 防御率 / 肉質補正 (défense) par monstre.

Questions à instruire (chacune doit avoir une réponse dans le rapport : trouvé, non trouvé ou contradictoire) :
1. Les 54 lignes Kiranico écartées : lesquelles sont de vrais coups à valeur de mouvement (ex. « Blade Dance » des lames doubles, à développer impact par impact) et lesquelles restent hors périmètre (obus, coup de pied fixe, kinsect, phiales, souffle du wyvern : dégâts sans valeur de mouvement, mentionnés seulement).
2. Particularités utiles, à porter dans les valeurs ou dans `element_mult` avec leur source : coups chargés et niveau de charge (grande épée, marteau), mode démon (lames doubles), phiales (morpho-hache, volto-hache : seulement ce qui change la valeur de mouvement), mode épée/hache, épée/bouclier ; `type` de chaque impact (tranchant ou contondant ; coup de bouclier contondant…).
3. Contradictions entre Kiranico et d'autres sources sur une valeur : la source retenue et la raison.
4. Défense de quête : pour un maximum de couples de `quetes_monstres.json`, le multiplicateur de défense (facteur des dégâts reçus) ; vie et attaque si la source les donne. Rapprocher les quêtes par nom (JP/EN/FR), lieu, étoiles et monstres ; un couple incertain n'est pas écrit (ou `estimate: true` avec la raison dans `source`).
5. Couverture : nombre de couples, de quêtes et de monstres couverts sur 837 couples / 492 quêtes ; quêtes clés et urgentes couvertes ou non.
6. Deux exemples communautaires de dégâts d'un coup (avec ou sans défense de quête), si une source publie un calcul complet.

Une valeur lue telle quelle pour MH4U (ou MH4G si la source dit identique) : `estimate` absent ; déduite, d'un autre jeu ou approximative : `estimate: true` et la raison dans `ref` (coups) ou `source` (défense).

- [ ] **Step 4 : écrire les données et les contrôler**

Écrire dans `pipeline/rules/mh4u.yaml`, juste après la section `combos` (avant `modifiers:`), la section `moves` au format de la section « Modèle des données », précédée d'un en-tête de commentaires citant les sources principales comme le reste du fichier ; au moins un coup pour chacun des 11 types ; ne **pas** modifier `combos`. Écrire `pipeline/rules/mh4u-quest-mods.yaml` (en-tête : sources, sens de `defense`, numéros GHS ; un commentaire par entrée avec le nom FR de la quête et du monstre). Écrire `app/tests/fixtures/melee-community.json` (0 à 2 exemples ; `[]` si aucun).

Créer `pipeline/sources/mh4u/research/check_coups_yaml.py` :

```python
"""Contrôle rapide de la recherche (avant la Task 2) : section moves de pipeline/rules/mh4u.yaml,
pipeline/rules/mh4u-quest-mods.yaml et app/tests/fixtures/melee-community.json."""
import json
import sys
from collections import Counter
from pathlib import Path

import yaml

ROOT = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(__file__).resolve().parents[4]
HERE = Path(sys.argv[2]) if len(sys.argv) > 2 else Path(__file__).parent
MELEE = ("great_sword", "long_sword", "sword_and_shield", "dual_blades", "hammer", "hunting_horn", "lance", "gunlance",
         "switch_axe", "charge_blade", "insect_glaive")
# Les 15 combinaisons existantes et leur marque « référence » : inchangées par ce sous-projet.
COMBOS = {"great_sword_basic": True, "long_sword_basic": True, "sword_and_shield_basic": True, "dual_blades_basic": True,
          "hammer_basic": True, "hunting_horn_basic": True, "lance_basic": True, "gunlance_basic": True,
          "gunlance_shelling": False, "switch_axe_sword": True, "switch_axe_axe": False, "charge_blade_sword": True,
          "charge_blade_axe": False, "insect_glaive_basic": True, "insect_glaive_red": False}
MOVE_KEYS = {"id", "weapon_type", "mode_fr", "name_fr", "name_en", "name_to_confirm", "hits", "element_mult", "estimate", "ref"}
MOD_KEYS = {"quest", "monster", "defense", "hp", "attack", "estimate", "source"}
EXAMPLE_KEYS = {"title", "source", "weaponType", "displayAttack", "displayMultiplier", "affinity", "elements", "sharpness",
                "move", "critMultiplier", "elementDivisor", "modifiers", "hitzone", "defense", "expectedTotal", "tolerance"}
errors: list[str] = []


def num(v) -> bool:
    return isinstance(v, (int, float)) and not isinstance(v, bool)


def text(v) -> bool:
    return isinstance(v, str) and v.strip() != ""


rules = yaml.safe_load((ROOT / "pipeline" / "rules" / "mh4u.yaml").read_text(encoding="utf-8")) or {}
combos = {c.get("id"): bool(c.get("reference")) for c in rules.get("combos") or []}
if combos != COMBOS:
    errors.append(f"combinaisons modifiées : {combos}")

seen: set = set()
per_type: Counter = Counter()
to_confirm = estimated = 0
for move in rules.get("moves") or []:
    where = f"coup « {move.get('id')} »"
    if not text(move.get("id")) or move["id"] in seen:
        errors.append(f"{where} : identifiant vide ou en double")
    seen.add(move.get("id"))
    if move.get("weapon_type") in MELEE:
        per_type[move["weapon_type"]] += 1
    else:
        errors.append(f"{where} : type d'arme inconnu « {move.get('weapon_type')} »")
    if set(move) - MOVE_KEYS:
        errors.append(f"{where} : clé inconnue {sorted(set(move) - MOVE_KEYS)}")
    errors += [f"{where} : {k} manquant" for k in ("mode_fr", "name_fr", "name_en", "ref") if not text(move.get(k))]
    hits = move.get("hits")
    if not isinstance(hits, list) or not hits or any(
            not isinstance(h, dict) or set(h) != {"mv", "type"} or not num(h.get("mv")) or h["mv"] < 0
            or h.get("type") not in ("cut", "impact") for h in hits):
        errors.append(f"{where} : impacts invalides {hits}")
    if "element_mult" in move and (not num(move["element_mult"]) or move["element_mult"] <= 0):
        errors.append(f"{where} : element_mult invalide")
    errors += [f"{where} : {k} doit valoir true ou false" for k in ("name_to_confirm", "estimate")
               if k in move and not isinstance(move[k], bool)]
    to_confirm += move.get("name_to_confirm") is True
    estimated += move.get("estimate") is True
errors += [f"aucun coup pour « {t} »" for t in MELEE if per_type[t] == 0]

pairs = {(p["quest"], p["monster"]) for p in json.loads((HERE / "quetes_monstres.json").read_text(encoding="utf-8"))}
mods_path = ROOT / "pipeline" / "rules" / "mh4u-quest-mods.yaml"
mods = (yaml.safe_load(mods_path.read_text(encoding="utf-8")) or {}) if mods_path.exists() else None
if mods is None:
    errors.append("pipeline/rules/mh4u-quest-mods.yaml absent")
couples: set = set()
for i, entry in enumerate((mods or {}).get("quest_mods") or [], 1):
    where = f"défense n° {i} (quête {entry.get('quest')}, monstre {entry.get('monster')})"
    key = (entry.get("quest"), entry.get("monster"))
    if key not in pairs:
        errors.append(f"{where} : couple absent de quest_monsters (gros monstres)")
    if key in couples:
        errors.append(f"{where} : en double")
    couples.add(key)
    if set(entry) - MOD_KEYS:
        errors.append(f"{where} : clé inconnue {sorted(set(entry) - MOD_KEYS)}")
    if not num(entry.get("defense")) or not 0.1 <= entry["defense"] <= 2:
        errors.append(f"{where} : défense invalide « {entry.get('defense')} »")
    hp = entry.get("hp")
    if hp is not None and (not isinstance(hp, int) or isinstance(hp, bool) or hp < 1):
        errors.append(f"{where} : vie invalide « {hp} »")
    if entry.get("attack") is not None and (not num(entry["attack"]) or entry["attack"] <= 0):
        errors.append(f"{where} : attaque invalide « {entry.get('attack')} »")
    if "estimate" in entry and not isinstance(entry["estimate"], bool):
        errors.append(f"{where} : estimate doit valoir true ou false")
    if not text(entry.get("source")):
        errors.append(f"{where} : sans source")
if mods is not None and not couples:
    errors.append("aucune défense de quête : point d'arrêt joueur obligatoire avant la Task 2")

examples_path = ROOT / "app" / "tests" / "fixtures" / "melee-community.json"
examples = json.loads(examples_path.read_text(encoding="utf-8")) if examples_path.exists() else None
if not isinstance(examples, list):
    errors.append("app/tests/fixtures/melee-community.json absent ou invalide (liste attendue, [] si aucun exemple)")
for i, ex in enumerate(examples or [], 1):
    if EXAMPLE_KEYS - set(ex):
        errors.append(f"exemple {i} : clés manquantes {sorted(EXAMPLE_KEYS - set(ex))}")
    if not str(ex.get("source") or "").startswith("http"):
        errors.append(f"exemple {i} : source (URL) manquante")

quests = {q for q, _ in couples}
monsters = {m for _, m in couples}
print("\n".join(errors) or (
    f"OK ({sum(per_type.values())} coups : {', '.join(f'{t} {per_type[t]}' for t in MELEE)} ; {to_confirm} nom(s) à confirmer, "
    f"{estimated} estimé(s) ; défense : {len(couples)} couples sur {len(pairs)}, {len(quests)} quêtes sur "
    f"{len({q for q, _ in pairs})}, {len(monsters)} monstres ; {len(examples or [])} exemple(s))"))
sys.exit(1 if errors else 0)
```

Run: `PYTHONIOENCODING=utf-8 .venv/Scripts/python -I pipeline/sources/mh4u/research/check_coups_yaml.py`
Expected : `OK (N coups : great_sword …, insect_glaive … ; C nom(s) à confirmer, E estimé(s) ; défense : P couples sur 837, Q quêtes sur 492, M monstres ; X exemple(s))` avec chaque type ≥ 1 et P ≥ 1. (Avant d'écrire les données, le script liste « aucun coup pour … » pour les 11 types et les deux fichiers absents : c'est attendu.) Ne pas reconstruire la base à cette étape : le pipeline actuel ignore `moves` et `mh4u-quest-mods.yaml` ; la Task 2 contrôle tout.

Contrôle des exemples : pour chacun, refaire le calcul dans le rapport avec la section « Formules » et vérifier l'écart avec `expectedTotal` (≤ `tolerance`). Un exemple non reproduit reste dans le rapport (« contradictoire ») mais pas dans le JSON.

- [ ] **Step 5 : rapport**

Écrire `docs/research/mh4u-coups-defense.md` avec exactement ces sections :
1. `## Méthode et sources` — sources consultées (URL, date), pages inaccessibles, règle `estimate`, règle `name_to_confirm`.
2. `## Coups par arme` — un sous-titre par type (11), tableau `| id | Mode | Nom FR | À confirmer | Nom EN | Impacts (mv, type) | element_mult | Source | Estimé |` dans l'ordre du YAML.
3. `## Lignes Kiranico écartées` — les 54 lignes du Step 1 et le sort de chacune (développée, hors périmètre, doublon).
4. `## Particularités` — charges, mode démon, phiales, épée/hache, épée/bouclier : ce qui est modélisé, ce qui ne l'est pas.
5. `## Défense de quête` — couverture (couples, quêtes, monstres, sur 837 / 492), tableau `| Quête (n°, nom FR, lieu ★) | Monstre | Défense | Vie | Attaque | Source | Estimé |`, rapprochement des noms de quêtes.
6. `## Exemples communautaires` — pour chaque exemple : source, données, calcul détaillé, écart.
7. `## Trouvé / non trouvé / contradictoire` — trois listes.

- [ ] **Step 6 : commit**

```bash
git add pipeline/rules/mh4u.yaml pipeline/rules/mh4u-quest-mods.yaml docs/research/mh4u-coups-defense.md \
  app/tests/fixtures/melee-community.json
git commit -m "docs: recherche sur les coups exacts et la défense de quête MH4U

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

- [ ] **Step 7 : POINT DE CONTRÔLE UTILISATEUR**

Le contrôleur montre `docs/research/mh4u-coups-defense.md` au joueur (coups par arme, noms à confirmer, valeurs estimées ou contradictoires, couverture de la défense de quête, exemples) et attend son accord ou ses corrections avant la Task 2. Décisions à faire prendre explicitement : (a) les noms à confirmer et les modes ; (b) les valeurs estimées gardées ou retirées ; (c) la couverture de la défense (acceptée partielle ; **si aucun couple n'a été trouvé, s'arrêter** : la Task 6 suppose au moins une quête connue) ; (d) les exemples retenus. Les corrections demandées sont appliquées au YAML, au JSON et au rapport, puis commitées (`docs: corrections de la recherche sur les coups et la défense` + trailer).

---

### Task 2 : Pipeline — schéma v9, coups, défense de quête, contrôles

**Files:**
- Modify: `pipeline/schema/game_schema.sql`, `pipeline/schema/__init__.py`, `pipeline/rules.py`, `pipeline/build.py`, `pipeline/fixture_db.py`
- Create: `pipeline/quest_mods.py`, `pipeline/tests/test_quest_mods.py`, `pipeline/tests/fixtures/quest_mods_mini.yaml`
- Modify (tests) : `pipeline/tests/fixtures/rules_mini.yaml`, `pipeline/tests/test_rules.py`, `pipeline/tests/test_schema.py`, `pipeline/tests/test_fixture_db.py`, `pipeline/tests/test_real_mh4u.py`
- Modify: `pipeline/schema/LIRE_LES_DONNEES.md`
- Modify (appli, imposé par le passage au schéma 9) : `app/src/data/gameDb.ts`, `app/scripts/prepare-game-db.mjs`, `app/tests/unit/gameDb.test.ts`, `app/tests/e2e/errors.spec.ts`
- Regenerate: `app/tests/fixtures/test.game.db` (commitée), `data/mh4u.game.db` (non commitée)

**Interfaces:**
- Consumes: section `moves` de `pipeline/rules/mh4u.yaml` et `pipeline/rules/mh4u-quest-mods.yaml` (Task 1) ; `Report` (`pipeline/report.py`) ; `Rules`, `load_rules`, `validate_rules`, `write_rules` (`pipeline/rules.py`).
- Produces:

```python
# pipeline/rules.py
MOVE_KEYS: set[str]
@dataclass
class Rules: constants; combos; moves: list; modifiers; options; shots; coatings; ammo_corrections
# motion_values : coups écrits avec id f"{game}:move:{id}", kind 'move', mode_fr, sort_order (1, 2… par type), name_to_confirm
# pipeline/quest_mods.py
DEFENSE_MIN = 0.1; DEFENSE_MAX = 2.0
@dataclass
class QuestMods: entries: list
def load_quest_mods(path: Path) -> QuestMods | None
def import_quest_mods(conn: sqlite3.Connection, mods: QuestMods | None, game: str, report: Report) -> None
# schéma : SCHEMA_VERSION = 9 ; motion_values.kind/mode_fr/sort_order/name_to_confirm ; table quest_monster_mods
```

```ts
// app/src/data/gameDb.ts
export const SUPPORTED_SCHEMA_VERSIONS: readonly string[]; // ["5", "6", "7", "8", "9"]
export const SUPPORTED_SCHEMA_VERSION = "9";
```

Base de test après cette tâche : coups `mh4u:move:cb_sword_forward_slash` (Mode épée, 22), `mh4u:move:cb_sword_double` (Mode épée, 30 + 20), `mh4u:move:cb_axe_amped` (Mode hache, 90, `element_mult` 1,5, à confirmer, estimé), `mh4u:move:db_circle` (lames doubles, 12 + 14 + 14) ; défense : quête 2 × Rathalos 0,7 (vie 5000, attaque 1,5), quête 5 × Fatalis 0,5 (estimé) ; Rathalos dans la quête 5 sans donnée.

- [ ] **Step 1 : données de test**

`pipeline/tests/fixtures/rules_mini.yaml` : ajouter juste avant la ligne `modifiers:` :

```yaml
moves:
  - {id: cb_sword_forward_slash, weapon_type: charge_blade, mode_fr: "Mode épée", name_fr: "Coup avant",
     name_en: "Sword: Forward Slash", hits: [{mv: 22, type: cut}], ref: "test"}
  - {id: cb_sword_double, weapon_type: charge_blade, mode_fr: "Mode épée", name_fr: "Double taille chargée",
     name_en: "Sword: Charged Double Slash", hits: [{mv: 30, type: cut}, {mv: 20, type: cut}], ref: "test"}
  - {id: cb_axe_amped, weapon_type: charge_blade, mode_fr: "Mode hache", name_fr: "Libération amplifiée",
     name_en: "Axe: Amped Element Discharge", name_to_confirm: true, hits: [{mv: 90, type: cut}], element_mult: 1.5,
     ref: "test", estimate: true}
  - {id: db_circle, weapon_type: dual_blades, mode_fr: "Mode normal", name_fr: "Taille circulaire",
     name_en: "Circle Slash", hits: [{mv: 12, type: cut}, {mv: 14, type: cut}, {mv: 14, type: impact}], ref: "test"}
```

Créer `pipeline/tests/fixtures/quest_mods_mini.yaml` :

```yaml
# pipeline/tests/fixtures/quest_mods_mini.yaml — défense de quête de la base de test (valeurs de test)
# Quête 2 (Seigneur du ciel) : Rathalos ; quête 5 (Le dragon noir) : Fatalis seulement (le Rathalos intrus reste sans donnée).
quest_mods:
  - {quest: 2, monster: 72, defense: 0.7, hp: 5000, attack: 1.5, source: "test"}
  - {quest: 5, monster: 900, defense: 0.5, source: "test", estimate: true}
```

- [ ] **Step 2 : tests du pipeline (rouges)**

Créer `pipeline/tests/test_quest_mods.py` :

```python
import sqlite3

import pytest

from pipeline.quest_mods import QuestMods, import_quest_mods, load_quest_mods
from pipeline.report import Report
from pipeline.schema import create_schema


@pytest.fixture
def conn():
    c = sqlite3.connect(":memory:")
    create_schema(c)
    c.execute("INSERT INTO locations (id, name_fr, name_en) VALUES ('mh4u:location:1', 'Forêt', 'Forest')")
    for n in (1, 2):
        c.execute("INSERT INTO quests (id, name_fr, name_en, hub, category, rank, stars, location_id, goal_en) "
                  "VALUES (?1, 'Q', 'Q', 'guild', 'normal', 'G', 8, 'mh4u:location:1', 'Hunt')", (f"mh4u:quest:{n}",))
    for n in (72, 51):
        c.execute("INSERT INTO monsters (id, name_fr, name_en, size) VALUES (?1, 'M', 'M', 'large')", (f"mh4u:monster:{n}",))
    c.execute("INSERT INTO quest_monsters (quest_id, monster_id) VALUES ('mh4u:quest:1', 'mh4u:monster:72'), "
              "('mh4u:quest:1', 'mh4u:monster:51'), ('mh4u:quest:2', 'mh4u:monster:72')")
    yield c
    c.close()


def run(conn, entries) -> list[str]:
    report = Report()
    import_quest_mods(conn, QuestMods(entries=entries), "mh4u", report)
    return report.errors


def test_fichier_absent(tmp_path, conn):
    assert load_quest_mods(tmp_path / "absent.yaml") is None
    report = Report()
    import_quest_mods(conn, None, "mh4u", report)
    assert report.errors == [] and conn.execute("SELECT COUNT(*) FROM quest_monster_mods").fetchone()[0] == 0


def test_lecture_du_yaml(tmp_path):
    path = tmp_path / "m.yaml"
    path.write_text("quest_mods:\n  - {quest: 1, monster: 72, defense: 0.7, source: \"s\"}\n", encoding="utf-8")
    assert load_quest_mods(path).entries == [{"quest": 1, "monster": 72, "defense": 0.7, "source": "s"}]


def test_import(conn):
    assert run(conn, [
        {"quest": 1, "monster": 72, "defense": 0.7, "hp": 5000, "attack": 1.5, "source": "https://exemple/q1"},
        {"quest": 2, "monster": 72, "defense": 1, "source": "s", "estimate": True},
    ]) == []
    assert conn.execute("SELECT quest_id, monster_id, defense, hp, attack, estimate, source FROM quest_monster_mods "
                        "ORDER BY quest_id").fetchall() == [
        ("mh4u:quest:1", "mh4u:monster:72", 0.7, 5000, 1.5, 0, "https://exemple/q1"),
        ("mh4u:quest:2", "mh4u:monster:72", 1.0, None, None, 1, "s"),
    ]
    assert conn.execute("PRAGMA foreign_key_check").fetchall() == []


def test_references_inconnues_et_couple_absent(conn):
    errors = run(conn, [
        {"quest": 9, "monster": 72, "defense": 0.7, "source": "s"},
        {"quest": 1, "monster": 9, "defense": 0.7, "source": "s"},
        {"quest": "1", "monster": 72, "defense": 0.7, "source": "s"},
        {"quest": 2, "monster": 51, "defense": 0.7, "source": "s"},
    ])
    assert any("quête 9, monstre 72 : quête inconnue « 9 »" in e for e in errors)
    assert any("quête 1, monstre 9 : monstre inconnu « 9 »" in e for e in errors)
    assert any("quête 1, monstre 72 : quête inconnue « 1 »" in e for e in errors)
    assert any("quête 2, monstre 51 : ce monstre n'est pas dans cette quête" in e for e in errors)
    assert conn.execute("SELECT COUNT(*) FROM quest_monster_mods").fetchone()[0] == 0


def test_valeurs_invalides_source_et_doublon(conn):
    errors = run(conn, [
        {"quest": 1, "monster": 72, "defense": 0.7, "source": "s"},
        {"quest": 1, "monster": 72, "defense": 0.8, "source": "s"},
        {"quest": 1, "monster": 51, "defense": 2.5, "hp": 0, "attack": -1, "estimate": "oui", "source": " ", "note": "x"},
        {"quest": 2, "monster": 72, "defense": "0,7", "source": "s"},
        "pas un dictionnaire",
    ])
    assert any("quête 1, monstre 72 : en double" in e for e in errors)
    assert any("défense invalide « 2.5 »" in e for e in errors)
    assert any("vie invalide « 0 »" in e for e in errors)
    assert any("attaque invalide « -1 »" in e for e in errors)
    assert any("estimate doit valoir true ou false" in e for e in errors)
    assert any("quête 1, monstre 51 : sans source" in e for e in errors)
    assert any("clé inconnue ['note']" in e for e in errors)
    assert any("quête 2, monstre 72 : défense invalide « 0,7 »" in e for e in errors)
    assert any("entrée n° 5 invalide" in e for e in errors)
    assert conn.execute("SELECT quest_id, monster_id, defense FROM quest_monster_mods").fetchall() == [
        ("mh4u:quest:1", "mh4u:monster:72", 0.7)]
```

`pipeline/tests/test_rules.py` : ajouter à la fin du fichier :

```python
def test_coups_valides_et_ecrits(conn):
    rules = load_rules(MINI)
    assert [m["id"] for m in rules.moves] == ["cb_sword_forward_slash", "cb_sword_double", "cb_axe_amped", "db_circle"]
    write_rules(conn, rules, "mh4u")
    rows = conn.execute(
        'SELECT id, weapon_type, attack_fr, attack_en, "values", damage_type, element_mult, is_reference, kind, mode_fr, '
        "sort_order, name_to_confirm, estimate, ref FROM motion_values WHERE kind = 'move' ORDER BY rowid").fetchall()
    assert [r[0] for r in rows] == ["mh4u:move:cb_sword_forward_slash", "mh4u:move:cb_sword_double",
                                    "mh4u:move:cb_axe_amped", "mh4u:move:db_circle"]
    assert rows[1][1:6] == ("charge_blade", "Double taille chargée", "Sword: Charged Double Slash",
                            '[{"mv": 30, "type": "cut"}, {"mv": 20, "type": "cut"}]', "cut")
    assert rows[1][6:] == (None, 0, "move", "Mode épée", 2, 0, 0, "test")
    assert rows[2][6:13] == (1.5, 0, "move", "Mode hache", 3, 1, 1)
    assert rows[3][5] == "mixed" and rows[3][10] == 1
    assert conn.execute("SELECT kind, mode_fr, sort_order FROM motion_values WHERE id = 'mh4u:combo:charge_blade_sword'"
                        ).fetchone() == ("combo", None, 0)


def test_coups_invalides(conn):
    rules = load_rules(MINI)
    rules.moves += [
        {"id": "cb_sword_double", "weapon_type": "charge_blade", "mode_fr": "M", "name_fr": "N",
         "hits": [{"mv": 1, "type": "cut"}], "ref": "x"},
        {"id": "a", "weapon_type": "bow", "mode_fr": "", "name_fr": "N", "hits": [], "ref": ""},
        {"id": "b", "weapon_type": "hammer", "mode_fr": "M", "name_fr": " ", "reference": True, "element_mult": 0,
         "name_to_confirm": "oui", "hits": [{"mv": -1, "type": "cut"}, {"mv": 5, "type": "fixed"}], "ref": "x"},
        {"id": "c", "weapon_type": "hammer", "mode_fr": "M", "name_fr": "N", "hits": [{"mv": 5}], "ref": "x"},
        "pas un dictionnaire",
    ]
    report = Report()
    validate_rules(rules, conn, report)
    errors = report.errors
    assert any("coup sans identifiant ou en double « cb_sword_double »" in e for e in errors)
    assert any("coup « a » : type d'arme inconnu « bow »" in e for e in errors)
    assert any("coup « a » : mode_fr manquant" in e for e in errors)
    assert any("coup « a » : impacts invalides" in e for e in errors)
    assert any("coup « a » sans source" in e for e in errors)
    assert any("coup « b » : clé inconnue ['reference']" in e for e in errors)
    assert any("coup « b » : name_fr manquant" in e for e in errors)
    assert any("coup « b » : impacts invalides" in e for e in errors)
    assert any("coup « b » : element_mult invalide « 0 »" in e for e in errors)
    assert any("coup « b » : name_to_confirm doit valoir true ou false" in e for e in errors)
    assert any("coup « c » : impacts invalides" in e for e in errors)
    assert any("coup n° 9 : entrée invalide" in e for e in errors)


def test_combo_de_reference_toujours_exige_avec_des_coups(conn):
    rules = load_rules(MINI)
    rules.combos = [c for c in rules.combos if c["id"] != "charge_blade_sword"]
    report = Report()
    validate_rules(rules, conn, report)
    assert "Règles : pas de combo de référence pour « charge_blade »" in report.errors
```

`pipeline/tests/test_schema.py` : dans `EXPECTED_TABLES`, remplacer la ligne `"quest_unlocks", "star_unlocks", "ranged_shots", "ranged_coatings", "weapon_shots", "weapon_coatings",` par

```python
    "quest_unlocks", "star_unlocks", "ranged_shots", "ranged_coatings", "weapon_shots", "weapon_coatings",
    "quest_monster_mods",
```

et remplacer le test `test_schema_version_is_8` par :

```python
def test_schema_version_is_9():
    assert SCHEMA_VERSION == 9


def test_motion_values_genre_controle():
    conn = sqlite3.connect(":memory:")
    create_schema(conn)
    conn.execute("INSERT INTO motion_values (id, weapon_type, attack_fr, attack_en, \"values\", damage_type) "
                 "VALUES ('c', 'hammer', 'C', 'C', '[]', 'impact')")
    assert conn.execute("SELECT kind, mode_fr, sort_order, name_to_confirm FROM motion_values").fetchone() == (
        "combo", None, 0, 0)
    with pytest.raises(sqlite3.IntegrityError):
        conn.execute("UPDATE motion_values SET kind = 'coup'")


def test_defense_de_quete_liee_a_quest_monsters():
    conn = sqlite3.connect(":memory:")
    create_schema(conn)
    conn.execute("INSERT INTO quest_monster_mods (quest_id, monster_id, defense, source) VALUES ('q', 'm', 0.7, 's')")
    assert conn.execute("PRAGMA foreign_key_check(quest_monster_mods)").fetchall() == [("quest_monster_mods", 1, "quest_monsters", 0)]
    with pytest.raises(sqlite3.IntegrityError):
        conn.execute("INSERT INTO quest_monster_mods (quest_id, monster_id, defense, source) VALUES ('q2', 'm', 0, 's')")
```

`pipeline/tests/test_fixture_db.py` : dans `test_build_fixture_db`, `fetchone()[0] == "8"` devient `fetchone()[0] == "9"` ; ajouter à la fin du fichier :

```python
def test_fixture_coups_et_defense_de_quete(tmp_path):
    out = tmp_path / "t.db"
    build_fixture_db(out)
    conn = sqlite3.connect(out)
    assert conn.execute("SELECT weapon_type, COUNT(*) FROM motion_values WHERE kind = 'move' GROUP BY weapon_type "
                        "ORDER BY weapon_type").fetchall() == [("charge_blade", 3), ("dual_blades", 1)]
    assert conn.execute("SELECT COUNT(*) FROM motion_values WHERE kind = 'combo'").fetchone()[0] == 3
    assert conn.execute("SELECT quest_id, monster_id, defense, hp, attack, estimate FROM quest_monster_mods "
                        "ORDER BY quest_id").fetchall() == [
        ("mh4u:quest:2", "mh4u:monster:72", 0.7, 5000, 1.5, 0), ("mh4u:quest:5", "mh4u:monster:900", 0.5, None, None, 1)]
    conn.close()
```

`pipeline/tests/test_real_mh4u.py` : dans `test_meta`, `meta["schema_version"] == "8"` devient `meta["schema_version"] == "9"` ; ajouter `from pipeline.rules import MELEE_TYPES` après `import yaml`, et à la fin du fichier :

```python
COMBOS = {"great_sword_basic": 1, "long_sword_basic": 1, "sword_and_shield_basic": 1, "dual_blades_basic": 1,
          "hammer_basic": 1, "hunting_horn_basic": 1, "lance_basic": 1, "gunlance_basic": 1, "gunlance_shelling": 0,
          "switch_axe_sword": 1, "switch_axe_axe": 0, "charge_blade_sword": 1, "charge_blade_axe": 0,
          "insect_glaive_basic": 1, "insect_glaive_red": 0}


def test_coups_chaque_type_de_corps_a_corps(db):
    counts = dict(db.execute("SELECT weapon_type, COUNT(*) FROM motion_values WHERE kind = 'move' GROUP BY weapon_type"))
    assert all(counts.get(t, 0) > 0 for t in MELEE_TYPES), counts
    (bad,) = one(db, "SELECT COUNT(*) FROM motion_values WHERE kind = 'move' AND (TRIM(ref) = '' "
                     "OR TRIM(COALESCE(mode_fr, '')) = '' OR is_reference = 1 OR sort_order < 1)")
    assert bad == 0


def test_coups_combinaisons_de_reference_inchangees(db):
    rows = dict(db.execute("SELECT id, is_reference FROM motion_values WHERE kind = 'combo'"))
    assert rows == {f"mh4u:combo:{cid}": ref for cid, ref in COMBOS.items()}


def test_defense_de_quete_conforme_au_yaml(db):
    entries = yaml.safe_load((ROOT / "pipeline" / "rules" / "mh4u-quest-mods.yaml").read_text(encoding="utf-8"))["quest_mods"]
    rows = {(q, m): rest for q, m, *rest in db.execute(
        "SELECT quest_id, monster_id, defense, hp, attack, estimate, source FROM quest_monster_mods")}
    assert len(entries) > 0 and len(rows) == len(entries)
    for e in entries:
        key = (f"mh4u:quest:{e['quest']}", f"mh4u:monster:{e['monster']}")
        assert rows[key] == [float(e["defense"]), e.get("hp"), None if e.get("attack") is None else float(e["attack"]),
                             1 if e.get("estimate") else 0, e["source"].strip()], key
    (orphans,) = one(db, "SELECT COUNT(*) FROM quest_monster_mods m LEFT JOIN quest_monsters qm "
                         "ON qm.quest_id = m.quest_id AND qm.monster_id = m.monster_id WHERE qm.quest_id IS NULL")
    assert orphans == 0
```

Run: `.venv/Scripts/python -m pytest pipeline/tests/test_quest_mods.py pipeline/tests/test_rules.py pipeline/tests/test_schema.py pipeline/tests/test_fixture_db.py -q`
Expected : FAIL (`ModuleNotFoundError: No module named 'pipeline.quest_mods'` à la collecte de `test_quest_mods.py` ; ailleurs version 8, table et colonnes manquantes, `Rules` sans `moves`).

- [ ] **Step 3 : schéma v9**

`pipeline/schema/__init__.py` : `SCHEMA_VERSION = 8` devient `SCHEMA_VERSION = 9`.

`pipeline/schema/game_schema.sql` : la première ligne `-- Schéma commun des bases <jeu>.game.db — version 8.` devient `-- Schéma commun des bases <jeu>.game.db — version 9.` ; ajouter juste après la table `quest_monsters` (après sa ligne `);`) :

```sql

-- Multiplicateurs d'un monstre dans une quête (contenu : pipeline/rules/<jeu>-quest-mods.yaml).
-- defense : facteur des dégâts reçus (brut, élément, fixe) ; hp, attack : facultatifs (NULL = inconnu).
CREATE TABLE quest_monster_mods (
  quest_id TEXT NOT NULL,
  monster_id TEXT NOT NULL,
  defense REAL NOT NULL CHECK (defense > 0),
  hp INTEGER,
  attack REAL,
  estimate INTEGER NOT NULL DEFAULT 0,
  source TEXT NOT NULL,
  PRIMARY KEY (quest_id, monster_id),
  FOREIGN KEY (quest_id, monster_id) REFERENCES quest_monsters(quest_id, monster_id)
);
```

remplacer le commentaire `-- Règles de calcul des dégâts (contenu : pipeline/rules/<jeu>.yaml).` par

```sql
-- Règles de calcul des dégâts (contenu : pipeline/rules/<jeu>.yaml).
-- motion_values : combos (kind 'combo', section combos) et coups (kind 'move', section moves).
```

dans `CREATE TABLE motion_values`, ajouter après `is_reference INTEGER NOT NULL DEFAULT 0,` :

```sql
  kind TEXT NOT NULL DEFAULT 'combo' CHECK (kind IN ('combo', 'move')),
  mode_fr TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  name_to_confirm INTEGER NOT NULL DEFAULT 0,
```

et à la fin du fichier :

```sql
CREATE INDEX idx_quest_monster_mods_monster ON quest_monster_mods(monster_id);
```

(Les contraintes de `kind` restent propres à la colonne : une base de test v8 se simule avec `ALTER TABLE motion_values DROP COLUMN kind`.)

- [ ] **Step 4 : `pipeline/rules.py` (section `moves`)**

Après `HIT_TYPES = ("cut", "impact")`, ajouter :

```python
MOVE_KEYS = {"id", "weapon_type", "mode_fr", "name_fr", "name_en", "name_to_confirm", "hits", "element_mult",
             "estimate", "ref"}
```

Dans `class Rules`, après `combos: list = field(default_factory=list)`, ajouter `moves: list = field(default_factory=list)`. Dans `load_rules`, la ligne `return Rules(constants=dict(raw.get("constants") or {}), combos=list(raw.get("combos") or []),` est suivie de la nouvelle ligne `moves=list(raw.get("moves") or []),` (même indentation que la ligne `modifiers=…`).

Après la fonction `_has_ref`, ajouter :

```python
def _num(value) -> bool:
    return isinstance(value, (int, float)) and not isinstance(value, bool)


def _validate_moves(moves: list, report: Report) -> None:
    """Coups exacts (section moves) : jamais de référence, type d'arme de corps à corps, impacts valides, source."""
    ids: set = set()
    for i, move in enumerate(moves, 1):
        if not isinstance(move, dict):
            report.error(f"Règles : coup n° {i} : entrée invalide")
            continue
        mid = move.get("id")
        if not isinstance(mid, str) or not mid.strip() or mid in ids:
            report.error(f"Règles : coup sans identifiant ou en double « {mid} »")
            continue
        ids.add(mid)
        where = f"coup « {mid} »"
        unknown = sorted(set(move) - MOVE_KEYS)
        if unknown:
            report.error(f"Règles : {where} : clé inconnue {unknown} (un coup n'est jamais une combinaison de référence)")
        if move.get("weapon_type") not in MELEE_TYPES:
            report.error(f"Règles : {where} : type d'arme inconnu « {move.get('weapon_type')} »")
        for key in ("mode_fr", "name_fr"):
            if not (isinstance(move.get(key), str) and move[key].strip()):
                report.error(f"Règles : {where} : {key} manquant")
        hits = move.get("hits")
        if not isinstance(hits, list) or not hits or any(
                not isinstance(h, dict) or set(h) != {"mv", "type"} or not _num(h.get("mv")) or h["mv"] < 0
                or h.get("type") not in HIT_TYPES for h in hits):
            report.error(f"Règles : {where} : impacts invalides (liste non vide de {{mv ≥ 0, type cut ou impact}})")
        if "element_mult" in move and (not _num(move["element_mult"]) or move["element_mult"] <= 0):
            report.error(f"Règles : {where} : element_mult invalide « {move['element_mult']} »")
        for key in ("name_to_confirm", "estimate"):
            if key in move and not isinstance(move[key], bool):
                report.error(f"Règles : {where} : {key} doit valoir true ou false")
        if not _has_ref(move):
            report.error(f"Règles : {where} sans source (ref)")
```

Dans `validate_rules`, juste après la boucle des combos (après la ligne `            references[wtype] = cid`), ajouter la ligne `    _validate_moves(rules.moves, report)` (les contrôles existants « pas de combo de référence pour … » restent : un coup ne remplace jamais une combinaison de référence).

Dans `write_rules`, après la boucle `for combo in rules.combos:` (après sa ligne `combo.get("element_mult"), 1 if combo.get("reference") else 0, _flag(combo), combo.get("ref", "")))`), ajouter :

```python
    order: dict[str, int] = {}
    for move in rules.moves:
        hits = move.get("hits") or []
        types = {h.get("type") for h in hits}
        wtype = move.get("weapon_type")
        order[wtype] = order.get(wtype, 0) + 1
        conn.execute(
            'INSERT INTO motion_values (id, weapon_type, attack_fr, attack_en, "values", damage_type, element_mult, '
            "is_reference, kind, mode_fr, sort_order, name_to_confirm, estimate, ref) "
            "VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, 0, 'move', ?8, ?9, ?10, ?11, ?12)",
            (f"{game}:move:{move['id']}", wtype, move.get("name_fr", ""), move.get("name_en", ""),
             json.dumps(hits, ensure_ascii=False), types.pop() if len(types) == 1 else "mixed",
             move.get("element_mult"), move.get("mode_fr", ""), order[wtype],
             1 if move.get("name_to_confirm") else 0, _flag(move), move.get("ref", "")))
```

- [ ] **Step 5 : `pipeline/quest_mods.py` et branchement**

Créer `pipeline/quest_mods.py` :

```python
"""Défense de quête : pipeline/rules/<jeu>-quest-mods.yaml → quest_monster_mods (multiplicateurs d'un monstre dans une quête)."""
import sqlite3
from dataclasses import dataclass, field
from pathlib import Path

import yaml

from pipeline.report import Report

DEFENSE_MIN = 0.1
DEFENSE_MAX = 2.0
ENTRY_KEYS = {"quest", "monster", "defense", "hp", "attack", "estimate", "source"}


@dataclass
class QuestMods:
    entries: list = field(default_factory=list)


def load_quest_mods(path: Path) -> QuestMods | None:
    path = Path(path)
    if not path.exists():
        return None
    raw = yaml.safe_load(path.read_text(encoding="utf-8")) or {}
    return QuestMods(entries=list(raw.get("quest_mods") or []))


def _is_int(value) -> bool:
    return isinstance(value, int) and not isinstance(value, bool)


def _num(value) -> bool:
    return isinstance(value, (int, float)) and not isinstance(value, bool)


def _entry_errors(entry: dict, game: str, quests: set, monsters: set, pairs: set) -> list[str]:
    qid, mid = f"{game}:quest:{entry.get('quest')}", f"{game}:monster:{entry.get('monster')}"
    errors: list[str] = []
    unknown = sorted(set(entry) - ENTRY_KEYS)
    if unknown:
        errors.append(f"clé inconnue {unknown}")
    if not _is_int(entry.get("quest")) or qid not in quests:
        errors.append(f"quête inconnue « {entry.get('quest')} »")
    if not _is_int(entry.get("monster")) or mid not in monsters:
        errors.append(f"monstre inconnu « {entry.get('monster')} »")
    if not errors and (qid, mid) not in pairs:
        errors.append("ce monstre n'est pas dans cette quête (couple absent de quest_monsters)")
    defense = entry.get("defense")
    if not _num(defense) or not DEFENSE_MIN <= defense <= DEFENSE_MAX:
        errors.append(f"défense invalide « {defense} » (nombre de {DEFENSE_MIN} à {DEFENSE_MAX})")
    hp = entry.get("hp")
    if hp is not None and (not _is_int(hp) or hp < 1):
        errors.append(f"vie invalide « {hp} » (entier ≥ 1)")
    attack = entry.get("attack")
    if attack is not None and (not _num(attack) or attack <= 0):
        errors.append(f"attaque invalide « {attack} » (nombre > 0)")
    if "estimate" in entry and not isinstance(entry["estimate"], bool):
        errors.append("estimate doit valoir true ou false")
    if not (isinstance(entry.get("source"), str) and entry["source"].strip()):
        errors.append("sans source")
    return errors


def import_quest_mods(conn: sqlite3.Connection, mods: QuestMods | None, game: str, report: Report) -> None:
    """Contrôle chaque entrée (erreur bloquante) et écrit les entrées valides dans quest_monster_mods."""
    if mods is None:
        return
    quests = {r[0] for r in conn.execute("SELECT id FROM quests")}
    monsters = {r[0] for r in conn.execute("SELECT id FROM monsters")}
    pairs = set(conn.execute("SELECT quest_id, monster_id FROM quest_monsters").fetchall())
    seen: set = set()
    for i, entry in enumerate(mods.entries, 1):
        if not isinstance(entry, dict):
            report.error(f"Défense de quête : entrée n° {i} invalide")
            continue
        key = (f"{game}:quest:{entry.get('quest')}", f"{game}:monster:{entry.get('monster')}")
        where = f"quête {entry.get('quest')}, monstre {entry.get('monster')}"
        errors = _entry_errors(entry, game, quests, monsters, pairs)
        if key in seen:
            errors.append("en double")
        seen.add(key)
        if errors:
            for message in errors:
                report.error(f"Défense de quête : {where} : {message}")
            continue
        conn.execute(
            "INSERT INTO quest_monster_mods (quest_id, monster_id, defense, hp, attack, estimate, source) "
            "VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
            (key[0], key[1], float(entry["defense"]), entry.get("hp"),
             None if entry.get("attack") is None else float(entry["attack"]),
             1 if entry.get("estimate") else 0, entry["source"].strip()))
    conn.commit()
```

`pipeline/build.py` : après `from pipeline.corrections import apply_corrections, load_corrections`, ajouter `from pipeline.quest_mods import import_quest_mods, load_quest_mods` ; après la ligne `            import_canteen(conn, canteen, importer.game, report)`, ajouter :

```python
            quest_mods = load_quest_mods(Path(pipeline_dir) / "rules" / f"{importer.game}-quest-mods.yaml")
            import_quest_mods(conn, quest_mods, importer.game, report)
```

`pipeline/fixture_db.py` : après `from pipeline.importers.mh4u.rewards import load_quest_rewards`, ajouter `from pipeline.quest_mods import import_quest_mods, load_quest_mods` ; après la ligne `    import_canteen(conn, load_canteen(PIPELINE_DIR / "tests" / "fixtures" / "canteen_mini.yaml"), "mh4u", report)`, ajouter :

```python
    import_quest_mods(conn, load_quest_mods(PIPELINE_DIR / "tests" / "fixtures" / "quest_mods_mini.yaml"), "mh4u", report)
```

- [ ] **Step 6 : tests du pipeline (verts)**

Run: `.venv/Scripts/python -m pytest pipeline/tests/test_quest_mods.py pipeline/tests/test_rules.py pipeline/tests/test_schema.py pipeline/tests/test_fixture_db.py pipeline/tests/test_build.py -q`
Expected : PASS (50 tests).

- [ ] **Step 7 : l'appli accepte les schémas 5 à 9**

`app/src/data/gameDb.ts` : remplacer le commentaire et les deux constantes de version par :

```ts
/** Versions lisibles : la 5 n'a pas les tables de déblocage, la 6 pas celles de la cantine, la 7 pas celles des tirs
 * (écrans ou armes concernés : « base à mettre à jour »), la 8 ni les coups exacts ni la défense de quête
 * (comparateur : combinaison de référence seulement, défense saisie à la main). */
export const SUPPORTED_SCHEMA_VERSIONS: readonly string[] = ["5", "6", "7", "8", "9"];
/** Version attendue, affichée quand la base est incompatible. */
export const SUPPORTED_SCHEMA_VERSION = "9";
```

`app/scripts/prepare-game-db.mjs` : `const SUPPORTED = "8";` devient `const SUPPORTED = "9";`.

`app/tests/unit/gameDb.test.ts` : `expect(error.expected).toBe("8");` devient `toBe("9")`, et ajouter avant le test « ferme la base quand le schéma est incompatible » :

```ts
  it("accepte encore une base de schéma 8 (sans coups exacts ni défense de quête)", async () => {
    const path = join(mkdtempSync(join(tmpdir(), "mh-")), "v8.game.db");
    copyFileSync(FIXTURE, path);
    const raw = new DatabaseSync(path);
    raw.exec("DELETE FROM motion_values WHERE kind = 'move'; ALTER TABLE motion_values DROP COLUMN kind; "
      + "ALTER TABLE motion_values DROP COLUMN mode_fr; ALTER TABLE motion_values DROP COLUMN sort_order; "
      + "ALTER TABLE motion_values DROP COLUMN name_to_confirm; DROP TABLE quest_monster_mods; "
      + "UPDATE meta SET value = '8' WHERE key = 'schema_version'");
    raw.close();
    const db = await openGameDb(path, nodeFileOps, async (p) => openNodeDb(p, { readOnly: true }));
    expect(db.game).toBe("mh4u");
    await db.close();
  });

```

`app/tests/e2e/errors.spec.ts` : `toContainText("attendu 8")` devient `toContainText("attendu 9")`.

- [ ] **Step 8 : reconstruire la vraie base et la base de test**

Run :

```bash
.venv/Scripts/python -m pipeline build mh4u --offline
.venv/Scripts/python -m pipeline build-fixture app/tests/fixtures/test.game.db
.venv/Scripts/python -m pytest -q
```

Expected : build terminé, `data/mh4u.report.md` sans erreur (section « Erreurs (0) ») ; `pytest` tout vert, tests `real` compris (dont `test_coups_chaque_type_de_corps_a_corps`, `test_coups_combinaisons_de_reference_inchangees`, `test_defense_de_quete_conforme_au_yaml`). Si le build échoue sur le contenu de `mh4u.yaml` (section `moves`) ou de `mh4u-quest-mods.yaml` (couple absent, source manquante, valeur hors bornes), corriger la donnée et non le code, et le signaler au contrôleur.

Puis, dans `app/` : `npm test` et `npm run typecheck` → PASS (jusqu'à la Task 3, `rules.combos` contient aussi les coups ; le calcul ne retient que `isReference`, aucun test ne change).

- [ ] **Step 9 : documentation des données**

`pipeline/schema/LIRE_LES_DONNEES.md` :
- première phrase : `version 8` devient `version 9` ;
- section « 7. Identifiants », deuxième puce : dans la liste des identifiants de règles référencés par les configurations du comparateur, ajouter `mh4u:move:…` après `mh4u:coating:…` ;
- section « 8. Règles de dégâts » : remplacer la puce `motion_values` par :

```markdown
- `motion_values` : combinaisons (`kind = 'combo'`, id `<jeu>:combo:<id>`, section `combos`) et coups exacts (`kind = 'move'`, id `<jeu>:move:<id>`, section `moves`) ; `"values"` = liste JSON des impacts `{mv, type}` (`type` = `cut` ou `impact`), `damage_type` = type commun des impacts ou `mixed`, `element_mult` (`NULL` = 1), `is_reference` (combinaisons seulement : une de référence par type d'arme présent ; toujours 0 pour un coup), `mode_fr` (coups : mode ou groupe affiché, ex. « Mode épée » ; `NULL` pour une combinaison), `sort_order` (coups : ordre d'affichage dans le type d'arme, 1, 2…), `name_to_confirm` (coups : 1 = nom français traduit, non trouvé dans le jeu), `estimate`, `ref`. Une combinaison se calcule « par coup moyen » (moyenne de ses impacts) ; un coup se calcule en entier (somme de ses impacts, élément et dégâts fixes à chaque impact).
```

- section « 11. Tirs », puce « Calcul (appli) » : `Pas de multiplicateur de défense de quête.` devient `La défense de quête (section 12) multiplie ensuite le résultat.` ;
- ajouter à la fin du fichier :

```markdown
## 12. Défense de quête

- `quest_monster_mods(quest_id, monster_id, defense, hp, attack, estimate, source)` : multiplicateurs d'un monstre dans une quête, clé `(quest_id, monster_id)` liée à `quest_monsters`. `defense` = facteur appliqué en dernier aux dégâts reçus (brut, élément, fixe ; ex. 0,7) ; `hp` (points de vie) et `attack` (multiplicateur d'attaque) facultatifs, `NULL` = inconnu ; `estimate = 1` = valeur non confirmée ; `source` obligatoire.
- Un couple quête × monstre absent de la table = défense **inconnue** (l'appli demande une saisie), jamais 1 implicitement affiché comme donnée.
- Contenu : `pipeline/rules/<jeu>-quest-mods.yaml`, section `quest_mods` : `{quest, monster, defense, hp?, attack?, estimate?, source}` (numéros GHS). Le build échoue sur une quête ou un monstre inconnu, un couple absent de `quest_monsters`, un couple en double, une défense hors de 0,1–2, une vie (entier ≥ 1) ou une attaque (> 0) invalide, une clé inconnue ou une entrée sans source.
- Une base de schéma 5 à 8 (sans cette table ni les colonnes `kind`, `mode_fr`, `sort_order`, `name_to_confirm` de `motion_values`) reste lisible : le comparateur ne propose que la combinaison de référence et la défense de quête se saisit à la main.
```

- [ ] **Step 10 : commit**

```bash
git add pipeline/schema pipeline/rules.py pipeline/quest_mods.py pipeline/build.py pipeline/fixture_db.py pipeline/tests \
  app/src/data/gameDb.ts app/scripts/prepare-game-db.mjs app/tests/unit/gameDb.test.ts app/tests/e2e/errors.spec.ts \
  app/tests/fixtures/test.game.db
git commit -m "feat(pipeline): coups exacts et défense de quête — schéma v9, section moves, quest_monster_mods, contrôles

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3 : Données appli — coups d'une arme, défense des quêtes d'un monstre

**Files:**
- Modify: `app/src/domain/damageTypes.ts`, `app/src/data/queries/damageRules.ts`
- Create: `app/src/data/queries/moves.ts`, `app/src/data/queries/questDefense.ts`, `app/tests/unit/movesQueries.test.ts`

**Interfaces:**
- Consumes: schéma v9 et base de test (Task 2).
- Produces:

```ts
// app/src/domain/damageTypes.ts (ajouts)
export interface Move extends Combo { modeFr: string; sortOrder: number; nameToConfirm: boolean }
export interface QuestDefense { questId: string; nameFr: string; hub: string; stars: number; rank: string; unstable: boolean;
  defense: number | null; hp: number | null; attack: number | null; estimate: boolean; source: string | null }
// DamageInput.moveId?: string | null
// app/src/data/queries/moves.ts
export async function hasMoveColumns(db): Promise<boolean>
export async function loadMoves(db, weaponType: string): Promise<Move[]>          // [] sur une base < 9
// app/src/data/queries/questDefense.ts
export async function hasQuestMods(db): Promise<boolean>
export async function loadQuestDefenses(db, monsterId: string, showHidden: boolean): Promise<QuestDefense[]> // défense null sur une base < 9
// app/src/data/queries/damageRules.ts : rules.combos = lignes kind 'combo' seulement (toutes sur une base < 9)
```

- [ ] **Step 1 : tests (rouges)**

Créer `app/tests/unit/movesQueries.test.ts` :

```ts
// app/tests/unit/movesQueries.test.ts — coups exacts et défense de quête lus dans la base de test.
import { copyFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { openGameDb, type GameDb } from "../../src/data/gameDb";
import { loadDamageRules } from "../../src/data/queries/damageRules";
import { hasMoveColumns, loadMoves } from "../../src/data/queries/moves";
import { hasQuestMods, loadQuestDefenses } from "../../src/data/queries/questDefense";
import { openNodeDb } from "../support/nodeExecutor";
import { nodeFileOps } from "../support/nodeFileOps";

const FIXTURE = join(import.meta.dirname, "..", "fixtures", "test.game.db");
const open = (path: string) => openGameDb(path, nodeFileOps, async (p) => openNodeDb(p, { readOnly: true }));

describe("coups exacts et défense de quête", () => {
  let db: GameDb;
  beforeAll(async () => {
    db = await open(FIXTURE);
  });
  afterAll(async () => {
    await db.close();
  });

  it("coups d'un type d'arme, dans l'ordre d'affichage ; type sans coup → liste vide", async () => {
    expect(await hasMoveColumns(db)).toBe(true);
    const cb = await loadMoves(db, "charge_blade");
    expect(cb.map((m) => m.id)).toEqual(["mh4u:move:cb_sword_forward_slash", "mh4u:move:cb_sword_double", "mh4u:move:cb_axe_amped"]);
    expect(cb[0]).toEqual({
      id: "mh4u:move:cb_sword_forward_slash", weaponType: "charge_blade", nameFr: "Coup avant", hits: [{ mv: 22, type: "cut" }],
      elementMult: 1, isReference: false, estimate: false, modeFr: "Mode épée", sortOrder: 1, nameToConfirm: false,
    });
    expect(cb[2]).toMatchObject({ modeFr: "Mode hache", sortOrder: 3, nameToConfirm: true, estimate: true, elementMult: 1.5 });
    expect((await loadMoves(db, "dual_blades")).map((m) => m.hits.length)).toEqual([3]);
    expect(await loadMoves(db, "hammer")).toEqual([]);
  });

  it("règles du comparateur : les coups ne sont pas des combos", async () => {
    const r = (await loadDamageRules(db))!;
    expect(r.combos.map((c) => c.id)).toEqual(["mh4u:combo:charge_blade_sword", "mh4u:combo:charge_blade_axe", "mh4u:combo:dual_blades_combo"]);
  });

  it("quêtes d'un monstre avec leur défense ; quête masquée ; monstre sans quête", async () => {
    expect(await hasQuestMods(db)).toBe(true);
    expect(await loadQuestDefenses(db, "mh4u:monster:72", false)).toEqual([
      { questId: "mh4u:quest:2", nameFr: "Seigneur du ciel", hub: "guild", stars: 8, rank: "G", unstable: false,
        defense: 0.7, hp: 5000, attack: 1.5, estimate: false, source: "test" },
      { questId: "mh4u:quest:5", nameFr: "Le dragon noir", hub: "caravan", stars: 10, rank: "HR", unstable: true,
        defense: null, hp: null, attack: null, estimate: false, source: null },
    ]);
    expect((await loadQuestDefenses(db, "mh4u:monster:72", true)).map((q) => q.questId)).toEqual(["mh4u:quest:2", "mh4u:quest:5", "mh4u:quest:3"]);
    expect(await loadQuestDefenses(db, "mh4u:monster:900", false)).toMatchObject([{ questId: "mh4u:quest:5", defense: 0.5, estimate: true }]);
    expect(await loadQuestDefenses(db, "mh4u:monster:999", true)).toEqual([]);
  });

  it("base de schéma 8 : aucun coup, combos lus, quêtes listées sans défense", async () => {
    const path = join(mkdtempSync(join(tmpdir(), "mh-")), "v8.game.db");
    copyFileSync(FIXTURE, path);
    const raw = new DatabaseSync(path);
    raw.exec("DELETE FROM motion_values WHERE kind = 'move'; ALTER TABLE motion_values DROP COLUMN kind; "
      + "ALTER TABLE motion_values DROP COLUMN mode_fr; ALTER TABLE motion_values DROP COLUMN sort_order; "
      + "ALTER TABLE motion_values DROP COLUMN name_to_confirm; DROP TABLE quest_monster_mods; "
      + "UPDATE meta SET value = '8' WHERE key = 'schema_version'");
    raw.close();
    const old = await open(path);
    try {
      expect(await hasMoveColumns(old)).toBe(false);
      expect(await hasQuestMods(old)).toBe(false);
      expect(await loadMoves(old, "charge_blade")).toEqual([]);
      expect((await loadDamageRules(old))!.combos).toHaveLength(3);
      const quests = await loadQuestDefenses(old, "mh4u:monster:72", false);
      expect(quests.map((q) => [q.questId, q.defense])).toEqual([["mh4u:quest:2", null], ["mh4u:quest:5", null]]);
    } finally {
      await old.close();
    }
  });
});
```

Run (dans `app/`) : `npx vitest run tests/unit/movesQueries.test.ts`
Expected : FAIL (`Failed to resolve import "../../src/data/queries/moves"`).

- [ ] **Step 2 : types**

`app/src/domain/damageTypes.ts` : après la ligne `export interface Combo { … }`, ajouter :

```ts
/** Coup exact d'une arme de corps à corps (motion_values, kind « move ») : ses impacts s'additionnent. */
export interface Move extends Combo { modeFr: string; sortOrder: number; nameToConfirm: boolean }
/** Une quête où apparaît le monstre, avec ses multiplicateurs (null = inconnu). */
export interface QuestDefense { questId: string; nameFr: string; hub: string; stars: number; rank: string; unstable: boolean; defense: number | null; hp: number | null; attack: number | null; estimate: boolean; source: string | null }
```

et remplacer la ligne `export interface DamageInput { sharpness: number | null; optionId: string | null; modifierIds: string[] }` par :

```ts
/** moveId : coup choisi (absent ou null = combinaison de référence). */
export interface DamageInput { sharpness: number | null; optionId: string | null; modifierIds: string[]; moveId?: string | null }
```

- [ ] **Step 3 : requêtes**

Créer `app/src/data/queries/moves.ts` :

```ts
// app/src/data/queries/moves.ts — coups exacts des armes de corps à corps (schéma 9).
import type { ComboHit, Move } from "../../domain/damageTypes";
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

/** Vrai si motion_values a les colonnes des coups exacts (schéma 9). */
export async function hasMoveColumns(db: Db): Promise<boolean> {
  const rows = await db.select<{ n: number }>("SELECT COUNT(*) AS n FROM pragma_table_info('motion_values') WHERE name = ?1", ["kind"]);
  return Number(rows[0]?.n ?? 0) === 1;
}

/** Coups d'un type d'arme, dans l'ordre d'affichage ; [] sur une base de schéma 8 ou plus ancienne. */
export async function loadMoves(db: Db, weaponType: string): Promise<Move[]> {
  if (!(await hasMoveColumns(db))) return [];
  const rows = await db.select<Raw>(
    'SELECT id, weapon_type, attack_fr, "values" AS hits, element_mult, estimate, mode_fr, sort_order, name_to_confirm '
    + "FROM motion_values WHERE kind = ?1 AND weapon_type = ?2 ORDER BY sort_order, rowid", ["move", weaponType]);
  return rows.map((r) => ({
    id: String(r.id), weaponType: String(r.weapon_type), nameFr: String(r.attack_fr), hits: json<ComboHit[]>(r.hits, []),
    elementMult: r.element_mult === null || r.element_mult === undefined ? 1 : Number(r.element_mult),
    isReference: false, estimate: Number(r.estimate) === 1, modeFr: String(r.mode_fr ?? ""), sortOrder: Number(r.sort_order),
    nameToConfirm: Number(r.name_to_confirm) === 1,
  }));
}
```

Créer `app/src/data/queries/questDefense.ts` :

```ts
// app/src/data/queries/questDefense.ts — quêtes d'un monstre et leur défense (schéma 9 : quest_monster_mods).
import type { QuestDefense } from "../../domain/damageTypes";
import type { GameDb } from "../gameDb";

type Db = Pick<GameDb, "select">;
type Raw = Record<string, unknown>;

/** Vrai si la base a la table de défense de quête (schéma 9). */
export async function hasQuestMods(db: Db): Promise<boolean> {
  const rows = await db.select<{ n: number }>("SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'table' AND name = ?1", ["quest_monster_mods"]);
  return Number(rows[0]?.n ?? 0) === 1;
}

const nullableNumber = (v: unknown): number | null => (v === null || v === undefined ? null : Number(v));

/**
 * Quêtes où apparaît le monstre (Guilde, Caravane, Événement ; puis étoiles), avec leurs multiplicateurs ;
 * quêtes absentes de la version française masquées sauf `showHidden`. Base de schéma 8 ou plus ancienne : défense inconnue partout.
 */
export async function loadQuestDefenses(db: Db, monsterId: string, showHidden: boolean): Promise<QuestDefense[]> {
  const mods = await hasQuestMods(db);
  const columns = mods ? "m.defense, m.hp, m.attack, m.estimate, m.source" : "NULL AS defense, NULL AS hp, NULL AS attack, 0 AS estimate, NULL AS source";
  const join = mods ? "LEFT JOIN quest_monster_mods m ON m.quest_id = qm.quest_id AND m.monster_id = qm.monster_id " : "";
  const rows = await db.select<Raw>(
    `SELECT q.id, q.name_fr, q.hub, q.stars, q.rank, qm.unstable, ${columns} `
    + `FROM quest_monsters qm JOIN quests q ON q.id = qm.quest_id ${join}`
    + "WHERE qm.monster_id = ?1 AND (?2 = 1 OR q.not_in_fr = 0) "
    + "ORDER BY CASE q.hub WHEN 'guild' THEN 0 WHEN 'caravan' THEN 1 ELSE 2 END, q.stars, q.rowid",
    [monsterId, showHidden ? 1 : 0]);
  return rows.map((r) => ({
    questId: String(r.id), nameFr: String(r.name_fr), hub: String(r.hub), stars: Number(r.stars), rank: String(r.rank),
    unstable: Number(r.unstable) === 1, defense: nullableNumber(r.defense), hp: nullableNumber(r.hp), attack: nullableNumber(r.attack),
    estimate: Number(r.estimate) === 1, source: r.source === null || r.source === undefined ? null : String(r.source),
  }));
}
```

`app/src/data/queries/damageRules.ts` : après `import { hasModifierScope, loadRangedRules, RANGED_CONSTANT_KEYS } from "./rangedRules";`, ajouter `import { hasMoveColumns } from "./moves";` ; remplacer

```ts
  const combos: Combo[] = (await db.select<Raw>(
    'SELECT id, weapon_type, attack_fr, "values" AS hits, element_mult, is_reference, estimate FROM motion_values ORDER BY rowid',
  )).map((r) => ({
```

par

```ts
  // Schéma 9 : motion_values contient aussi les coups exacts (kind « move »), lus à part (loadMoves).
  const onlyCombos = (await hasMoveColumns(db)) ? "WHERE kind = 'combo' " : "";
  const combos: Combo[] = (await db.select<Raw>(
    `SELECT id, weapon_type, attack_fr, "values" AS hits, element_mult, is_reference, estimate FROM motion_values ${onlyCombos}ORDER BY rowid`,
  )).map((r) => ({
```

- [ ] **Step 4 : vérifier et commiter**

Run (dans `app/`) : `npx vitest run tests/unit/movesQueries.test.ts tests/unit/damageQueries.test.ts tests/unit/rangedQueries.test.ts` → PASS ; `npm test` et `npm run typecheck` → PASS.

```bash
git add app/src/domain/damageTypes.ts app/src/data/queries/moves.ts app/src/data/queries/questDefense.ts \
  app/src/data/queries/damageRules.ts app/tests/unit/movesQueries.test.ts
git commit -m "feat(app): lecture des coups exacts d'une arme et de la défense des quêtes d'un monstre

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4 : Calcul — coup choisi et défense de quête (domaine pur)

**Files:**
- Modify: `app/src/domain/damageTypes.ts`, `app/src/domain/damageCommon.ts`, `app/src/domain/damage.ts`, `app/src/domain/rangedDamage.ts`
- Create: `app/src/domain/moves.ts`, `app/tests/unit/moveDefense.test.ts`

**Interfaces:**
- Consumes: `Move`, `DamageInput.moveId` (Task 3) ; `app/tests/fixtures/melee-community.json` (Task 1).
- Produces:

```ts
// app/src/domain/moves.ts
export const MISSING_MOVE_WARNING = "Coup enregistré introuvable pour cette arme : combinaison de référence utilisée.";
export function pickMove(moveId: string | null, moves: readonly Move[], weaponType: string): { move: Move | null; warning: string | null }
export function groupMoves(moves: readonly Move[]): { modeFr: string; moves: Move[] }[]
export function moveLabel(m: Move): string   // « Double taille chargée (2 impacts) », « … — nom à confirmer »
// app/src/domain/damageCommon.ts
export function applyDefense(parts: readonly PartDamage[], defense: number): PartDamage[]
export function averageParts(parts: readonly PartDamage[]): DamageTotals
// app/src/domain/damage.ts
export function computeDamage(weapon, input: DamageInput, parts, rules, moves: readonly Move[] = [], defense = 1): DamageResult
// app/src/domain/rangedDamage.ts
export function computeRangedDamage(weapon, loadout, input, parts, rules, ranged, defense = 1): RangedResult
// DamageResult (ok, melee) : + move: Move | null ; + defense: number — RangedResult (ok) : + defense: number
```

- [ ] **Step 1 : tests (cas calculés à la main + exemples communautaires) — rouges**

Créer `app/tests/unit/moveDefense.test.ts` :

```ts
// app/tests/unit/moveDefense.test.ts — coup exact et défense de quête (cas calculés à la main).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { computeDamage } from "../../src/domain/damage";
import type {
  ComboHit, DamageInput, DamageRules, Effects, Move, PartHitzones, RangedLoadout, RangedRules, WeaponElement, WeaponOption, WeaponStats,
} from "../../src/domain/damageTypes";
import { groupMoves, MISSING_MOVE_WARNING, moveLabel, pickMove } from "../../src/domain/moves";
import { computeRangedDamage } from "../../src/domain/rangedDamage";

// Volto-hache de test : attaque réelle 200 (720 ÷ 3,6), bleu (brut 1,2, élément 1,0625), glace 300 → 30 réel.
const phialOpt: WeaponOption = { id: "phial", nameFr: "Hache, fiole Élément", weaponTypes: ["charge_blade"], condition: { phial: "Element" }, effects: { combo: "cb_axe", element_mult: 1.3 }, estimate: false };
const shellOpt: WeaponOption = { id: "shell", nameFr: "Obus", weaponTypes: ["charge_blade"], condition: {}, effects: { fixed_damage_table: { "Normal 4": 30 }, fixed_share: 0.5 }, estimate: false };
const RULES: DamageRules = {
  constants: {
    displayMultiplier: { charge_blade: 3.6, light_bowgun: 1.3 },
    sharpnessRaw: [0.5, 0.75, 1.0, 1.05, 1.2, 1.32, 1.45],
    sharpnessElement: [0.25, 0.5, 0.75, 1.0, 1.0625, 1.125, 1.2],
    critMultiplier: 1.25, negativeCritMultiplier: 0.75, elementDivisor: 10, weaknessExploit: { threshold: 45, affinity: 50 },
  },
  constantsEstimate: false,
  combos: [
    { id: "cb_sword", weaponType: "charge_blade", nameFr: "Épée", hits: [{ mv: 20, type: "cut" }, { mv: 30, type: "cut" }], elementMult: 1, isReference: true, estimate: false },
    { id: "cb_axe", weaponType: "charge_blade", nameFr: "Hache", hits: [{ mv: 40, type: "cut" }], elementMult: 1, isReference: false, estimate: false },
  ],
  modifiers: [],
  options: [phialOpt, shellOpt],
};
const move = (id: string, hits: ComboHit[], over: Partial<Move> = {}): Move => ({
  id, weaponType: "charge_blade", nameFr: id, hits, elementMult: 1, isReference: false, estimate: false, modeFr: "Mode épée",
  sortOrder: 1, nameToConfirm: false, ...over,
});
const ONE = move("one", [{ mv: 40, type: "cut" }]);
const TWO = move("two", [{ mv: 40, type: "cut" }, { mv: 20, type: "cut" }], { sortOrder: 2 });
const EST = move("est", [{ mv: 40, type: "cut" }], { estimate: true, sortOrder: 3, modeFr: "Mode hache", nameToConfirm: true });
const OTHER = move("db", [{ mv: 10, type: "cut" }], { weaponType: "dual_blades" });
const MOVES = [ONE, TWO, EST];
const cb: WeaponStats = {
  id: "w", nameFr: "Volto", type: "charge_blade", displayAttack: 720, affinity: 0, elements: [{ type: "ice", value: 300, awaken: false }],
  sharpness: { base: [5, 5, 5, 5, 5, 0, 0], plus1: [5, 5, 5, 5, 5, 5, 0] }, phial: "Element", shellingType: "Normal 4",
};
const HEAD: PartHitzones = { part: "Tête", values: { cut: 65, impact: 65, shot: 50, fire: 10, water: 0, thunder: 0, ice: 10, dragon: 0 } };
const TAIL: PartHitzones = { part: "Queue", values: { cut: 40, impact: 40, shot: 30, fire: 20, water: 0, thunder: 0, ice: 20, dragon: 0 } };
const input = (over: Partial<DamageInput> = {}): DamageInput => ({ sharpness: null, optionId: null, modifierIds: [], ...over });
const melee = (over: Partial<DamageInput>, defense?: number, parts: PartHitzones[] = [HEAD], moves: Move[] = MOVES) => {
  const r = computeDamage(cb, input(over), parts, RULES, moves, defense);
  if (!r.ok) throw new Error(r.error);
  return r;
};

describe("coup exact", () => {
  it("coup choisi à la place de la combinaison de référence : un impact", () => {
    const ref = melee({});
    expect(ref.move).toBeNull();
    expect(ref.parts[0].raw).toBeCloseTo(39); // (200 × 0,2 + 200 × 0,3) ÷ 2 × 1,2 × 0,65
    const r = melee({ moveId: "one" });
    expect(r.move!.id).toBe("one");
    expect(r.combo.id).toBe("cb_sword");
    expect(r.parts[0].raw).toBeCloseTo(62.4); // 200 × 0,4 × 1,2 × 0,65
    expect(r.parts[0].element).toBeCloseTo(3.1875); // 30 × 1,0625 × 0,1
    expect(r.parts[0].total).toBeCloseTo(65.5875);
    expect(r.warnings).toEqual([]);
  });
  it("coup à plusieurs impacts : brut, élément et dégâts fixes de chaque impact additionnés", () => {
    const r = melee({ moveId: "two" });
    expect(r.parts[0].raw).toBeCloseTo(93.6); // 62,4 + 31,2
    expect(r.parts[0].element).toBeCloseTo(6.375); // 2 × 3,1875
    expect(r.parts[0].total).toBeCloseTo(99.975);
    const shell = melee({ moveId: "two", optionId: "shell" });
    expect(shell.parts[0].fixed).toBeCloseTo(30); // 2 × 30 × 0,5
    expect(shell.parts[0].total).toBeCloseTo(129.975);
  });
  it("le coup choisi remplace la combinaison de l'option ; les autres effets de l'option restent", () => {
    const r = melee({ moveId: "two", optionId: "phial" });
    expect(r.option!.id).toBe("phial");
    expect(r.parts[0].raw).toBeCloseTo(93.6);
    expect(r.parts[0].element).toBeCloseTo(8.2875); // 2 × 30 × 1,3 × 1,0625 × 0,1
  });
  it("élément du coup (element_mult) et estimation propagée", () => {
    const r = melee({ moveId: "est" }, 1, [HEAD], [move("est", [{ mv: 40, type: "cut" }], { elementMult: 1.5, estimate: true })]);
    expect(r.parts[0].element).toBeCloseTo(4.78125); // 3,1875 × 1,5
    expect(r.estimate).toBe(true);
  });
  it("coup introuvable ou d'un autre type d'arme : combinaison de référence, avec un message", () => {
    for (const r of [melee({ moveId: "absent" }), melee({ moveId: "db" }, 1, [HEAD], [...MOVES, OTHER]), melee({ moveId: "one" }, 1, [HEAD], [])]) {
      expect(r.move).toBeNull();
      expect(r.parts[0].raw).toBeCloseTo(39);
      expect(r.warnings).toContain(MISSING_MOVE_WARNING);
    }
  });
  it("choix, regroupement par mode et libellés", () => {
    expect(pickMove(null, MOVES, "charge_blade")).toEqual({ move: null, warning: null });
    expect(pickMove("two", MOVES, "charge_blade")).toEqual({ move: TWO, warning: null });
    expect(groupMoves([EST, TWO, ONE]).map((g) => [g.modeFr, g.moves.map((m) => m.id)])).toEqual([
      ["Mode épée", ["one", "two"]], ["Mode hache", ["est"]],
    ]);
    expect(moveLabel(ONE)).toBe("one");
    expect(moveLabel(TWO)).toBe("two (2 impacts)");
    expect(moveLabel(EST)).toBe("est — nom à confirmer");
  });
});

describe("défense de quête", () => {
  it("corps à corps : facteur final sur le brut, l'élément et les dégâts fixes ; moyenne des parties", () => {
    const r = melee({ optionId: "shell" }, 0.7, [HEAD, TAIL]);
    expect(r.defense).toBe(0.7);
    expect(r.parts[0].raw).toBeCloseTo(27.3); // 39 × 0,7
    expect(r.parts[0].element).toBeCloseTo(2.23125); // 3,1875 × 0,7
    expect(r.parts[0].fixed).toBeCloseTo(10.5); // 15 × 0,7
    expect(r.parts[0].total).toBeCloseTo(40.03125); // 57,1875 × 0,7
    const plain = melee({ optionId: "shell" }, 1, [HEAD, TAIL]);
    expect(r.average.total).toBeCloseTo(plain.average.total * 0.7);
  });
  it("corps à corps : coup choisi et défense", () => {
    expect(melee({ moveId: "two" }, 0.5).parts[0].total).toBeCloseTo(49.9875); // 99,975 × 0,5
  });
  it("facteur 1 : résultat identique au calcul sans quête", () => {
    expect(computeDamage(cb, input({ optionId: "shell" }), [HEAD, TAIL], RULES, MOVES, 1)).toEqual(computeDamage(cb, input({ optionId: "shell" }), [HEAD, TAIL], RULES));
    const plain = melee({});
    expect(plain.defense).toBe(1);
  });

  // Fusarbalète légère de test : attaque réelle 200 ; correction du brut 1,3 ; Antiblindage : brut 10, fixe 30, feu 5.
  const LBG: WeaponStats = { id: "lbg", nameFr: "lbg", type: "light_bowgun", displayAttack: 260, affinity: 0, elements: [] as WeaponElement[], sharpness: null, phial: null, shellingType: null };
  const RANGED: RangedRules = {
    constants: { criticalDistance: { inside: 1, outside: 0.8 }, bowCharge: { raw: [0.4, 1, 1.5, 1.85], element: [0.7, 0.85, 1, 1.125] }, rawCorrection: { light_bowgun: 1.3 }, starNote: { bow: "", bowgun: "" } },
    constantsEstimate: false, rawCorrectionEstimate: false,
    shots: [{ id: "crag", weaponClass: "bowgun", ghs: "Crag1", nameFr: "Antiblindage NV1", group: "crag", criticalDistance: true, estimate: false,
      hits: [{ count: 1, mv: 10, fixed: 30, element: { type: "fire", mode: "fixed", value: 5 } }] }],
    coatings: [],
  };
  const LOAD: RangedLoadout = { shots: [{ position: 1, shotId: "crag", capacity: 2, starred: false }], coatingIds: [] };
  const HZ: PartHitzones = { part: "Tête", values: { cut: 65, impact: 65, shot: 50, fire: 20, water: 0, thunder: 0, ice: 0, dragon: 0 } };
  const shoot = (defense?: number) => {
    const r = computeRangedDamage(LBG, LOAD, { shotId: "crag", charge: null, coatingId: null, hits: null, outOfRange: false, modifierIds: [] }, [HZ], RULES, RANGED, defense);
    if (!r.ok) throw new Error(r.error);
    return r;
  };
  it("tir : facteur final sur le brut, l'élément et les dégâts fixes", () => {
    const r = shoot(0.5);
    expect(r.defense).toBe(0.5);
    expect(r.parts[0].raw).toBeCloseTo(6.5); // 200 × 0,1 × 1,3 × 0,5 × 0,5
    expect(r.parts[0].element).toBeCloseTo(0.5); // 5 × 0,2 × 0,5
    expect(r.parts[0].fixed).toBeCloseTo(15); // 30 × 0,5
    expect(r.parts[0].total).toBeCloseTo(22);
    expect(r.average.total).toBeCloseTo(22);
  });
  it("tir : facteur 1 identique au calcul sans quête", () => {
    expect(shoot(1)).toEqual(shoot());
    expect(shoot().parts[0].total).toBeCloseTo(44);
  });
});

/** Exemple communautaire (recherche, Task 1) : un coup, une partie, une défense de quête. */
interface MeleeExample {
  title: string; source: string; weaponType: string; displayAttack: number; displayMultiplier: number; affinity: number;
  elements: WeaponElement[]; sharpness: number; move: { hits: ComboHit[]; elementMult: number }; critMultiplier: number;
  elementDivisor: number; modifiers: Effects[]; hitzone: Partial<PartHitzones["values"]>; defense: number; expectedTotal: number; tolerance: number;
}
const COMMUNITY = JSON.parse(readFileSync(join(import.meta.dirname, "..", "fixtures", "melee-community.json"), "utf8")) as MeleeExample[];

describe.skipIf(COMMUNITY.length === 0)("exemples communautaires (corps à corps)", () => {
  it.each(COMMUNITY.map((ex) => [ex.title, ex] as const))("%s", (_title, ex) => {
    expect(ex.source).toMatch(/^https?:\/\//);
    const rules: DamageRules = {
      constants: { ...RULES.constants, displayMultiplier: { [ex.weaponType]: ex.displayMultiplier }, critMultiplier: ex.critMultiplier,
        elementDivisor: ex.elementDivisor, weaknessExploit: { threshold: 45, hitzone_add: 5 }, elementMultCap: 1.2 },
      constantsEstimate: false,
      combos: [{ id: "ref", weaponType: ex.weaponType, nameFr: "Référence", hits: ex.move.hits, elementMult: 1, isReference: true, estimate: false }],
      modifiers: ex.modifiers.map((effects, i) => ({ id: `c${i}`, kind: "other", skillId: null, nameFr: `c${i}`, group: `c${i}`, rank: 1, effects, estimate: false })),
      options: [],
    };
    const bar = [0, 1, 2, 3, 4, 5, 6].map((i) => (i <= ex.sharpness ? 10 : 0));
    const weapon: WeaponStats = { id: "w", nameFr: "w", type: ex.weaponType, displayAttack: ex.displayAttack, affinity: ex.affinity, elements: ex.elements,
      sharpness: { base: bar, plus1: bar }, phial: null, shellingType: null };
    const part: PartHitzones = { part: "Partie", values: { cut: 0, impact: 0, shot: 0, fire: 0, water: 0, thunder: 0, ice: 0, dragon: 0, ...ex.hitzone } };
    const coup = move("coup", ex.move.hits, { weaponType: ex.weaponType, elementMult: ex.move.elementMult });
    const r = computeDamage(weapon, { sharpness: ex.sharpness, optionId: null, modifierIds: rules.modifiers.map((m) => m.id), moveId: "coup" }, [part], rules, [coup], ex.defense);
    if (!r.ok) throw new Error(r.error);
    expect(Math.abs(r.parts[0].total - ex.expectedTotal)).toBeLessThanOrEqual(ex.tolerance);
  });
});
```

Run (dans `app/`) : `npx vitest run tests/unit/moveDefense.test.ts`
Expected : FAIL (`Failed to resolve import "../../src/domain/moves"`).

- [ ] **Step 2 : types du résultat et `moves.ts`**

`app/src/domain/damageTypes.ts` : dans `DamageResult`, `| { ok: true; kind: "melee"; combo: Combo; option: WeaponOption | null; attack: number;` devient `| { ok: true; kind: "melee"; combo: Combo; move: Move | null; defense: number; option: WeaponOption | null; attack: number;` ; dans `RangedResult`, `| { ok: true; kind: "ranged"; shot: RangedShot; weaponShot: WeaponShot; coating: RangedCoating | null; impacts: number;` devient `| { ok: true; kind: "ranged"; shot: RangedShot; weaponShot: WeaponShot; coating: RangedCoating | null; impacts: number; defense: number;`.

Créer `app/src/domain/moves.ts` :

```ts
// app/src/domain/moves.ts — coups exacts des armes de corps à corps.
import type { Move } from "./damageTypes";

export const MISSING_MOVE_WARNING = "Coup enregistré introuvable pour cette arme : combinaison de référence utilisée.";

/** Coup demandé s'il existe pour ce type d'arme ; sinon combinaison de référence (null), avec un message si un coup était demandé. */
export function pickMove(moveId: string | null, moves: readonly Move[], weaponType: string): { move: Move | null; warning: string | null } {
  if (moveId === null) return { move: null, warning: null };
  const move = moves.find((m) => m.id === moveId && m.weaponType === weaponType);
  return move ? { move, warning: null } : { move: null, warning: MISSING_MOVE_WARNING };
}

/** Coups groupés par mode, dans l'ordre d'affichage (un groupe apparaît à la place de son premier coup). */
export function groupMoves(moves: readonly Move[]): { modeFr: string; moves: Move[] }[] {
  const groups: { modeFr: string; moves: Move[] }[] = [];
  for (const m of [...moves].sort((a, b) => a.sortOrder - b.sortOrder)) {
    const group = groups.find((g) => g.modeFr === m.modeFr);
    if (group) group.moves.push(m);
    else groups.push({ modeFr: m.modeFr, moves: [m] });
  }
  return groups;
}

/** Libellé d'un coup dans le sélecteur : nom, nombre d'impacts s'il y en a plusieurs, nom traduit à confirmer. */
export function moveLabel(m: Move): string {
  const n = m.hits.length;
  return `${m.nameFr}${n > 1 ? ` (${n} impacts)` : ""}${m.nameToConfirm ? " — nom à confirmer" : ""}`;
}
```

- [ ] **Step 3 : fonctions communes de défense**

`app/src/domain/damageCommon.ts` : remplacer l'import

```ts
import {
  DAMAGE_ELEMENTS, type DamageConstants, type DamageRules, type Effects, type ModifierDef, type RejectedModifier,
  type WeaponOption, type WeaponStats,
} from "./damageTypes";
```

par

```ts
import {
  DAMAGE_ELEMENTS, type DamageConstants, type DamageRules, type DamageTotals, type Effects, type ModifierDef, type PartDamage,
  type RejectedModifier, type WeaponOption, type WeaponStats,
} from "./damageTypes";
```

et ajouter à la fin du fichier :

```ts

/** Défense de la quête : facteur final sur le brut, l'élément et les dégâts fixes de chaque partie (1 = aucune quête). */
export function applyDefense(parts: readonly PartDamage[], defense: number): PartDamage[] {
  return parts.map((p) => ({ ...p, raw: p.raw * defense, element: p.element * defense, fixed: p.fixed * defense, total: p.total * defense }));
}

/** Moyenne des parties (aucune partie : zéros). */
export function averageParts(parts: readonly PartDamage[]): DamageTotals {
  const n = parts.length || 1;
  return {
    raw: sum(parts.map((x) => x.raw)) / n,
    element: sum(parts.map((x) => x.element)) / n,
    fixed: sum(parts.map((x) => x.fixed)) / n,
    total: sum(parts.map((x) => x.total)) / n,
  };
}
```

(Un facteur 1 laisse chaque nombre identique : les résultats existants ne changent pas.)

- [ ] **Step 4 : corps à corps**

`app/src/domain/damage.ts` : remplacer les trois premières lignes d'import par :

```ts
import { applyDefense, averageParts, critFactor, selectModifiers, sum, trueAttack, weakSpot, weaponElements } from "./damageCommon";
import type { DamageInput, DamageResult, DamageRules, Effects, Move, PartDamage, PartHitzones, WeaponOption, WeaponStats } from "./damageTypes";
import { optionApplies } from "./modifierStack";
import { pickMove } from "./moves";
```

remplacer la signature `export function computeDamage(weapon: WeaponStats, input: DamageInput, parts: PartHitzones[], rules: DamageRules): DamageResult {` par :

```ts
/**
 * Dégâts par partie : par coup moyen de la combinaison (référence ou option), ou du coup choisi en entier (`input.moveId`,
 * cherché dans `moves`) ; `defense` = multiplicateur de défense de la quête, appliqué en dernier (1 = aucune quête).
 */
export function computeDamage(weapon: WeaponStats, input: DamageInput, parts: PartHitzones[], rules: DamageRules,
  moves: readonly Move[] = [], defense = 1): DamageResult {
```

après la ligne `  if (!combo) return { ok: false, error: "Aucun combo de référence pour ce type d'arme." };`, ajouter :

```ts
  // Coup choisi : remplace la combinaison (celle de l'option comprise) ; introuvable → combinaison, avec un message.
  const picked = pickMove(input.moveId ?? null, moves, weapon.type);
  if (picked.warning) warnings.push(picked.warning);
  const move = picked.move;
  const used = move ?? combo;
```

et remplacer tout le bloc depuis `  const out: PartDamage[] = parts.map((p) => {` jusqu'à la fin de la fonction (le `return { ok: true, kind: "melee", … };` inclus) par :

```ts
  // Combinaison : un coup moyen ; coup choisi : tous ses impacts additionnés (élément et dégâts fixes à chaque impact).
  const count = move ? used.hits.length : 1;
  const out: PartDamage[] = parts.map((p) => {
    const raws = used.hits.map((hit) => {
      const spot = weakSpot(p.values[hit.type] ?? 0, affinity, weaknessExploit, c);
      return attack * (hit.mv / 100) * sharpRaw * critFactor(spot.affinity, c) * (spot.zone / 100);
    });
    const partAffinity = weakSpot(p.values[used.hits[0].type] ?? 0, affinity, weaknessExploit, c).affinity;
    // Moyenne sur tous les emplacements d'élément (statut compris : les lames doubles alternent les éléments à chaque coup).
    const element = elements.length
      ? (sum(elements.map((el) => el.value * sharpElem * ((p.values[el.type as keyof typeof p.values] ?? 0) / 100))) / weapon.elements.length) * used.elementMult * count
      : 0;
    const raw = move ? sum(raws) : sum(raws) / raws.length;
    const partFixed = fixed * count;
    return { part: p.part, raw, element, fixed: partFixed, total: raw + element + partFixed, affinity: partAffinity };
  });
  const final = applyDefense(out, defense);
  const estimate = rules.constantsEstimate || used.estimate || (option?.estimate ?? false) || applied.some((m) => m.estimate);
  return {
    ok: true, kind: "melee", combo, move, defense, option, attack, affinity, elements, sharpness, maxSharpness, parts: final,
    average: averageParts(final), applied, rejected, warnings: [...new Set(warnings)], estimate,
  };
}
```

- [ ] **Step 5 : tir**

`app/src/domain/rangedDamage.ts` : remplacer la ligne d'import de `./damageCommon` par :

```ts
import {
  applyDefense, averageParts, critFactor, modifierElementMult, product, selectModifiers, sum, trueAttack, weakSpot, weaponElements,
} from "./damageCommon";
```

remplacer la signature de `computeRangedDamage` par :

```ts
/** Dégâts d'un tir complet par partie ; `defense` = multiplicateur de défense de la quête, appliqué en dernier (1 = aucune quête). */
export function computeRangedDamage(weapon: WeaponStats, loadout: RangedLoadout, input: RangedInput, parts: PartHitzones[],
  rules: DamageRules, ranged: RangedRules, defense = 1): RangedResult {
```

remplacer le bloc

```ts
  const n = out.length || 1;
  const average = {
    raw: sum(out.map((x) => x.raw)) / n,
    element: sum(out.map((x) => x.element)) / n,
    fixed: sum(out.map((x) => x.fixed)) / n,
    total: sum(out.map((x) => x.total)) / n,
  };
```

par `  const final = applyDefense(out, defense);`, et dans le `return` final, la ligne `    ok: true, kind: "ranged", shot, weaponShot, coating, impacts, attack, affinity, elements, parts: out, average,` par :

```ts
    ok: true, kind: "ranged", shot, weaponShot, coating, impacts, defense, attack, affinity, elements, parts: final, average: averageParts(final),
```

- [ ] **Step 6 : vérifier et commiter**

Run (dans `app/`) : `npx vitest run tests/unit/moveDefense.test.ts tests/unit/damage.test.ts tests/unit/rangedDamage.test.ts` → PASS (tests existants inchangés : facteur 1 par défaut) ; `npm test` et `npm run typecheck` → PASS.

```bash
git add app/src/domain/damageTypes.ts app/src/domain/moves.ts app/src/domain/damageCommon.ts app/src/domain/damage.ts \
  app/src/domain/rangedDamage.ts app/tests/unit/moveDefense.test.ts
git commit -m "feat(app): calcul du coup exact et défense de quête finale (corps à corps et tir)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 5 : Écran du comparateur et format enregistré

**Files:**
- Create: `app/src/domain/questDefense.ts`, `app/tests/unit/questDefense.test.ts`
- Modify: `app/src/domain/comparatorState.ts`, `app/src/modules/comparator/ConfigColumn.tsx`, `app/src/modules/comparator/ResultsTable.tsx`, `app/src/modules/comparator/ComparatorPage.tsx`, `app/src/App.tsx`, `app/src/styles.css`

**Interfaces:**
- Consumes: `loadMoves`, `loadQuestDefenses` (Task 3) ; `computeDamage(…, moves, defense)`, `computeRangedDamage(…, defense)`, `groupMoves`, `moveLabel` (Task 4).
- Produces:

```ts
// app/src/domain/questDefense.ts
export const DEFENSE_MIN = 0.1; export const DEFENSE_MAX = 2;
export type DefenseOrigin = "none" | "quest" | "manual" | "unknown";
export interface DefenseInfo { factor: number; origin: DefenseOrigin; quest: QuestDefense | null; estimate: boolean }
export function isValidDefense(v: unknown): v is number
export function parseDefense(text: string): number | null
export function effectiveDefense(questId: string | null, manual: number | null, quests: readonly QuestDefense[]): DefenseInfo
export function formatDefense(x: number): string        // « 0,70 »
export function defenseInputText(info: DefenseInfo): string   // « 0,7 », « 1 », « » (quête sans donnée)
export function defenseStatus(info: DefenseInfo): string      // « valeur manuelle », « défense inconnue, saisis-la »…
export function questLabel(q: QuestDefense): string           // « Seigneur du ciel · Guilde ★8 », « … · intrus »
// app/src/domain/comparatorState.ts
// DamageConfig.moveId?: string | null ; ComparatorState.questId?: string | null ; ComparatorState.manualDefense?: number | null
export function changeMonster(s: ComparatorState, monsterId: string): ComparatorState
export function changeQuest(s: ComparatorState, questId: string | null): ComparatorState
// testids : config-move, comparator-quest, comparator-defense, comparator-defense-status, comparator-defense-reset,
//           result-move, results-defense
```

- [ ] **Step 1 : tests (rouges)**

Créer `app/tests/unit/questDefense.test.ts` :

```ts
// app/tests/unit/questDefense.test.ts — défense de quête du comparateur et format enregistré.
import { describe, expect, it } from "vitest";
import {
  changeMonster, changeQuest, DEFAULT_COMPARATOR, newConfig, parseComparator, parseNamedConfigs, type ComparatorState,
} from "../../src/domain/comparatorState";
import type { QuestDefense } from "../../src/domain/damageTypes";
import {
  defenseInputText, defenseStatus, effectiveDefense, formatDefense, isValidDefense, parseDefense, questLabel,
} from "../../src/domain/questDefense";

const quest = (questId: string, defense: number | null, over: Partial<QuestDefense> = {}): QuestDefense => ({
  questId, nameFr: "Seigneur du ciel", hub: "guild", stars: 8, rank: "G", unstable: false, defense, hp: null, attack: null,
  estimate: false, source: defense === null ? null : "test", ...over,
});
const QUESTS = [quest("q2", 0.7), quest("q5", null, { nameFr: "Le dragon noir", hub: "caravan", stars: 10, unstable: true }), quest("q9", 0.85, { estimate: true })];

describe("défense de quête", () => {
  it("saisie : virgule ou point, de 0,1 à 2 ; le reste est refusé", () => {
    expect(parseDefense("0,7")).toBe(0.7);
    expect(parseDefense(" 0.55 ")).toBe(0.55);
    expect(parseDefense("2")).toBe(2);
    expect(parseDefense(",5")).toBe(0.5);
    for (const bad of ["", "abc", "0", "0,05", "2,01", "3", "-1", "1e0", "0,7x"]) expect(parseDefense(bad)).toBeNull();
    expect(isValidDefense(0.1)).toBe(true);
    expect(isValidDefense(Number.NaN)).toBe(false);
    expect(isValidDefense("0.7")).toBe(false);
  });
  it("valeur appliquée : saisie, sinon quête, sinon 1 ; quête sans donnée", () => {
    expect(effectiveDefense(null, null, QUESTS)).toEqual({ factor: 1, origin: "none", quest: null, estimate: false });
    expect(effectiveDefense("q2", null, QUESTS)).toEqual({ factor: 0.7, origin: "quest", quest: QUESTS[0], estimate: false });
    expect(effectiveDefense("q9", null, QUESTS)).toMatchObject({ factor: 0.85, origin: "quest", estimate: true });
    expect(effectiveDefense("q5", null, QUESTS)).toEqual({ factor: 1, origin: "unknown", quest: QUESTS[1], estimate: false });
    expect(effectiveDefense("q5", 0.5, QUESTS)).toEqual({ factor: 0.5, origin: "manual", quest: QUESTS[1], estimate: false });
    expect(effectiveDefense(null, 1.2, [])).toMatchObject({ factor: 1.2, origin: "manual", quest: null });
    expect(effectiveDefense("absente", null, QUESTS).origin).toBe("none");
    expect(effectiveDefense("q2", 5, QUESTS).origin).toBe("quest");
  });
  it("textes : résultats, champ, indication, libellé de quête", () => {
    expect(formatDefense(0.7)).toBe("0,70");
    expect(formatDefense(1)).toBe("1,00");
    expect(defenseInputText(effectiveDefense("q2", null, QUESTS))).toBe("0,7");
    expect(defenseInputText(effectiveDefense(null, null, QUESTS))).toBe("1");
    expect(defenseInputText(effectiveDefense("q5", null, QUESTS))).toBe("");
    expect(defenseStatus(effectiveDefense("q5", 0.5, QUESTS))).toBe("valeur manuelle");
    expect(defenseStatus(effectiveDefense("q5", null, QUESTS))).toBe("défense inconnue, saisis-la");
    expect(defenseStatus(effectiveDefense("q2", null, QUESTS))).toBe("défense de la quête");
    expect(defenseStatus(effectiveDefense("q9", null, QUESTS))).toBe("défense de la quête (estimation)");
    expect(defenseStatus(effectiveDefense(null, null, QUESTS))).toBe("");
    expect(questLabel(QUESTS[0])).toBe("Seigneur du ciel · Guilde ★8");
    expect(questLabel(QUESTS[1])).toBe("Le dragon noir · Caravane ★10 · intrus");
  });
});

describe("format enregistré (sous-projet 9)", () => {
  const base: ComparatorState = { monsterId: "mh4u:monster:72", state: "normal", configs: [newConfig("A", "a")] };
  it("coup, quête et défense saisie relus ; anciens réglages relus sans changement", () => {
    expect(parseComparator(JSON.stringify(base))).toEqual({ value: base, error: false });
    const s: ComparatorState = { ...base, configs: [{ ...newConfig("A", "a"), moveId: "mh4u:move:x" }], questId: "mh4u:quest:2", manualDefense: 0.5 };
    expect(parseComparator(JSON.stringify(s))).toEqual({ value: s, error: false });
    const none: ComparatorState = { ...base, configs: [{ ...newConfig("A", "a"), moveId: null }], questId: null, manualDefense: null };
    expect(parseComparator(JSON.stringify(none))).toEqual({ value: none, error: false });
    expect(parseNamedConfigs(JSON.stringify([{ name: "A", config: s.configs[0] }]))).toEqual({ value: [{ name: "A", config: s.configs[0] }], error: false });
  });
  it("valeurs mal formées : oubliées, avec une erreur, sans perdre la comparaison", () => {
    const bad = parseComparator(JSON.stringify({ ...base, configs: [{ ...newConfig("A", "a"), moveId: 4 }], questId: 3, manualDefense: 7 }));
    expect(bad.error).toBe(true);
    expect(bad.value).toEqual({ ...base, configs: [{ ...newConfig("A", "a"), moveId: null }] });
    const named = parseNamedConfigs(JSON.stringify([{ name: "A", config: { ...newConfig("A", "a"), moveId: {} } }]));
    expect(named).toEqual({ value: [{ name: "A", config: { ...newConfig("A", "a"), moveId: null } }], error: true });
    expect(parseComparator(JSON.stringify({ ...base, manualDefense: "0,5" })).value.manualDefense).toBeUndefined();
  });
  it("changer de monstre oublie la quête et la défense saisie ; changer de quête oublie la défense saisie", () => {
    const s: ComparatorState = { ...base, state: "enraged", questId: "q2", manualDefense: 0.5 };
    expect(changeMonster(s, "mh4u:monster:51")).toEqual({ ...s, monsterId: "mh4u:monster:51", state: "normal", questId: null, manualDefense: null });
    expect(changeQuest(s, "q5")).toEqual({ ...s, questId: "q5", manualDefense: null });
    expect(DEFAULT_COMPARATOR.questId).toBeUndefined();
  });
});
```

Run (dans `app/`) : `npx vitest run tests/unit/questDefense.test.ts`
Expected : FAIL (`Failed to resolve import "../../src/domain/questDefense"`).

- [ ] **Step 2 : défense de quête (domaine)**

Créer `app/src/domain/questDefense.ts` :

```ts
// app/src/domain/questDefense.ts — défense de quête du comparateur : valeur retenue, saisie, libellés.
import type { QuestDefense } from "./damageTypes";
import { HUB_LABELS, type Hub } from "./gameTerms";

export const DEFENSE_MIN = 0.1;
export const DEFENSE_MAX = 2;

/** none : aucune quête ; quest : valeur de la quête ; manual : valeur saisie ; unknown : quête sans donnée (facteur 1). */
export type DefenseOrigin = "none" | "quest" | "manual" | "unknown";
export interface DefenseInfo { factor: number; origin: DefenseOrigin; quest: QuestDefense | null; estimate: boolean }

export function isValidDefense(v: unknown): v is number {
  return typeof v === "number" && Number.isFinite(v) && v >= DEFENSE_MIN && v <= DEFENSE_MAX;
}

/** Valeur saisie (virgule ou point) ; null si non numérique ou hors de 0,1–2. */
export function parseDefense(text: string): number | null {
  const t = text.trim().replace(",", ".");
  if (!/^(\d+(\.\d*)?|\.\d+)$/.test(t)) return null;
  const v = Number(t);
  return isValidDefense(v) ? v : null;
}

/** Défense appliquée : valeur saisie, sinon celle de la quête choisie, sinon 1. */
export function effectiveDefense(questId: string | null, manual: number | null, quests: readonly QuestDefense[]): DefenseInfo {
  const quest = questId === null ? null : (quests.find((q) => q.questId === questId) ?? null);
  if (manual !== null && isValidDefense(manual)) return { factor: manual, origin: "manual", quest, estimate: false };
  if (quest && quest.defense !== null) return { factor: quest.defense, origin: "quest", quest, estimate: quest.estimate };
  if (quest) return { factor: 1, origin: "unknown", quest, estimate: false };
  return { factor: 1, origin: "none", quest: null, estimate: false };
}

/** « 0,70 » : affichage des résultats. */
export function formatDefense(x: number): string {
  return new Intl.NumberFormat("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(x);
}

/** Texte du champ de saisie : vide pour une quête sans donnée, sinon « 0,7 ». */
export function defenseInputText(info: DefenseInfo): string {
  if (info.origin === "unknown") return "";
  return new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 2, useGrouping: false }).format(info.factor);
}

/** Indication sous le champ. */
export function defenseStatus(info: DefenseInfo): string {
  switch (info.origin) {
    case "manual": return "valeur manuelle";
    case "unknown": return "défense inconnue, saisis-la";
    case "quest": return info.estimate ? "défense de la quête (estimation)" : "défense de la quête";
    default: return "";
  }
}

/** « Seigneur du ciel · Guilde ★8 », « · intrus » pour un monstre non garanti. */
export function questLabel(q: QuestDefense): string {
  return `${q.nameFr} · ${HUB_LABELS[q.hub as Hub] ?? q.hub} ★${q.stars}${q.unstable ? " · intrus" : ""}`;
}
```

- [ ] **Step 3 : format enregistré**

`app/src/domain/comparatorState.ts` :

Après `import { modifierOffered } from "./modifierStack";`, ajouter `import { isValidDefense } from "./questDefense";`.

Remplacer

```ts
  /** Absent dans les configurations enregistrées avant le sous-projet 8 (= DEFAULT_RANGED). */
  ranged?: RangedChoice;
}
export interface ComparatorState { monsterId: string | null; state: string; configs: DamageConfig[] }
```

par

```ts
  /** Absent dans les configurations enregistrées avant le sous-projet 8 (= DEFAULT_RANGED). */
  ranged?: RangedChoice;
  /** Coup choisi (corps à corps) ; absent (avant le sous-projet 9) ou null = combinaison de référence. */
  moveId?: string | null;
}
export interface ComparatorState {
  monsterId: string | null;
  state: string;
  configs: DamageConfig[];
  /** Quête choisie pour la défense ; absent (avant le sous-projet 9) ou null = aucune. */
  questId?: string | null;
  /** Défense saisie à la main (0,1 à 2) ; absent ou null = celle de la quête. */
  manualDefense?: number | null;
}
```

Juste avant le commentaire `/** Cocher décoche les autres modificateurs du même groupe de cumul ; décocher retire le modificateur. */`, ajouter :

```ts
/** Changer de monstre : état normal, quête et défense saisie oubliées. */
export function changeMonster(s: ComparatorState, monsterId: string): ComparatorState {
  return { ...s, monsterId, state: "normal", questId: null, manualDefense: null };
}

/** Changer de quête : la défense saisie est oubliée (la valeur de la nouvelle quête s'applique). */
export function changeQuest(s: ComparatorState, questId: string | null): ComparatorState {
  return { ...s, questId, manualDefense: null };
}

```

Remplacer la fonction `repaired` (et son commentaire) par :

```ts
/** Un choix de tir mal formé retombe sur le défaut, un coup mal formé sur la référence ; `fixed` dit si la configuration a été corrigée. */
function repaired(c: DamageConfig): { config: DamageConfig; fixed: boolean } {
  let config = c;
  let fixed = false;
  if (c.ranged !== undefined && !isRangedChoice(c.ranged)) {
    config = { ...config, ranged: DEFAULT_RANGED };
    fixed = true;
  }
  const move: unknown = c.moveId;
  if (move !== undefined && move !== null && typeof move !== "string") {
    config = { ...config, moveId: null };
    fixed = true;
  }
  return { config, fixed };
}
```

Dans `parseComparator`, remplacer

```ts
    const error = configs.length !== o.configs.length || fixes.some((f) => f.fixed) || (o.monsterId !== null && typeof o.monsterId !== "string") || typeof o.state !== "string";
    return { value: { monsterId, state, configs }, error };
```

par

```ts
    // Quête et défense saisie (sous-projet 9) : absentes = aucune ; mal formées = oubliées.
    const screen: Pick<ComparatorState, "questId" | "manualDefense"> = {};
    let screenError = false;
    if (o.questId !== undefined) {
      if (o.questId === null || typeof o.questId === "string") screen.questId = o.questId;
      else screenError = true;
    }
    if (o.manualDefense !== undefined) {
      if (o.manualDefense === null || isValidDefense(o.manualDefense)) screen.manualDefense = o.manualDefense as number | null;
      else screenError = true;
    }
    const error = configs.length !== o.configs.length || fixes.some((f) => f.fixed) || (o.monsterId !== null && typeof o.monsterId !== "string") || typeof o.state !== "string" || screenError;
    return { value: { monsterId, state, configs, ...screen }, error };
```

(`changeWeapon` ne touche pas `moveId` : même type d'arme → coup gardé ; autre type → combinaison de référence avec le message du calcul. `duplicateConfig` et `fromNamed` copient `moveId`.)

Run (dans `app/`) : `npx vitest run tests/unit/questDefense.test.ts tests/unit/comparatorState.test.ts` → PASS.

- [ ] **Step 4 : colonne de configuration (sélecteur « Coup »)**

`app/src/modules/comparator/ConfigColumn.tsx` :

Remplacer

```ts
import type { ComparatorResult, DamageRules, ModifierKind, RangedLoadout, WeaponStats } from "../../domain/damageTypes";
import { modifierOffered, optionApplies } from "../../domain/modifierStack";
```

par

```ts
import type { ComparatorResult, DamageRules, ModifierKind, Move, RangedLoadout, WeaponStats } from "../../domain/damageTypes";
import { modifierOffered, optionApplies } from "../../domain/modifierStack";
import { groupMoves, moveLabel } from "../../domain/moves";
```

Dans `ConfigColumnProps`, après la ligne `loadout: RangedLoadout | null | undefined; // arme à distance : undefined = en chargement ; null = illisible`, ajouter :

```ts
  moves: Move[] | null | undefined; // coups du type d'arme (corps à corps) : undefined = en chargement ; null = illisibles
```

Remplacer la ligne `  const multi = (pickedShot?.hits.length ?? 0) > 1; // Fragmentation, Grappe, Tranchante… : saisie des impacts désactivée` par :

```ts
  const moves = p.moves ?? [];
  const moveValue = c.moveId && moves.some((m) => m.id === c.moveId) ? c.moveId : "";

  const multi = (pickedShot?.hits.length ?? 0) > 1; // Fragmentation, Grappe, Tranchante… : saisie des impacts désactivée
```

Juste avant `      {colors.length ? (` (bloc des puces de tranchant), ajouter :

```tsx
      {p.weapon && !cls ? (
        <label>
          Coup{" "}
          <select data-testid="config-move" value={moveValue} onChange={(e) => p.onChange({ ...c, moveId: e.target.value || null })}>
            <option value="">Combinaison de référence (défaut)</option>
            {groupMoves(moves).map((g) => (
              <optgroup key={g.modeFr} label={g.modeFr}>
                {g.moves.map((m) => <option key={m.id} value={m.id}>{moveLabel(m)}</option>)}
              </optgroup>
            ))}
          </select>
        </label>
      ) : null}
      {p.weapon && !cls && p.moves === null ? (
        <p className="warn" data-testid="config-error">Coups de l'arme illisibles : combinaison de référence seulement.</p>
      ) : null}
```

- [ ] **Step 5 : tableau des résultats**

`app/src/modules/comparator/ResultsTable.tsx` :

Après `import type { DamageConfig } from "../../domain/comparatorState";`, ajouter `import { formatDefense, type DefenseInfo } from "../../domain/questDefense";`.

Remplacer

```ts
/** Ce que mesure la colonne : le combo de référence (corps à corps) ou le tir choisi (arc, fusarbalète). */
function measured(r: Ok): string {
  if (r.kind === "melee") return `combo « ${r.combo.nameFr} »`;
```

par

```ts
/** Ce que mesure la colonne : le coup choisi ou la combinaison (corps à corps), le tir choisi (arc, fusarbalète). */
function measured(r: Ok): string {
  if (r.kind === "melee") {
    if (!r.move) return `combo « ${r.combo.nameFr} »`;
    const n = r.move.hits.length;
    return `coup « ${r.move.nameFr} » (${n} impact${n > 1 ? "s" : ""})`;
  }
```

Remplacer la signature `export function ResultsTable({ configs, results }: { configs: DamageConfig[]; results: (ComparatorResult | null)[] }) {` par :

```ts
export function ResultsTable({ configs, results, defense }: { configs: DamageConfig[]; results: (ComparatorResult | null)[]; defense: DefenseInfo }) {
```

Remplacer

```tsx
    <table className="grid results" data-testid="results-table">
      <thead>
```

par

```tsx
    <table className="grid results" data-testid="results-table">
      {defense.origin === "quest" || defense.origin === "manual" ? (
        <caption data-testid="results-defense">
          défense de quête ×{formatDefense(defense.factor)}{defense.origin === "manual" ? " (valeur manuelle)" : ""}
        </caption>
      ) : null}
      <thead>
```

Après la ligne `{r && r.ok && r.kind === "ranged" ? <><br /><small data-testid="result-impacts">{impactsLabel(r.impacts)}</small></> : null}`, ajouter :

```tsx
                {r && r.ok && r.kind === "melee" ? (
                  <><br /><small data-testid="result-move">{r.move ? r.move.nameFr : "combinaison de référence"}</small></>
                ) : null}
```

Après la ligne `{p ? \`, affinité ${p.affinity} %\` : ""}` (détail du calcul), ajouter :

```tsx
                      {r.defense !== 1 ? `, défense de quête ×${formatDefense(r.defense)}` : ""}
```

- [ ] **Step 6 : page du comparateur (quête, défense, coups)**

`app/src/modules/comparator/ComparatorPage.tsx` :

Remplacer

```ts
import { loadMonsterPage, type MonsterPageData } from "../../data/queries/monster";
import { loadRangedLoadout } from "../../data/queries/rangedRules";
```

par

```ts
import { loadMonsterPage, type MonsterPageData } from "../../data/queries/monster";
import { loadMoves } from "../../data/queries/moves";
import { loadQuestDefenses } from "../../data/queries/questDefense";
import { loadRangedLoadout } from "../../data/queries/rangedRules";
```

Remplacer

```ts
import {
  addConfig, duplicateConfig, fromNamed, MAX_CONFIGS, rangedOf, removeConfig, saveNamed, updateConfig,
  type ComparatorState, type NamedConfig,
} from "../../domain/comparatorState";
import { computeDamage } from "../../domain/damage";
import type { ComparatorResult, DamageRules, RangedLoadout, WeaponStats } from "../../domain/damageTypes";
```

par

```ts
import {
  addConfig, changeMonster, changeQuest, duplicateConfig, fromNamed, MAX_CONFIGS, rangedOf, removeConfig, saveNamed, updateConfig,
  type ComparatorState, type NamedConfig,
} from "../../domain/comparatorState";
import { computeDamage } from "../../domain/damage";
import type { ComparatorResult, DamageRules, Move, QuestDefense, RangedLoadout, WeaponStats } from "../../domain/damageTypes";
import { defenseInputText, defenseStatus, effectiveDefense, parseDefense, questLabel } from "../../domain/questDefense";
```

Après la ligne `  const [loadouts, setLoadouts] = useState<Record<string, RangedLoadout | null>>({});`, ajouter :

```ts
  const [moves, setMoves] = useState<Record<string, Move[] | null>>({}); // par type d'arme de corps à corps
  const [quests, setQuests] = useState<QuestDefense[] | null>(null); // quêtes du monstre (null = en chargement)
  const [defenseText, setDefenseText] = useState("");
```

Juste avant `  const states = useMemo(() => {`, ajouter :

```ts
  // Coups des types d'armes de corps à corps choisis (liste vide sur une base de schéma 8 ou plus ancienne).
  const meleeTypes = [...new Set(weaponIds.map((id) => weaponStats[id])
    .filter((w): w is WeaponStats => !!w && weaponClassOf(w.type) === null).map((w) => w.type))];
  useEffect(() => {
    let cancelled = false;
    for (const t of meleeTypes.filter((x) => !(x in moves))) {
      loadMoves(p.db, t)
        .then((l) => [t, l] as const)
        .catch((e) => {
          void error(`Comparateur : coups illisibles : ${String(e)}`).catch(() => {});
          return [t, null] as const;
        })
        .then(([wt, l]) => {
          if (!cancelled) setMoves((prev) => ({ ...prev, [wt]: l }));
        });
    }
    return () => {
      cancelled = true;
    };
  }, [p.db, meleeTypes.join("|")]); // eslint-disable-line react-hooks/exhaustive-deps

  // Quêtes du monstre et leur défense (sans donnée sur une base de schéma 8 ou plus ancienne).
  useEffect(() => {
    let cancelled = false;
    setQuests(null);
    if (!p.state.monsterId) return;
    loadQuestDefenses(p.db, p.state.monsterId, p.showHidden)
      .then((q) => {
        if (!cancelled) setQuests(q);
      })
      .catch((e) => {
        void error(`Comparateur : quêtes illisibles : ${String(e)}`).catch(() => {});
        if (!cancelled) setQuests([]);
      });
    return () => {
      cancelled = true;
    };
  }, [p.db, p.state.monsterId, p.showHidden]);
  const questId = p.state.questId ?? null;
  const defense = effectiveDefense(questId, p.state.manualDefense ?? null, quests ?? []);
  // Le champ suit la quête choisie ; une saisie invalide reste affichée (en rouge) sans changer la valeur appliquée.
  useEffect(() => {
    setDefenseText(defenseInputText(defense));
  }, [p.state.monsterId, questId, quests]); // eslint-disable-line react-hooks/exhaustive-deps
  const defenseInvalid = parseDefense(defenseText) === null && !(defenseText.trim() === "" && defense.origin === "unknown");

```

Dans le calcul des résultats, remplacer

```ts
      return computeRangedDamage(w, loadout, { ...rangedOf(c), modifierIds: c.modifierIds }, parts, rules, rules.ranged);
    }
    return computeDamage(w, { sharpness: c.sharpness, optionId: c.optionId, modifierIds: c.modifierIds }, parts, rules);
```

par

```ts
      return computeRangedDamage(w, loadout, { ...rangedOf(c), modifierIds: c.modifierIds }, parts, rules, rules.ranged, defense.factor);
    }
    const typeMoves = moves[w.type];
    if (c.moveId && typeMoves === undefined) return null; // coups en chargement
    return computeDamage(w, { sharpness: c.sharpness, optionId: c.optionId, modifierIds: c.modifierIds, moveId: c.moveId ?? null },
      parts, rules, typeMoves ?? [], defense.factor);
```

Dans le champ « Monstre », remplacer `              if (m) p.onState({ ...p.state, monsterId: m.id, state: "normal" });` par `              if (m) p.onState(changeMonster(p.state, m.id));`.

Juste avant `        <button data-testid="config-add" …>` (dans `filters-row`), ajouter :

```tsx
        <label>
          Quête{" "}
          <select data-testid="comparator-quest" value={defense.quest ? defense.quest.questId : ""} disabled={!p.state.monsterId}
            onChange={(e) => p.onState(changeQuest(p.state, e.target.value || null))}>
            <option value="">Aucune quête</option>
            {(quests ?? []).map((q) => <option key={q.questId} value={q.questId}>{questLabel(q)}</option>)}
          </select>
        </label>
        <label>
          Défense ×{" "}
          <input data-testid="comparator-defense" inputMode="decimal" size={5} value={defenseText} aria-invalid={defenseInvalid}
            title="Multiplicateur de défense du monstre dans la quête, de 0,1 à 2"
            onChange={(e) => {
              setDefenseText(e.target.value);
              const v = parseDefense(e.target.value);
              if (v !== null) p.onState({ ...p.state, manualDefense: v });
            }} />
        </label>
        {defenseStatus(defense) ? <span className="meta" data-testid="comparator-defense-status">{defenseStatus(defense)}</span> : null}
        {defense.origin === "manual" && defense.quest?.defense != null ? (
          <button data-testid="comparator-defense-reset" onClick={() => {
            p.onState({ ...p.state, manualDefense: null });
            setDefenseText(defenseInputText(effectiveDefense(questId, null, quests ?? [])));
          }}>Valeur de la quête</button>
        ) : null}
```

Dans `<ConfigColumn …>`, après la ligne `            loadout={c.weaponId && c.weaponId in loadouts ? loadouts[c.weaponId] : undefined}`, ajouter :

```tsx
            moves={c.weaponId && weaponStats[c.weaponId] ? moves[weaponStats[c.weaponId]!.type] : undefined}
```

et remplacer `onLoad={(n) => p.onState(updateConfig(p.state, c.id, { ranged: undefined, ...fromNamed(n, c.id) }))}` par :

```tsx
            onLoad={(n) => p.onState(updateConfig(p.state, c.id, { ranged: undefined, moveId: undefined, ...fromNamed(n, c.id) }))}
```

(une configuration nommée sans coup remplace le coup de la colonne par la combinaison de référence).

Remplacer

```tsx
      <ResultsTable configs={p.state.configs} results={results} />
      <p className="meta">
        Corps à corps : dégâts par coup moyen du combo de référence, sans usure du tranchant. Arcs et fusarbalètes : dégâts
        d'un tir complet, distance critique atteinte sauf case cochée. Hors défense de la quête.
      </p>
```

par

```tsx
      <ResultsTable configs={p.state.configs} results={results} defense={defense} />
      <p className="meta">
        Corps à corps : dégâts par coup moyen de la combinaison de référence, ou du coup choisi en entier (tous ses impacts),
        sans usure du tranchant. Arcs et fusarbalètes : dégâts d'un tir complet, distance critique atteinte sauf case cochée.
        Défense de quête : celle de la quête choisie ou la valeur saisie, sinon aucune.
      </p>
```

`app/src/App.tsx` : dans l'import de `./domain/comparatorState`, ajouter `changeMonster` (`import { changeMonster, DEFAULT_COMPARATOR, MAX_CONFIGS, parseComparator, parseNamedConfigs, type DamageConfig, type NamedConfig } from "./domain/comparatorState";`) ; dans `onCompareMonster`, remplacer `setComparator({ ...comparator, monsterId, state: "normal" });` par `setComparator(changeMonster(comparator, monsterId));`.

`app/src/styles.css` : ajouter à la fin :

```css
.comparator-page input[aria-invalid="true"] { border-color: #e5534b; }
.comparator-page table.results caption { caption-side: top; text-align: left; font-size: 12px; }
```

- [ ] **Step 7 : vérifier et commiter**

Run (dans `app/`) : `npm test` puis `npm run typecheck` → PASS. Puis `npm run test:e2e -- tests/e2e/comparator.spec.ts tests/e2e/comparator-ranged.spec.ts` → PASS (le corps à corps sans coup et le tir n'ont pas changé ; `E2E_SKIP_BUILD=1` saute la compilation si elle est déjà faite).

```bash
git add app/src/domain/questDefense.ts app/src/domain/comparatorState.ts app/src/modules/comparator app/src/App.tsx \
  app/src/styles.css app/tests/unit/questDefense.test.ts
git commit -m "feat(app): comparateur — choix du coup exact, quête et défense de quête (saisie manuelle), enregistrés

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 6 : Vraie base, bout en bout, documentation

**Files:**
- Modify: `app/tests/unit/realDb.test.ts`
- Create: `app/tests/e2e/comparator-defense.spec.ts`
- Modify: `README.md`, `docs/roadmap.md`, `docs/superpowers/specs/2026-11-18-coup-exact-defense-design.md`

**Interfaces:**
- Consumes: tout ce qui précède ; vraie base `data/mh4u.game.db` (schéma 9, Task 2) ; base de test.
- Produces: tests et documentation.

Données réelles utilisées : Casca Daora `mh4u:weapon:6705` (volto-hache), Tetsucabra féroce `mh4u:monster:51` (tête) ; la première ligne de `quest_monster_mods` (quelle qu'elle soit : la Task 2 vérifie déjà que la table reprend exactement `mh4u-quest-mods.yaml`).

- [ ] **Step 1 : vraie base**

`app/tests/unit/realDb.test.ts` : après la ligne `import { loadRangedLoadout } from "../../src/data/queries/rangedRules";`, ajouter :

```ts
import { loadMoves } from "../../src/data/queries/moves";
import { loadQuestDefenses } from "../../src/data/queries/questDefense";
import { effectiveDefense } from "../../src/domain/questDefense";
```

et ajouter après le test « comparateur : un combo de référence par type de corps à corps » :

```ts
  it("comparateur : coups de chaque type de corps à corps ; coup choisi = recalcul manuel ; une quête connue donne son multiplicateur", async () => {
    for (const t of MELEE_TYPES) {
      const list = await loadMoves(db, t);
      expect(list.length, t).toBeGreaterThan(0);
      expect(list.every((m) => m.weaponType === t && m.modeFr.trim() !== "" && m.hits.length > 0 && !m.isReference), t).toBe(true);
    }
    const rules = (await loadDamageRules(db))!;
    expect(rules.combos).toHaveLength(15);
    expect(rules.combos.filter((x) => x.isReference)).toHaveLength(11);
    const c = rules.constants;
    const parts = partHitzones((await loadMonsterPage(db, "mh4u:monster:51"))!.hitzones, "normal");
    const head = parts.findIndex((p) => p.part === "Tête");
    const casca = (await loadWeapon(db, "mh4u:weapon:6705"))!;
    const moves = await loadMoves(db, "charge_blade");
    // Coup au plus grand nombre d'impacts (le premier en cas d'égalité) : brut recalculé impact par impact.
    const move = moves.reduce((a, b) => (b.hits.length > a.hits.length ? b : a));
    const base = { sharpness: null, optionId: null, modifierIds: [] };
    const ref = computeDamage(casca, base, parts, rules, moves);
    const r = computeDamage(casca, { ...base, moveId: move.id }, parts, rules, moves);
    if (!ref.ok || !r.ok) throw new Error("calcul impossible");
    expect(r.move!.id).toBe(move.id);
    expect(r.warnings).not.toContain("Coup enregistré introuvable pour cette arme : combinaison de référence utilisée.");
    const crit = (a: number) => (a >= 0 ? 1 + (Math.min(a, 100) / 100) * (c.critMultiplier - 1) : 1 - (Math.min(-a, 100) / 100) * (1 - c.negativeCritMultiplier));
    const sharp = c.sharpnessRaw[r.sharpness!];
    expect(r.parts[head].raw).toBeCloseTo(
      move.hits.reduce((t, h) => t + r.attack * (h.mv / 100) * sharp * crit(casca.affinity) * ((parts[head].values[h.type] ?? 0) / 100), 0), 6);
    expect(r.parts[head].element).toBeCloseTo((ref.parts[head].element / ref.combo.elementMult) * move.elementMult * move.hits.length, 6);

    // Défense de quête : la première ligne de quest_monster_mods, lue comme le fait l'écran.
    const [row] = await db.select<{ quest_id: string; monster_id: string; defense: number }>(
      "SELECT quest_id, monster_id, defense FROM quest_monster_mods ORDER BY rowid LIMIT 1");
    expect(row).toBeDefined();
    const quests = await loadQuestDefenses(db, row.monster_id, true);
    expect(quests.find((q) => q.questId === row.quest_id)?.defense).toBe(row.defense);
    const info = effectiveDefense(row.quest_id, null, quests);
    expect(info).toMatchObject({ factor: row.defense, origin: "quest" });
    const withQuest = computeDamage(casca, base, parts, rules, moves, info.factor);
    if (!withQuest.ok) throw new Error(withQuest.error);
    expect(withQuest.parts[head].total).toBeCloseTo(ref.parts[head].total * row.defense, 6);
  });
```

Run (dans `app/`) : `npx vitest run tests/unit/realDb.test.ts` → PASS.

- [ ] **Step 2 : bout en bout**

Créer `app/tests/e2e/comparator-defense.spec.ts` (valeurs de la base de test : Volto test, attaque réelle 200, affinité 10, bleu, tête tranchant 65 → référence 39,975 par coup moyen, « Double taille chargée » 79,95 ; Seigneur du ciel 0,7 ; Le dragon noir sans donnée pour le Rathalos) :

```ts
// app/tests/e2e/comparator-defense.spec.ts
import { copyFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { expect, test, type Page } from "@playwright/test";
import { launchApp, makeTempDir, removeTempDirs } from "./harness";

test.afterEach(removeTempDirs);
const DATA = join(import.meta.dirname, "..", "..", "..", "data");
const TEST_DB = join(import.meta.dirname, "..", "fixtures", "test.game.db");
const VOLTO = "Volto test · Volto-hache"; // base de test : combinaison de référence 20 + 30 (coup moyen)
const DOUBLE = "mh4u:move:cb_sword_double"; // base de test : « Double taille chargée », 30 + 20
const SCHEMA_8 = "DELETE FROM motion_values WHERE kind = 'move'; ALTER TABLE motion_values DROP COLUMN kind; "
  + "ALTER TABLE motion_values DROP COLUMN mode_fr; ALTER TABLE motion_values DROP COLUMN sort_order; "
  + "ALTER TABLE motion_values DROP COLUMN name_to_confirm; DROP TABLE quest_monster_mods; "
  + "UPDATE meta SET value = '8' WHERE key = 'schema_version'";

/** Copie de la base de test dans un dossier de données temporaire, transformée par `sql` si besoin. */
function testData(sql = ""): string {
  const dir = makeTempDir("mhapp-data-");
  const path = join(dir, "mh4u.game.db");
  copyFileSync(TEST_DB, path);
  if (sql) {
    const db = new DatabaseSync(path);
    try {
      db.exec(sql);
    } finally {
      db.close();
    }
  }
  return dir;
}
const headCell = (page: Page, column = 0) =>
  page.getByTestId("results-table").locator("tbody tr").first().locator("td").nth(column + 1).locator("b");
/** Total de la case Tête (format français « 79,9 »). */
const headValue = async (page: Page) => Number(((await headCell(page).textContent()) ?? "").replace(/\s/g, "").replace(",", "."));

async function launch(dataDir: string, userDir = makeTempDir("mhapp-user-")) {
  const app = await launchApp({ dataDir, userDir });
  await expect(app.page.locator(".home")).toBeVisible();
  return app;
}

async function openComparator(page: Page, monster: string, weapon: string) {
  await page.getByTestId("sidebar-comparator").click();
  await expect(page.getByTestId("comparator-page")).toBeVisible();
  await page.getByTestId("comparator-monster").fill(monster);
  await page.getByTestId("config-weapon").first().fill(weapon);
  await expect(page.getByTestId("results-table")).toBeVisible();
}

test("coup exact et défense de quête : résultats, saisie manuelle refusée hors bornes, tout retrouvé après redémarrage", async () => {
  const dataDir = testData();
  const userDir = makeTempDir("mhapp-user-");
  let app = await launch(dataDir, userDir);
  try {
    const page = app.page;
    await openComparator(page, "Rathalos", VOLTO);
    await expect(page.getByTestId("result-move")).toHaveText("combinaison de référence");
    await expect(page.getByTestId("config-move").locator("option")).toHaveCount(4);
    const reference = await headValue(page);
    await page.getByTestId("config-move").selectOption(DOUBLE);
    await expect(page.getByTestId("result-move")).toHaveText("Double taille chargée");
    await expect.poll(() => headValue(page)).toBeCloseTo(reference * 2, 0);
    const single = await headValue(page);

    await page.getByTestId("comparator-quest").selectOption("mh4u:quest:2");
    await expect(page.getByTestId("comparator-defense-status")).toHaveText("défense de la quête");
    await expect(page.getByTestId("comparator-defense")).toHaveValue("0,7");
    await expect(page.getByTestId("results-defense")).toHaveText("défense de quête ×0,70");
    await expect.poll(() => headValue(page)).toBeCloseTo(single * 0.7, 0);

    await page.getByTestId("comparator-quest").selectOption("mh4u:quest:5");
    await expect(page.getByTestId("comparator-defense-status")).toHaveText("défense inconnue, saisis-la");
    await expect(page.getByTestId("comparator-defense")).toHaveValue("");
    await expect(page.getByTestId("results-defense")).toHaveCount(0);
    await expect.poll(() => headValue(page)).toBeCloseTo(single, 0);

    await page.getByTestId("comparator-defense").fill("0,5");
    await expect(page.getByTestId("comparator-defense-status")).toHaveText("valeur manuelle");
    await expect(page.getByTestId("results-defense")).toHaveText("défense de quête ×0,50 (valeur manuelle)");
    await expect.poll(() => headValue(page)).toBeCloseTo(single * 0.5, 0);
    for (const bad of ["3", "abc"]) {
      await page.getByTestId("comparator-defense").fill(bad);
      await expect(page.getByTestId("comparator-defense")).toHaveAttribute("aria-invalid", "true");
      await expect(page.getByTestId("results-defense")).toHaveText("défense de quête ×0,50 (valeur manuelle)");
    }
  } finally {
    await app.close();
  }
  app = await launch(dataDir, userDir);
  try {
    const page = app.page;
    await page.getByTestId("sidebar-comparator").click();
    await expect(page.getByTestId("comparator-monster")).toHaveValue("Rathalos");
    await expect(page.getByTestId("config-move")).toHaveValue(DOUBLE);
    await expect(page.getByTestId("result-move")).toHaveText("Double taille chargée");
    await expect(page.getByTestId("comparator-quest")).toHaveValue("mh4u:quest:5");
    await expect(page.getByTestId("comparator-defense")).toHaveValue("0,5");
    await expect(page.getByTestId("comparator-defense-status")).toHaveText("valeur manuelle");
    await expect(page.getByTestId("results-defense")).toHaveText("défense de quête ×0,50 (valeur manuelle)");
  } finally {
    await app.close();
  }
});

test("base de schéma 8 : combinaison de référence seulement, défense saisie à la main", async () => {
  const app = await launch(testData(SCHEMA_8));
  try {
    const page = app.page;
    await openComparator(page, "Rathalos", VOLTO);
    await expect(page.getByTestId("config-move").locator("option")).toHaveCount(1);
    await expect(page.getByTestId("result-move")).toHaveText("combinaison de référence");
    await page.getByTestId("comparator-quest").selectOption("mh4u:quest:2");
    await expect(page.getByTestId("comparator-defense-status")).toHaveText("défense inconnue, saisis-la");
    await page.getByTestId("comparator-defense").fill("0,8");
    await expect(page.getByTestId("results-defense")).toHaveText("défense de quête ×0,80 (valeur manuelle)");
  } finally {
    await app.close();
  }
});

test("vraie base : un coup de volto-hache remplace la combinaison de référence", async () => {
  const app = await launch(DATA);
  try {
    const page = app.page;
    await openComparator(page, "Tetsucabra féroce", "Casca Daora · Volto-hache");
    const before = (await headCell(page).textContent()) ?? "";
    await page.getByTestId("config-move").selectOption({ index: 1 });
    await expect(page.getByTestId("result-move")).not.toHaveText("combinaison de référence");
    await expect(headCell(page)).not.toHaveText(before);
  } finally {
    await app.close();
  }
});
```

Run (dans `app/`) : `npx playwright test tests/e2e/comparator-defense.spec.ts` → 3 tests PASS (la configuration compile d'abord l'appli en debug ; `E2E_SKIP_BUILD=1` saute la compilation si elle est déjà faite).

- [ ] **Step 3 : documentation**

`README.md`, section « ## Comparateur de dégâts » : remplacer les deux premiers paragraphes (« Accès : … » et « Limites … ») par :

```markdown
Accès : entrée « Comparateur » de la barre latérale, ou bouton « Comparer sur ce monstre » sur une fiche monstre. On choisit un monstre, son état et, si on veut, une quête où il apparaît : son multiplicateur de défense s'affiche et reste modifiable (de 0,1 à 2 ; « valeur manuelle » ; « défense inconnue, saisis-la » quand la quête n'a pas de donnée). Puis 1 à 4 configurations : une arme de corps à corps (coup — combinaison de référence par défaut ou n'importe quel coup de l'arme, groupé par mode —, tranchant, mécanique), un arc (niveau de charge, enrobage) ou une fusarbalète (munition avec sa capacité, nombre d'impacts), avec talents, objets et repas — seuls ceux qui s'appliquent à l'arme sont proposés. Le tableau donne les dégâts par partie : par coup moyen de la combinaison de référence ou pour le coup choisi en entier (tous ses impacts) au corps à corps, par tir complet pour les arcs et fusarbalètes (« par tir complet : N impacts »), distance critique atteinte sauf si la case « Hors distance critique » est cochée ; la défense de quête s'applique en dernier à tout (« défense de quête ×0,70 »). La meilleure case est en évidence et un détail du calcul s'ouvre au clic. Les configurations (coup compris) peuvent être enregistrées sous un nom et rechargées ; la dernière comparaison, sa quête et la défense saisie sont retrouvées au redémarrage. Depuis l'assembleur de build, « Envoyer au comparateur » accepte toutes les armes.

Limites (rappelées sous le tableau) : sans recharge de tranchant ; tir rapide et tir accroupi des fusarbalètes non comptés ; défense de quête connue seulement pour une partie des quêtes (sinon à saisir). Un nom de coup traduit faute de nom officiel porte « nom à confirmer ». Une munition ou un niveau de charge marqué « * » demande un talent (note affichée sous le choix). Les valeurs non confirmées portent un badge « estimation » ; c'est le cas du brut des fusarbalètes (correction ×1,3 légère, ×1,48 lourde). Une base de schéma 7 ou plus ancienne affiche « base à mettre à jour » pour les arcs et fusarbalètes ; une base de schéma 8 ou plus ancienne ne propose que la combinaison de référence et une défense saisie à la main.
```

et remplacer le paragraphe « Corriger un chiffre : … » par :

```markdown
Corriger un chiffre : modifier `pipeline/rules/mh4u.yaml` (chaque valeur a sa source ; coups : section `moves` ; tirs : sections `ranged_shots`, `ranged_coatings` et `ammo_corrections`) ou `pipeline/rules/mh4u-quest-mods.yaml` (défense de quête), recherches dans `docs/research/mh4u-coups-defense.md` et `docs/research/mh4u-tirs.md`, puis reconstruire la base : `.venv/Scripts/python -m pipeline build mh4u --offline`.
```

Dans la section « ## Tests », remplacer « Après le passage au schéma v8, la base doit être reconstruite » par « Après le passage au schéma v9, la base doit être reconstruite ».

`docs/roadmap.md`, ligne du sous-projet 9 : remplacer `| En cours (spec 2026-11-18) |` par `| ✅ Terminé (spec et plan 2026-11-18) |`.

Spec `docs/superpowers/specs/2026-11-18-coup-exact-defense-design.md`, ajouter à la fin (compléter la liste avec tout autre écart décidé pendant l'implémentation, notamment au point de contrôle de la Task 1 : couverture réelle de la défense, nombre d'exemples communautaires retenus) :

```markdown
## Écarts d'implémentation

- Coups dans `motion_values` (section `moves` de `mh4u.yaml`) : colonnes ajoutées `kind` (`combo` ou `move`), `mode_fr`, `sort_order` (ordre du fichier), `name_to_confirm` ; identifiants `mh4u:move:<id>`. Les 15 combinaisons gardent leur identifiant et leur marque de référence ; l'appli lit les coups à part (`loadMoves`).
- Un coup choisi se calcule en entier (somme de ses impacts, élément et dégâts fixes comptés à chaque impact) ; la combinaison de référence reste « par coup moyen » : aucun résultat existant ne change. Le titre de colonne dit ce qui est mesuré.
- Le coup choisi remplace aussi la combinaison imposée par une option (mode hache, extrait rouge, combo avec obus) ; les autres effets de l'option restent.
- Changer d'arme garde le coup : même type d'arme → coup conservé ; autre type ou coup disparu → combinaison de référence avec le message « Coup enregistré introuvable pour cette arme : combinaison de référence utilisée. ».
- Défense de quête : `pipeline/quest_mods.py` et table `quest_monster_mods` (clé liée à `quest_monsters`) ; contrôles en plus de la spec : couple en double, défense hors 0,1–2, vie ou attaque invalides, clé inconnue. Vie et attaque sont stockées mais pas affichées.
- Écran : la valeur saisie prime sur celle de la quête et vaut aussi sans quête ; changer de quête ou de monstre l'oublie ; bouton « Valeur de la quête ». Quête sans donnée : facteur 1 tant que rien n'est saisi. Liste : toutes les quêtes où figure le monstre (intrus marqués), Guilde, Caravane, Événement puis étoiles ; quêtes absentes de la version française masquées sauf option.
- Format enregistré : `moveId` (configuration), `questId` et `manualDefense` (écran), facultatifs ; une valeur mal formée est oubliée avec le message habituel de réglages corrigés.
- Base de schéma 8 ou plus ancienne : sélecteur de coup réduit à la combinaison de référence, quêtes listées sans défense (saisie manuelle).
```

- [ ] **Step 4 : vérification complète et commit**

Run : `.venv/Scripts/python -m pytest -q` ; dans `app/` : `npm test`, `npm run typecheck`, `npm run test:e2e` → tout passe.

```bash
git add app/tests README.md docs/roadmap.md docs/superpowers/specs/2026-11-18-coup-exact-defense-design.md
git commit -m "test: coup exact et défense de quête sur la vraie base et de bout en bout ; documentation

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

## Couverture de la spec (auto-relecture)

| Spec | Tâche |
|---|---|
| Objectif : coup exact parmi toutes les valeurs de mouvement ; défense de la quête sur tous les dégâts, corps à corps et distance | 1, 2, 4, 5, 6 |
| 1. Recherche : coups des 11 types (nom FR ou « à confirmer », valeurs, impacts, type de dégâts, particularités), sources, contradictions | 1 (Steps 1 à 5) |
| 1. Recherche : défense par couple quête × monstre, vie et attaque si données ; couple non trouvé sans valeur ; point d'arrêt joueur | 1 (Steps 3, 7) |
| 1. Stockage : `motion_values` complétée (source, estimé, ordre d'affichage, mode), 15 combinaisons gardées et par défaut | 2 (Steps 3, 4), 3, 5 |
| 1. Stockage : `mh4u-quest-mods.yaml` (source par entrée), `quest_monster_mods`, schéma v9 | 1, 2 |
| 1. Contrôles : quête ou monstre inconnus, couple absent, valeur sans source → échec du build | 2 (`test_quest_mods.py`, `test_rules.py`) |
| 2. Coup isolé à la place de la référence ; impacts d'un coup multiple additionnés | 4 |
| 2. Défense : facteur final sur brut, élémentaire et fixe, corps à corps et distance ; 1 sans quête | 4 (`applyDefense`), 5 |
| 3. En-tête : quête parmi celles du monstre, multiplicateur affiché et modifiable, « valeur manuelle », « défense inconnue, saisis-la », 0,1 à 2 | 3, 5, 6 |
| 3. Colonne : sélecteur « Coup » (« Combinaison de référence (défaut) » puis coups groupés par mode) ; tranchant, talents, option inchangés | 5, 6 |
| 3. Résultats : titre de colonne = coup choisi ; ligne « défense de quête ×0,70 » | 5, 6 |
| 3. Enregistrement : coup dans les configurations ; quête et valeur saisie à l'écran ; anciens réglages lisibles | 5, 6 |
| 4. Architecture : pipeline, `LIRE_LES_DONNEES.md`, bases v5 à v9, comportement réduit sans les données, calcul commun, format compatible | 2, 3, 4, 5 |
| 5. Coup disparu ou arme changée → référence avec un message | 4 (`pickMove`), 5 |
| 5. Quête sans donnée → « défense inconnue », saisie ; saisie hors 0,1–2 ou non numérique refusée, champ rouge, dernière valeur gardée | 5, 6 |
| 5. Base sans les nouvelles données → comportement réduit sans plantage | 2 (`gameDb.test.ts`), 3, 6 (e2e schéma 8) |
| 6. Pipeline : import, sources obligatoires, références inconnues et couples absents refusés | 2 |
| 6. Calcul : coup isolé, coup à plusieurs impacts, défense sur brut, élémentaire et fixe en corps à corps et à distance, 2 exemples communautaires si trouvés | 1 (exemples), 4 |
| 6. Vraie base : chaque type a sa liste de coups ; une quête connue donne le bon multiplicateur | 2 (`test_real_mh4u.py`), 6 (`realDb.test.ts`) |
| 6. Bout en bout : coup → résultats différents ; quête → multiplicateur ; saisie manuelle ; tout retrouvé après redémarrage | 6 |
