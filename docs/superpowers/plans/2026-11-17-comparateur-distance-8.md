# Comparateur : arcs et fusarbalètes (sous-projet 8) — Plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Le comparateur de dégâts accepte les arcs, fusarbalètes légères et fusarbalètes lourdes : munition (avec capacité) et nombre d'impacts pour une fusarbalète, niveau de charge et enrobage pour un arc, case « hors distance critique », talents limités à ceux qui s'appliquent au tir ; le tableau donne les dégâts d'un tir complet par partie (« par tir complet : N impacts »), y compris à côté d'une arme de corps à corps ; l'assembleur envoie aussi les builds d'arc et de fusarbalète.

**Architecture:** Une recherche (agent dédié) complète `pipeline/rules/mh4u.yaml` : multiplicateurs d'affichage des armes à distance, constantes `critical_distance`, `bow_charge`, `ranged_star_note`, sections `ranged_shots` (37 munitions + 15 tirs d'arc) et `ranged_coatings` (8 enrobages), portée `scope` des modificateurs et talents de tir (effets `shot_mult`, `shot_groups`, `fixed_mult`), plus 2 ou 3 exemples communautaires recalculés (`app/tests/fixtures/ranged-community.json`). Le pipeline passe au schéma v8 : `pipeline/ranged.py` lit les chaînes GHS des armes (`weapons.extra.ammo`, `charges`, `coatings`), contrôle les règles de tir et écrit `ranged_shots`, `ranged_coatings` et les tables de liaison `weapon_shots`, `weapon_coatings` ; `modifiers` gagne la colonne `scope`. L'appli (bases v5 à v8) lit ces règles avec celles du comparateur (`DamageRules.ranged`, `null` sur une base ancienne), un module pur `app/src/domain/rangedDamage.ts` calcule un tir complet en réutilisant les fonctions communes extraites du calcul existant (`app/src/domain/damageCommon.ts`), et la colonne de configuration du comparateur s'adapte au type d'arme ; le format enregistré des configurations gagne un champ facultatif `ranged`.

**Tech Stack:** Python 3.14, sqlite3, PyYAML, pytest (`.venv`) ; Tauri 2, React 19, TypeScript 6, Vitest 5, Playwright 1.65 (WebView2 CDP), `node:sqlite` dans les tests.

**Spec :** [docs/superpowers/specs/2026-11-17-comparateur-distance-design.md](../specs/2026-11-17-comparateur-distance-design.md).

## Global Constraints

- Ne jamais commiter `.superpowers/`, `data/` ni `pipeline/sources/`.
- Chaque message de commit se termine par `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Messages de commit et textes de l'interface en français, avec les noms de la version française du jeu.
- Accès à Kiranico et aux sites communautaires : mis en cache, au moins 1 s entre requêtes, usage personnel, aucun contournement de protection anti-robot.
- Paramètres SQL de la forme `?1`, `?2`… (appli et nouveau code Python).
- L'appli ne lit que la base de jeu, jamais les fichiers du pipeline.
- Une ancienne base (schéma 5, 6 ou 7, sans tables de tir) affiche « base à mettre à jour » pour les arcs et fusarbalètes dans le comparateur, sans planter ; le corps à corps et le reste de l'appli fonctionnent.
- Une configuration enregistrée avant ce sous-projet est lue sans changement (champ `ranged` absent = choix par défaut).
- Windows, Git Bash (syntaxe POSIX). Python : `.venv/Scripts/python` depuis la racine. Commandes npm dans `app/`. Si `npm` n'est pas dans le PATH : `export PATH="/c/Program Files/nodejs:$PATH"`. Si `cargo` n'est pas dans le PATH (e2e) : `export PATH="/c/Users/Pierre Roche/.cargo/bin:$PATH"`.
- `app/tests/fixtures/test.game.db` est versionnée et régénérée par `.venv/Scripts/python -m pipeline build-fixture app/tests/fixtures/test.game.db`.
- Les tests du pipeline utilisent de petits YAML de test (`pipeline/tests/fixtures/rules_mini.yaml` ou des règles modifiées en mémoire), jamais le contenu de la recherche.

## Constat préalable (à connaître avant la Task 1)

Relevés faits sur `data/mh4u.game.db` (schéma 7) et le cache Kiranico FR, sans réseau :

- **456 armes à distance** : 164 arcs, 161 fusarbalètes légères, 131 lourdes. Les arcs ont `extra.charges` (toujours 4 niveaux au plus, ex. « Rapid L1|Rapid L1|Rapid L2|Spread L2* ») et `extra.coatings` (8 emplacements fixes `Power|Poison|Para|Sleep|C. Range|Paint|Exhaust|Blast`, « - » = absent ; tous les arcs ont au moins « Paint »). Les fusarbalètes ont `extra.ammo` (« Normal1 4|Pierce1 2*|… », ordre fixe, munitions absentes omises) et `extra.special_ammo` (tir rapide ou accroupi, hors périmètre).
- **Libellés à couvrir** : 15 tirs d'arc (`Rapid`, `Spread`, `Pierce`, niveaux L1 à L5), 8 enrobages, 37 munitions une fois la munition Dragon reconnue.
- **GHS libelle « Blast » deux munitions différentes.** La première, rangée avant `Tranq` (56 armes), est la munition **Dragon** : pour l'Asservisseur Fatalis (`mh4u:weapon:7159`), GHS écrit « Freeze 4|Blast 3|Tranq 2|…|Slicing 2*|Blast 2|… » et Kiranico donne `dragon: "3"`, `slime: "2"` (munition explosive). La seconde, rangée après `Slicing` (288 armes), est la munition **explosive**. Règle du pipeline : un « Blast » placé avant toute munition `Tranq`, `Paint`, `Demon`, `Armor` ou `Slicing` et suivi de l'une d'elles (ou d'un autre « Blast ») est Dragon ; sinon, s'il n'est pas déjà après elles, il est ambigu et fait échouer le build (aucun cas dans les données).
- **Une capacité illisible** : `mh4u:weapon:7063` (Bouclier vert) a « Exhaust2 ^ ». Le pipeline garde la munition avec une capacité inconnue (`NULL`) et un avertissement « Tirs » dans le rapport.
- **`*` dans GHS = parenthèses dans Kiranico** pour les fusarbalètes (ex. `pierce_1: "(3)"`). Comparaison automatique (Task 1, Step 1) : 292 fusarbalètes comparées, 41 écarts, tous sur 8 armes (Briseur explosif +, Cerisier impérial, Fleur impériale, Krasnojarsk le Dément, Long feu de reine, Long vol de reine, Scion de reine, Tetsu Pyrothéose). Kiranico ne marque pas le niveau de charge « * » des arcs. Le sens exact du « * » (talent nécessaire) est une question de la recherche ; l'appli l'affiche par la constante `ranged_star_note`.
- **Multiplicateurs d'affichage** (Kiranico, champ `weapontype.modifier` des pages de liste en cache) : fusarbalète légère 1.3, lourde 1.5, arc 1.2 (ex. Fusarbalète croix 104 = 80 × 1.3).
- **Noms français** des munitions et enrobages (objets Kiranico FR) : « Munit. normale NV1–3 », « Balle perçante NV1–3 », « Grenaille NV1–3 », « Antiblindage NV1–3 » (Crag), « Fragmentation NV1–3 » (Clust), « Munition de feu / aquatique / de foudre / de glace / anti-dragon », « Munition tranchante », « Munition explosive » (Blast), « Feu de wyverne », « Guérison NV1–2 », « Toxique NV1–2 », « Paralysant NV1–2 », « Somnifère NV1–2 », « Léthargique NV1–2 », « Munition démoniaque », « Munition défensive », « Paintball », « Tranquillisant » ; fioles : « Fiole de force / poison / paralysie / sommeil / combat / peinture / faiblesse », « Fiole explosive ». La spec parle d'« Explosive 1–3 » pour les munitions Crag : le jeu français les nomme « Antiblindage » ; le test « Explosive à dégâts fixes » de la spec (§6) porte donc sur une munition Antiblindage.
- **Talents de tir** de la vraie base : `mh4u:skill:123` « Normale/Rapide + », `124` « Perçante/Perç.+ », `125` « Plomb/Dispers. + », `108` « Bombardier », `122` « Munitions + » (chargement, sans effet sur les dégâts), `130`–`138` (« Expert munition »… : chargement seulement).
- **Défense de quête** : le calcul du corps à corps n'applique aucun multiplicateur de défense (prévu au sous-projet 9). Le tir suit les mêmes règles communes : attaque réelle, ordre des multiplications, état du monstre ; pas de défense de quête.

## Modèle des règles de tir (référence pour toutes les tâches)

Identifiants fixés par ce plan (YAML `id` → base `mh4u:shot:<id>` / `mh4u:coating:<id>`) :

| Classe | Libellé GHS (`ghs`) | `id` |
|---|---|---|
| bowgun | `Normal1`, `Normal2`, `Normal3` | `normal_1`, `normal_2`, `normal_3` |
| bowgun | `Pierce1`–`3`, `Pellet1`–`3`, `Crag1`–`3`, `Clust1`–`3` | `pierce_1`… `pellet_1`… `crag_1`… `clust_1`… |
| bowgun | `Recov1`–`2`, `Poison1`–`2`, `Para1`–`2`, `Sleep1`–`2`, `Exhaust1`–`2` | `recov_1`… `poison_1`… `para_1`… `sleep_1`… `exhaust_1`… |
| bowgun | `Flaming`, `Water`, `Thunder`, `Freeze`, `Dragon` (écrit « Blast » par GHS, voir ci-dessus) | `flaming`, `water`, `thunder`, `freeze`, `dragon` |
| bowgun | `Tranq`, `Paint`, `Demon`, `Armor`, `Slicing`, `Blast`, `WyvernFire` | `tranq`, `paint`, `demon`, `armor`, `slicing`, `blast`, `wyvernfire` |
| bow | `Rapid L1`–`L5`, `Spread L1`–`L5`, `Pierce L1`–`L5` | `bow_rapid_1`… `bow_spread_1`… `bow_pierce_1`… |
| enrobage | `Power`, `Poison`, `Para`, `Sleep`, `C. Range`, `Paint`, `Exhaust`, `Blast` | `power`, `poison`, `para`, `sleep`, `close_range`, `paint`, `exhaust`, `blast` |

Format YAML (ajouts à `pipeline/rules/mh4u.yaml`, mêmes clés `ref` et `estimate` que le reste du fichier ; les valeurs de l'exemple illustrent le format, la recherche n'écrit que des valeurs sourcées) :

```yaml
constants:
  display_multiplier:            # valeur existante complétée : bow, light_bowgun, heavy_bowgun
    value: {great_sword: 4.8, …, bow: 1.2, light_bowgun: 1.3, heavy_bowgun: 1.5}
  critical_distance:             # multiplicateur du brut en distance critique (inside) et hors distance critique (outside)
    value: {inside: 1.0, outside: 0.8}
    ref: "…"
  bow_charge:                    # arc : multiplicateurs par niveau de charge 1 à 4, brut et élément
    value: {raw: [0.4, 1.0, 1.5, 1.85], element: [0.7, 0.85, 1.0, 1.125]}
    ref: "…"
    estimate: true
  ranged_star_note:              # sens du « * » de GHS, texte affiché sous le choix concerné
    value: {bow: "…", bowgun: "…"}
    ref: "…"

modifiers:
  # scope : melee | ranged | both (absent = both). Tranchant +1 : melee.
  - {id: sharpness_plus_1, kind: skill, skill_id: "mh4u:skill:21", …, scope: melee, …}
  - {id: normal_up, kind: skill, skill_id: "mh4u:skill:123", name_fr: "Normale/Rapide +", group: normal_up, rank: 1,
     scope: ranged, effects: {shot_mult: 1.1, shot_groups: [normal]}, ref: "…"}

ranged_shots:                    # une entrée par libellé du tableau ci-dessus
  - id: normal_2
    weapon_class: bowgun         # bowgun (fusarbalètes légères et lourdes) ou bow (arcs)
    ghs: Normal2                 # libellé de weapons.extra.ammo (fusarbalète) ou de weapons.extra.charges sans « * » (arc)
    name_fr: "Munit. normale NV2"
    group: normal                # normal | pierce | pellet | crag | clust | slicing | element | status | support | special
    hits:                        # composantes d'un tir complet ; [] = aucun dégât (soutien, statut seul)
      - {count: 1, mv: 12}       # count : impacts ; mv : valeur de mouvement brute ; fixed : dégâts fixes par impact
    critical_distance: true      # true : constante critical_distance ; false : sans effet ; ou {inside, outside} propre au tir
    ref: "…"
  - id: flaming
    weapon_class: bowgun
    ghs: Flaming
    name_fr: "Munition de feu"
    group: element
    hits: [{count: 1, mv: 5, element: {type: fire, mode: fixed, value: 45}}]
    ref: "…"
    estimate: true
  - id: bow_rapid_3
    weapon_class: bow
    ghs: "Rapid L3"
    name_fr: "Rapide NV3"
    group: normal
    hits:
      - {count: 1, mv: 12, element: {mode: weapon, value: 1.0}}
      - {count: 1, mv: 4, element: {mode: weapon, value: 0.5}}
      - {count: 1, mv: 3, element: {mode: weapon, value: 0.5}}
    ref: "…"

ranged_coatings:
  - {id: power, ghs: Power, name_fr: "Fiole de force", effects: {raw_mult: 1.5}, ref: "…"}
  - {id: poison, ghs: Poison, name_fr: "Fiole de poison", effects: {}, ref: "…"}   # {} = sans effet sur les dégâts
```

Composante `hits` : clés `count` (entier ≥ 1, obligatoire), `mv` (≥ 0, défaut 0), `fixed` (≥ 0, défaut 0), `element` (facultatif) = `{type, mode, value}` avec `mode` : `fixed` (élément réel par impact, × hitzone élémentaire), `attack` (attaque réelle × `value`, × hitzone élémentaire), `weapon` (arc seulement, sans `type` : élément de l'arc × `value`). Effets de modificateur ajoutés : `shot_mult` (× brut des tirs dont le groupe est dans `shot_groups`, tous si `shot_groups` est absent), `shot_groups` (liste de groupes), `fixed_mult` (× dégâts fixes des mêmes tirs). Effets d'enrobage : `raw_mult`, `element_mult`.

## Formules du calcul de tir (référence)

Pour une arme à distance, un tir retenu (munition ou niveau de charge `n`), une partie de hitzone de tir `shot` :

- Attaque réelle, affinité, facteur critique, Point faible (sur la hitzone `shot`), plafond `element_mult_cap` : fonctions communes du corps à corps (`app/src/domain/damageCommon.ts`), modificateurs filtrés par portée (`scope` ≠ `melee`).
- Distance `d` = 1 si le tir a `critical_distance: false`, sinon `inside` (ou `outside` si la case « hors distance critique » est cochée) du tir ou de la constante.
- Brut d'une composante = `count` × attaque × `mv`/100 × facteur critique × hitzone `shot`/100 × `d` × `raw_mult` de l'enrobage × produit des `shot_mult` × `bow_charge.raw[n − 1]` (arc).
- Élément d'une composante : `fixed` → `value` × plafond des `element_mult` ; `attack` → attaque × `value` × plafond des `element_mult` ; puis × hitzone de l'élément /100. `weapon` (arc) → `value` × moyenne, sur les emplacements d'élément de l'arc, de (élément réel de l'arc comme au corps à corps × hitzone /100). Dans les trois cas × `element_mult` de l'enrobage × `bow_charge.element[n − 1]` (arc).
- Fixe d'une composante = `count` × `fixed` × produit des `fixed_mult` (sans hitzone, distance, ni critique).
- Tir complet = somme des composantes ; fusarbalète : le nombre d'impacts choisi remplace le `count` de la première composante ; « N impacts » = somme des `count`.
- Pas de multiplicateur de défense de quête (comme le corps à corps).

## Carte des fichiers

| Fichier | Rôle |
|---|---|
| `pipeline/rules/mh4u.yaml` | règles de tir (recherche) |
| `docs/research/mh4u-tirs.md` | rapport de recherche |
| `app/tests/fixtures/ranged-community.json` | exemples communautaires recalculés (recherche, lus par les tests) |
| `pipeline/schema/game_schema.sql`, `pipeline/schema/__init__.py` | schéma v8 |
| `pipeline/ranged.py` | lecture des chaînes GHS, contrôles et écriture des tirs |
| `pipeline/rules.py` | chargement des sections de tir, portée des modificateurs, appel de `pipeline/ranged.py` |
| `pipeline/fixture_db.py`, `pipeline/tests/fixtures/rules_mini.yaml` | armes à distance et règles de tir de la base de test |
| `pipeline/tests/test_ranged.py` (+ `test_schema.py`, `test_fixture_db.py`, `test_real_mh4u.py`) | tests du pipeline |
| `pipeline/schema/LIRE_LES_DONNEES.md` | contrat des données (§8, §11) |
| `app/src/data/gameDb.ts`, `app/scripts/prepare-game-db.mjs` | schémas 5 à 8 acceptés |
| `app/src/data/queries/rangedRules.ts`, `app/src/data/queries/damageRules.ts`, `app/src/data/queries/weapon.ts` | lecture des règles de tir, portée, munitions d'une arme, liste du comparateur, hitzone de tir |
| `app/src/domain/damageTypes.ts`, `app/src/domain/damageCommon.ts`, `app/src/domain/damage.ts`, `app/src/domain/modifierStack.ts`, `app/src/domain/rangedDamage.ts` | calcul pur |
| `app/src/domain/comparatorState.ts`, `app/src/domain/buildToComparator.ts` | format enregistré, envoi depuis l'assembleur |
| `app/src/modules/comparator/*`, `app/src/modules/builds/ResultPanel.tsx` | écran |
| `app/tests/unit/rangedQueries.test.ts`, `app/tests/unit/rangedDamage.test.ts` (+ tests existants mis à jour), `app/tests/unit/realDb.test.ts`, `app/tests/e2e/comparator-ranged.spec.ts` | tests |
| `README.md`, `docs/roadmap.md`, spec | documentation |

---

### Task 1 : Recherche des règles de tir (agent dédié)

**Files:**
- Modify: `pipeline/rules/mh4u.yaml`
- Create: `docs/research/mh4u-tirs.md`, `app/tests/fixtures/ranged-community.json`
- Outils jetables (non commités, `pipeline/sources/` est ignoré) : `pipeline/sources/mh4u/research/extract_tirs.py`, `pipeline/sources/mh4u/research/check_tirs_yaml.py`, `pipeline/sources/mh4u/research/fetch.py` (existe déjà), `pipeline/sources/mh4u/research/kiranico_get.py` (existe déjà)

**Interfaces:**
- Consumes: base de jeu actuelle `data/mh4u.game.db` (schéma 7), cache Kiranico FR `pipeline/sources/mh4u/kiranico/`.
- Produces: les ajouts YAML au format de la section « Modèle des règles de tir » (identifiants du tableau, lus par la Task 2), le rapport, et `app/tests/fixtures/ranged-community.json` au format ci-dessous (lu par la Task 4).

Format exact de `app/tests/fixtures/ranged-community.json` (2 ou 3 objets ; un exemple = un calcul publié par une source communautaire, recalculé avec ce modèle ; toutes les valeurs viennent de la source ou de `mh4u.yaml`) :

```json
[
  {
    "title": "Munit. normale NV2, fusarbalète légère 260 d'attaque, tête (tir 50)",
    "source": "https://… (section ou ligne précise)",
    "weaponType": "light_bowgun",
    "displayAttack": 260,
    "affinity": 0,
    "weaponElements": [],
    "displayMultiplier": 1.3,
    "shot": {"weaponClass": "bowgun", "group": "normal", "criticalDistance": true,
             "hits": [{"count": 1, "mv": 12, "element": null, "fixed": 0}]},
    "chargeLevel": null,
    "coating": null,
    "criticalDistance": {"inside": 1.0, "outside": 0.8},
    "bowCharge": {"raw": [0.4, 1.0, 1.5, 1.85], "element": [0.7, 0.85, 1.0, 1.125]},
    "critMultiplier": 1.25,
    "elementDivisor": 10,
    "modifiers": [{"effects": {"attack_add": 10}}],
    "outOfRange": false,
    "hitzone": {"shot": 50, "fire": 20},
    "expectedTotal": 12.6,
    "tolerance": 0.5
  }
]
```

`weaponElements` : `[{"type": "fire", "value": 200, "awaken": false}]` (valeurs affichées) ; `chargeLevel` : 1 à 4 pour un arc, `null` sinon ; `coating` : `{"raw_mult": …, "element_mult": …}` ou `null` ; `hitzone` : valeurs de la partie (clés `shot`, `fire`, `water`, `thunder`, `ice`, `dragon`, absentes = 0) ; `tolerance` couvre les arrondis de la source (le jeu tronque chaque impact).

- [ ] **Step 1 : relever les libellés et comparer avec Kiranico (aucune requête réseau)**

Créer `pipeline/sources/mh4u/research/extract_tirs.py` :

```python
"""Libellés de tir des armes (base de jeu) comparés à Kiranico FR en cache, sans réseau → tirs_ghs.json."""
import json
import re
import sqlite3
import sys
from collections import Counter
from pathlib import Path

ROOT = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(__file__).resolve().parents[4]
sys.path.insert(0, str(ROOT))
from pipeline.kiranico.client import KiranicoClient  # noqa: E402

LATE = ("Tranq", "Paint", "Demon", "Armor", "Slicing")
COATING_IDS = {"Power": "power", "Poison": "poison", "Para": "para", "Sleep": "sleep", "C. Range": "close_range",
               "Paint": "paint", "Exhaust": "exhaust", "Blast": "blast"}
KIRANICO_AMMO = {f"{k}_{i}": f"{k.capitalize()}{i}" for k in ("normal", "pierce", "pellet", "crag", "clust") for i in (1, 2, 3)}
KIRANICO_AMMO |= {f"{k}_{i}": f"{k.capitalize()}{i}" for k in ("poison", "para", "sleep", "exhaust") for i in (1, 2)}
KIRANICO_AMMO |= {"recov1": "Recov1", "recov2": "Recov2", "flaming": "Flaming", "water": "Water", "thunder": "Thunder",
                  "freeze": "Freeze", "dragon": "Dragon", "tranq": "Tranq", "paint": "Paint", "demon": "Demon",
                  "armor": "Armor", "slicing": "Slicing", "slime": "Blast", "wyvernfire": "WyvernFire"}
NAME = re.compile(r'"local_name":"((?:[^"\\]|\\.)*)","link":"https:\\/\\/kiranico\.com\\/fr\\/mh4u\\/arme\\/')
ITEM = re.compile(r'"local_name":"((?:[^"\\]|\\.)*)","link":"https:\\/\\/kiranico\.com\\/(?:index\.php\\/)?fr\\/mh4u\\/article\\/'
                  r'[^"]*","pivot":\{"weapon_id":\d+,"item_id":\d+,"capacity"')


def parse_ammo(text):
    """Même règle que le pipeline : un « Blast » rangé avant Tranq/Paint/Demon/Armor/Slicing est la munition Dragon."""
    tokens = [t.strip() for t in (text or "").split("|") if t.strip()]
    names = [t.rsplit(" ", 1)[0] for t in tokens]
    out, late = [], False
    for i, token in enumerate(tokens):
        name, cap = token.rsplit(" ", 1)
        if name == "Blast" and not late and any(n in LATE or n == "Blast" for n in names[i + 1:]):
            name = "Dragon"
        late = late or name in LATE
        out.append((name, cap.rstrip("*"), cap.endswith("*")))
    return out


def shot_id(cls, label):
    if cls == "bow":
        kind, level = label.split(" L")
        return f"bow_{kind.lower()}_{level}"
    m = re.fullmatch(r"([A-Za-z]+)(\d?)", label)
    return m.group(1).lower() + (f"_{m.group(2)}" if m.group(2) else "")


game = sqlite3.connect(ROOT / "data" / "mh4u.game.db")
rows = game.execute("SELECT id, name_fr, weapon_type, extra FROM weapons "
                    "WHERE weapon_type IN ('bow', 'light_bowgun', 'heavy_bowgun') ORDER BY id").fetchall()
labels, starred, examples, ghs_by_name = Counter(), Counter(), {}, {}
for wid, name, wtype, extra in rows:
    e = json.loads(extra or "{}")
    if wtype == "bow":
        for i, tok in enumerate(t.strip() for t in (e.get("charges") or "").split("|") if t.strip()):
            key = ("bow", tok.rstrip("*"))
            labels[key] += 1
            starred[key] += tok.endswith("*")
            examples.setdefault(key, f"{wid} {name} (niveau {i + 1})")
        for c in (e.get("coatings") or "").split("|"):
            if c.strip() and c.strip() != "-":
                labels[("coating", c.strip())] += 1
    else:
        parsed = parse_ammo(e.get("ammo"))
        ghs_by_name[name] = {n: (cap, star) for n, cap, star in parsed}
        for n, cap, star in parsed:
            labels[("bowgun", n)] += 1
            starred[("bowgun", n)] += star
            examples.setdefault(("bowgun", n), f"{wid} {name}")

client = KiranicoClient(ROOT / "pipeline" / "sources" / "mh4u" / "kiranico", offline=True)
decoder = json.JSONDecoder()
mismatches, compared, items = [], 0, set()
for path in ("/fr/mh4u/arme/fusarbaleteleger", "/fr/mh4u/arme/fusarbaletelourd", "/fr/mh4u/arme/arc"):
    page = client.get(path)
    items |= {json.loads(f'"{m.group(1)}"') for m in ITEM.finditer(page)}
    for m in re.finditer(r'"weaponbowgunconfigs":', page):
        cfg, _ = decoder.raw_decode(page, m.end())
        names = list(NAME.finditer(page, 0, m.start()))
        if not cfg or not names:
            continue
        name = json.loads(f'"{names[-1].group(1)}"')
        ghs = ghs_by_name.get(name)
        if ghs is None:
            mismatches.append(f"{name} : absente de la base de jeu")
            continue
        compared += 1
        for key, label in KIRANICO_AMMO.items():
            value = str(cfg.get(key) if cfg.get(key) is not None else "0")
            cap, star = value.strip("()"), value.startswith("(")
            g = ghs.get(label)
            if g is None and cap == "0":
                continue
            if g is None or g[0] != cap or g[1] != star:
                mismatches.append(f"{name} {label} : Kiranico {value}, GHS {g}")

out = {
    "labels": [{"kind": k, "ghs": n, "weapons": c, "starred": starred[(k, n)], "example": examples.get((k, n)),
                "id": COATING_IDS.get(n) if k == "coating" else shot_id(k, n)} for (k, n), c in sorted(labels.items())],
    "shot_ids": {f"{k}:{n}": shot_id(k, n) for (k, n) in sorted(labels) if k != "coating"},
    "coating_ids": {n: COATING_IDS[n] for (k, n) in sorted(labels) if k == "coating"},
    "kiranico_compared": compared,
    "kiranico_mismatches": mismatches,
    "kiranico_item_names_fr": sorted(items),
}
target = Path(sys.argv[2]) if len(sys.argv) > 2 else Path(__file__).with_name("tirs_ghs.json")
target.write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8")
count = Counter(k for k, _ in labels)
print(f"{count['bowgun']} munitions, {count['bow']} tirs d'arc, {count['coating']} enrobages ; "
      f"Kiranico : {compared} fusarbalètes comparées, {len(mismatches)} écart(s) -> {target}")
```

Run: `.venv/Scripts/python -I pipeline/sources/mh4u/research/extract_tirs.py`
Expected : `37 munitions, 15 tirs d'arc, 8 enrobages ; Kiranico : 292 fusarbalètes comparées, 41 écart(s) -> …tirs_ghs.json`. `tirs_ghs.json` liste chaque libellé (nombre d'armes, nombre d'étoiles, arme d'exemple, identifiant attendu), les écarts Kiranico et les 45 noms français d'objets de munition et de fiole.

- [ ] **Step 2 : Kiranico d'abord (cache, puis requêtes polies)**

Lire en priorité le cache : pages de liste FR (`/fr/mh4u/arme/fusarbaleteleger`, `/fr/mh4u/arme/fusarbaletelourd`, `/fr/mh4u/arme/arc`) et pages d'objets de munition (`/fr/mh4u/article/…`, liens présents dans `tirs_ghs.json` via les pages de liste). Pour une page absente du cache (ex. `/en/mh4u/wiki/weapons`, déjà citée par `mh4u.yaml` pour les valeurs de mouvement, sections Bow et Bowguns ; pages d'objets de munition ; pages d'arc), utiliser l'outil existant, qui passe par le client du pipeline (cache disque + 1 s entre requêtes) :

Run (exemple) : `.venv/Scripts/python -I pipeline/sources/mh4u/research/kiranico_get.py /en/mh4u/wiki/weapons /fr/mh4u/article/munit.-normale-nv2`
Expected : un chemin de fichier en cache par page, ou une ligne « inaccessible : … » (ne pas insister).

- [ ] **Step 3 : sources communautaires, poliment**

Lire chaque page hors Kiranico avec l'outil existant `pipeline/sources/mh4u/research/fetch.py` (cache disque, 1 s d'attente avant chaque requête, agent « usage personnel ») : `.venv/Scripts/python -I pipeline/sources/mh4u/research/fetch.py <url> [<url>…]`. Trouver les URL par recherche web : guides de formule des dégâts MH4U (bowguns, bow), tableaux de munitions MH4U (valeurs de mouvement, impacts, éléments), wikis (Monster Hunter Wiki, モンスターハンター大辞典 Wiki* sections MH4(G), déjà cité par `mh4u.yaml`), calculateurs MH4U publiés (ex. MH4U-Tool, déjà cité). Une page refusée (403, 429, vérification anti-robot) : ne rien contourner, noter « inaccessible » dans le rapport.

Questions à instruire (chacune doit avoir une réponse dans le rapport : trouvé, non trouvé ou contradictoire) :
1. Les 37 munitions (`tirs_ghs.json`, `kind: bowgun`) : valeur de mouvement par impact, nombre d'impacts par défaut, composantes fixes (Antiblindage, Fragmentation, Tranchante, Feu de wyverne…), élément (type, `fixed` ou `attack`, valeur), groupe, effet de la distance critique ; nom français (objets Kiranico).
2. Les 15 tirs d'arc : flèches par niveau (valeurs de mouvement, part d'élément de chaque flèche) ; nom français (« Rapide NV1 »… selon Kiranico FR ou un wiki francophone).
3. Multiplicateurs de niveau de charge de l'arc (brut et élément, niveaux 1 à 4) → `bow_charge`.
4. Les 8 enrobages : effet chiffré sur les dégâts (brut, élément ; « {} » si seulement statut ou utilitaire) ; nom français (fioles Kiranico).
5. Distance critique : multiplicateur dedans et dehors, par défaut et par type de tir s'il diffère → `critical_distance` et `critical_distance` des tirs.
6. Sens du « * » de GHS (parenthèses de Kiranico) pour les fusarbalètes et pour le dernier niveau de charge des arcs → `ranged_star_note` (texte français affiché tel quel).
7. Munition « Blast » de GHS : confirmer avec Kiranico que la première est Dragon (Step 1) et la seconde la munition explosive.
8. Talents : « Normale/Rapide + » (123), « Perçante/Perç.+ » (124), « Plomb/Dispers. + » (125) — multiplicateur et tirs concernés (`shot_groups`) ; « Bombardier » (108) sur les dégâts fixes des munitions (`fixed_mult`, groupes) ; attaque élémentaire et Élémentaire + sur les munitions élémentaires et l'élément des arcs ; pour **chaque modificateur existant** de `mh4u.yaml`, sa portée (`scope`) : Tranchant +1 est `melee` ; les autres `both` sauf source contraire.
9. Bouclier vert (`mh4u:weapon:7063`), « Exhaust2 ^ » : capacité selon Kiranico (rapport seulement ; le pipeline garde une capacité inconnue).
10. Les 41 écarts Kiranico/GHS du Step 1 (8 armes) : lequel croire, pour la décision du joueur (aucune correction appliquée par cette tâche).
11. Hors périmètre, à mentionner seulement : tir rapide et tir accroupi (`special_ammo`), recul, rechargement.

Une valeur lue telle quelle pour MH4U (ou MH4G si la source dit identique) : `estimate` absent ; déduite, d'un autre jeu ou approximative : `estimate: true` et la raison dans `ref`. Un tir dont aucune source ne donne les dégâts reste dans le YAML (le build l'exige) avec ses meilleures valeurs, `estimate: true` et la raison dans `ref`.

- [ ] **Step 4 : écrire le YAML et les exemples, puis les contrôler**

Écrire dans `pipeline/rules/mh4u.yaml` : les trois multiplicateurs d'affichage, les trois constantes, `scope` sur les modificateurs concernés, les modificateurs `normal_up`, `pierce_up`, `pellet_up` (et `bomb_boost` pour le talent 108 si la source chiffre l'effet), les sections `ranged_shots` (52 entrées) et `ranged_coatings` (8 entrées), au format de la section « Modèle des règles de tir », avec en-tête de section citant les sources principales comme le reste du fichier. Écrire `app/tests/fixtures/ranged-community.json` (2 ou 3 exemples).

Créer `pipeline/sources/mh4u/research/check_tirs_yaml.py` :

```python
"""Contrôle rapide des ajouts de tir à pipeline/rules/mh4u.yaml et des exemples communautaires (avant la Task 2)."""
import json
import sys
from pathlib import Path

import yaml

ROOT = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(__file__).resolve().parents[4]
HERE = Path(sys.argv[2]) if len(sys.argv) > 2 else Path(__file__).parent
raw = yaml.safe_load((ROOT / "pipeline" / "rules" / "mh4u.yaml").read_text(encoding="utf-8")) or {}
ghs = json.loads((HERE / "tirs_ghs.json").read_text(encoding="utf-8"))
GROUPS = ("normal", "pierce", "pellet", "crag", "clust", "slicing", "element", "status", "support", "special")
ELEMENTS = ("fire", "water", "thunder", "ice", "dragon")
errors: list[str] = []


def num(v) -> bool:
    return isinstance(v, (int, float)) and not isinstance(v, bool)


def sourced(entry: dict, where: str) -> None:
    if not str(entry.get("ref") or "").strip():
        errors.append(f"{where} : sans source (ref)")


def distance(v) -> bool:
    return isinstance(v, dict) and set(v) == {"inside", "outside"} and all(num(x) for x in v.values())


const = raw.get("constants") or {}
for key in ("critical_distance", "bow_charge", "ranged_star_note"):
    if not isinstance(const.get(key), dict) or "value" not in const[key]:
        errors.append(f"constante « {key} » absente")
    else:
        sourced(const[key], f"constante « {key} »")
if "critical_distance" in const and not distance(const["critical_distance"].get("value")):
    errors.append("critical_distance : {inside, outside} attendus")
charge = (const.get("bow_charge") or {}).get("value")
if not (isinstance(charge, dict) and all(isinstance(charge.get(k), list) and len(charge[k]) == 4
                                         and all(num(x) for x in charge[k]) for k in ("raw", "element"))):
    errors.append("bow_charge : {raw: [4 nombres], element: [4 nombres]} attendus")
note = (const.get("ranged_star_note") or {}).get("value")
if not (isinstance(note, dict) and all(str(note.get(k) or "").strip() for k in ("bow", "bowgun"))):
    errors.append("ranged_star_note : textes bow et bowgun attendus")
display = (const.get("display_multiplier") or {}).get("value") or {}
errors += [f"display_multiplier sans « {t} »" for t in ("bow", "light_bowgun", "heavy_bowgun") if not num(display.get(t))]

seen: dict = {}
for shot in raw.get("ranged_shots") or []:
    key = f"{shot.get('weapon_class')}:{shot.get('ghs')}"
    where = f"tir « {shot.get('id')} » ({key})"
    expected = ghs["shot_ids"].get(key)
    if expected is None:
        errors.append(f"{where} : libellé inconnu des armes")
    elif shot.get("id") != expected:
        errors.append(f"{where} : identifiant attendu « {expected} »")
    if key in seen:
        errors.append(f"{where} : en double")
    seen[key] = shot
    if not str(shot.get("name_fr") or "").strip():
        errors.append(f"{where} : name_fr manquant")
    if shot.get("group") not in GROUPS:
        errors.append(f"{where} : groupe inconnu « {shot.get('group')} »")
    hits = shot.get("hits")
    if not isinstance(hits, list) or (shot.get("weapon_class") == "bow" and not hits):
        errors.append(f"{where} : hits invalide")
    for hit in hits if isinstance(hits, list) else []:
        bad = not isinstance(hit, dict) or set(hit) - {"count", "mv", "element", "fixed"} \
            or not isinstance(hit.get("count"), int) or hit["count"] < 1 \
            or any(k in hit and (not num(hit[k]) or hit[k] < 0) for k in ("mv", "fixed"))
        element = hit.get("element") if isinstance(hit, dict) else None
        if element is not None:
            mode = element.get("mode") if isinstance(element, dict) else None
            bad = bad or mode not in ("fixed", "attack", "weapon") or not num(element.get("value")) \
                or (mode == "weapon" and (shot.get("weapon_class") != "bow" or element.get("type") is not None)) \
                or (mode in ("fixed", "attack") and element.get("type") not in ELEMENTS)
        if bad:
            errors.append(f"{where} : composante invalide {hit}")
    cd = shot.get("critical_distance", True)
    if not isinstance(cd, bool) and not distance(cd):
        errors.append(f"{where} : critical_distance invalide")
    sourced(shot, where)
errors += [f"tir {k} absent" for k in ghs["shot_ids"] if k not in seen]

coats = {c.get("ghs"): c for c in raw.get("ranged_coatings") or []}
for label, cid in ghs["coating_ids"].items():
    coat = coats.get(label)
    if coat is None:
        errors.append(f"enrobage « {label} » absent")
        continue
    if coat.get("id") != cid:
        errors.append(f"enrobage « {label} » : identifiant attendu « {cid} »")
    if not str(coat.get("name_fr") or "").strip():
        errors.append(f"enrobage « {label} » : name_fr manquant")
    effects = coat.get("effects", {})
    if not isinstance(effects, dict) or any(k not in ("raw_mult", "element_mult") or not num(v) for k, v in effects.items()):
        errors.append(f"enrobage « {label} » : effects invalide")
    sourced(coat, f"enrobage « {label} »")

mods = {m.get("id"): m for m in raw.get("modifiers") or []}
for mod in mods.values():
    if mod.get("scope", "both") not in ("melee", "ranged", "both"):
        errors.append(f"modificateur « {mod.get('id')} » : scope invalide")
    groups = (mod.get("effects") or {}).get("shot_groups")
    if groups is not None and (not isinstance(groups, list) or any(g not in GROUPS for g in groups)):
        errors.append(f"modificateur « {mod.get('id')} » : shot_groups invalide")
if (mods.get("sharpness_plus_1") or {}).get("scope") != "melee":
    errors.append("sharpness_plus_1 : scope melee attendu")
for mid, skill in (("normal_up", "mh4u:skill:123"), ("pierce_up", "mh4u:skill:124"), ("pellet_up", "mh4u:skill:125")):
    mod = mods.get(mid)
    if mod is None or mod.get("skill_id") != skill or mod.get("scope") != "ranged" \
            or not (mod.get("effects") or {}).get("shot_groups"):
        errors.append(f"modificateur « {mid} » ({skill}) : absent, ou sans scope ranged ni shot_groups")

examples_path = ROOT / "app" / "tests" / "fixtures" / "ranged-community.json"
examples = json.loads(examples_path.read_text(encoding="utf-8")) if examples_path.exists() else []
if len(examples) < 2:
    errors.append("ranged-community.json : au moins 2 exemples attendus")
KEYS = {"title", "source", "weaponType", "displayAttack", "affinity", "weaponElements", "displayMultiplier", "shot",
        "chargeLevel", "coating", "criticalDistance", "bowCharge", "critMultiplier", "elementDivisor", "modifiers",
        "outOfRange", "hitzone", "expectedTotal", "tolerance"}
for i, ex in enumerate(examples):
    missing = KEYS - set(ex)
    if missing:
        errors.append(f"exemple {i + 1} : clés manquantes {sorted(missing)}")
    if not str(ex.get("source") or "").startswith("http"):
        errors.append(f"exemple {i + 1} : source (URL) manquante")

unverified = sum(1 for s in seen.values() if s.get("estimate")) + sum(1 for c in coats.values() if c.get("estimate"))
print("\n".join(errors) or f"OK ({len(seen)} tirs, {len(coats)} enrobages, {unverified} estimé(s), {len(examples)} exemple(s))")
sys.exit(1 if errors else 0)
```

Run: `.venv/Scripts/python -I pipeline/sources/mh4u/research/check_tirs_yaml.py`
Expected : `OK (52 tirs, 8 enrobages, N estimé(s), M exemple(s))` avec M = 2 ou 3. Ne pas reconstruire la base à cette étape : le pipeline actuel refuse les effets `shot_mult`, `shot_groups` et `fixed_mult` et ignore les nouvelles sections ; la base est reconstruite à la Task 2 (Step 8), qui contrôle tout le contenu.

Contrôle des exemples : pour chacun, refaire le calcul à la main dans le rapport avec les formules de la section « Formules du calcul de tir » et vérifier que l'écart avec `expectedTotal` reste dans `tolerance`. Un exemple que le modèle ne reproduit pas est gardé dans le rapport (section « contradictoire ») mais pas dans le JSON, et signalé au point de contrôle.

- [ ] **Step 5 : rapport**

Écrire `docs/research/mh4u-tirs.md` avec exactement ces sections :
1. `## Méthode et sources` — sources consultées (URL, date), pages inaccessibles, règle `estimate`.
2. `## Munitions des fusarbalètes` — tableau `| Libellé GHS | id | Nom FR | Groupe | Composantes (count × mv, fixe, élément) | Distance critique | Source | Estimé |` (37 lignes), puis la confirmation Dragon / explosive (« Blast » de GHS).
3. `## Tirs d'arc et niveaux de charge` — tableau des 15 tirs (même colonnes) et `bow_charge`.
4. `## Enrobages` — tableau des 8 enrobages (effet, nom FR, source).
5. `## Distance critique` — valeurs et tirs particuliers.
6. `## Talents et modificateurs` — talents de tir ajoutés (effet, groupes) ; portée de chaque modificateur existant (`scope`), avec la raison quand ce n'est pas `both`.
7. `## Le « * » de GHS` — sens pour les fusarbalètes et les arcs ; texte retenu pour `ranged_star_note`.
8. `## Écarts avec Kiranico` — les 41 écarts du Step 1 (8 armes) et Bouclier vert « Exhaust2 ^ », avec la source la plus crédible ; correction proposée (`pipeline/corrections/mh4u.yaml`) sans l'appliquer.
9. `## Exemples communautaires` — pour chaque exemple : source, données, calcul détaillé avec ce modèle, écart.
10. `## Trouvé / non trouvé / contradictoire` — trois listes.

- [ ] **Step 6 : commit**

```bash
git add pipeline/rules/mh4u.yaml docs/research/mh4u-tirs.md app/tests/fixtures/ranged-community.json
git commit -m "docs: recherche sur les tirs MH4U (munitions, arcs, enrobages, distance critique)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

- [ ] **Step 7 : POINT DE CONTRÔLE UTILISATEUR**

Le contrôleur montre `docs/research/mh4u-tirs.md` au joueur (valeurs trouvées, estimées, contradictoires ; sens du « * » ; exemples communautaires et leur écart) et attend son accord ou ses corrections avant la Task 2. Décisions à faire prendre explicitement : (a) les valeurs estimées gardées telles quelles ou retirées (un tir retiré fait échouer le build : il doit rester, au pire `estimate: true`) ; (b) les écarts Kiranico/GHS à corriger ou non ; (c) les exemples communautaires retenus pour les tests. Les corrections demandées sont appliquées au YAML, au JSON et au rapport, puis commitées (`docs: corrections de la recherche sur les tirs` + trailer).

---

### Task 2 : Pipeline — schéma v8, tirs, enrobages, portée des modificateurs, contrôles

**Files:**
- Modify: `pipeline/schema/game_schema.sql`, `pipeline/schema/__init__.py`, `pipeline/rules.py`, `pipeline/fixture_db.py`
- Create: `pipeline/ranged.py`, `pipeline/tests/test_ranged.py`
- Modify (tests) : `pipeline/tests/fixtures/rules_mini.yaml`, `pipeline/tests/test_schema.py`, `pipeline/tests/test_fixture_db.py`, `pipeline/tests/test_real_mh4u.py`
- Modify: `pipeline/schema/LIRE_LES_DONNEES.md`
- Modify (appli, imposé par le passage au schéma 8) : `app/src/data/gameDb.ts`, `app/scripts/prepare-game-db.mjs`, `app/src/data/queries/damageRules.ts`, `app/tests/unit/gameDb.test.ts`, `app/tests/unit/buildQueries.test.ts`, `app/tests/e2e/errors.spec.ts`
- Create (appli) : `app/src/data/queries/rangedRules.ts` (constante seulement ; complété à la Task 3)
- Regenerate: `app/tests/fixtures/test.game.db` (commitée), `data/mh4u.game.db` (non commitée)

**Interfaces:**
- Consumes: sections de tir de `pipeline/rules/mh4u.yaml` (Task 1) ; `Report` (`pipeline/report.py`) ; `Rules`, `load_rules`, `validate_rules`, `write_rules` (`pipeline/rules.py`, appelés tels quels par `pipeline/build.py` et `pipeline/fixture_db.py`).
- Produces:

```python
# pipeline/ranged.py
RANGED_TYPES = ("bow", "light_bowgun", "heavy_bowgun")
WEAPON_CLASS = {"bow": "bow", "light_bowgun": "bowgun", "heavy_bowgun": "bowgun"}
RANGED_CONSTANT_KEYS = ("critical_distance", "bow_charge", "ranged_star_note")
SHOT_GROUPS = ("normal", "pierce", "pellet", "crag", "clust", "slicing", "element", "status", "support", "special")
def parse_bowgun_ammo(text: str | None) -> tuple[list[tuple[str, int | None, bool]], list[str], list[str]]  # tirs, avertissements, erreurs
def parse_bow_charges(text: str | None) -> list[tuple[str, bool]]
def parse_coatings(text: str | None) -> list[str]
def validate_ranged(rules, conn: sqlite3.Connection, report: Report) -> None
def write_ranged(conn: sqlite3.Connection, rules, game: str) -> None
# pipeline/rules.py
@dataclass
class Rules: constants; combos; modifiers; options; shots: list; coatings: list   # sections ranged_shots, ranged_coatings
MODIFIER_SCOPES = ("melee", "ranged", "both")
# EFFECT_KEYS += shot_mult, shot_groups, fixed_mult
# schéma : SCHEMA_VERSION = 8 ; tables ranged_shots, ranged_coatings, weapon_shots, weapon_coatings ; modifiers.scope
# identifiants : mh4u:shot:<id>, mh4u:coating:<id>
```

```ts
// app/src/data/gameDb.ts
export const SUPPORTED_SCHEMA_VERSIONS: readonly string[]; // ["5", "6", "7", "8"]
export const SUPPORTED_SCHEMA_VERSION = "8";
// app/src/data/queries/rangedRules.ts
export const RANGED_CONSTANT_KEYS: readonly string[]; // ["critical_distance", "bow_charge", "ranged_star_note"]
```

Contenu JSON écrit en base (lu par la Task 3) : `ranged_shots.hits` = liste de `{"count", "mv", "fixed", "element"}` (valeurs par défaut remplies : `mv` 0, `fixed` 0, `element` `null` ou `{"type", "mode", "value"}` avec `type` `null` pour `weapon`) ; `ranged_shots.critical_distance` = `true`, `false` ou `{"inside", "outside"}` ; `ranged_coatings.effects` = `{"raw_mult"?, "element_mult"?}`.

- [ ] **Step 1 : données de test (règles et armes à distance de la base de test)**

`pipeline/tests/fixtures/rules_mini.yaml` (valeurs de test) : remplacer la ligne `display_multiplier` par

```yaml
  display_multiplier: {value: {charge_blade: 3.6, dual_blades: 1.4, light_bowgun: 1.3, bow: 1.2}, ref: "test"}
```

ajouter après la ligne `weakness_exploit` :

```yaml
  critical_distance: {value: {inside: 1.0, outside: 0.8}, ref: "test"}
  bow_charge: {value: {raw: [0.4, 1.0, 1.5, 1.85], element: [0.7, 0.85, 1.0, 1.125]}, ref: "test", estimate: true}
  ranged_star_note: {value: {bow: "Niveau de charge débloqué par un talent (test).",
                             bowgun: "Munition chargeable avec un talent (test)."}, ref: "test"}
```

ajouter juste avant la ligne `options:` (après le dernier modificateur) :

```yaml
  - {id: normal_up, kind: other, name_fr: "Normale/Rapide +", group: normal_up, rank: 1, scope: ranged,
     effects: {shot_mult: 1.1, shot_groups: [normal]}, ref: "test"}
```

et à la fin du fichier :

```yaml
ranged_shots:
  - {id: normal_2, weapon_class: bowgun, ghs: Normal2, name_fr: "Munit. normale NV2", group: normal,
     hits: [{count: 1, mv: 12}], ref: "test"}
  - {id: pierce_3, weapon_class: bowgun, ghs: Pierce3, name_fr: "Balle perçante NV3", group: pierce,
     hits: [{count: 6, mv: 7}], ref: "test"}
  - {id: pellet_1, weapon_class: bowgun, ghs: Pellet1, name_fr: "Grenaille NV1", group: pellet,
     hits: [{count: 3, mv: 5}], critical_distance: {inside: 1.0, outside: 0.5}, ref: "test"}
  - {id: flaming, weapon_class: bowgun, ghs: Flaming, name_fr: "Munition de feu", group: element,
     hits: [{count: 1, mv: 5, element: {type: fire, mode: fixed, value: 45}}], ref: "test", estimate: true}
  - {id: dragon, weapon_class: bowgun, ghs: Dragon, name_fr: "Munition anti-dragon", group: element,
     hits: [{count: 1, mv: 1, element: {type: dragon, mode: attack, value: 0.3}}], ref: "test"}
  - {id: tranq, weapon_class: bowgun, ghs: Tranq, name_fr: "Tranquillisant", group: support, hits: [], ref: "test"}
  - {id: slicing, weapon_class: bowgun, ghs: Slicing, name_fr: "Munition tranchante", group: slicing,
     hits: [{count: 1, mv: 10}, {count: 3, fixed: 10}], critical_distance: false, ref: "test"}
  - {id: blast, weapon_class: bowgun, ghs: Blast, name_fr: "Munition explosive", group: status,
     hits: [{count: 1, mv: 2}], ref: "test"}
  - {id: bow_rapid_2, weapon_class: bow, ghs: "Rapid L2", name_fr: "Rapide NV2", group: normal,
     hits: [{count: 1, mv: 12, element: {mode: weapon, value: 1.0}}, {count: 1, mv: 4, element: {mode: weapon, value: 0.5}}],
     ref: "test"}
  - {id: bow_rapid_3, weapon_class: bow, ghs: "Rapid L3", name_fr: "Rapide NV3", group: normal,
     hits: [{count: 1, mv: 12, element: {mode: weapon, value: 1.0}}, {count: 1, mv: 4, element: {mode: weapon, value: 0.5}},
            {count: 1, mv: 3, element: {mode: weapon, value: 0.5}}], ref: "test"}
  - {id: bow_spread_3, weapon_class: bow, ghs: "Spread L3", name_fr: "Dispersion NV3", group: pellet,
     hits: [{count: 1, mv: 7, element: {mode: weapon, value: 1.0}}, {count: 2, mv: 5, element: {mode: weapon, value: 0.7}}],
     ref: "test"}
  - {id: bow_pierce_4, weapon_class: bow, ghs: "Pierce L4", name_fr: "Perçant NV4", group: pierce,
     hits: [{count: 4, mv: 6, element: {mode: weapon, value: 0.6}}], ref: "test"}
ranged_coatings:
  - {id: power, ghs: Power, name_fr: "Fiole de force", effects: {raw_mult: 1.5}, ref: "test"}
  - {id: poison, ghs: Poison, name_fr: "Fiole de poison", effects: {}, ref: "test"}
  - {id: close_range, ghs: "C. Range", name_fr: "Fiole de combat", effects: {raw_mult: 1.2}, ref: "test", estimate: true}
  - {id: paint, ghs: Paint, name_fr: "Fiole de peinture", effects: {}, ref: "test"}
```

`pipeline/fixture_db.py` : dans `APP_STATEMENTS`, insérer juste avant l'élément `"INSERT INTO armor_sets (id, name_fr, name_en, rank, hunter_type, rarity) VALUES "` :

```python
    # Armes à distance (sous-projet 8) : la munition Dragon est libellée « Blast » par GHS (avant Tranq).
    "INSERT INTO weapons (id, name_fr, name_en, weapon_type, attack, affinity, elements, sharpness, extra) VALUES "
    "('mh4u:weapon:9004', 'Fusarbalète test', 'Bowgun test', 'light_bowgun', 260, 0, '[]', NULL, "
    "'{\"ammo\": \"Normal2 4|Pierce3 3*|Pellet1 5|Flaming 3|Blast 1|Tranq 2|Slicing 2|Blast 2*|\", \"rapid_fire\": \"4\"}'), "
    "('mh4u:weapon:9005', 'Arc test', 'Bow test', 'bow', 240, 10, "
    "'[{\"type\": \"fire\", \"value\": 200, \"awaken\": false}]', NULL, "
    "'{\"charges\": \"Rapid L2|Rapid L3|Spread L3|Pierce L4*\", \"coatings\": \"Power|Poison|-|-|C. Range|Paint|-|-\"}')",
```

(`add_app_cases` passe avant `write_rules` : les liaisons de ces deux armes sont écrites par le pipeline.)

- [ ] **Step 2 : tests du pipeline (rouges)**

Créer `pipeline/tests/test_ranged.py` :

```python
import json
import sqlite3
from pathlib import Path

import pytest

from pipeline.ranged import parse_bow_charges, parse_bowgun_ammo, parse_coatings
from pipeline.report import Report
from pipeline.rules import load_rules, validate_rules, write_rules
from pipeline.schema import create_schema

MINI = Path(__file__).parent / "fixtures" / "rules_mini.yaml"
LBG_AMMO = "Normal2 4|Pierce3 3*|Pellet1 5|Flaming 3|Blast 1|Tranq 2|Slicing 2|Blast 2*|"
BOW = {"charges": "Rapid L2|Rapid L3|Spread L3|Pierce L4*", "coatings": "Power|Poison|-|-|C. Range|Paint|-|-"}


@pytest.fixture
def conn():
    c = sqlite3.connect(":memory:")
    create_schema(c)
    c.execute("INSERT INTO skill_trees (id, name_fr, name_en) VALUES ('mh4u:skill_tree:1', 'Attaque', 'Attack')")
    c.execute("INSERT INTO skills (id, skill_tree_id, points, name_fr, name_en) "
              "VALUES ('mh4u:skill:1', 'mh4u:skill_tree:1', 10, 'Attaque +1', 'Attack Up (S)')")
    for wid, wtype, extra in (("mh4u:weapon:1", "charge_blade", {}), ("mh4u:weapon:2", "dual_blades", {}),
                              ("mh4u:weapon:3", "light_bowgun", {"ammo": LBG_AMMO}), ("mh4u:weapon:4", "bow", BOW)):
        c.execute("INSERT INTO weapons (id, name_fr, name_en, weapon_type, attack, extra) VALUES (?1, 'A', 'A', ?2, 100, ?3)",
                  (wid, wtype, json.dumps(extra)))
    yield c
    c.close()


def errors_of(rules, conn) -> list[str]:
    report = Report()
    validate_rules(rules, conn, report)
    return report.errors


def test_munitions_ghs_dragon_libellee_blast():
    shots, warnings, errors = parse_bowgun_ammo("Normal1 4|Pierce1 2*|Freeze 3|Blast 1|Tranq 2|Slicing 2*|Blast 2*|")
    assert shots == [("Normal1", 4, False), ("Pierce1", 2, True), ("Freeze", 3, False), ("Dragon", 1, False),
                     ("Tranq", 2, False), ("Slicing", 2, True), ("Blast", 2, True)]
    assert warnings == [] and errors == []


def test_munitions_capacite_illisible_doublon_et_ambiguite():
    shots, warnings, errors = parse_bowgun_ammo("Exhaust2 ^|Paint 2|")
    assert shots == [("Exhaust2", None, False), ("Paint", 2, False)]
    assert len(warnings) == 1 and "capacité illisible" in warnings[0] and errors == []
    assert any("ambigu" in e for e in parse_bowgun_ammo("Freeze 3|Blast 1|")[2])
    assert any("en double" in e for e in parse_bowgun_ammo("Normal1 4|Normal1 3")[2])


def test_charges_et_enrobages_d_arc():
    assert parse_bow_charges("Rapid L1|Rapid L1|Rapid L2|Spread L2*") == [
        ("Rapid L1", False), ("Rapid L1", False), ("Rapid L2", False), ("Spread L2", True)]
    assert parse_coatings("Power|-|Para|-|C. Range") == ["Power", "Para", "C. Range"]
    assert parse_bow_charges(None) == [] and parse_coatings("") == []


def test_mini_valide_avec_armes_a_distance(conn):
    assert errors_of(load_rules(MINI), conn) == []


def test_tir_ou_enrobage_absent_des_regles(conn):
    rules = load_rules(MINI)
    rules.shots = [s for s in rules.shots if s["id"] not in ("pierce_3", "dragon")]
    rules.coatings = [c for c in rules.coatings if c["id"] != "close_range"]
    errors = errors_of(rules, conn)
    assert any("munition « Pierce3 » absent des règles" in e for e in errors)
    assert any("munition « Dragon » absent des règles" in e for e in errors)
    assert any("enrobage « C. Range » absent des règles" in e for e in errors)


def test_tir_invalide_ou_sans_source(conn):
    rules = load_rules(MINI)
    rules.shots.append({"id": "x", "weapon_class": "bowgun", "ghs": "X", "name_fr": "X", "group": "laser",
                        "hits": [{"count": 0, "mv": 5, "element": {"type": None, "mode": "weapon", "value": 1}}],
                        "ref": ""})
    rules.shots.append({"id": "normal_2", "weapon_class": "bowgun", "ghs": "Y", "name_fr": "Y", "group": "normal",
                        "hits": [], "ref": "t"})
    rules.coatings.append({"id": "c", "ghs": "Power", "name_fr": "C", "effects": {"crit": 2}, "ref": ""})
    errors = errors_of(rules, conn)
    assert any("« x »" in e and "groupe inconnu" in e for e in errors)
    assert any("« x »" in e and "count" in e for e in errors)
    assert any("« x »" in e and "réservé aux arcs" in e for e in errors)
    assert any("« x » sans source" in e for e in errors)
    assert any("« normal_2 »" in e and "double" in e for e in errors)
    assert any("enrobage « c »" in e and "double" in e for e in errors)
    assert any("enrobage « c »" in e and "effects invalide" in e for e in errors)
    assert any("enrobage « c » sans source" in e for e in errors)


def test_constantes_de_tir(conn):
    rules = load_rules(MINI)
    del rules.constants["critical_distance"]
    rules.constants["bow_charge"]["value"]["raw"] = [1, 2, 3]
    rules.constants["ranged_star_note"]["ref"] = ""
    del rules.constants["display_multiplier"]["value"]["light_bowgun"]
    errors = errors_of(rules, conn)
    assert any("constante manquante « critical_distance »" in e for e in errors)
    assert any("« bow_charge »" in e for e in errors)
    assert any("« ranged_star_note » sans source" in e for e in errors)
    assert any("multiplicateur d'affichage pour « light_bowgun »" in e for e in errors)


def test_constantes_de_tir_facultatives_sans_arme_a_distance(conn):
    conn.execute("DELETE FROM weapons WHERE weapon_type IN ('bow', 'light_bowgun')")
    rules = load_rules(MINI)
    for key in ("critical_distance", "bow_charge", "ranged_star_note"):
        del rules.constants[key]
    assert errors_of(rules, conn) == []


def test_portee_et_groupes_de_tir_des_modificateurs(conn):
    rules = load_rules(MINI)
    rules.modifiers.append({"id": "p", "kind": "other", "name_fr": "P", "group": "p", "rank": 1, "scope": "partout",
                            "effects": {"shot_mult": 1.1, "shot_groups": ["laser"]}, "ref": "t"})
    errors = errors_of(rules, conn)
    assert any("« p »" in e and "portée inconnue" in e for e in errors)
    assert any("« p »" in e and "shot_groups invalide" in e for e in errors)


def test_ecriture_des_tirs_et_liens_des_armes(conn):
    write_rules(conn, load_rules(MINI), "mh4u")
    row = conn.execute("SELECT weapon_class, ghs, shot_group, hits, critical_distance, estimate FROM ranged_shots "
                       "WHERE id = 'mh4u:shot:slicing'").fetchone()
    assert row[:3] == ("bowgun", "Slicing", "slicing")
    assert json.loads(row[3]) == [{"count": 1, "mv": 10, "fixed": 0, "element": None},
                                  {"count": 3, "mv": 0, "fixed": 10, "element": None}]
    assert json.loads(row[4]) is False and row[5] == 0
    hits = json.loads(conn.execute("SELECT hits FROM ranged_shots WHERE id = 'mh4u:shot:bow_rapid_2'").fetchone()[0])
    assert hits[1] == {"count": 1, "mv": 4, "fixed": 0, "element": {"type": None, "mode": "weapon", "value": 0.5}}
    assert json.loads(conn.execute("SELECT critical_distance FROM ranged_shots WHERE id = 'mh4u:shot:pellet_1'")
                      .fetchone()[0]) == {"inside": 1.0, "outside": 0.5}
    assert conn.execute("SELECT position, shot_id, capacity, starred FROM weapon_shots WHERE weapon_id = 'mh4u:weapon:3' "
                        "ORDER BY position").fetchall() == [
        (1, "mh4u:shot:normal_2", 4, 0), (2, "mh4u:shot:pierce_3", 3, 1), (3, "mh4u:shot:pellet_1", 5, 0),
        (4, "mh4u:shot:flaming", 3, 0), (5, "mh4u:shot:dragon", 1, 0), (6, "mh4u:shot:tranq", 2, 0),
        (7, "mh4u:shot:slicing", 2, 0), (8, "mh4u:shot:blast", 2, 1)]
    assert conn.execute("SELECT position, shot_id, capacity, starred FROM weapon_shots WHERE weapon_id = 'mh4u:weapon:4' "
                        "ORDER BY position").fetchall() == [
        (1, "mh4u:shot:bow_rapid_2", None, 0), (2, "mh4u:shot:bow_rapid_3", None, 0),
        (3, "mh4u:shot:bow_spread_3", None, 0), (4, "mh4u:shot:bow_pierce_4", None, 1)]
    assert conn.execute("SELECT position, coating_id FROM weapon_coatings WHERE weapon_id = 'mh4u:weapon:4' "
                        "ORDER BY position").fetchall() == [
        (1, "mh4u:coating:power"), (2, "mh4u:coating:poison"), (3, "mh4u:coating:close_range"), (4, "mh4u:coating:paint")]
    assert conn.execute("SELECT effects, estimate FROM ranged_coatings WHERE id = 'mh4u:coating:close_range'").fetchone() == (
        '{"raw_mult": 1.2}', 1)
    assert conn.execute("SELECT scope FROM modifiers WHERE id = 'mh4u:modifier:normal_up'").fetchone()[0] == "ranged"
    assert conn.execute("SELECT scope FROM modifiers WHERE id = 'mh4u:modifier:attack_up_s'").fetchone()[0] == "both"
    assert conn.execute("PRAGMA foreign_key_check").fetchall() == []
```

`pipeline/tests/test_schema.py` : dans `EXPECTED_TABLES`, remplacer la ligne `"quest_unlocks", "star_unlocks",` par

```python
    "quest_unlocks", "star_unlocks", "ranged_shots", "ranged_coatings", "weapon_shots", "weapon_coatings",
```

et remplacer le test `test_schema_version_is_7` par :

```python
def test_schema_version_is_8():
    assert SCHEMA_VERSION == 8


def test_portee_des_modificateurs_controlee():
    conn = sqlite3.connect(":memory:")
    create_schema(conn)
    conn.execute("INSERT INTO modifiers (id, source_kind, name_fr, effects, stack_group) VALUES ('m', 'item', 'M', '{}', 'g')")
    assert conn.execute("SELECT scope FROM modifiers").fetchone()[0] == "both"
    with pytest.raises(sqlite3.IntegrityError):
        conn.execute("UPDATE modifiers SET scope = 'partout'")
```

`pipeline/tests/test_fixture_db.py` : dans `test_build_fixture_db`, `fetchone()[0] == "7"` devient `fetchone()[0] == "8"` ; dans `test_fixture_regles_et_armes`, `FROM modifiers").fetchone()[0] == 5` devient `== 6` ; ajouter à la fin du fichier :

```python
def test_fixture_tirs(tmp_path):
    out = tmp_path / "t.db"
    build_fixture_db(out)
    conn = sqlite3.connect(out)
    one = lambda sql: conn.execute(sql).fetchone()[0]
    assert one("SELECT COUNT(*) FROM weapon_shots WHERE weapon_id = 'mh4u:weapon:9004'") == 8
    assert one("SELECT shot_id FROM weapon_shots WHERE weapon_id = 'mh4u:weapon:9004' AND position = 5") == "mh4u:shot:dragon"
    assert one("SELECT COUNT(*) FROM weapon_shots WHERE weapon_id = 'mh4u:weapon:9005' AND starred = 1") == 1
    assert one("SELECT COUNT(*) FROM weapon_coatings WHERE weapon_id = 'mh4u:weapon:9005'") == 4
    assert one("SELECT COUNT(*) FROM ranged_shots") == 12
    assert one("SELECT scope FROM modifiers WHERE id = 'mh4u:modifier:normal_up'") == "ranged"
    conn.close()
```

`pipeline/tests/test_real_mh4u.py` : dans `test_meta`, `meta["schema_version"] == "7"` devient `meta["schema_version"] == "8"` ; ajouter à la fin du fichier (identifiants et nombres relevés dans le constat préalable) :

```python
RANGED = ("bow", "light_bowgun", "heavy_bowgun")


def test_tirs_toutes_les_armes_a_distance_ont_leurs_tirs(db):
    (n,) = one(db, "SELECT COUNT(*) FROM weapons WHERE weapon_type IN ('bow', 'light_bowgun', 'heavy_bowgun') "
                   "AND id NOT IN (SELECT weapon_id FROM weapon_shots)")
    assert n == 0
    (bows,) = one(db, "SELECT COUNT(*) FROM weapons WHERE weapon_type = 'bow' "
                      "AND id NOT IN (SELECT weapon_id FROM weapon_coatings)")
    assert bows == 0


def test_tirs_dragon_libellee_blast_par_ghs(db):
    counts = dict(db.execute("SELECT shot_id, COUNT(*) FROM weapon_shots WHERE shot_id IN "
                             "('mh4u:shot:dragon', 'mh4u:shot:blast') GROUP BY shot_id").fetchall())
    assert counts == {"mh4u:shot:dragon": 56, "mh4u:shot:blast": 288}
    # Asservisseur Fatalis : Kiranico donne dragon 3 et munition explosive 2 (GHS : « Blast 3 » puis « Blast 2 »).
    caps = dict(db.execute("SELECT shot_id, capacity FROM weapon_shots WHERE weapon_id = 'mh4u:weapon:7159'").fetchall())
    assert caps["mh4u:shot:dragon"] == 3 and caps["mh4u:shot:blast"] == 2


def test_tirs_capacite_illisible_gardee_inconnue(db):
    (cap,) = one(db, "SELECT capacity FROM weapon_shots WHERE weapon_id = 'mh4u:weapon:7063' "
                     "AND shot_id = 'mh4u:shot:exhaust_2'")
    assert cap is None


def test_tirs_arc_niveaux_de_charge_et_enrobages(db):
    rows = db.execute("SELECT position, shot_id, starred FROM weapon_shots WHERE weapon_id = 'mh4u:weapon:7160' "
                      "ORDER BY position").fetchall()
    assert rows == [(1, "mh4u:shot:bow_rapid_1", 0), (2, "mh4u:shot:bow_rapid_1", 0),
                    (3, "mh4u:shot:bow_rapid_2", 0), (4, "mh4u:shot:bow_spread_2", 1)]
    coatings = [r[0] for r in db.execute("SELECT coating_id FROM weapon_coatings WHERE weapon_id = 'mh4u:weapon:7160' "
                                         "ORDER BY position")]
    assert coatings == ["mh4u:coating:power", "mh4u:coating:poison", "mh4u:coating:para", "mh4u:coating:sleep",
                        "mh4u:coating:paint"]


def test_tirs_sources_et_constantes(db):
    for table in ("ranged_shots", "ranged_coatings"):
        (empty,) = one(db, f"SELECT COUNT(*) FROM {table} WHERE TRIM(ref) = ''")
        assert empty == 0, table
    assert one(db, "SELECT COUNT(*) FROM ranged_shots")[0] == 52
    assert one(db, "SELECT COUNT(*) FROM ranged_coatings")[0] == 8
    keys = {r[0] for r in db.execute("SELECT key FROM rules_constants")}
    assert {"critical_distance", "bow_charge", "ranged_star_note"} <= keys
    display = json.loads(one(db, "SELECT value FROM rules_constants WHERE key = 'display_multiplier'")[0])
    assert all(t in display for t in RANGED)


def test_tirs_portee_des_modificateurs(db):
    scopes = dict(db.execute("SELECT id, scope FROM modifiers").fetchall())
    assert scopes["mh4u:modifier:sharpness_plus_1"] == "melee"
    for mid in ("mh4u:modifier:normal_up", "mh4u:modifier:pierce_up", "mh4u:modifier:pellet_up"):
        assert scopes[mid] == "ranged", mid
```

Run: `.venv/Scripts/python -m pytest pipeline/tests/test_ranged.py pipeline/tests/test_schema.py pipeline/tests/test_fixture_db.py -q`
Expected : FAIL (`ModuleNotFoundError: No module named 'pipeline.ranged'` à la collecte de `test_ranged.py`, version et tables manquantes ailleurs).

- [ ] **Step 3 : schéma v8**

`pipeline/schema/__init__.py` : `SCHEMA_VERSION = 7` devient `SCHEMA_VERSION = 8`.

`pipeline/schema/game_schema.sql` : la première ligne `-- Schéma commun des bases <jeu>.game.db — version 7.` devient `-- Schéma commun des bases <jeu>.game.db — version 8.` ; dans `CREATE TABLE modifiers`, ajouter après `stack_rank INTEGER NOT NULL DEFAULT 0,` :

```sql
  scope TEXT NOT NULL DEFAULT 'both' CHECK (scope IN ('melee', 'ranged', 'both')),
```

ajouter juste avant le commentaire `-- Provenance des données qui ne viennent pas de la source par défaut (GHS).` :

```sql
-- Tirs des arcs et fusarbalètes (contenu : sections ranged_shots et ranged_coatings de pipeline/rules/<jeu>.yaml).
CREATE TABLE ranged_shots (
  id TEXT PRIMARY KEY,
  weapon_class TEXT NOT NULL CHECK (weapon_class IN ('bow', 'bowgun')),
  ghs TEXT NOT NULL,
  name_fr TEXT NOT NULL,
  shot_group TEXT NOT NULL,
  hits TEXT NOT NULL,
  critical_distance TEXT NOT NULL DEFAULT 'true',
  estimate INTEGER NOT NULL DEFAULT 0,
  ref TEXT NOT NULL DEFAULT '',
  UNIQUE (weapon_class, ghs)
);

CREATE TABLE ranged_coatings (
  id TEXT PRIMARY KEY,
  ghs TEXT NOT NULL UNIQUE,
  name_fr TEXT NOT NULL,
  effects TEXT NOT NULL DEFAULT '{}',
  estimate INTEGER NOT NULL DEFAULT 0,
  ref TEXT NOT NULL DEFAULT ''
);

-- Munitions (fusarbalètes) et niveaux de charge (arcs) de chaque arme, lus par le pipeline dans weapons.extra.
CREATE TABLE weapon_shots (
  weapon_id TEXT NOT NULL REFERENCES weapons(id),
  position INTEGER NOT NULL,
  shot_id TEXT NOT NULL REFERENCES ranged_shots(id),
  capacity INTEGER,
  starred INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (weapon_id, position)
);

CREATE TABLE weapon_coatings (
  weapon_id TEXT NOT NULL REFERENCES weapons(id),
  position INTEGER NOT NULL,
  coating_id TEXT NOT NULL REFERENCES ranged_coatings(id),
  PRIMARY KEY (weapon_id, coating_id)
);
```

et à la fin du fichier :

```sql
CREATE INDEX idx_weapon_shots_shot ON weapon_shots(shot_id);
```

- [ ] **Step 4 : `pipeline/ranged.py`**

```python
"""Règles de tir (arcs, fusarbalètes) : lecture des chaînes GHS des armes, contrôles, écriture en base."""
import json
import sqlite3
from collections import Counter

from pipeline.report import Report

RANGED_TYPES = ("bow", "light_bowgun", "heavy_bowgun")
WEAPON_CLASS = {"bow": "bow", "light_bowgun": "bowgun", "heavy_bowgun": "bowgun"}
WEAPON_CLASSES = ("bow", "bowgun")
RANGED_CONSTANT_KEYS = ("critical_distance", "bow_charge", "ranged_star_note")
SHOT_GROUPS = ("normal", "pierce", "pellet", "crag", "clust", "slicing", "element", "status", "support", "special")
DAMAGE_ELEMENTS = ("fire", "water", "thunder", "ice", "dragon")
ELEMENT_MODES = ("fixed", "attack", "weapon")
COATING_EFFECT_KEYS = ("raw_mult", "element_mult")
HIT_KEYS = {"count", "mv", "element", "fixed"}
BOW_CHARGE_LEVELS = 4
# GHS range les munitions dans un ordre fixe ; ces munitions de soutien suivent les munitions élémentaires.
# Un « Blast » placé avant elles est la munition Dragon (libellé erroné de GHS), un « Blast » placé après est
# la munition explosive.
LATE_AMMO = ("Tranq", "Paint", "Demon", "Armor", "Slicing")
_KIND_FR = {"bow": "tir d'arc", "bowgun": "munition", "coating": "enrobage"}


def _num(value) -> bool:
    return isinstance(value, (int, float)) and not isinstance(value, bool)


def _has_ref(entry: dict) -> bool:
    return isinstance(entry.get("ref"), str) and entry["ref"].strip() != ""


def _is_distance(value) -> bool:
    return isinstance(value, dict) and set(value) == {"inside", "outside"} and all(_num(x) for x in value.values())


def parse_bowgun_ammo(text: str | None) -> tuple[list[tuple[str, int | None, bool]], list[str], list[str]]:
    """« Normal1 4|Pierce1 2*|… » → ([(libellé, capacité ou None, étoile)], avertissements, erreurs)."""
    tokens = [t.strip() for t in (text or "").split("|") if t.strip()]
    names = [t.rsplit(" ", 1)[0] for t in tokens]
    shots: list[tuple[str, int | None, bool]] = []
    warnings: list[str] = []
    errors: list[str] = []
    late = False
    for i, token in enumerate(tokens):
        if " " not in token:
            errors.append(f"munition illisible « {token} »")
            continue
        name, cap = token.rsplit(" ", 1)
        digits = cap.rstrip("*")
        capacity = int(digits) if digits.isdigit() else None
        if capacity is None:
            warnings.append(f"capacité illisible « {token} » (capacité inconnue)")
        if name == "Blast" and not late:
            if not any(n in LATE_AMMO or n == "Blast" for n in names[i + 1:]):
                errors.append(f"« {token} » ambigu (munition Dragon ou explosive)")
                continue
            name = "Dragon"
        if name in LATE_AMMO:
            late = True
        shots.append((name, capacity, cap.endswith("*")))
    counts = Counter(name for name, _, _ in shots)
    errors += [f"munition « {name} » en double" for name, n in sorted(counts.items()) if n > 1]
    return shots, warnings, errors


def parse_bow_charges(text: str | None) -> list[tuple[str, bool]]:
    """« Rapid L1|Spread L2* » → [(libellé, étoile)], un élément par niveau de charge."""
    tokens = [t.strip() for t in (text or "").split("|") if t.strip()]
    return [(t.rstrip("*").strip(), t.endswith("*")) for t in tokens]


def parse_coatings(text: str | None) -> list[str]:
    """« Power|-|Para|… » → enrobages utilisables (« - » = emplacement vide)."""
    return [t.strip() for t in (text or "").split("|") if t.strip() and t.strip() != "-"]


def weapon_loadout(weapon_type: str, extra: dict):
    """(tirs [(libellé, capacité, étoile)], enrobages, avertissements, erreurs) d'une arme à distance."""
    if WEAPON_CLASS[weapon_type] == "bow":
        charges = parse_bow_charges(extra.get("charges"))
        errors = ([f"{len(charges)} niveaux de charge (au plus {BOW_CHARGE_LEVELS})"]
                  if len(charges) > BOW_CHARGE_LEVELS else [])
        return [(label, None, star) for label, star in charges], parse_coatings(extra.get("coatings")), [], errors
    shots, warnings, errors = parse_bowgun_ammo(extra.get("ammo"))
    return shots, [], warnings, errors


def ranged_weapons(conn: sqlite3.Connection) -> list[tuple[str, str, dict]]:
    marks = ", ".join(f"?{i + 1}" for i in range(len(RANGED_TYPES)))
    rows = conn.execute(f"SELECT id, weapon_type, extra FROM weapons WHERE weapon_type IN ({marks}) ORDER BY id",
                        RANGED_TYPES).fetchall()
    out = []
    for wid, wtype, extra in rows:
        try:
            data = json.loads(extra or "{}")
        except ValueError:
            data = {}
        out.append((wid, wtype, data if isinstance(data, dict) else {}))
    return out


def _check_constants(rules, ranged_present: bool, report: Report) -> None:
    for key in RANGED_CONSTANT_KEYS:
        entry = rules.constants.get(key)
        if entry is None:
            if ranged_present:
                report.error(f"Règles : constante manquante « {key} »")
            continue
        if not isinstance(entry, dict) or "value" not in entry:
            report.error(f"Règles : constante « {key} » sans valeur")
            continue
        if not _has_ref(entry):
            report.error(f"Règles : constante « {key} » sans source (ref)")
        value = entry["value"]
        if key == "critical_distance" and not _is_distance(value):
            report.error("Règles : « critical_distance » doit valoir {inside, outside} (nombres)")
        if key == "bow_charge" and not (
                isinstance(value, dict) and set(value) == {"raw", "element"}
                and all(isinstance(value[k], list) and len(value[k]) == BOW_CHARGE_LEVELS
                        and all(_num(x) for x in value[k]) for k in ("raw", "element"))):
            report.error(f"Règles : « bow_charge » doit valoir {{raw, element}}, {BOW_CHARGE_LEVELS} nombres chacun")
        if key == "ranged_star_note" and not (
                isinstance(value, dict) and all(isinstance(value.get(k), str) and value[k].strip() for k in WEAPON_CLASSES)):
            report.error("Règles : « ranged_star_note » doit donner un texte pour bow et bowgun")


def _check_hit(where: str, hit, weapon_class, report: Report) -> None:
    if not isinstance(hit, dict) or set(hit) - HIT_KEYS:
        report.error(f"Règles : {where} : composante invalide {hit}")
        return
    count = hit.get("count")
    if isinstance(count, bool) or not isinstance(count, int) or count < 1:
        report.error(f"Règles : {where} : count doit être un entier ≥ 1")
    for key in ("mv", "fixed"):
        if key in hit and (not _num(hit[key]) or hit[key] < 0):
            report.error(f"Règles : {where} : {key} doit être un nombre ≥ 0")
    element = hit.get("element")
    if element is None:
        return
    if (not isinstance(element, dict) or set(element) - {"type", "mode", "value"}
            or element.get("mode") not in ELEMENT_MODES or not _num(element.get("value"))):
        report.error(f"Règles : {where} : élément invalide {element}")
    elif element["mode"] == "weapon":
        if weapon_class != "bow" or element.get("type") is not None:
            report.error(f"Règles : {where} : élément « weapon » réservé aux arcs, sans type")
    elif element.get("type") not in DAMAGE_ELEMENTS:
        report.error(f"Règles : {where} : élément inconnu « {element.get('type')} »")


def validate_ranged(rules, conn: sqlite3.Connection, report: Report) -> None:
    present = {r[0] for r in conn.execute("SELECT DISTINCT weapon_type FROM weapons")}
    _check_constants(rules, any(t in present for t in RANGED_TYPES), report)

    labels: set = set()
    ids: set = set()
    for shot in rules.shots:
        sid = shot.get("id")
        if not sid or sid in ids:
            report.error(f"Règles : tir sans identifiant ou en double « {sid} »")
            continue
        ids.add(sid)
        where = f"tir « {sid} »"
        cls = shot.get("weapon_class")
        if cls not in WEAPON_CLASSES:
            report.error(f"Règles : {where} : weapon_class inconnue « {cls} »")
        ghs = shot.get("ghs")
        if not isinstance(ghs, str) or not ghs.strip():
            report.error(f"Règles : {where} : libellé GHS (ghs) manquant")
        elif (cls, ghs) in labels:
            report.error(f"Règles : {where} : libellé GHS « {ghs} » en double")
        labels.add((cls, ghs))
        if not str(shot.get("name_fr") or "").strip():
            report.error(f"Règles : {where} : name_fr manquant")
        if shot.get("group") not in SHOT_GROUPS:
            report.error(f"Règles : {where} : groupe inconnu « {shot.get('group')} »")
        hits = shot.get("hits")
        if not isinstance(hits, list) or (cls == "bow" and not hits):
            report.error(f"Règles : {where} : hits doit être une liste (non vide pour un arc)")
        else:
            for hit in hits:
                _check_hit(where, hit, cls, report)
        distance = shot.get("critical_distance", True)
        if not isinstance(distance, bool) and not _is_distance(distance):
            report.error(f"Règles : {where} : critical_distance doit valoir true, false ou {{inside, outside}}")
        if not _has_ref(shot):
            report.error(f"Règles : {where} sans source (ref)")

    coat_labels: set = set()
    coat_ids: set = set()
    for coat in rules.coatings:
        cid = coat.get("id")
        if not cid or cid in coat_ids:
            report.error(f"Règles : enrobage sans identifiant ou en double « {cid} »")
            continue
        coat_ids.add(cid)
        where = f"enrobage « {cid} »"
        ghs = coat.get("ghs")
        if not isinstance(ghs, str) or not ghs.strip() or ghs in coat_labels:
            report.error(f"Règles : {where} : libellé GHS manquant ou en double « {ghs} »")
        coat_labels.add(ghs)
        if not str(coat.get("name_fr") or "").strip():
            report.error(f"Règles : {where} : name_fr manquant")
        effects = coat.get("effects", {})
        if not isinstance(effects, dict) or any(k not in COATING_EFFECT_KEYS or not _num(v) for k, v in effects.items()):
            report.error(f"Règles : {where} : effects invalide {effects}")
        if not _has_ref(coat):
            report.error(f"Règles : {where} sans source (ref)")

    missing: Counter = Counter()
    for wid, wtype, extra in ranged_weapons(conn):
        cls = WEAPON_CLASS[wtype]
        shots, coatings, warnings, errors = weapon_loadout(wtype, extra)
        for message in warnings:
            report.warn(f"Tirs : {wid} : {message}", "Tirs")
        for message in errors:
            report.error(f"Tirs : {wid} : {message}")
        missing.update((cls, label) for label, _, _ in shots if (cls, label) not in labels)
        missing.update(("coating", label) for label in coatings if label not in coat_labels)
    for (kind, label), n in sorted(missing.items()):
        report.error(f"Tirs : {_KIND_FR[kind]} « {label} » absent des règles ({n} occurrence(s))")


def _hit_row(hit: dict) -> dict:
    element = hit.get("element")
    return {"count": hit.get("count", 1), "mv": hit.get("mv", 0), "fixed": hit.get("fixed", 0),
            "element": None if not element else
            {"type": element.get("type"), "mode": element.get("mode"), "value": element.get("value")}}


def write_ranged(conn: sqlite3.Connection, rules, game: str) -> None:
    shot_ids: dict = {}
    for shot in rules.shots:
        sid = f"{game}:shot:{shot['id']}"
        shot_ids[(shot.get("weapon_class"), shot.get("ghs"))] = sid
        conn.execute(
            "INSERT INTO ranged_shots (id, weapon_class, ghs, name_fr, shot_group, hits, critical_distance, estimate, ref) "
            "VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
            (sid, shot.get("weapon_class"), shot.get("ghs"), shot.get("name_fr", ""), shot.get("group"),
             json.dumps([_hit_row(h) for h in shot.get("hits") or []], ensure_ascii=False),
             json.dumps(shot.get("critical_distance", True)), 1 if shot.get("estimate") else 0, shot.get("ref", "")))
    coat_ids: dict = {}
    for coat in rules.coatings:
        cid = f"{game}:coating:{coat['id']}"
        coat_ids[coat.get("ghs")] = cid
        conn.execute(
            "INSERT INTO ranged_coatings (id, ghs, name_fr, effects, estimate, ref) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
            (cid, coat.get("ghs"), coat.get("name_fr", ""), json.dumps(coat.get("effects") or {}, ensure_ascii=False),
             1 if coat.get("estimate") else 0, coat.get("ref", "")))
    for wid, wtype, extra in ranged_weapons(conn):
        cls = WEAPON_CLASS[wtype]
        shots, coatings, _, _ = weapon_loadout(wtype, extra)
        for position, (label, capacity, starred) in enumerate(shots, start=1):
            sid = shot_ids.get((cls, label))
            if sid is not None:
                conn.execute("INSERT OR IGNORE INTO weapon_shots (weapon_id, position, shot_id, capacity, starred) "
                             "VALUES (?1, ?2, ?3, ?4, ?5)", (wid, position, sid, capacity, 1 if starred else 0))
        for position, label in enumerate(coatings, start=1):
            cid = coat_ids.get(label)
            if cid is not None:
                conn.execute("INSERT OR IGNORE INTO weapon_coatings (weapon_id, position, coating_id) VALUES (?1, ?2, ?3)",
                             (wid, position, cid))
```

- [ ] **Step 5 : `pipeline/rules.py` (sections de tir, portée, effets de tir)**

Modifications exactes :

1. `from pipeline.report import Report` devient :

```python
from pipeline.ranged import RANGED_TYPES, SHOT_GROUPS, validate_ranged, write_ranged
from pipeline.report import Report
```

2. Fin de `EFFECT_KEYS` : la ligne `"sharpness_plus", "awaken", "weakness_exploit", "combo", "fixed_damage_table", "fixed_share"}` devient

```python
               "sharpness_plus", "awaken", "weakness_exploit", "combo", "fixed_damage_table", "fixed_share",
               "shot_mult", "shot_groups", "fixed_mult"}
```

3. Après `MODIFIER_KINDS = ("skill", "item", "food", "felyne", "other")`, ajouter `MODIFIER_SCOPES = ("melee", "ranged", "both")`.

4. Dans `class Rules`, après `options: list = field(default_factory=list)` :

```python
    shots: list = field(default_factory=list)
    coatings: list = field(default_factory=list)
```

5. Dans `load_rules`, la ligne `modifiers=list(raw.get("modifiers") or []), options=list(raw.get("options") or []))` devient

```python
                 modifiers=list(raw.get("modifiers") or []), options=list(raw.get("options") or []),
                 shots=list(raw.get("ranged_shots") or []), coatings=list(raw.get("ranged_coatings") or []))
```

6. À la fin de `_check_effects`, après le contrôle de `combo` :

```python
    groups = effects.get("shot_groups")
    if groups is not None and (not isinstance(groups, list) or any(g not in SHOT_GROUPS for g in groups)):
        report.error(f"Règles : {where} : shot_groups invalide {groups}")
```

7. Dans `validate_rules`, juste après la boucle `for wtype in MELEE_TYPES:` (combos de référence et multiplicateurs) :

```python
    for wtype in RANGED_TYPES:
        if wtype in present and wtype not in multipliers:
            report.error(f"Règles : pas de multiplicateur d'affichage pour « {wtype} »")
```

8. Dans la boucle des modificateurs de `validate_rules`, juste avant `if mod.get("kind") == "skill" and mod.get("skill_id") not in skills:` :

```python
        if mod.get("scope", "both") not in MODIFIER_SCOPES:
            report.error(f"Règles : {where} : portée inconnue « {mod.get('scope')} » (melee, ranged ou both)")
```

9. À la fin de `validate_rules`, après la boucle des options, ajouter une ligne vide puis `    validate_ranged(rules, conn, report)`.

10. Dans `write_rules`, la boucle d'insertion des modificateurs devient :

```python
    for mod in rules.modifiers:
        conn.execute(
            "INSERT INTO modifiers (id, source_kind, source_id, name_fr, effects, stack_group, stack_rank, scope, "
            "estimate, ref) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)",
            (f"{game}:modifier:{mod['id']}", mod.get("kind"), mod.get("skill_id"), mod.get("name_fr", ""),
             json.dumps(mod.get("effects") or {}, ensure_ascii=False), mod.get("group", ""), mod.get("rank", 0),
             mod.get("scope", "both"), _flag(mod), mod.get("ref", "")))
```

11. Dans `write_rules`, juste avant le `conn.commit()` final : `    write_ranged(conn, rules, game)`.

`pipeline/build.py` et `pipeline/fixture_db.py` appellent déjà `validate_rules` puis `write_rules` : aucun autre branchement.

- [ ] **Step 6 : tests du pipeline (verts)**

Run: `.venv/Scripts/python -m pytest pipeline/tests/test_ranged.py pipeline/tests/test_rules.py pipeline/tests/test_schema.py pipeline/tests/test_fixture_db.py pipeline/tests/test_build.py -q`
Expected : PASS.

- [ ] **Step 7 : l'appli accepte les schémas 5 à 8**

`app/src/data/gameDb.ts` :

```ts
/** Versions lisibles : la 5 n'a pas les tables de déblocage, la 6 pas celles de la cantine, la 7 pas celles des tirs
 * (écrans ou armes concernés : « base à mettre à jour »). */
export const SUPPORTED_SCHEMA_VERSIONS: readonly string[] = ["5", "6", "7", "8"];
/** Version attendue, affichée quand la base est incompatible. */
export const SUPPORTED_SCHEMA_VERSION = "8";
```

`app/scripts/prepare-game-db.mjs` : `const SUPPORTED = "7";` devient `const SUPPORTED = "8";`.

Créer `app/src/data/queries/rangedRules.ts` (complété à la Task 3) :

```ts
/** Constantes de tir de rules_constants : leur marque « estimé » ne vaut que pour les arcs et fusarbalètes. */
export const RANGED_CONSTANT_KEYS: readonly string[] = ["critical_distance", "bow_charge", "ranged_star_note"];
```

`app/src/data/queries/damageRules.ts` : ajouter `import { RANGED_CONSTANT_KEYS } from "./rangedRules";` après `import type { GameDb } from "../gameDb";`, et remplacer la dernière ligne de `loadDamageRules` (`return { constants, constantsEstimate: constRows.some((r) => Number(r.estimate) === 1), combos, modifiers, options };`) par :

```ts
  return {
    constants,
    constantsEstimate: constRows.some((r) => !RANGED_CONSTANT_KEYS.includes(String(r.key)) && Number(r.estimate) === 1),
    combos, modifiers, options,
  };
```

(la base de test marque `bow_charge` comme estimé : le corps à corps ne doit pas recevoir la marque « estimation » pour autant.)

`app/tests/unit/gameDb.test.ts` : `expect(error.expected).toBe("7");` devient `toBe("8")`, et ajouter avant le test « ferme la base quand le schéma est incompatible » :

```ts
  it("accepte encore une base de schéma 7 (sans tables de tir)", async () => {
    const path = join(mkdtempSync(join(tmpdir(), "mh-")), "v7.game.db");
    copyFileSync(FIXTURE, path);
    const raw = new DatabaseSync(path);
    raw.exec("DROP TABLE weapon_shots; DROP TABLE weapon_coatings; DROP TABLE ranged_shots; DROP TABLE ranged_coatings; "
      + "ALTER TABLE modifiers DROP COLUMN scope; UPDATE meta SET value = '7' WHERE key = 'schema_version'");
    raw.close();
    const db = await openGameDb(path, nodeFileOps, async (p) => openNodeDb(p, { readOnly: true }));
    expect(db.game).toBe("mh4u");
    await db.close();
  });
```

`app/tests/unit/buildQueries.test.ts` : `expect(d.weapons.size).toBe(7);` devient `toBe(9);` (deux armes à distance ajoutées à la base de test).

`app/tests/e2e/errors.spec.ts` : `toContainText("attendu 7")` devient `toContainText("attendu 8")`.

- [ ] **Step 8 : reconstruire la vraie base et la base de test**

Run :

```bash
.venv/Scripts/python -m pipeline build mh4u --offline
.venv/Scripts/python -m pipeline build-fixture app/tests/fixtures/test.game.db
.venv/Scripts/python -m pytest -q
```

Expected : build terminé, `data/mh4u.report.md` sans erreur (section « Erreurs (0) ») et un avertissement « Tirs » pour `mh4u:weapon:7063` (capacité illisible « Exhaust2 ^ ») ; `pytest` tout vert, tests `real` compris. Si le build échoue sur le contenu de `pipeline/rules/mh4u.yaml` (tir absent, source manquante, forme invalide), corriger le YAML (donnée) et non le code, et le signaler au contrôleur.

Puis, dans `app/` : `npm test` et `npm run typecheck` → PASS.

- [ ] **Step 9 : documentation des données**

`pipeline/schema/LIRE_LES_DONNEES.md` :
- première phrase : `version 7` devient `version 8` ;
- section « 7. Identifiants », à la fin de la deuxième puce, ajouter : « Les configurations du comparateur référencent aussi des identifiants de règles (`mh4u:modifier:…`, `mh4u:option:…`, `mh4u:shot:…`, `mh4u:coating:…`), stables tant que l'`id` du YAML ne change pas. » ;
- section « 8. Règles de dégâts » : `(corps à corps uniquement)` devient `(corps à corps ; arcs et fusarbalètes : section 11)` ; dans la puce `modifiers`, après `stack_group` et `stack_rank` (au sein d'un groupe, seul le rang le plus élevé s'applique), ajouter `, scope (melee, ranged ou both : armes auxquelles le modificateur s'applique)` ; à la fin de la phrase « Clés d'effets autorisées : … », ajouter `, shot_mult (multiplicateur du brut des tirs dont le groupe est dans shot_groups, tous si shot_groups est absent), shot_groups (groupes de tirs), fixed_mult (multiplicateur des dégâts fixes des mêmes tirs)` ;
- ajouter à la fin du fichier :

```markdown
## 11. Tirs (arcs et fusarbalètes)

- `rules_constants` : `display_multiplier` couvre aussi `bow`, `light_bowgun`, `heavy_bowgun` ; `critical_distance` = `{inside, outside}` (multiplicateur du brut en distance critique et hors distance critique) ; `bow_charge` = `{raw: [4 nombres], element: [4 nombres]}` (niveaux de charge 1 à 4 d'un arc) ; `ranged_star_note` = `{bow, bowgun}` (sens du « * » de GHS, texte affiché).
- `ranged_shots(id, weapon_class, ghs, name_fr, shot_group, hits, critical_distance, estimate, ref)` : `<jeu>:shot:<id>` ; `weapon_class` `bow` ou `bowgun` (fusarbalètes légères et lourdes) ; `ghs` = libellé de `weapons.extra.ammo` (« Normal2 ») ou de `weapons.extra.charges` sans « * » (« Rapid L3 ») — la munition Dragon a `ghs = 'Dragon'` (GHS l'écrit « Blast », voir plus bas) ; `shot_group` ∈ `normal`, `pierce`, `pellet`, `crag`, `clust`, `slicing`, `element`, `status`, `support`, `special` ; `hits` = liste JSON de composantes `{count, mv, fixed, element}` (liste vide = aucun dégât) ; `element` = `null` ou `{type, mode, value}` : `fixed` (élément réel par impact), `attack` (attaque réelle × `value`), `weapon` (arc : élément de l'arc × `value`, `type` `null`) ; `critical_distance` JSON = `true` (constante), `false` (sans effet) ou `{inside, outside}` propre au tir.
- `ranged_coatings(id, ghs, name_fr, effects, estimate, ref)` : `<jeu>:coating:<id>` ; `ghs` = libellé de `weapons.extra.coatings` (`Power`, `C. Range`…) ; `effects` = `{raw_mult?, element_mult?}`, `{}` = sans effet sur les dégâts.
- `weapon_shots(weapon_id, position, shot_id, capacity, starred)` : fusarbalète : munitions dans l'ordre de `weapons.extra.ammo`, `capacity` = capacité (`NULL` si GHS la rend illisible, ex. « ^ ») ; arc : `position` = niveau de charge (1 à 4), `capacity` `NULL` ; `starred = 1` : marqué « * » dans GHS (sens : `ranged_star_note`).
- `weapon_coatings(weapon_id, position, coating_id)` : enrobages utilisables par un arc (emplacements « - » omis).
- Lecture de GHS : `ammo` = « <libellé> <capacité>[*] » séparés par « | ». GHS libelle « Blast » deux munitions : celle rangée avant `Tranq`, `Paint`, `Demon`, `Armor` ou `Slicing` est la munition Dragon (Kiranico : `dragon`), celle rangée après est la munition explosive (Kiranico : `slime`). `weapons.extra.special_ammo` (tir rapide, tir accroupi) n'est pas lu.
- Calcul (appli) : brut d'une composante = `count` × attaque réelle × `mv`/100 × facteur critique × hitzone `shot`/100 (Point faible compris) × distance × `raw_mult` de l'enrobage × `shot_mult` des modificateurs du groupe × `bow_charge.raw[niveau − 1]` (arc) ; élément × hitzone de l'élément × `element_mult` de l'enrobage × `bow_charge.element[niveau − 1]` (arc) ; fixe = `count` × `fixed` × `fixed_mult`, sans hitzone ; tir complet = somme des composantes. Pas de multiplicateur de défense de quête.
- Contrôles : le build échoue sur une constante de tir manquante (si la base a des armes à distance) ou mal formée, un tir ou enrobage sans source, en double ou de forme invalide, une portée ou un groupe de tirs inconnu, un multiplicateur d'affichage manquant, une munition, un tir d'arc ou un enrobage d'une arme absent des règles, un « Blast » ambigu ou une munition en double sur une arme. Une capacité illisible est un avertissement (« Tirs »).
- Une base de schéma 5 à 7 (sans ces tables ni `modifiers.scope`) reste lisible par l'appli : le comparateur affiche « base à mettre à jour » pour les arcs et fusarbalètes ; tous les modificateurs valent alors pour le corps à corps.
```

- [ ] **Step 10 : commit**

```bash
git add pipeline/schema pipeline/ranged.py pipeline/rules.py pipeline/fixture_db.py pipeline/tests \
  app/src/data/gameDb.ts app/scripts/prepare-game-db.mjs app/src/data/queries/rangedRules.ts \
  app/src/data/queries/damageRules.ts app/tests/unit/gameDb.test.ts app/tests/unit/buildQueries.test.ts \
  app/tests/e2e/errors.spec.ts app/tests/fixtures/test.game.db
git commit -m "feat(pipeline): tirs des arcs et fusarbalètes — schéma v8, munitions, enrobages, portée des modificateurs

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3 : Données appli — règles de tir, munitions des armes, portée des modificateurs

**Files:**
- Modify: `app/src/domain/damageTypes.ts`, `app/src/data/queries/rangedRules.ts`, `app/src/data/queries/damageRules.ts`, `app/src/data/queries/weapon.ts`
- Create: `app/tests/unit/rangedQueries.test.ts`
- Modify (tests) : `app/tests/unit/damageQueries.test.ts`, `app/tests/unit/damage.test.ts`

**Interfaces:**
- Consumes: tables `ranged_shots`, `ranged_coatings`, `weapon_shots`, `weapon_coatings`, `modifiers.scope`, constantes de tir (Task 2) ; base de test (armes `mh4u:weapon:9004` « Fusarbalète test », `mh4u:weapon:9005` « Arc test »).
- Produces:

```ts
// app/src/domain/damageTypes.ts (ajouts)
export type ModifierScope = "melee" | "ranged" | "both";
// ModifierDef.scope?: ModifierScope ; DamageRules.ranged?: RangedRules | null ; PartKey inclut "shot"
// Effects : shot_mult?, shot_groups?, fixed_mult?
export type WeaponClass = "bow" | "bowgun";
export type ShotElementMode = "fixed" | "attack" | "weapon";
export interface ShotElement { type: DamageElement | null; mode: ShotElementMode; value: number }
export interface ShotHit { count: number; mv: number; element: ShotElement | null; fixed: number }
export interface Distance { inside: number; outside: number }
export interface RangedShot { id; weaponClass; ghs; nameFr; group; hits: ShotHit[]; criticalDistance: boolean | Distance; estimate }
export interface CoatingEffects { raw_mult?: number; element_mult?: number }
export interface RangedCoating { id; ghs; nameFr; effects: CoatingEffects; estimate }
export interface RangedConstants { criticalDistance: Distance; bowCharge: { raw: number[]; element: number[] }; starNote: Record<WeaponClass, string> }
export interface RangedRules { constants: RangedConstants; constantsEstimate: boolean; shots: RangedShot[]; coatings: RangedCoating[] }
export interface WeaponShot { position: number; shotId: string; capacity: number | null; starred: boolean }
export interface RangedLoadout { shots: WeaponShot[]; coatingIds: string[] }
// app/src/data/queries/rangedRules.ts
export const RANGED_TABLES: readonly string[];
export const RANGED_CONSTANT_KEYS: readonly string[];
export async function hasRangedTables(db): Promise<boolean>
export async function hasModifierScope(db): Promise<boolean>
export async function loadRangedRules(db): Promise<RangedRules | null>      // null : base < 8 ou constantes manquantes
export async function loadRangedLoadout(db, weaponId: string): Promise<RangedLoadout>
// app/src/data/queries/damageRules.ts
export async function loadDamageRules(db): Promise<DamageRules | null>       // + scope des modificateurs, + ranged
// app/src/data/queries/weapon.ts
export const RANGED_TYPES: string[];                                          // ["bow", "light_bowgun", "heavy_bowgun"]
export function listComparatorWeapons(db, showHidden: boolean): Promise<WeaponListEntry[]>
export function partHitzones(rows, state): PartHitzones[]                     // values.shot ajouté
```

- [ ] **Step 1 : tests (rouges)**

Créer `app/tests/unit/rangedQueries.test.ts` :

```ts
import { copyFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { openGameDb, type GameDb } from "../../src/data/gameDb";
import { loadDamageRules } from "../../src/data/queries/damageRules";
import { hasRangedTables, loadRangedLoadout, loadRangedRules } from "../../src/data/queries/rangedRules";
import { listComparatorWeapons, RANGED_TYPES } from "../../src/data/queries/weapon";
import { openNodeDb } from "../support/nodeExecutor";
import { nodeFileOps } from "../support/nodeFileOps";

const FIXTURE = join(import.meta.dirname, "..", "fixtures", "test.game.db");
const open = (path: string) => openGameDb(path, nodeFileOps, async (p) => openNodeDb(p, { readOnly: true }));

describe("requêtes des tirs", () => {
  let db: GameDb;
  beforeAll(async () => {
    db = await open(FIXTURE);
  });
  afterAll(async () => {
    await db.close();
  });

  it("règles de tir : constantes, tirs, enrobages", async () => {
    expect(await hasRangedTables(db)).toBe(true);
    const r = (await loadRangedRules(db))!;
    expect(r.constants).toEqual({
      criticalDistance: { inside: 1, outside: 0.8 },
      bowCharge: { raw: [0.4, 1, 1.5, 1.85], element: [0.7, 0.85, 1, 1.125] },
      starNote: { bow: "Niveau de charge débloqué par un talent (test).", bowgun: "Munition chargeable avec un talent (test)." },
    });
    expect(r.constantsEstimate).toBe(true);
    expect(r.shots).toHaveLength(12);
    expect(r.shots.find((s) => s.id === "mh4u:shot:slicing")).toEqual({
      id: "mh4u:shot:slicing", weaponClass: "bowgun", ghs: "Slicing", nameFr: "Munition tranchante", group: "slicing",
      hits: [{ count: 1, mv: 10, fixed: 0, element: null }, { count: 3, mv: 0, fixed: 10, element: null }],
      criticalDistance: false, estimate: false,
    });
    expect(r.shots.find((s) => s.id === "mh4u:shot:pellet_1")!.criticalDistance).toEqual({ inside: 1, outside: 0.5 });
    expect(r.shots.find((s) => s.id === "mh4u:shot:normal_2")!.criticalDistance).toBe(true);
    expect(r.shots.find((s) => s.id === "mh4u:shot:flaming")).toMatchObject({
      hits: [{ count: 1, mv: 5, fixed: 0, element: { type: "fire", mode: "fixed", value: 45 } }], estimate: true,
    });
    expect(r.shots.find((s) => s.id === "mh4u:shot:bow_rapid_2")!.hits[1]).toEqual(
      { count: 1, mv: 4, fixed: 0, element: { type: null, mode: "weapon", value: 0.5 } });
    expect(r.coatings.map((c) => c.id)).toEqual(
      ["mh4u:coating:power", "mh4u:coating:poison", "mh4u:coating:close_range", "mh4u:coating:paint"]);
    expect(r.coatings[0]).toEqual({ id: "mh4u:coating:power", ghs: "Power", nameFr: "Fiole de force", effects: { raw_mult: 1.5 }, estimate: false });
  });

  it("munitions d'une fusarbalète (Dragon libellée « Blast » par GHS) ; niveaux et enrobages d'un arc", async () => {
    const lbg = await loadRangedLoadout(db, "mh4u:weapon:9004");
    expect(lbg.shots.map((s) => [s.position, s.shotId, s.capacity, s.starred])).toEqual([
      [1, "mh4u:shot:normal_2", 4, false], [2, "mh4u:shot:pierce_3", 3, true], [3, "mh4u:shot:pellet_1", 5, false],
      [4, "mh4u:shot:flaming", 3, false], [5, "mh4u:shot:dragon", 1, false], [6, "mh4u:shot:tranq", 2, false],
      [7, "mh4u:shot:slicing", 2, false], [8, "mh4u:shot:blast", 2, true],
    ]);
    expect(lbg.coatingIds).toEqual([]);
    const bow = await loadRangedLoadout(db, "mh4u:weapon:9005");
    expect(bow.shots).toEqual([
      { position: 1, shotId: "mh4u:shot:bow_rapid_2", capacity: null, starred: false },
      { position: 2, shotId: "mh4u:shot:bow_rapid_3", capacity: null, starred: false },
      { position: 3, shotId: "mh4u:shot:bow_spread_3", capacity: null, starred: false },
      { position: 4, shotId: "mh4u:shot:bow_pierce_4", capacity: null, starred: true },
    ]);
    expect(bow.coatingIds).toEqual(["mh4u:coating:power", "mh4u:coating:poison", "mh4u:coating:close_range", "mh4u:coating:paint"]);
    expect(await loadRangedLoadout(db, "mh4u:weapon:9001")).toEqual({ shots: [], coatingIds: [] });
  });

  it("règles du comparateur : portée des modificateurs, règles de tir jointes, estimation du corps à corps inchangée", async () => {
    const r = (await loadDamageRules(db))!;
    expect(r.modifiers.find((m) => m.id === "mh4u:modifier:normal_up")).toMatchObject({
      scope: "ranged", effects: { shot_mult: 1.1, shot_groups: ["normal"] },
    });
    expect(r.modifiers.find((m) => m.id === "mh4u:modifier:attack_up_s")!.scope).toBe("both");
    expect(r.constantsEstimate).toBe(false);
    expect(r.constants.displayMultiplier.light_bowgun).toBe(1.3);
    expect(r.ranged!.shots).toHaveLength(12);
  });

  it("liste du comparateur : corps à corps, arcs et fusarbalètes", async () => {
    expect(RANGED_TYPES).toEqual(["bow", "light_bowgun", "heavy_bowgun"]);
    const list = await listComparatorWeapons(db, false);
    expect(list.find((w) => w.id === "mh4u:weapon:9004")!.label).toBe("Fusarbalète test · Fusarbalète léger");
    expect(list.find((w) => w.id === "mh4u:weapon:9005")!.label).toBe("Arc test · Arc");
    expect(list.some((w) => w.id === "mh4u:weapon:9001")).toBe(true);
  });

  it("base de schéma 7 : pas de règles de tir, modificateurs valables partout", async () => {
    const path = join(mkdtempSync(join(tmpdir(), "mh-")), "v7.game.db");
    copyFileSync(FIXTURE, path);
    const raw = new DatabaseSync(path);
    raw.exec("DROP TABLE weapon_shots; DROP TABLE weapon_coatings; DROP TABLE ranged_shots; DROP TABLE ranged_coatings; "
      + "ALTER TABLE modifiers DROP COLUMN scope; "
      + "DELETE FROM rules_constants WHERE key IN ('critical_distance', 'bow_charge', 'ranged_star_note'); "
      + "UPDATE meta SET value = '7' WHERE key = 'schema_version'");
    raw.close();
    const old = await open(path);
    try {
      expect(await hasRangedTables(old)).toBe(false);
      expect(await loadRangedRules(old)).toBeNull();
      const r = (await loadDamageRules(old))!;
      expect(r.ranged).toBeNull();
      expect(r.modifiers.every((m) => m.scope === "both")).toBe(true);
      expect(r.combos.length).toBeGreaterThan(0);
    } finally {
      await old.close();
    }
  });
});
```

`app/tests/unit/damageQueries.test.ts` : dans l'objet attendu de `mega_demondrug`, ajouter `scope: "both",` après `estimate: false,` ; dans le test des hitzones, l'attendu devient `{ cut: 65, impact: 65, shot: 55, fire: 0, water: 10, thunder: 15, ice: 10, dragon: 20 }`.

`app/tests/unit/damage.test.ts` (le type `PartKey` gagne `shot`) : le helper `hz` devient

```ts
const hz = (part: string, cut: number | null, ice: number | null, fire: number | null = 0): PartHitzones =>
  ({ part, values: { cut, impact: cut, shot: cut, fire, water: 0, thunder: 0, ice, dragon: 0 } });
```

et la partie `wing` du test « modificateur inconnu signalé ; hitzone NULL = 0… » devient `{ part: "Aile", values: { cut: null, impact: null, shot: null, fire: null, water: null, thunder: null, ice: null, dragon: null } }`.

Run (dans `app/`) : `npx vitest run tests/unit/rangedQueries.test.ts tests/unit/damageQueries.test.ts`
Expected : FAIL (exports `hasRangedTables`, `loadRangedLoadout`, `loadRangedRules`, `listComparatorWeapons`, `RANGED_TYPES` absents ; `scope` et `shot` absents).

- [ ] **Step 2 : types**

Remplacer `app/src/domain/damageTypes.ts` par :

```ts
export type HitType = "cut" | "impact";
export const DAMAGE_ELEMENTS = ["fire", "water", "thunder", "ice", "dragon"] as const;
export type DamageElement = (typeof DAMAGE_ELEMENTS)[number];
export interface DamageConstants { displayMultiplier: Record<string, number>; sharpnessRaw: number[]; sharpnessElement: number[]; critMultiplier: number; negativeCritMultiplier: number; elementDivisor: number; weaknessExploit: { threshold: number; affinity?: number; hitzone_add?: number }; elementMultCap?: number }
export interface ComboHit { mv: number; type: HitType }
export interface Combo { id: string; weaponType: string; nameFr: string; hits: ComboHit[]; elementMult: number; isReference: boolean; estimate: boolean }
export interface Effects { attack_add?: number; attack_mult?: number; affinity_add?: number; element_add?: number; element_mult?: number; element_types?: string[]; sharpness_plus?: number; awaken?: boolean; weakness_exploit?: boolean; combo?: string; fixed_damage_table?: Record<string, number>; fixed_share?: number; shot_mult?: number; shot_groups?: string[]; fixed_mult?: number }
export type ModifierKind = "skill" | "item" | "food" | "felyne" | "other";
/** Portée d'un modificateur : corps à corps, tir ou les deux (absent = les deux). */
export type ModifierScope = "melee" | "ranged" | "both";
export interface ModifierDef { id: string; kind: ModifierKind; skillId: string | null; nameFr: string; group: string; rank: number; effects: Effects; estimate: boolean; scope?: ModifierScope }
export interface WeaponOption { id: string; nameFr: string; weaponTypes: string[]; condition: { phial?: string; shelling_type?: string }; effects: Effects; estimate: boolean }
export interface DamageRules { constants: DamageConstants; constantsEstimate: boolean; combos: Combo[]; modifiers: ModifierDef[]; options: WeaponOption[]; ranged?: RangedRules | null }
export interface WeaponElement { type: string; value: number; awaken: boolean }
export interface WeaponStats { id: string; nameFr: string; type: string; displayAttack: number; affinity: number; elements: WeaponElement[]; sharpness: { base: number[]; plus1: number[] } | null; phial: string | null; shellingType: string | null }
export type PartKey = "cut" | "impact" | "shot" | DamageElement;
export interface PartHitzones { part: string; values: Record<PartKey, number | null> }
export interface DamageInput { sharpness: number | null; optionId: string | null; modifierIds: string[] }
export interface PartDamage { part: string; raw: number; element: number; fixed: number; total: number; affinity: number }
export interface DamageTotals { raw: number; element: number; fixed: number; total: number }
export interface RejectedModifier { modifier: ModifierDef; reason: string }
export type DamageResult =
  | { ok: true; combo: Combo; option: WeaponOption | null; attack: number; affinity: number; elements: { type: string; value: number }[]; sharpness: number | null; maxSharpness: number | null; parts: PartDamage[]; average: DamageTotals; applied: ModifierDef[]; rejected: RejectedModifier[]; warnings: string[]; estimate: boolean }
  | { ok: false; error: string };

// Tir : arcs et fusarbalètes.
export type WeaponClass = "bow" | "bowgun";
/** fixed : élément par impact ; attack : attaque réelle × valeur ; weapon (arc) : élément de l'arc × valeur. */
export type ShotElementMode = "fixed" | "attack" | "weapon";
export interface ShotElement { type: DamageElement | null; mode: ShotElementMode; value: number }
export interface ShotHit { count: number; mv: number; element: ShotElement | null; fixed: number }
export interface Distance { inside: number; outside: number }
export interface RangedShot { id: string; weaponClass: WeaponClass; ghs: string; nameFr: string; group: string; hits: ShotHit[]; criticalDistance: boolean | Distance; estimate: boolean }
export interface CoatingEffects { raw_mult?: number; element_mult?: number }
export interface RangedCoating { id: string; ghs: string; nameFr: string; effects: CoatingEffects; estimate: boolean }
export interface RangedConstants { criticalDistance: Distance; bowCharge: { raw: number[]; element: number[] }; starNote: Record<WeaponClass, string> }
export interface RangedRules { constants: RangedConstants; constantsEstimate: boolean; shots: RangedShot[]; coatings: RangedCoating[] }
/** Munition (fusarbalète : position dans la liste GHS) ou niveau de charge (arc : position = niveau). */
export interface WeaponShot { position: number; shotId: string; capacity: number | null; starred: boolean }
export interface RangedLoadout { shots: WeaponShot[]; coatingIds: string[] }
```

- [ ] **Step 3 : requêtes**

Remplacer `app/src/data/queries/rangedRules.ts` par :

```ts
import type {
  CoatingEffects, DamageElement, Distance, RangedCoating, RangedLoadout, RangedRules, RangedShot, ShotElementMode, ShotHit,
  WeaponClass, WeaponShot,
} from "../../domain/damageTypes";
import type { GameDb } from "../gameDb";

type Db = Pick<GameDb, "select">;
type Raw = Record<string, unknown>;

/** Tables de tir (schéma 8). */
export const RANGED_TABLES: readonly string[] = ["ranged_shots", "ranged_coatings", "weapon_shots", "weapon_coatings"];
/** Constantes de tir de rules_constants : leur marque « estimé » ne vaut que pour les arcs et fusarbalètes. */
export const RANGED_CONSTANT_KEYS: readonly string[] = ["critical_distance", "bow_charge", "ranged_star_note"];

const json = <T>(v: unknown, fallback: T): T => {
  try {
    return v === null || v === undefined ? fallback : (JSON.parse(String(v)) as T);
  } catch {
    return fallback;
  }
};
const num = (v: unknown, fallback: number): number => (typeof v === "number" && Number.isFinite(v) ? v : fallback);
const isDistance = (v: unknown): v is Distance =>
  typeof v === "object" && v !== null && typeof (v as Distance).inside === "number" && typeof (v as Distance).outside === "number";

/** Vrai si la base contient les tables de tir (schéma 8). */
export async function hasRangedTables(db: Db): Promise<boolean> {
  const rows = await db.select<{ n: number }>(
    "SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'table' AND name IN (?1, ?2, ?3, ?4)", [...RANGED_TABLES]);
  return Number(rows[0]?.n ?? 0) === RANGED_TABLES.length;
}

/** Vrai si la table modifiers a la colonne scope (schéma 8). */
export async function hasModifierScope(db: Db): Promise<boolean> {
  const rows = await db.select<{ n: number }>("SELECT COUNT(*) AS n FROM pragma_table_info('modifiers') WHERE name = ?1", ["scope"]);
  return Number(rows[0]?.n ?? 0) === 1;
}

function toHit(h: Raw): ShotHit {
  const el = h.element && typeof h.element === "object" ? (h.element as Raw) : null;
  return {
    count: num(h.count, 1), mv: num(h.mv, 0), fixed: num(h.fixed, 0),
    element: el ? { type: typeof el.type === "string" ? (el.type as DamageElement) : null, mode: String(el.mode) as ShotElementMode, value: num(el.value, 0) } : null,
  };
}

/** Constantes, tirs et enrobages ; null si la base est trop ancienne ou incomplète. */
export async function loadRangedRules(db: Db): Promise<RangedRules | null> {
  if (!(await hasRangedTables(db))) return null;
  const constRows = await db.select<Raw>("SELECT key, value, estimate FROM rules_constants WHERE key IN (?1, ?2, ?3)", [...RANGED_CONSTANT_KEYS]);
  const k = new Map(constRows.map((r) => [String(r.key), json<unknown>(r.value, null)]));
  const distance = k.get("critical_distance");
  const charge = k.get("bow_charge") as { raw?: unknown; element?: unknown } | null | undefined;
  const note = k.get("ranged_star_note") as Raw | null | undefined;
  if (!isDistance(distance) || !charge || !Array.isArray(charge.raw) || !Array.isArray(charge.element) || !note) return null;
  const shots: RangedShot[] = (await db.select<Raw>(
    "SELECT id, weapon_class, ghs, name_fr, shot_group, hits, critical_distance, estimate FROM ranged_shots ORDER BY rowid",
  )).map((r) => {
    const cd = json<unknown>(r.critical_distance, true);
    return {
      id: String(r.id), weaponClass: String(r.weapon_class) as WeaponClass, ghs: String(r.ghs), nameFr: String(r.name_fr),
      group: String(r.shot_group), hits: json<Raw[]>(r.hits, []).map(toHit),
      criticalDistance: cd === false ? false : isDistance(cd) ? cd : true, estimate: Number(r.estimate) === 1,
    };
  });
  if (shots.length === 0) return null;
  const coatings: RangedCoating[] = (await db.select<Raw>(
    "SELECT id, ghs, name_fr, effects, estimate FROM ranged_coatings ORDER BY rowid",
  )).map((r) => ({
    id: String(r.id), ghs: String(r.ghs), nameFr: String(r.name_fr), effects: json<CoatingEffects>(r.effects, {}), estimate: Number(r.estimate) === 1,
  }));
  return {
    constants: {
      criticalDistance: distance,
      bowCharge: { raw: charge.raw.map(Number), element: charge.element.map(Number) },
      starNote: { bow: String(note.bow ?? ""), bowgun: String(note.bowgun ?? "") },
    },
    constantsEstimate: constRows.some((r) => Number(r.estimate) === 1),
    shots,
    coatings,
  };
}

/** Munitions (fusarbalète) ou niveaux de charge (arc) et enrobages d'une arme, dans l'ordre du jeu. */
export async function loadRangedLoadout(db: Db, weaponId: string): Promise<RangedLoadout> {
  const shots = (await db.select<Raw>(
    "SELECT position, shot_id, capacity, starred FROM weapon_shots WHERE weapon_id = ?1 ORDER BY position", [weaponId],
  )).map((r): WeaponShot => ({
    position: Number(r.position), shotId: String(r.shot_id),
    capacity: r.capacity === null || r.capacity === undefined ? null : Number(r.capacity), starred: Number(r.starred) === 1,
  }));
  const coatingIds = (await db.select<Raw>(
    "SELECT coating_id FROM weapon_coatings WHERE weapon_id = ?1 ORDER BY position", [weaponId],
  )).map((r) => String(r.coating_id));
  return { shots, coatingIds };
}
```

`app/src/data/queries/damageRules.ts` :
- la ligne d'import des types devient `import type { Combo, ComboHit, DamageConstants, DamageRules, Effects, ModifierDef, ModifierKind, ModifierScope, WeaponOption } from "../../domain/damageTypes";` ;
- `import { RANGED_CONSTANT_KEYS } from "./rangedRules";` devient `import { hasModifierScope, loadRangedRules, RANGED_CONSTANT_KEYS } from "./rangedRules";` ;
- la lecture des modificateurs devient :

```ts
  // Base de schéma 7 ou plus ancienne : pas de colonne scope, tous les modificateurs valent pour les deux.
  const scope = (await hasModifierScope(db)) ? "scope" : "'both' AS scope";
  const modifiers: ModifierDef[] = (await db.select<Raw>(
    `SELECT id, source_kind, source_id, name_fr, effects, stack_group, stack_rank, estimate, ${scope} FROM modifiers ORDER BY rowid`,
  )).map((r) => ({
    id: String(r.id), kind: String(r.source_kind) as ModifierKind, skillId: r.source_id ? String(r.source_id) : null,
    nameFr: String(r.name_fr), group: String(r.stack_group), rank: Number(r.stack_rank), effects: json<Effects>(r.effects, {}),
    estimate: Number(r.estimate) === 1, scope: String(r.scope) as ModifierScope,
  }));
```

- dans le `return` final, `combos, modifiers, options,` devient

```ts
    combos, modifiers, options,
    ranged: await loadRangedRules(db),
```

`app/src/data/queries/weapon.ts` :
- ajouter avant `export const WEAPON_TYPE_LABELS` : `export const RANGED_TYPES = ["bow", "light_bowgun", "heavy_bowgun"];` ;
- supprimer la ligne ``const marks = MELEE_TYPES.map((_, i) => `?${i + 1}`).join(", ");`` (le calcul des marques passe dans `listWeapons`) ;
- remplacer `listMeleeWeapons` et `partHitzones` par :

```ts
async function listWeapons(db: Db, types: string[], showHidden: boolean): Promise<WeaponListEntry[]> {
  const marks = types.map((_, i) => `?${i + 1}`).join(", ");
  const rows = await db.select<Raw>(
    `SELECT id, name_fr, weapon_type FROM weapons WHERE weapon_type IN (${marks})${showHidden ? "" : " AND jp_only = 0"}`,
    types,
  );
  return rows
    .map((r) => {
      const type = String(r.weapon_type);
      return { id: String(r.id), nameFr: String(r.name_fr), type, label: `${String(r.name_fr)} · ${WEAPON_TYPE_LABELS[type]}` };
    })
    .sort((a, b) => a.label.localeCompare(b.label, "fr"));
}

export function listMeleeWeapons(db: Db, showHidden: boolean): Promise<WeaponListEntry[]> {
  return listWeapons(db, MELEE_TYPES, showHidden);
}

/** Armes proposées par le comparateur : corps à corps, arcs et fusarbalètes. */
export function listComparatorWeapons(db: Db, showHidden: boolean): Promise<WeaponListEntry[]> {
  return listWeapons(db, [...MELEE_TYPES, ...RANGED_TYPES], showHidden);
}

/** Hitzones d'un état, au format du moteur (`ko` ne sert pas au calcul). */
export function partHitzones(rows: HitzoneRow[], state: string): PartHitzones[] {
  return rows.filter((r) => r.state === state).map((r) => ({
    part: r.part,
    values: {
      cut: r.values.cut, impact: r.values.impact, shot: r.values.shot, fire: r.values.fire, water: r.values.water,
      thunder: r.values.thunder, ice: r.values.ice, dragon: r.values.dragon,
    },
  }));
}
```

- [ ] **Step 4 : vérifier et commiter**

Run (dans `app/`) : `npm test` puis `npm run typecheck` → PASS.

```bash
git add app/src/domain/damageTypes.ts app/src/data/queries app/tests/unit/rangedQueries.test.ts \
  app/tests/unit/damageQueries.test.ts app/tests/unit/damage.test.ts
git commit -m "feat(app): lecture des règles de tir, des munitions des armes et de la portée des modificateurs

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4 : Calcul d'un tir complet (domaine pur)

**Files:**
- Create: `app/src/domain/damageCommon.ts`, `app/src/domain/rangedDamage.ts`, `app/tests/unit/rangedDamage.test.ts`
- Modify: `app/src/domain/damageTypes.ts`, `app/src/domain/damage.ts`, `app/src/domain/modifierStack.ts`, `app/tests/unit/damage.test.ts`

**Interfaces:**
- Consumes: types de la Task 3 ; `stackModifiers`, `optionApplies` (`modifierStack.ts`) ; `app/tests/fixtures/ranged-community.json` (Task 1).
- Produces:

```ts
// app/src/domain/damageTypes.ts (ajouts)
// DamageResult ok : kind: "melee"
export interface RangedInput { shotId: string | null; charge: number | null; coatingId: string | null; hits: number | null; outOfRange: boolean; modifierIds: string[] }
export type RangedResult =
  | { ok: true; kind: "ranged"; shot: RangedShot; weaponShot: WeaponShot; coating: RangedCoating | null; impacts: number; attack: number; affinity: number; elements: { type: string; value: number }[]; parts: PartDamage[]; average: DamageTotals; applied: ModifierDef[]; rejected: RejectedModifier[]; warnings: string[]; estimate: boolean }
  | { ok: false; error: string };
export type ComparatorResult = DamageResult | RangedResult;
// app/src/domain/modifierStack.ts
export function modifierFits(m: ModifierDef, ranged: boolean): boolean
// app/src/domain/damageCommon.ts
export const sum, product, appliesTo;
export function selectModifiers(ids: readonly string[], rules: DamageRules, ranged: boolean): { applied; rejected; warnings: string[] }
export function trueAttack(displayAttack: number, display: number, effects: readonly Effects[]): number
export function critFactor(affinity: number, c: DamageConstants): number
export function modifierElementMult(applied: readonly ModifierDef[], element: string, c: DamageConstants): number
export function weaponElements(weapon, applied, option: WeaponOption | null, c, warnings: string[]): { type: string; value: number }[]
export function weakSpot(zone: number, affinity: number, weaknessExploit: boolean, c: DamageConstants): { zone: number; affinity: number }
// app/src/domain/rangedDamage.ts
export function weaponClassOf(type: string): WeaponClass | null
export function pickShot(cls: WeaponClass, loadout: RangedLoadout, choice: { shotId: string | null; charge: number | null }, shotName: (id: string) => string): { shot: WeaponShot | null; warning: string | null }
export function computeRangedDamage(weapon: WeaponStats, loadout: RangedLoadout, input: RangedInput, parts: PartHitzones[], rules: DamageRules, ranged: RangedRules): RangedResult
```

Messages (affichés tels quels) : `Munition « <nom> » absente de cette arme : « <nom de la première> » utilisée.` ; `Niveau de charge <n> absent de cet arc : niveau <p> utilisé.` ; `Enrobage « <nom> » indisponible pour cet arc : ignoré.` ; `« <modificateur> » ne s'applique pas au tir : ignoré.` (et `… au corps à corps : ignoré.`) ; `« <tir> » ne fait pas de dégâts.` ; erreurs `Arme de corps à corps : pas de calcul de tir.`, `Aucune munition connue pour cette arme.`, `Aucun niveau de charge connu pour cet arc.`, `Tir absent des règles : reconstruire la base avec le pipeline.`, `Type d'arme non pris en charge par le comparateur.`

- [ ] **Step 1 : tests (cas calculés à la main + exemples communautaires) — rouges**

Créer `app/tests/unit/rangedDamage.test.ts` (règles de test : attaque réelle 200 pour les deux armes, tête : tir 50, feu 20, glace 10 ; queue : tir 30, feu 10 ; le calcul de chaque attendu est en commentaire) :

```ts
// app/tests/unit/rangedDamage.test.ts
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type {
  CoatingEffects, DamageRules, Distance, Effects, ModifierDef, PartHitzones, PartKey, RangedInput, RangedLoadout, RangedRules,
  RangedShot, ShotHit, WeaponClass, WeaponElement, WeaponStats,
} from "../../src/domain/damageTypes";
import { computeRangedDamage, pickShot, weaponClassOf } from "../../src/domain/rangedDamage";

const m = (id: string, effects: Effects, nameFr = id, scope: ModifierDef["scope"] = "both", estimate = false): ModifierDef =>
  ({ id, kind: "other", skillId: null, nameFr, group: id, rank: 1, effects, estimate, scope });
const RULES: DamageRules = {
  constants: {
    displayMultiplier: { light_bowgun: 1.3, heavy_bowgun: 1.5, bow: 1.2, charge_blade: 3.6 },
    sharpnessRaw: [0.5, 0.75, 1.0, 1.05, 1.2, 1.32, 1.45],
    sharpnessElement: [0.25, 0.5, 0.75, 1.0, 1.0625, 1.125, 1.2],
    critMultiplier: 1.25, negativeCritMultiplier: 0.75, elementDivisor: 10, weaknessExploit: { threshold: 45, hitzone_add: 5 },
    elementMultCap: 1.2,
  },
  constantsEstimate: false,
  combos: [],
  modifiers: [
    m("atk", { attack_add: 10 }), m("aff100", { affinity_add: 100 }), m("we", { weakness_exploit: true }),
    m("normalUp", { shot_mult: 1.1, shot_groups: ["normal"] }, "Normale/Rapide +", "ranged"),
    m("bomb", { fixed_mult: 1.3, shot_groups: ["crag"] }, "Bombardier", "ranged"),
    m("elemUp", { element_mult: 1.1 }), m("sharp", { sharpness_plus: 1 }, "Tranchant +1", "melee"),
  ],
  options: [],
};
const shot = (id: string, weaponClass: WeaponClass, nameFr: string, group: string, hits: Partial<ShotHit>[],
  over: Partial<RangedShot> = {}): RangedShot => ({
  id, weaponClass, ghs: id, nameFr, group, criticalDistance: true, estimate: false,
  hits: hits.map((h) => ({ count: 1, mv: 0, fixed: 0, element: null, ...h })), ...over,
});
const RANGED: RangedRules = {
  constants: {
    criticalDistance: { inside: 1, outside: 0.8 },
    bowCharge: { raw: [0.4, 1, 1.5, 1.85], element: [0.7, 0.85, 1, 1.125] },
    starNote: { bow: "Niveau débloqué par un talent.", bowgun: "Munition chargeable avec un talent." },
  },
  constantsEstimate: false,
  shots: [
    shot("n2", "bowgun", "Munit. normale NV2", "normal", [{ mv: 12 }]),
    shot("p1", "bowgun", "Balle perçante NV1", "pierce", [{ count: 3, mv: 10 }]),
    shot("p3", "bowgun", "Balle perçante NV3", "pierce", [{ count: 6, mv: 7 }]),
    shot("pel2", "bowgun", "Grenaille NV2", "pellet", [{ count: 4, mv: 5 }], { criticalDistance: { inside: 1, outside: 0.5 } }),
    shot("fire", "bowgun", "Munition de feu", "element", [{ mv: 5, element: { type: "fire", mode: "fixed", value: 45 } }], { estimate: true }),
    shot("ice", "bowgun", "Munition de glace", "element", [{ mv: 5, element: { type: "ice", mode: "attack", value: 0.25 } }]),
    shot("crag", "bowgun", "Antiblindage NV1", "crag", [{ mv: 10, fixed: 30, element: { type: "fire", mode: "fixed", value: 5 } }]),
    shot("paint", "bowgun", "Paintball", "support", []),
    shot("r3", "bow", "Rapide NV3", "normal", [
      { mv: 12, element: { type: null, mode: "weapon", value: 1 } },
      { mv: 4, element: { type: null, mode: "weapon", value: 0.5 } },
      { mv: 3, element: { type: null, mode: "weapon", value: 0.5 } },
    ]),
  ],
  coatings: [
    { id: "power", ghs: "Power", nameFr: "Fiole de force", effects: { raw_mult: 1.5 }, estimate: false },
    { id: "poison", ghs: "Poison", nameFr: "Fiole de poison", effects: {}, estimate: false },
    { id: "close", ghs: "C. Range", nameFr: "Fiole de combat", effects: { raw_mult: 1.2 }, estimate: false },
  ],
};
const weapon = (type: string, displayAttack: number, elements: WeaponElement[] = []): WeaponStats =>
  ({ id: type, nameFr: type, type, displayAttack, affinity: 0, elements, sharpness: null, phial: null, shellingType: null });
const LBG = weapon("light_bowgun", 260); // attaque réelle 200
const BOW = weapon("bow", 240, [{ type: "fire", value: 200, awaken: false }]); // attaque réelle 200, feu réel 20
const LBG_LOAD: RangedLoadout = {
  shots: ["n2", "p3", "pel2", "fire", "ice", "crag", "paint"].map((shotId, i) => ({ position: i + 1, shotId, capacity: 2, starred: shotId === "p3" })),
  coatingIds: [],
};
const BOW_LOAD: RangedLoadout = {
  shots: [1, 2, 3, 4].map((position) => ({ position, shotId: "r3", capacity: null, starred: position === 4 })),
  coatingIds: ["power", "poison"],
};
const hz = (part: string, shotZone: number | null, fire: number, ice: number): PartHitzones =>
  ({ part, values: { cut: 65, impact: 65, shot: shotZone, fire, water: 0, thunder: 0, ice, dragon: 0 } });
const HEAD = hz("Tête", 50, 20, 10);
const TAIL = hz("Queue", 30, 10, 0);
const input = (over: Partial<RangedInput> = {}): RangedInput =>
  ({ shotId: null, charge: null, coatingId: null, hits: null, outOfRange: false, modifierIds: [], ...over });

function ok(r: ReturnType<typeof computeRangedDamage>) {
  if (!r.ok) throw new Error(r.error);
  return r;
}
const run = (w: WeaponStats, load: RangedLoadout, over: Partial<RangedInput>, parts: PartHitzones[] = [HEAD]) =>
  ok(computeRangedDamage(w, load, input(over), parts, RULES, RANGED));

describe("dégâts d'un tir complet", () => {
  it("Munit. normale NV2 sur la tête : brut seul, 1 impact", () => {
    const r = run(LBG, LBG_LOAD, { shotId: "n2" });
    expect(r.kind).toBe("ranged");
    expect(r.attack).toBeCloseTo(200);
    expect(r.parts[0].raw).toBeCloseTo(12); // 200 × 12/100 × 50/100
    expect(r.parts[0].element).toBe(0);
    expect(r.parts[0].fixed).toBe(0);
    expect(r.parts[0].total).toBeCloseTo(12);
    expect(r.impacts).toBe(1);
    expect(r.shot.id).toBe("n2");
    expect(r.estimate).toBe(false);
    expect(r.warnings).toEqual([]);
  });
  it("distance critique : multiplicateur réduit hors distance (brut seulement)", () => {
    expect(run(LBG, LBG_LOAD, { shotId: "n2", outOfRange: true }).parts[0].total).toBeCloseTo(9.6);
  });
  it("Balle perçante NV3 : 6 impacts par défaut, 3 au choix", () => {
    const def = run(LBG, LBG_LOAD, { shotId: "p3" });
    expect(def.impacts).toBe(6);
    expect(def.parts[0].total).toBeCloseTo(42); // 6 × 200 × 0,07 × 0,5
    const three = run(LBG, LBG_LOAD, { shotId: "p3", hits: 3 });
    expect(three.impacts).toBe(3);
    expect(three.parts[0].total).toBeCloseTo(21);
    expect(three.weaponShot.starred).toBe(true);
  });
  it("Grenaille NV2 : 4 plombs, distance critique propre au tir", () => {
    expect(run(LBG, LBG_LOAD, { shotId: "pel2" }).parts[0].total).toBeCloseTo(20);
    expect(run(LBG, LBG_LOAD, { shotId: "pel2", outOfRange: true }).parts[0].total).toBeCloseTo(10);
  });
  it("munition élémentaire : élément fixe ou proportionnel à l'attaque, × hitzone élémentaire ; Élémentaire + plafonné", () => {
    const fire = run(LBG, LBG_LOAD, { shotId: "fire" });
    expect(fire.parts[0].raw).toBeCloseTo(5);
    expect(fire.parts[0].element).toBeCloseTo(9); // 45 × 20/100
    expect(fire.parts[0].total).toBeCloseTo(14);
    expect(fire.elements).toEqual([{ type: "fire", value: 45 }]);
    expect(fire.estimate).toBe(true);
    expect(run(LBG, LBG_LOAD, { shotId: "fire", modifierIds: ["elemUp"] }).parts[0].element).toBeCloseTo(9.9);
    const ice = run(LBG, LBG_LOAD, { shotId: "ice", modifierIds: ["atk"] });
    expect(ice.parts[0].element).toBeCloseTo(5.25); // 210 × 0,25 × 10/100
    expect(ice.parts[0].raw).toBeCloseTo(5.25);
  });
  it("Antiblindage : dégâts fixes sans hitzone ni distance ; Bombardier sur les dégâts fixes de son groupe", () => {
    const r = run(LBG, LBG_LOAD, { shotId: "crag" });
    expect(r.parts[0].raw).toBeCloseTo(10);
    expect(r.parts[0].fixed).toBeCloseTo(30);
    expect(r.parts[0].element).toBeCloseTo(1);
    expect(r.parts[0].total).toBeCloseTo(41);
    expect(run(LBG, LBG_LOAD, { shotId: "crag", outOfRange: true }).parts[0].total).toBeCloseTo(39);
    expect(run(LBG, LBG_LOAD, { shotId: "crag", modifierIds: ["bomb"] }).parts[0].fixed).toBeCloseTo(39);
  });
  it("talents de tir : Normale/Rapide + sur son groupe seulement, Attaque sur tous", () => {
    const n2 = run(LBG, LBG_LOAD, { shotId: "n2", modifierIds: ["atk", "normalUp"] });
    expect(n2.parts[0].total).toBeCloseTo(13.86); // 210 × 0,12 × 0,5 × 1,1
    expect(n2.applied.map((x) => x.id)).toEqual(["atk", "normalUp"]);
    expect(run(LBG, LBG_LOAD, { shotId: "p3", modifierIds: ["normalUp"] }).parts[0].total).toBeCloseTo(42);
  });
  it("affinité et Point faible sur la hitzone de tir", () => {
    expect(run(LBG, LBG_LOAD, { shotId: "n2", modifierIds: ["aff100"] }).parts[0].total).toBeCloseTo(15);
    const we = run(LBG, LBG_LOAD, { shotId: "n2", modifierIds: ["we"] }, [HEAD, TAIL]);
    expect(we.parts[0].total).toBeCloseTo(13.2); // hitzone 50 + 5
    expect(we.parts[1].total).toBeCloseTo(7.2); // hitzone 30 < 45
  });
  it("arc : niveau de charge, élément de l'arc, fiole de force", () => {
    const lv2 = run(BOW, BOW_LOAD, { charge: 2 });
    expect(lv2.parts[0].raw).toBeCloseTo(19); // 200 × (12 + 4 + 3)/100 × 0,5 × 1,0
    expect(lv2.parts[0].element).toBeCloseTo(6.8); // 20 × 0,2 × (1 + 0,5 + 0,5) × 0,85
    expect(lv2.parts[0].total).toBeCloseTo(25.8);
    expect(lv2.impacts).toBe(3);
    const power = run(BOW, BOW_LOAD, { charge: 2, coatingId: "power" });
    expect(power.parts[0].raw).toBeCloseTo(28.5);
    expect(power.parts[0].total).toBeCloseTo(35.3);
    expect(power.coating!.id).toBe("power");
    const lv4 = run(BOW, BOW_LOAD, { charge: 4 });
    expect(lv4.parts[0].total).toBeCloseTo(44.15); // 19 × 1,85 + 8 × 1,125
    expect(lv4.weaponShot.starred).toBe(true);
    const first = run(BOW, BOW_LOAD, {});
    expect(first.weaponShot.position).toBe(1);
    expect(first.parts[0].total).toBeCloseTo(13.2); // 19 × 0,4 + 8 × 0,7
    expect(run(BOW, BOW_LOAD, { charge: 2, hits: 1 }).impacts).toBe(3); // le nombre d'impacts ne vaut que pour les fusarbalètes
  });
  it("choix absent de l'arme : premier tir disponible, avec un message ; enrobage indisponible ignoré", () => {
    const lbg = run(LBG, LBG_LOAD, { shotId: "p1" });
    expect(lbg.shot.id).toBe("n2");
    expect(lbg.warnings).toContain("Munition « Balle perçante NV1 » absente de cette arme : « Munit. normale NV2 » utilisée.");
    const bow = run(BOW, BOW_LOAD, { charge: 6 });
    expect(bow.weaponShot.position).toBe(1);
    expect(bow.warnings).toContain("Niveau de charge 6 absent de cet arc : niveau 1 utilisé.");
    const coat = run(BOW, BOW_LOAD, { charge: 2, coatingId: "close" });
    expect(coat.coating).toBeNull();
    expect(coat.parts[0].raw).toBeCloseTo(19);
    expect(coat.warnings).toContain("Enrobage « Fiole de combat » indisponible pour cet arc : ignoré.");
    expect(run(LBG, LBG_LOAD, { shotId: "n2", coatingId: "power" }).parts[0].total).toBeCloseTo(12);
  });
  it("talent réservé au corps à corps ignoré avec un message ; munition sans dégâts", () => {
    const r = run(LBG, LBG_LOAD, { shotId: "n2", modifierIds: ["sharp"] });
    expect(r.warnings).toContain("« Tranchant +1 » ne s'applique pas au tir : ignoré.");
    expect(r.applied).toEqual([]);
    const paint = run(LBG, LBG_LOAD, { shotId: "paint" });
    expect(paint.parts[0].total).toBe(0);
    expect(paint.impacts).toBe(0);
    expect(paint.warnings).toContain("« Paintball » ne fait pas de dégâts.");
  });
  it("moyenne des parties ; hitzone de tir inconnue = 0", () => {
    const r = run(LBG, LBG_LOAD, { shotId: "n2" }, [HEAD, TAIL, hz("Aile", null, 0, 0)]);
    expect(r.parts.map((x) => x.total)).toEqual([expect.closeTo(12), expect.closeTo(7.2), 0]);
    expect(r.average.total).toBeCloseTo(6.4);
  });
  it("erreurs : arme de corps à corps, arme sans munition, tir absent des règles", () => {
    const cb = weapon("charge_blade", 720);
    expect(computeRangedDamage(cb, LBG_LOAD, input(), [HEAD], RULES, RANGED)).toEqual({ ok: false, error: "Arme de corps à corps : pas de calcul de tir." });
    expect(computeRangedDamage(LBG, { shots: [], coatingIds: [] }, input(), [HEAD], RULES, RANGED))
      .toEqual({ ok: false, error: "Aucune munition connue pour cette arme." });
    expect(computeRangedDamage(LBG, { shots: [{ position: 1, shotId: "x", capacity: 1, starred: false }], coatingIds: [] }, input(), [HEAD], RULES, RANGED))
      .toEqual({ ok: false, error: "Tir absent des règles : reconstruire la base avec le pipeline." });
    expect(computeRangedDamage(weapon("heavy_bowgun", 300), LBG_LOAD, input(), [HEAD], { ...RULES, constants: { ...RULES.constants, displayMultiplier: {} } }, RANGED))
      .toEqual({ ok: false, error: "Type d'arme non pris en charge par le comparateur." });
  });
  it("classe d'arme et tir retenu", () => {
    expect([weaponClassOf("bow"), weaponClassOf("light_bowgun"), weaponClassOf("heavy_bowgun"), weaponClassOf("lance")])
      .toEqual(["bow", "bowgun", "bowgun", null]);
    const name = (id: string) => id;
    expect(pickShot("bowgun", LBG_LOAD, { shotId: null, charge: null }, name)).toEqual({ shot: LBG_LOAD.shots[0], warning: null });
    expect(pickShot("bow", BOW_LOAD, { shotId: null, charge: 3 }, name).shot!.position).toBe(3);
    expect(pickShot("bow", { shots: [], coatingIds: [] }, { shotId: null, charge: 3 }, name)).toEqual({ shot: null, warning: null });
  });
});

// Exemples recalculés depuis une source communautaire (Task 1 : docs/research/mh4u-tirs.md).
interface CommunityExample {
  title: string; source: string; weaponType: string; displayAttack: number; affinity: number; weaponElements: WeaponElement[];
  displayMultiplier: number; shot: { weaponClass: WeaponClass; group: string; hits: ShotHit[]; criticalDistance: boolean | Distance };
  chargeLevel: number | null; coating: CoatingEffects | null; criticalDistance: Distance; bowCharge: { raw: number[]; element: number[] };
  critMultiplier: number; elementDivisor: number; modifiers: { effects: Effects }[]; outOfRange: boolean;
  hitzone: Partial<Record<PartKey, number>>; expectedTotal: number; tolerance: number;
}
const COMMUNITY = JSON.parse(readFileSync(join(import.meta.dirname, "..", "fixtures", "ranged-community.json"), "utf-8")) as CommunityExample[];

describe("exemples communautaires", () => {
  it("au moins deux exemples sourcés", () => {
    expect(COMMUNITY.length).toBeGreaterThanOrEqual(2);
    for (const ex of COMMUNITY) expect(ex.source).toMatch(/^https?:\/\//);
  });
  it.each(COMMUNITY.map((ex) => [ex.title, ex] as const))("%s", (_title, ex) => {
    const rules: DamageRules = {
      ...RULES,
      constants: { ...RULES.constants, displayMultiplier: { [ex.weaponType]: ex.displayMultiplier }, critMultiplier: ex.critMultiplier, elementDivisor: ex.elementDivisor },
      modifiers: ex.modifiers.map((x, i) => m(`c${i}`, x.effects)),
    };
    const ranged: RangedRules = {
      constants: { criticalDistance: ex.criticalDistance, bowCharge: ex.bowCharge, starNote: { bow: "", bowgun: "" } },
      constantsEstimate: false,
      shots: [{ id: "ex", weaponClass: ex.shot.weaponClass, ghs: "ex", nameFr: ex.title, group: ex.shot.group, hits: ex.shot.hits, criticalDistance: ex.shot.criticalDistance, estimate: false }],
      coatings: ex.coating ? [{ id: "coat", ghs: "coat", nameFr: "coat", effects: ex.coating, estimate: false }] : [],
    };
    const w: WeaponStats = { ...weapon(ex.weaponType, ex.displayAttack, ex.weaponElements), affinity: ex.affinity };
    const load: RangedLoadout = { shots: [{ position: ex.chargeLevel ?? 1, shotId: "ex", capacity: null, starred: false }], coatingIds: ex.coating ? ["coat"] : [] };
    const values = { cut: 0, impact: 0, shot: 0, fire: 0, water: 0, thunder: 0, ice: 0, dragon: 0, ...ex.hitzone };
    const r = ok(computeRangedDamage(w, load, input({
      shotId: "ex", charge: ex.chargeLevel, coatingId: ex.coating ? "coat" : null, outOfRange: ex.outOfRange, modifierIds: ex.modifiers.map((_, i) => `c${i}`),
    }), [{ part: "Partie", values }], rules, ranged));
    expect(Math.abs(r.parts[0].total - ex.expectedTotal)).toBeLessThanOrEqual(ex.tolerance);
  });
});
```

`app/tests/unit/damage.test.ts` : ajouter avant le test « type d'arme non pris en charge ; pas de combo » :

```ts
  it("modificateur réservé au tir : ignoré au corps à corps, avec un message", () => {
    const rules: DamageRules = { ...RULES, modifiers: [...RULES.modifiers, { ...m("tir", { attack_add: 50 }, "tir", 1, "Normale/Rapide +"), scope: "ranged" }] };
    const r = ok(computeDamage(cb(), input({ modifierIds: ["tir", "atk"] }), [HEAD], rules));
    expect(r.kind).toBe("melee");
    expect(r.attack).toBeCloseTo(210);
    expect(r.applied.map((x) => x.id)).toEqual(["atk"]);
    expect(r.warnings).toContain("« Normale/Rapide + » ne s'applique pas au corps à corps : ignoré.");
  });
```

Run (dans `app/`) : `npx vitest run tests/unit/rangedDamage.test.ts tests/unit/damage.test.ts`
Expected : FAIL (`rangedDamage` introuvable ; `kind` absent ; modificateur de tir appliqué au corps à corps).

- [ ] **Step 2 : types du résultat**

`app/src/domain/damageTypes.ts` : dans `DamageResult`, `| { ok: true; combo: Combo;` devient `| { ok: true; kind: "melee"; combo: Combo;` ; ajouter à la fin du fichier :

```ts
export interface RangedInput { shotId: string | null; charge: number | null; coatingId: string | null; hits: number | null; outOfRange: boolean; modifierIds: string[] }
export type RangedResult =
  | { ok: true; kind: "ranged"; shot: RangedShot; weaponShot: WeaponShot; coating: RangedCoating | null; impacts: number; attack: number; affinity: number; elements: { type: string; value: number }[]; parts: PartDamage[]; average: DamageTotals; applied: ModifierDef[]; rejected: RejectedModifier[]; warnings: string[]; estimate: boolean }
  | { ok: false; error: string };
export type ComparatorResult = DamageResult | RangedResult;
```

- [ ] **Step 3 : fonctions communes et calcul du corps à corps réécrit avec elles**

`app/src/domain/modifierStack.ts` : ajouter à la fin :

```ts

/** Un modificateur s'applique au corps à corps (ranged = false) ou au tir selon sa portée (absente = les deux). */
export function modifierFits(m: ModifierDef, ranged: boolean): boolean {
  const scope = m.scope ?? "both";
  return scope === "both" || scope === (ranged ? "ranged" : "melee");
}
```

Créer `app/src/domain/damageCommon.ts` :

```ts
// app/src/domain/damageCommon.ts — règles communes au corps à corps et au tir.
import {
  DAMAGE_ELEMENTS, type DamageConstants, type DamageRules, type Effects, type ModifierDef, type RejectedModifier,
  type WeaponOption, type WeaponStats,
} from "./damageTypes";
import { modifierFits, stackModifiers } from "./modifierStack";

export const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
export const product = (xs: number[]) => xs.reduce((a, b) => a * b, 1);
export const appliesTo = (e: Effects, element: string) => !e.element_types || e.element_types.includes(element);

/** Modificateurs cochés : inconnus et hors portée signalés puis ignorés, puis règles de cumul. */
export function selectModifiers(ids: readonly string[], rules: DamageRules, ranged: boolean):
  { applied: ModifierDef[]; rejected: RejectedModifier[]; warnings: string[] } {
  const byId = new Map(rules.modifiers.map((m) => [m.id, m]));
  const selected: ModifierDef[] = [];
  const warnings: string[] = [];
  for (const id of [...new Set(ids)]) {
    const def = byId.get(id);
    if (!def) warnings.push(`Modificateur inconnu ignoré : ${id}.`);
    else if (!modifierFits(def, ranged)) warnings.push(`« ${def.nameFr} » ne s'applique pas ${ranged ? "au tir" : "au corps à corps"} : ignoré.`);
    else selected.push(def);
  }
  return { ...stackModifiers(selected), warnings };
}

/** Attaque réelle (ordre MH4U-Tool) : (attaque affichée ÷ multiplicateur d'affichage + additions) × multiplicateurs. */
export function trueAttack(displayAttack: number, display: number, effects: readonly Effects[]): number {
  return (displayAttack / display + sum(effects.map((e) => e.attack_add ?? 0))) * product(effects.map((e) => e.attack_mult ?? 1));
}

/** Facteur moyen des coups critiques (affinité positive) ou faibles (affinité négative). */
export function critFactor(affinity: number, c: DamageConstants): number {
  return affinity >= 0
    ? 1 + (Math.min(affinity, 100) / 100) * (c.critMultiplier - 1)
    : 1 - (Math.min(-affinity, 100) / 100) * (1 - c.negativeCritMultiplier);
}

/** Produit des element_mult des modificateurs pour un élément, plafonné par element_mult_cap. */
export function modifierElementMult(applied: readonly ModifierDef[], element: string, c: DamageConstants): number {
  const mult = product(applied.map((m) => m.effects).filter((e) => appliesTo(e, element)).map((e) => e.element_mult ?? 1));
  return c.elementMultCap === undefined ? mult : Math.min(mult, c.elementMultCap);
}

/** Éléments de dégâts actifs de l'arme (valeur réelle) ; statuts ignorés ; élément à éveiller seulement avec Réveil. */
export function weaponElements(weapon: WeaponStats, applied: readonly ModifierDef[], option: WeaponOption | null,
  c: DamageConstants, warnings: string[]): { type: string; value: number }[] {
  const effects = [...applied.map((m) => m.effects), ...(option ? [option.effects] : [])];
  const awaken = effects.some((e) => e.awaken);
  const out: { type: string; value: number }[] = [];
  for (const el of weapon.elements) {
    if (!(DAMAGE_ELEMENTS as readonly string[]).includes(el.type)) continue;
    if (el.awaken && !awaken) {
      warnings.push("Élément à éveiller ignoré (talent Réveil absent).");
      continue;
    }
    // Plafond sur le produit des modificateurs ; l'option s'applique par-dessus, sans plafond.
    const optMult = option && appliesTo(option.effects, el.type) ? (option.effects.element_mult ?? 1) : 1;
    const adds = sum(effects.filter((e) => appliesTo(e, el.type)).map((e) => e.element_add ?? 0));
    out.push({ type: el.type, value: (el.value / c.elementDivisor) * modifierElementMult(applied, el.type, c) * optMult + adds });
  }
  return out;
}

/** Point faible : hitzone (et affinité, selon le jeu) d'un coup sur une partie. */
export function weakSpot(zone: number, affinity: number, weaknessExploit: boolean, c: DamageConstants): { zone: number; affinity: number } {
  const weak = weaknessExploit && zone >= c.weaknessExploit.threshold;
  return {
    zone: zone + (weak ? (c.weaknessExploit.hitzone_add ?? 0) : 0),
    affinity: affinity + (weak ? (c.weaknessExploit.affinity ?? 0) : 0),
  };
}
```

Remplacer `app/src/domain/damage.ts` par (même calcul qu'avant, mêmes messages et même ordre des avertissements ; seuls changent l'extraction des fonctions communes, le filtrage par portée et `kind: "melee"`) :

```ts
// app/src/domain/damage.ts
import { critFactor, selectModifiers, sum, trueAttack, weakSpot, weaponElements } from "./damageCommon";
import type { DamageInput, DamageResult, DamageRules, Effects, PartDamage, PartHitzones, WeaponOption, WeaponStats } from "./damageTypes";
import { optionApplies } from "./modifierStack";

/** Indices de couleur (0 = rouge … 6 = violet) présents dans la barre de tranchant. */
export function availableSharpness(weapon: WeaponStats, plus: boolean): number[] {
  if (!weapon.sharpness) return [];
  const bar = plus ? weapon.sharpness.plus1 : weapon.sharpness.base;
  return bar.map((v, i) => (v > 0 ? i : -1)).filter((i) => i >= 0);
}

export function computeDamage(weapon: WeaponStats, input: DamageInput, parts: PartHitzones[], rules: DamageRules): DamageResult {
  const c = rules.constants;
  const display = c.displayMultiplier[weapon.type];
  if (display === undefined) return { ok: false, error: "Type d'arme non pris en charge par le comparateur." };

  // Modificateurs cochés (inconnus et réservés au tir signalés) puis règles de cumul.
  const { applied, rejected, warnings } = selectModifiers(input.modifierIds, rules, false);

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

  const attack = trueAttack(weapon.displayAttack, display, effects);
  const affinity = weapon.affinity + sum(effects.map((e) => e.affinity_add ?? 0));
  const weaknessExploit = effects.some((e) => e.weakness_exploit);
  const elements = weaponElements(weapon, applied, option, c, warnings);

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

  const fixedTable = option?.effects.fixed_damage_table;
  let fixed = 0;
  if (fixedTable) {
    const value = weapon.shellingType ? fixedTable[weapon.shellingType] : undefined;
    if (value === undefined) warnings.push("Dégâts fixes inconnus pour cet obus.");
    else fixed = value * (option?.effects.fixed_share ?? 1);
  }

  const out: PartDamage[] = parts.map((p) => {
    const raws = combo.hits.map((hit) => {
      const spot = weakSpot(p.values[hit.type] ?? 0, affinity, weaknessExploit, c);
      return attack * (hit.mv / 100) * sharpRaw * critFactor(spot.affinity, c) * (spot.zone / 100);
    });
    const partAffinity = weakSpot(p.values[combo.hits[0].type] ?? 0, affinity, weaknessExploit, c).affinity;
    // Moyenne sur tous les emplacements d'élément (statut compris : les lames doubles alternent les éléments à chaque coup).
    const element = elements.length
      ? (sum(elements.map((el) => el.value * sharpElem * ((p.values[el.type as keyof typeof p.values] ?? 0) / 100))) / weapon.elements.length) * combo.elementMult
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
    ok: true, kind: "melee", combo, option, attack, affinity, elements, sharpness, maxSharpness, parts: out, average,
    applied, rejected, warnings: [...new Set(warnings)], estimate,
  };
}
```

Run (dans `app/`) : `npx vitest run tests/unit/damage.test.ts tests/unit/realDb.test.ts` → PASS (le calcul du corps à corps, dont les valeurs de la vraie base, est inchangé).

- [ ] **Step 4 : calcul du tir**

Créer `app/src/domain/rangedDamage.ts` :

```ts
// app/src/domain/rangedDamage.ts — dégâts d'un tir complet (arcs et fusarbalètes).
import { critFactor, modifierElementMult, product, selectModifiers, sum, trueAttack, weakSpot, weaponElements } from "./damageCommon";
import type {
  DamageRules, Effects, PartDamage, PartHitzones, PartKey, RangedCoating, RangedInput, RangedLoadout, RangedResult, RangedRules,
  ShotHit, WeaponClass, WeaponShot, WeaponStats,
} from "./damageTypes";

export function weaponClassOf(type: string): WeaponClass | null {
  if (type === "bow") return "bow";
  if (type === "light_bowgun" || type === "heavy_bowgun") return "bowgun";
  return null;
}

/** Tir retenu : celui demandé s'il existe sur l'arme, sinon le premier, avec un message. */
export function pickShot(cls: WeaponClass, loadout: RangedLoadout, choice: { shotId: string | null; charge: number | null },
  shotName: (id: string) => string): { shot: WeaponShot | null; warning: string | null } {
  const first = loadout.shots[0] ?? null;
  if (!first) return { shot: null, warning: null };
  if (cls === "bow") {
    if (choice.charge === null) return { shot: first, warning: null };
    const found = loadout.shots.find((s) => s.position === choice.charge);
    return found ? { shot: found, warning: null } : { shot: first, warning: `Niveau de charge ${choice.charge} absent de cet arc : niveau ${first.position} utilisé.` };
  }
  if (choice.shotId === null) return { shot: first, warning: null };
  const found = loadout.shots.find((s) => s.shotId === choice.shotId);
  return found
    ? { shot: found, warning: null }
    : { shot: first, warning: `Munition « ${shotName(choice.shotId)} » absente de cette arme : « ${shotName(first.shotId)} » utilisée.` };
}

export function computeRangedDamage(weapon: WeaponStats, loadout: RangedLoadout, input: RangedInput, parts: PartHitzones[],
  rules: DamageRules, ranged: RangedRules): RangedResult {
  const cls = weaponClassOf(weapon.type);
  if (!cls) return { ok: false, error: "Arme de corps à corps : pas de calcul de tir." };
  const c = rules.constants;
  const display = c.displayMultiplier[weapon.type];
  if (display === undefined) return { ok: false, error: "Type d'arme non pris en charge par le comparateur." };
  const byId = new Map(ranged.shots.map((s) => [s.id, s]));
  const name = (id: string) => byId.get(id)?.nameFr ?? id;
  const picked = pickShot(cls, loadout, input, name);
  if (!picked.shot) return { ok: false, error: cls === "bow" ? "Aucun niveau de charge connu pour cet arc." : "Aucune munition connue pour cette arme." };
  const weaponShot = picked.shot;
  const shot = byId.get(weaponShot.shotId);
  if (!shot) return { ok: false, error: "Tir absent des règles : reconstruire la base avec le pipeline." };

  const { applied, rejected, warnings } = selectModifiers(input.modifierIds, rules, true);
  if (picked.warning) warnings.unshift(picked.warning);

  // Enrobage : arcs seulement, et seulement s'il est disponible sur l'arc.
  let coating: RangedCoating | null = null;
  if (cls === "bow" && input.coatingId !== null) {
    const def = ranged.coatings.find((x) => x.id === input.coatingId);
    if (def && loadout.coatingIds.includes(def.id)) coating = def;
    else warnings.push(`Enrobage « ${def?.nameFr ?? input.coatingId} » indisponible pour cet arc : ignoré.`);
  }

  const effects = applied.map((m) => m.effects);
  const attack = trueAttack(weapon.displayAttack, display, effects);
  const affinity = weapon.affinity + sum(effects.map((e) => e.affinity_add ?? 0));
  const weaknessExploit = effects.some((e) => e.weakness_exploit);
  const forShot = (e: Effects) => !e.shot_groups || e.shot_groups.includes(shot.group);
  const shotMult = product(effects.filter(forShot).map((e) => e.shot_mult ?? 1));
  const fixedMult = product(effects.filter(forShot).map((e) => e.fixed_mult ?? 1));
  const distances = shot.criticalDistance === true ? ranged.constants.criticalDistance : shot.criticalDistance;
  const distance = distances === false ? 1 : input.outOfRange ? distances.outside : distances.inside;
  const level = weaponShot.position - 1;
  const chargeRaw = cls === "bow" ? (ranged.constants.bowCharge.raw[level] ?? 1) : 1;
  const chargeElement = cls === "bow" ? (ranged.constants.bowCharge.element[level] ?? 1) : 1;
  const coatRaw = coating?.effects.raw_mult ?? 1;
  const coatElement = coating?.effects.element_mult ?? 1;
  const bowElements = cls === "bow" ? weaponElements(weapon, applied, null, c, warnings) : [];

  // Nombre d'impacts choisi (fusarbalètes) : il remplace celui de la première composante du tir.
  const hits: ShotHit[] = shot.hits.map((h, i) => (i === 0 && cls === "bowgun" && input.hits !== null ? { ...h, count: input.hits } : h));
  const impacts = sum(hits.map((h) => h.count));
  if (hits.length === 0) warnings.push(`« ${shot.nameFr} » ne fait pas de dégâts.`);
  const ammoElement = (h: ShotHit): number => {
    if (!h.element || h.element.mode === "weapon" || h.element.type === null) return 0;
    const base = h.element.mode === "attack" ? attack * h.element.value : h.element.value;
    return base * modifierElementMult(applied, h.element.type, c);
  };

  const out: PartDamage[] = parts.map((p) => {
    const spot = weakSpot(p.values.shot ?? 0, affinity, weaknessExploit, c);
    const crit = critFactor(spot.affinity, c);
    const bowElement = bowElements.length
      ? sum(bowElements.map((el) => el.value * ((p.values[el.type as PartKey] ?? 0) / 100))) / weapon.elements.length
      : 0;
    let raw = 0;
    let element = 0;
    let fixed = 0;
    for (const h of hits) {
      raw += h.count * attack * (h.mv / 100) * crit * (spot.zone / 100) * distance * coatRaw * shotMult * chargeRaw;
      if (h.element?.mode === "weapon") element += h.count * h.element.value * bowElement * coatElement * chargeElement;
      else if (h.element && h.element.type !== null) element += h.count * ammoElement(h) * ((p.values[h.element.type] ?? 0) / 100) * coatElement * chargeElement;
      fixed += h.count * h.fixed * fixedMult;
    }
    return { part: p.part, raw, element, fixed, total: raw + element + fixed, affinity: spot.affinity };
  });
  const n = out.length || 1;
  const average = {
    raw: sum(out.map((x) => x.raw)) / n,
    element: sum(out.map((x) => x.element)) / n,
    fixed: sum(out.map((x) => x.fixed)) / n,
    total: sum(out.map((x) => x.total)) / n,
  };
  const elements = cls === "bow"
    ? bowElements
    : hits.filter((h) => h.element && h.element.type !== null).map((h) => ({ type: h.element!.type as string, value: ammoElement(h) }));
  const estimate = rules.constantsEstimate || ranged.constantsEstimate || shot.estimate || (coating?.estimate ?? false) || applied.some((m) => m.estimate);
  return {
    ok: true, kind: "ranged", shot, weaponShot, coating, impacts, attack, affinity, elements, parts: out, average,
    applied, rejected, warnings: [...new Set(warnings)], estimate,
  };
}
```

- [ ] **Step 5 : vérifier et commiter**

Run (dans `app/`) : `npm test` puis `npm run typecheck` → PASS (dont les exemples communautaires). Un exemple communautaire en échec : ne pas modifier le calcul pour le faire passer ; le signaler au contrôleur (écart de modèle à trancher avec le joueur).

```bash
git add app/src/domain app/tests/unit/rangedDamage.test.ts app/tests/unit/damage.test.ts
git commit -m "feat(app): calcul des dégâts d'un tir complet (arcs, fusarbalètes), fonctions communes au corps à corps

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 5 : Écran du comparateur, format enregistré, envoi depuis l'assembleur

**Files:**
- Modify: `app/src/domain/comparatorState.ts`, `app/src/domain/buildToComparator.ts`, `app/src/modules/builds/ResultPanel.tsx`
- Modify (remplacés en entier) : `app/src/modules/comparator/ConfigColumn.tsx`, `app/src/modules/comparator/ResultsTable.tsx`, `app/src/modules/comparator/ComparatorPage.tsx`
- Modify (tests) : `app/tests/unit/comparatorState.test.ts`, `app/tests/unit/buildToComparator.test.ts`

**Interfaces:**
- Consumes: `loadDamageRules` (avec `ranged`), `loadRangedLoadout`, `listComparatorWeapons`, `RANGED_TYPES`, `partHitzones` (Task 3) ; `computeDamage`, `computeRangedDamage`, `pickShot`, `weaponClassOf`, `modifierFits`, `ComparatorResult` (Task 4).
- Produces:

```ts
// app/src/domain/comparatorState.ts
export interface RangedChoice { shotId: string | null; charge: number | null; coatingId: string | null; hits: number | null; outOfRange: boolean }
export const DEFAULT_RANGED: RangedChoice;
// DamageConfig.ranged?: RangedChoice — absent dans les configurations enregistrées avant le sous-projet 8
export function rangedOf(config: DamageConfig): RangedChoice
export function updateRanged(config: DamageConfig, patch: Partial<RangedChoice>): DamageConfig
// app/src/domain/buildToComparator.ts
export interface ComparatorExport { config: DamageConfig; converted: { skill: string; modifier: string }[]; ignored: string[] } // weaponIgnored supprimé
```

Repères de test de l'écran (`data-testid`) : `config-shot` (munition, valeur = id du tir), `config-hits` (nombre d'impacts), `config-charge` (niveau de charge, valeur = « 1 » à « 4 »), `config-coating` (enrobage, valeur = id, « » = sans), `config-out-of-range`, `config-star-note`, `config-outdated` (« base à mettre à jour »), `result-impacts` (« par tir complet : N impacts », en-tête de colonne).

- [ ] **Step 1 : tests (rouges)**

`app/tests/unit/comparatorState.test.ts` : l'import devient

```ts
import {
  addConfig, DEFAULT_COMPARATOR, DEFAULT_RANGED, duplicateConfig, fromNamed, MAX_CONFIGS, newConfig, parseComparator, parseNamedConfigs,
  rangedOf, removeConfig, saveNamed, toggleModifier, updateConfig, updateRanged, type ComparatorState,
} from "../../src/domain/comparatorState";
```

et ajouter à la fin du `describe` (après le test « lecture du JSON enregistré ») :

```ts
  it("choix de tir : défaut, mise à jour, ancienne configuration lue sans changement, valeurs invalides refusées", () => {
    const c = newConfig("A", "a");
    expect(c.ranged).toBeUndefined();
    expect(rangedOf(c)).toEqual(DEFAULT_RANGED);
    const u = updateRanged(c, { shotId: "mh4u:shot:normal_2", hits: 3 });
    expect(u.ranged).toEqual({ shotId: "mh4u:shot:normal_2", charge: null, coatingId: null, hits: 3, outOfRange: false });
    expect(updateRanged(u, { outOfRange: true }).ranged).toEqual({ ...u.ranged, outOfRange: true });
    const s = { monsterId: null, state: "normal", configs: [u, c] };
    expect(parseComparator(JSON.stringify(s))).toEqual({ value: s, error: false });
    const bad = parseComparator(JSON.stringify({ ...s, configs: [{ ...u, ranged: { ...u.ranged, hits: 0 } }, c] }));
    expect(bad).toEqual({ value: { ...s, configs: [c] }, error: true });
    expect(parseComparator(JSON.stringify({ ...s, configs: [{ ...u, ranged: { shotId: null } }] })).error).toBe(true);
    const bow = updateRanged(c, { charge: 4, coatingId: "mh4u:coating:power" });
    expect(parseNamedConfigs(JSON.stringify([{ name: "Arc", config: bow }]))).toEqual({ value: [{ name: "Arc", config: bow }], error: false });
    expect(duplicateConfig({ ...s, configs: [u] }, "a", "b").configs[1].ranged).toEqual(u.ranged);
  });
```

(Le test existant « lecture du JSON enregistré » reste inchangé : une configuration sans `ranged` est relue telle quelle.)

`app/tests/unit/buildToComparator.test.ts` : dans le test « talents convertis et talents ignorés », supprimer la ligne `expect(out.weaponIgnored).toBe(false);` ; remplacer le test « arme à distance ou absente » par :

```ts
  it("arme à distance gardée ; sans arme, pas d'arme", () => {
    const bow = buildToComparator("B", BOW, [], MODS, "x");
    expect(bow.config.weaponId).toBe("wp2");
    expect(bow.config.ranged).toBeUndefined();
    expect(buildToComparator("B", null, [], MODS, "x").config.weaponId).toBeNull();
  });
  it("portée des talents : réservés au corps à corps ignorés pour un arc, réservés au tir ignorés pour une épée", () => {
    const scoped: ModifierDef[] = [
      ...MODS,
      { ...mod("m:sharp", "s:sharp", "sharpness_plus", 1), scope: "melee" },
      { ...mod("m:normal", "s:normal", "normal_up", 1), scope: "ranged" },
    ];
    const skills = [act("s:atk1", "Attaque +1"), act("s:sharp", "Tranchant +1"), act("s:normal", "Normale/Rapide +")];
    const bow = buildToComparator("B", BOW, skills, scoped, "x");
    expect(bow.config.modifierIds).toEqual(["m:atk1", "m:normal"]);
    expect(bow.ignored).toEqual(["Tranchant +1"]);
    const sword = buildToComparator("B", SWORD, skills, scoped, "x");
    expect(sword.config.modifierIds).toEqual(["m:atk1", "m:sharp"]);
    expect(sword.ignored).toEqual(["Normale/Rapide +"]);
    expect(buildToComparator("B", null, skills, scoped, "x").config.modifierIds).toEqual(["m:atk1", "m:sharp", "m:normal"]);
  });
```

Run (dans `app/`) : `npx vitest run tests/unit/comparatorState.test.ts tests/unit/buildToComparator.test.ts`
Expected : FAIL (`DEFAULT_RANGED`, `rangedOf`, `updateRanged` absents ; l'arc est encore refusé).

- [ ] **Step 2 : format enregistré et envoi depuis l'assembleur**

`app/src/domain/comparatorState.ts` : remplacer l'interface `DamageConfig` par :

```ts
/** Choix de tir d'une configuration (arcs et fusarbalètes). */
export interface RangedChoice {
  shotId: string | null; // fusarbalète : munition (null = première de l'arme)
  charge: number | null; // arc : niveau de charge (null = premier)
  coatingId: string | null; // arc : enrobage (null = aucun)
  hits: number | null; // fusarbalète : nombre d'impacts (null = valeur des règles)
  outOfRange: boolean; // hors distance critique
}
export const DEFAULT_RANGED: RangedChoice = { shotId: null, charge: null, coatingId: null, hits: null, outOfRange: false };

export interface DamageConfig {
  id: string;
  name: string;
  weaponId: string | null;
  sharpness: number | null;
  optionId: string | null;
  modifierIds: string[];
  /** Absent dans les configurations enregistrées avant le sous-projet 8 (= DEFAULT_RANGED). */
  ranged?: RangedChoice;
}
```

ajouter juste avant le commentaire `/** Cocher décoche les autres modificateurs du même groupe de cumul ; décocher retire le modificateur. */` :

```ts
export function rangedOf(config: DamageConfig): RangedChoice {
  return config.ranged ?? DEFAULT_RANGED;
}

export function updateRanged(config: DamageConfig, patch: Partial<RangedChoice>): DamageConfig {
  return { ...config, ranged: { ...rangedOf(config), ...patch } };
}

```

ajouter juste avant `function isConfig(v: unknown): v is DamageConfig {` :

```ts
const nullable = (v: unknown, ok: (x: unknown) => boolean) => v === null || ok(v);

function isRangedChoice(v: unknown): v is RangedChoice {
  if (typeof v !== "object" || v === null) return false;
  const r = v as Record<string, unknown>;
  return nullable(r.shotId, (x) => typeof x === "string")
    && nullable(r.charge, (x) => Number.isInteger(x) && (x as number) >= 1)
    && nullable(r.coatingId, (x) => typeof x === "string")
    && nullable(r.hits, (x) => Number.isInteger(x) && (x as number) >= 1 && (x as number) <= 99)
    && typeof r.outOfRange === "boolean";
}

```

et dans `isConfig`, la dernière ligne `&& Array.isArray(c.modifierIds) && c.modifierIds.every((m) => typeof m === "string");` devient

```ts
    && Array.isArray(c.modifierIds) && c.modifierIds.every((m) => typeof m === "string")
    && (c.ranged === undefined || isRangedChoice(c.ranged));
```

`app/src/domain/buildToComparator.ts` :
- `import { MELEE_TYPES } from "../data/queries/weapon";` devient `import { RANGED_TYPES } from "../data/queries/weapon";` ; ajouter `import { modifierFits } from "./modifierStack";` après l'import de `./damageTypes` ;
- dans `ComparatorExport`, supprimer la ligne `weaponIgnored: boolean;` ;
- le commentaire de la fonction devient `/** Configuration du comparateur pour un build : son arme et les modificateurs de ses talents actifs qui s'appliquent à cette arme. */` ;
- juste avant `// Un seul modificateur par groupe de cumul : …`, ajouter :

```ts
  // Talents réservés au corps à corps ignorés pour une arme à distance, et inversement (sans arme : tous).
  const ranged = weapon !== null && RANGED_TYPES.includes(weapon.type);
  const fits = (m: ModifierDef) => weapon === null || modifierFits(m, ranged);
```

- `const m = modifiers.filter((x) => x.kind === "skill" && x.skillId === s.skillId).sort((a, b) => a.rank - b.rank)[0];` devient `const m = modifiers.filter((x) => x.kind === "skill" && x.skillId === s.skillId && fits(x)).sort((a, b) => a.rank - b.rank)[0];` ;
- la fin de la fonction devient :

```ts
  const config: DamageConfig = {
    ...newConfig(name, id),
    weaponId: weapon ? weapon.id : null,
    modifierIds: [...byGroup.values()].map((x) => x.m.id),
  };
  return { config, converted, ignored };
```

`app/src/modules/builds/ResultPanel.tsx` : supprimer le bloc

```tsx
      {exported && exported.weaponIgnored ? (
        <p className="meta" data-testid="build-comparator-weapon">Arme à distance : le comparateur ne gère que le corps à corps, la configuration sera créée sans arme.</p>
      ) : null}
```

Run (dans `app/`) : `npx vitest run tests/unit/comparatorState.test.ts tests/unit/buildToComparator.test.ts` → PASS.

- [ ] **Step 3 : colonne de configuration**

Remplacer `app/src/modules/comparator/ConfigColumn.tsx` par :

```tsx
// app/src/modules/comparator/ConfigColumn.tsx
import { useEffect, useState } from "react";
import type { WeaponListEntry } from "../../data/queries/weapon";
import { WEAPON_TYPE_LABELS } from "../../data/queries/weapon";
import { availableSharpness } from "../../domain/damage";
import type { ComparatorResult, DamageRules, ModifierKind, RangedLoadout, WeaponStats } from "../../domain/damageTypes";
import { modifierFits, optionApplies } from "../../domain/modifierStack";
import { pickShot, weaponClassOf } from "../../domain/rangedDamage";
import { rangedOf, toggleModifier, updateRanged, type DamageConfig, type NamedConfig } from "../../domain/comparatorState";

const COLORS = ["Rouge", "Orange", "Jaune", "Vert", "Bleu", "Blanc", "Violet"];
const KIND_LABELS: Record<ModifierKind, string> = { skill: "Talents", item: "Objets", food: "Repas", felyne: "Talents Félyne", other: "Autres" };
const KIND_ORDER: ModifierKind[] = ["skill", "item", "food", "felyne", "other"];

export interface ConfigColumnProps {
  config: DamageConfig;
  weapons: WeaponListEntry[];
  weapon: WeaponStats | null | undefined; // undefined = pas d'arme choisie ; null = arme introuvable
  loadout: RangedLoadout | null | undefined; // arme à distance : undefined = en chargement ; null = illisible
  rules: DamageRules;
  result: ComparatorResult | null;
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
  // On ne resynchronise que si l'arme de la configuration change ou si la liste arrive.
  const listLoaded = p.weapons.length > 0;
  useEffect(() => {
    if (listLoaded) setText(current?.label ?? "");
  }, [c.weaponId, listLoaded, current?.label]); // eslint-disable-line react-hooks/exhaustive-deps
  const [saveName, setSaveName] = useState<string | null>(null);
  const cls = p.weapon ? weaponClassOf(p.weapon.type) : null;
  const ranged = p.rules.ranged ?? null;
  const melee = p.result && p.result.ok && p.result.kind === "melee" ? p.result : null;
  const plus = melee ? melee.applied.some((m) => (m.effects.sharpness_plus ?? 0) >= 1) : false;
  const colors = p.weapon && !cls ? availableSharpness(p.weapon, plus) : [];
  const shown = melee ? melee.sharpness : null;
  const options = p.weapon && !cls ? p.rules.options.filter((o) => optionApplies(o, p.weapon as WeaponStats)) : [];
  const listId = `weapons-${c.id}`;
  const choice = rangedOf(c);
  const shotName = (id: string) => ranged?.shots.find((s) => s.id === id)?.nameFr ?? id;
  const loadout = cls && ranged && p.loadout ? p.loadout : null;
  const picked = cls && loadout ? pickShot(cls, loadout, choice, shotName).shot : null;
  const pickedShot = picked ? (ranged?.shots.find((s) => s.id === picked.shotId) ?? null) : null;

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
          else if (e.target.value === "" && c.weaponId) p.onChange({ ...c, weaponId: null, sharpness: null, optionId: null });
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
      {cls && !ranged ? (
        <p className="warn" data-testid="config-outdated">Arcs et fusarbalètes : base à mettre à jour (reconstruire la base de jeu avec le pipeline).</p>
      ) : null}
      {cls && ranged && p.loadout === null ? <p className="warn" data-testid="config-error">Munitions de l'arme illisibles.</p> : null}
      {cls === "bowgun" && loadout ? (
        <div className="filters-row">
          <label>
            Munition{" "}
            <select data-testid="config-shot" value={picked?.shotId ?? ""} onChange={(e) => p.onChange(updateRanged(c, { shotId: e.target.value }))}>
              {loadout.shots.map((s) => (
                <option key={s.position} value={s.shotId}>{shotName(s.shotId)} ({s.capacity ?? "?"}){s.starred ? " *" : ""}</option>
              ))}
            </select>
          </label>
          <label>
            Nombre d'impacts{" "}
            <input type="number" min={1} max={99} data-testid="config-hits" value={choice.hits ?? ""}
              placeholder={pickedShot && pickedShot.hits.length ? String(pickedShot.hits[0].count) : ""}
              onChange={(e) => {
                const n = Number(e.target.value);
                p.onChange(updateRanged(c, { hits: e.target.value !== "" && Number.isInteger(n) && n >= 1 && n <= 99 ? n : null }));
              }} />
          </label>
        </div>
      ) : null}
      {cls === "bow" && loadout && ranged ? (
        <div className="filters-row">
          <label>
            Niveau de charge{" "}
            <select data-testid="config-charge" value={picked ? String(picked.position) : ""} onChange={(e) => p.onChange(updateRanged(c, { charge: Number(e.target.value) }))}>
              {loadout.shots.map((s) => (
                <option key={s.position} value={String(s.position)}>Niveau {s.position} : {shotName(s.shotId)}{s.starred ? " *" : ""}</option>
              ))}
            </select>
          </label>
          <label>
            Enrobage{" "}
            <select data-testid="config-coating" value={choice.coatingId ?? ""} onChange={(e) => p.onChange(updateRanged(c, { coatingId: e.target.value || null }))}>
              <option value="">Sans enrobage</option>
              {loadout.coatingIds.map((id) => <option key={id} value={id}>{ranged.coatings.find((x) => x.id === id)?.nameFr ?? id}</option>)}
            </select>
          </label>
        </div>
      ) : null}
      {cls && ranged && picked?.starred ? <p className="meta" data-testid="config-star-note">* {ranged.constants.starNote[cls]}</p> : null}
      {cls && loadout ? (
        <label className="check">
          <input type="checkbox" data-testid="config-out-of-range" checked={choice.outOfRange}
            onChange={(e) => p.onChange(updateRanged(c, { outOfRange: e.target.checked }))} />
          {" "}Hors distance critique
        </label>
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
      {p.weapon?.type === "switch_axe" && !c.optionId && options.some((o) => o.condition.phial !== undefined) ? (
        <p className="meta" data-testid="config-hint">Morpho-hache : la fiole s'applique en mode épée — choisir l'option de fiole.</p>
      ) : null}
      {KIND_ORDER.map((kind) => {
        // Avec une arme : seulement les talents et objets qui s'appliquent à elle (corps à corps ou tir).
        const mods = p.rules.modifiers.filter((m) => m.kind === kind && (!p.weapon || modifierFits(m, cls !== null)));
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

- [ ] **Step 4 : tableau des résultats**

Remplacer `app/src/modules/comparator/ResultsTable.tsx` par :

```tsx
// app/src/modules/comparator/ResultsTable.tsx
import { Fragment, useState } from "react";
import type { ComparatorResult } from "../../domain/damageTypes";
import type { DamageConfig } from "../../domain/comparatorState";

type Ok = Extract<ComparatorResult, { ok: true }>;
const fmt = (x: number) => new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 }).format(x);
const impactsLabel = (n: number) => `par tir complet : ${n} impact${n > 1 ? "s" : ""}`;

/** Ce que mesure la colonne : le combo de référence (corps à corps) ou le tir choisi (arc, fusarbalète). */
function measured(r: Ok): string {
  if (r.kind === "melee") return `combo « ${r.combo.nameFr} »`;
  return `${r.shot.nameFr}${r.coating ? `, ${r.coating.nameFr}` : ""} (${impactsLabel(r.impacts)})`;
}

export function ResultsTable({ configs, results }: { configs: DamageConfig[]; results: (ComparatorResult | null)[] }) {
  const [detail, setDetail] = useState<string | null>(null); // `${partIndex}:${configId}`
  const first = results.find((r): r is Ok => !!r && r.ok);
  if (!first) return <p className="empty">Choisir un monstre et au moins une arme pour voir les dégâts.</p>;
  const partNames = first.parts.map((p) => p.part);
  const rows = [...partNames.map((name, i) => ({ name, index: i })), { name: "Moyenne des parties", index: -1 }];

  return (
    <table className="grid results" data-testid="results-table">
      <thead>
        <tr>
          <th>Partie</th>
          {configs.map((c, ci) => {
            const r = results[ci];
            return (
              <th key={c.id} className="num">
                {c.name}
                {r && r.ok && r.kind === "ranged" ? <><br /><small data-testid="result-impacts">{impactsLabel(r.impacts)}</small></> : null}
              </th>
            );
          })}
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => {
          const values = results.map((r) => (r && r.ok ? (row.index < 0 ? r.average.total : r.parts[row.index]?.total ?? null) : null));
          const present = values.filter((v): v is number => v !== null);
          const best = Math.max(...present);
          const multi = present.length > 1;
          const open = configs.find((c) => detail === `${row.index}:${c.id}`);
          return (
            <Fragment key={row.index}>
              <tr className={row.index < 0 ? "average" : ""}>
                <td>{row.name}</td>
                {configs.map((c, ci) => {
                  const r = results[ci];
                  if (!r || !r.ok) return <td key={c.id} className="num">—</td>;
                  const p = row.index < 0 ? r.average : r.parts[row.index];
                  const isBest = multi && p.total === best;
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
                      <b>{open.name}</b> — {measured(r)}, attaque réelle {fmt(r.attack)}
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

- [ ] **Step 5 : page du comparateur**

Remplacer `app/src/modules/comparator/ComparatorPage.tsx` par :

```tsx
// app/src/modules/comparator/ComparatorPage.tsx
import { useEffect, useMemo, useState } from "react";
import { error } from "@tauri-apps/plugin-log";
import { listEntities } from "../../data/entities";
import type { GameDb } from "../../data/gameDb";
import { loadDamageRules } from "../../data/queries/damageRules";
import { loadMonsterPage, type MonsterPageData } from "../../data/queries/monster";
import { loadRangedLoadout } from "../../data/queries/rangedRules";
import { listComparatorWeapons, loadWeapon, partHitzones, type WeaponListEntry } from "../../data/queries/weapon";
import {
  addConfig, duplicateConfig, fromNamed, MAX_CONFIGS, rangedOf, removeConfig, saveNamed, updateConfig,
  type ComparatorState, type NamedConfig,
} from "../../domain/comparatorState";
import { computeDamage } from "../../domain/damage";
import type { ComparatorResult, DamageRules, RangedLoadout, WeaponStats } from "../../domain/damageTypes";
import { computeRangedDamage, weaponClassOf } from "../../domain/rangedDamage";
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
  const [loadouts, setLoadouts] = useState<Record<string, RangedLoadout | null>>({});
  const [monsterText, setMonsterText] = useState("");
  const [loadFailed, setLoadFailed] = useState(false);
  const [monsterFailed, setMonsterFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    Promise.all([loadDamageRules(p.db), listEntities(p.db, "monster", p.showHidden), listComparatorWeapons(p.db, p.showHidden)])
      .then(([r, m, w]) => {
        if (cancelled) return;
        setRules(r);
        setMonsters(m);
        setWeapons(w);
      })
      .catch((e) => {
        void error(`Comparateur : chargement impossible : ${String(e)}`).catch(() => {});
        if (!cancelled) setLoadFailed(true);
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
    setMonster(null);
    setMonsterFailed(false);
    if (!p.state.monsterId) return;
    loadMonsterPage(p.db, p.state.monsterId)
      .then((m) => {
        if (!cancelled) setMonster(m);
      })
      .catch((e) => {
        void error(`Comparateur : monstre illisible : ${String(e)}`).catch(() => {});
        if (!cancelled) setMonsterFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [p.db, p.state.monsterId]);

  const weaponIds = p.state.configs.map((c) => c.weaponId).filter((id): id is string => !!id);
  useEffect(() => {
    let cancelled = false;
    const missing = weaponIds.filter((id) => !(id in weaponStats));
    if (missing.length === 0) return;
    for (const id of missing) {
      loadWeapon(p.db, id)
        .then((w) => [id, w] as const)
        .catch((e) => {
          void error(`Comparateur : arme illisible : ${String(e)}`).catch(() => {});
          return [id, null] as const;
        })
        .then(([wid, w]) => {
          if (!cancelled) setWeaponStats((prev) => ({ ...prev, [wid]: w }));
        });
    }
    return () => {
      cancelled = true;
    };
  }, [p.db, weaponIds.join("|")]); // eslint-disable-line react-hooks/exhaustive-deps

  // Munitions et enrobages des armes à distance (base de schéma 8 seulement).
  const rangedIds = weaponIds.filter((id) => {
    const w = weaponStats[id];
    return !!w && weaponClassOf(w.type) !== null;
  });
  useEffect(() => {
    let cancelled = false;
    if (!rules?.ranged) return;
    const missing = rangedIds.filter((id) => !(id in loadouts));
    for (const id of missing) {
      loadRangedLoadout(p.db, id)
        .then((l) => [id, l] as const)
        .catch((e) => {
          void error(`Comparateur : munitions illisibles : ${String(e)}`).catch(() => {});
          return [id, null] as const;
        })
        .then(([wid, l]) => {
          if (!cancelled) setLoadouts((prev) => ({ ...prev, [wid]: l }));
        });
    }
    return () => {
      cancelled = true;
    };
  }, [p.db, rules, rangedIds.join("|")]); // eslint-disable-line react-hooks/exhaustive-deps

  const states = useMemo(() => {
    const out: { state: string; stateFr: string }[] = [];
    for (const h of monster?.hitzones ?? []) if (!out.some((s) => s.state === h.state)) out.push({ state: h.state, stateFr: h.stateFr });
    return out;
  }, [monster]);
  const state = states.some((s) => s.state === p.state.state) ? p.state.state : (states[0]?.state ?? "normal");
  const parts = useMemo(() => (monster ? partHitzones(monster.hitzones, state) : []), [monster, state]);

  const results: (ComparatorResult | null)[] = p.state.configs.map((c) => {
    if (!rules || !c.weaponId || parts.length === 0) return null;
    const w = weaponStats[c.weaponId];
    if (!w) return null;
    if (weaponClassOf(w.type) !== null) {
      const loadout = loadouts[c.weaponId];
      if (!rules.ranged || !loadout) return null;
      return computeRangedDamage(w, loadout, { ...rangedOf(c), modifierIds: c.modifierIds }, parts, rules, rules.ranged);
    }
    return computeDamage(w, { sharpness: c.sharpness, optionId: c.optionId, modifierIds: c.modifierIds }, parts, rules);
  });

  if (loadFailed) return <p className="empty" data-testid="comparator-error">Chargement du comparateur impossible.</p>;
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
      {monsterFailed ? <p className="warn" data-testid="comparator-error">Monstre illisible.</p> : null}
      {monster && parts.length === 0 ? <p className="empty">Hitzones inconnues pour ce monstre.</p> : null}
      <div className="config-columns">
        {p.state.configs.map((c, i) => (
          <ConfigColumn
            key={c.id}
            config={c}
            weapons={weapons}
            weapon={c.weaponId ? (c.weaponId in weaponStats ? weaponStats[c.weaponId] : undefined) : undefined}
            loadout={c.weaponId && c.weaponId in loadouts ? loadouts[c.weaponId] : undefined}
            rules={rules}
            result={results[i]}
            named={p.named}
            canAdd={p.state.configs.length < MAX_CONFIGS}
            canRemove={p.state.configs.length > 1}
            onChange={(next) => p.onState(updateConfig(p.state, c.id, next))}
            onDuplicate={() => p.onState(duplicateConfig(p.state, c.id))}
            onRemove={() => p.onState(removeConfig(p.state, c.id))}
            onSave={(name) => p.onNamed(saveNamed(p.named, name, c))}
            onLoad={(n) => p.onState(updateConfig(p.state, c.id, { ranged: undefined, ...fromNamed(n, c.id) }))}
          />
        ))}
      </div>
      <ResultsTable configs={p.state.configs} results={results} />
      <p className="meta">
        Corps à corps : dégâts par coup moyen du combo de référence, sans usure du tranchant. Arcs et fusarbalètes : dégâts
        d'un tir complet, distance critique atteinte sauf case cochée. Hors défense de la quête.
      </p>
    </article>
  );
}
```

(`{ ranged: undefined, ...fromNamed(n, c.id) }` : charger une configuration nommée sans choix de tir efface celui de la colonne.)

- [ ] **Step 6 : vérifier et commiter**

Run (dans `app/`) : `npm test` puis `npm run typecheck` → PASS. Puis `npm run test:e2e -- tests/e2e/comparator.spec.ts tests/e2e/builds.spec.ts` → PASS (le corps à corps et l'envoi d'un build d'épée n'ont pas changé ; la configuration compile d'abord l'appli en debug, `E2E_SKIP_BUILD=1` saute la compilation si elle est déjà faite).

```bash
git add app/src/domain/comparatorState.ts app/src/domain/buildToComparator.ts app/src/modules/comparator \
  app/src/modules/builds/ResultPanel.tsx app/tests/unit/comparatorState.test.ts app/tests/unit/buildToComparator.test.ts
git commit -m "feat(app): comparateur — arcs et fusarbalètes (munition, impacts, charge, enrobage, distance critique), envoi des builds à distance

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 6 : Vraie base, bout en bout, documentation

**Files:**
- Modify: `app/tests/unit/realDb.test.ts`
- Create: `app/tests/e2e/comparator-ranged.spec.ts`
- Modify: `README.md`, `docs/roadmap.md`, `docs/superpowers/specs/2026-11-17-comparateur-distance-design.md`

**Interfaces:**
- Consumes: tout ce qui précède ; vraie base `data/mh4u.game.db` (schéma 8, Task 2) ; base de test.
- Produces: tests et documentation.

Armes réelles utilisées (relevées dans la base) : Fusarbalète croix `mh4u:weapon:6868` (fusarbalète légère, 104, GHS « Normal2 4 »), Arc de chasse I `mh4u:weapon:7160` (arc, 72, sans élément, « Rapid L1|Rapid L1|Rapid L2|Spread L2* », enrobage « Power » disponible), Katana de fer (épée longue) ; Tetsucabra féroce `mh4u:monster:51`, tête : tir 55.

- [ ] **Step 1 : vraie base**

`app/tests/unit/realDb.test.ts` : la ligne `import { loadWeapon, MELEE_TYPES, partHitzones } from "../../src/data/queries/weapon";` et la suivante (`import { computeDamage } from "../../src/domain/damage";`) deviennent :

```ts
import { loadWeapon, MELEE_TYPES, partHitzones } from "../../src/data/queries/weapon";
import { loadRangedLoadout } from "../../src/data/queries/rangedRules";
import { computeDamage } from "../../src/domain/damage";
import { computeRangedDamage } from "../../src/domain/rangedDamage";
import type { RangedShot } from "../../src/domain/damageTypes";
```

et ajouter avant le test « comparateur : un combo de référence par type de corps à corps » (le recalcul n'utilise que des valeurs lues dans la base, issues de la recherche) :

```ts
  it("comparateur à distance : Fusarbalète croix (Munit. normale NV2) et Arc de chasse I (niveau 3, enrobage de puissance) sur la tête du Tetsucabra féroce, recalcul manuel", async () => {
    const rules = (await loadDamageRules(db))!;
    const ranged = rules.ranged!;
    expect(ranged).not.toBeNull();
    const c = rules.constants;
    const parts = partHitzones((await loadMonsterPage(db, "mh4u:monster:51"))!.hitzones, "normal");
    const head = parts.findIndex((p) => p.part === "Tête");
    const zone = parts[head].values.shot!;
    expect(zone).toBe(55);
    const crit = (a: number) => (a >= 0 ? 1 + (Math.min(a, 100) / 100) * (c.critMultiplier - 1) : 1 - (Math.min(-a, 100) / 100) * (1 - c.negativeCritMultiplier));
    const inside = (s: RangedShot) => (s.criticalDistance === false ? 1 : s.criticalDistance === true ? ranged.constants.criticalDistance.inside : s.criticalDistance.inside);
    const mvSum = (s: RangedShot) => s.hits.reduce((t, h) => t + h.count * h.mv, 0);
    const none = { charge: null, coatingId: null, hits: null, outOfRange: false, modifierIds: [] };

    // Fusarbalète croix (GHS : « Normal2 4 ») : brut seul, Munit. normale NV2 sans élément.
    const lbg = (await loadWeapon(db, "mh4u:weapon:6868"))!;
    const lbgLoad = await loadRangedLoadout(db, lbg.id);
    expect(lbgLoad.shots.find((s) => s.shotId === "mh4u:shot:normal_2")).toMatchObject({ capacity: 4, starred: false });
    const normal2 = ranged.shots.find((s) => s.id === "mh4u:shot:normal_2")!;
    const r1 = computeRangedDamage(lbg, lbgLoad, { ...none, shotId: normal2.id }, parts, rules, ranged);
    if (!r1.ok) throw new Error(r1.error);
    const attack1 = lbg.displayAttack / c.displayMultiplier.light_bowgun;
    expect(r1.attack).toBeCloseTo(attack1, 6);
    expect(r1.parts[head].raw).toBeCloseTo(attack1 * (mvSum(normal2) / 100) * crit(lbg.affinity) * (zone / 100) * inside(normal2), 6);
    expect(r1.parts[head].fixed).toBeCloseTo(normal2.hits.reduce((t, h) => t + h.count * h.fixed, 0), 6);
    expect(r1.impacts).toBe(normal2.hits.reduce((t, h) => t + h.count, 0));

    // Arc de chasse I (GHS : « Rapid L1|Rapid L1|Rapid L2|Spread L2* », sans élément) : niveau 3 = Rapide NV2.
    const bow = (await loadWeapon(db, "mh4u:weapon:7160"))!;
    expect(bow.elements).toEqual([]);
    const bowLoad = await loadRangedLoadout(db, bow.id);
    expect(bowLoad.shots.map((s) => [s.shotId, s.starred])).toEqual([
      ["mh4u:shot:bow_rapid_1", false], ["mh4u:shot:bow_rapid_1", false], ["mh4u:shot:bow_rapid_2", false], ["mh4u:shot:bow_spread_2", true],
    ]);
    expect(bowLoad.coatingIds).toContain("mh4u:coating:power");
    const rapid2 = ranged.shots.find((s) => s.id === "mh4u:shot:bow_rapid_2")!;
    const power = ranged.coatings.find((x) => x.id === "mh4u:coating:power")!;
    const r2 = computeRangedDamage(bow, bowLoad, { ...none, shotId: null, charge: 3, coatingId: power.id }, parts, rules, ranged);
    if (!r2.ok) throw new Error(r2.error);
    const attack2 = bow.displayAttack / c.displayMultiplier.bow;
    expect(r2.parts[head].raw).toBeCloseTo(
      attack2 * (mvSum(rapid2) / 100) * crit(bow.affinity) * (zone / 100) * inside(rapid2) * (power.effects.raw_mult ?? 1) * ranged.constants.bowCharge.raw[2], 6);
    expect(r2.parts[head].element).toBe(0);
    expect(r2.warnings).toEqual([]);
  });

```

Run (dans `app/`) : `npx vitest run tests/unit/realDb.test.ts` → PASS.

- [ ] **Step 2 : bout en bout**

Créer `app/tests/e2e/comparator-ranged.spec.ts` :

```ts
// app/tests/e2e/comparator-ranged.spec.ts
import { copyFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { expect, test, type Page } from "@playwright/test";
import { launchApp, makeTempDir, removeTempDirs } from "./harness";

test.afterEach(removeTempDirs);
const DATA = join(import.meta.dirname, "..", "..", "..", "data");
const TEST_DB = join(import.meta.dirname, "..", "fixtures", "test.game.db");
const LBG = "Fusarbalète croix · Fusarbalète léger"; // mh4u:weapon:6868, GHS « Normal2 4 »
const BOW = "Arc de chasse I · Arc"; // mh4u:weapon:7160, quatre niveaux de charge, enrobage de puissance
const LONG_SWORD = "Katana de fer · Épée longue";
const NORMAL_2 = "mh4u:shot:normal_2";

/** Impacts de Munit. normale NV2 lus dans la vraie base (valeurs de la recherche) : première composante et autres. */
function normal2Hits(): { first: number; others: number } {
  const db = new DatabaseSync(join(DATA, "mh4u.game.db"), { readOnly: true });
  try {
    const row = db.prepare("SELECT hits FROM ranged_shots WHERE id = ?").get(NORMAL_2) as { hits: string };
    const hits = JSON.parse(row.hits) as { count: number }[];
    return { first: hits[0].count, others: hits.slice(1).reduce((t, h) => t + h.count, 0) };
  } finally {
    db.close();
  }
}
const impacts = (n: number) => `par tir complet : ${n} impact${n > 1 ? "s" : ""}`;
const headCell = (page: Page, column: number) =>
  page.getByTestId("results-table").locator("tbody tr").first().locator("td").nth(column + 1).locator("b");

async function launch(userDir = makeTempDir("mhapp-user-"), dataDir = DATA) {
  const app = await launchApp({ dataDir, userDir });
  await expect(app.page.locator(".home")).toBeVisible();
  return app;
}

async function openComparator(page: Page, monster: string) {
  await page.getByTestId("sidebar-comparator").click();
  await expect(page.getByTestId("comparator-page")).toBeVisible();
  await page.getByTestId("comparator-monster").fill(monster);
}

test("fusarbalète : munition, résultats, nombre d'impacts, hors distance ; retrouvé après redémarrage", async () => {
  const userDir = makeTempDir("mhapp-user-");
  const n2 = normal2Hits();
  let app = await launch(userDir);
  try {
    const page = app.page;
    await openComparator(page, "Tetsucabra féroce");
    await page.getByTestId("config-weapon").first().fill(LBG);
    await expect(page.getByTestId("config-shot")).toBeVisible();
    await page.getByTestId("config-shot").selectOption(NORMAL_2);
    await expect(page.getByTestId("results-table")).toBeVisible();
    await expect(page.getByTestId("result-impacts")).toHaveText(impacts(n2.first + n2.others));
    const before = (await headCell(page, 0).textContent()) ?? "";
    await page.getByTestId("config-hits").fill(String(n2.first + 1));
    await expect(page.getByTestId("result-impacts")).toHaveText(impacts(n2.first + 1 + n2.others));
    await expect(headCell(page, 0)).not.toHaveText(before);
    const withHits = (await headCell(page, 0).textContent()) ?? "";
    await page.getByTestId("config-out-of-range").check();
    await expect(headCell(page, 0)).not.toHaveText(withHits);
  } finally {
    await app.close();
  }
  app = await launch(userDir);
  try {
    const page = app.page;
    await page.getByTestId("sidebar-comparator").click();
    await expect(page.getByTestId("comparator-monster")).toHaveValue("Tetsucabra féroce");
    await expect(page.getByTestId("config-weapon").first()).toHaveValue(LBG);
    await expect(page.getByTestId("config-shot")).toHaveValue(NORMAL_2);
    await expect(page.getByTestId("config-hits")).toHaveValue(String(n2.first + 1));
    await expect(page.getByTestId("config-out-of-range")).toBeChecked();
    await expect(page.getByTestId("result-impacts")).toHaveText(impacts(n2.first + 1 + n2.others));
  } finally {
    await app.close();
  }
});

test("arc et épée longue côte à côte : niveau de charge, enrobage, talents filtrés", async () => {
  const app = await launch();
  try {
    const page = app.page;
    await openComparator(page, "Tetsucabra féroce");
    await page.getByTestId("config-weapon").first().fill(BOW);
    await expect(page.getByTestId("config-charge")).toBeVisible();
    await page.getByTestId("config-charge").selectOption("3");
    await page.getByTestId("config-coating").selectOption("mh4u:coating:power");
    await page.getByTestId("config-add").click();
    await page.getByTestId("config-weapon").nth(1).fill(LONG_SWORD);
    await expect(headCell(page, 0)).toBeVisible();
    await expect(headCell(page, 1)).toBeVisible();
    await expect(page.getByTestId("result-impacts")).toHaveCount(1);
    const bow = page.getByTestId("config-column").nth(0);
    const sword = page.getByTestId("config-column").nth(1);
    await expect(bow.getByTestId("config-modifier-mh4u:modifier:sharpness_plus_1")).toHaveCount(0);
    await expect(bow.getByTestId("config-modifier-mh4u:modifier:normal_up")).toHaveCount(1);
    await expect(sword.getByTestId("config-modifier-mh4u:modifier:sharpness_plus_1")).toHaveCount(1);
    await expect(sword.getByTestId("config-modifier-mh4u:modifier:normal_up")).toHaveCount(0);
    await expect(bow.getByTestId("config-sharpness-0")).toHaveCount(0);
    await headCell(page, 0).click();
    await expect(page.getByTestId("result-detail")).toContainText("par tir complet");
  } finally {
    await app.close();
  }
});

test("assembleur : un build d'arc envoyé au comparateur garde son arc", async () => {
  const app = await launch();
  try {
    const page = app.page;
    await page.getByTestId("sidebar-builds").click();
    await expect(page.getByTestId("builds-page")).toBeVisible();
    await page.getByTestId("build-new").click();
    await page.getByTestId("build-hunter").selectOption("Gunner");
    await page.getByTestId("build-pick-weapon").fill(BOW);
    await expect(page.getByTestId("build-row-weapon")).toHaveAttribute("data-id", "mh4u:weapon:7160");
    await page.getByTestId("build-send").click();
    await expect(page.getByTestId("comparator-page")).toBeVisible();
    const column = page.getByTestId("config-column").nth(1);
    await expect(column.getByTestId("config-weapon")).toHaveValue(BOW);
    await expect(column.getByTestId("config-charge")).toBeVisible();
  } finally {
    await app.close();
  }
});

test("ancienne base sans tables de tir → « base à mettre à jour » pour l'arme à distance, le corps à corps fonctionne", async () => {
  const dataDir = makeTempDir("mhapp-data-");
  const dbPath = join(dataDir, "mh4u.game.db");
  copyFileSync(TEST_DB, dbPath);
  const db = new DatabaseSync(dbPath);
  try {
    db.exec("DROP TABLE weapon_shots; DROP TABLE weapon_coatings; DROP TABLE ranged_shots; DROP TABLE ranged_coatings; "
      + "ALTER TABLE modifiers DROP COLUMN scope; "
      + "DELETE FROM rules_constants WHERE key IN ('critical_distance', 'bow_charge', 'ranged_star_note'); "
      + "UPDATE meta SET value = '7' WHERE key = 'schema_version'");
  } finally {
    db.close();
  }
  const app = await launch(makeTempDir("mhapp-user-"), dataDir);
  try {
    const page = app.page;
    await openComparator(page, "Rathalos");
    await page.getByTestId("config-weapon").first().fill("Fusarbalète test · Fusarbalète léger");
    await expect(page.getByTestId("config-outdated")).toContainText("base à mettre à jour");
    await page.getByTestId("config-add").click();
    await page.getByTestId("config-weapon").nth(1).fill("Volto test · Volto-hache");
    await expect(page.getByTestId("results-table")).toBeVisible();
    await expect(headCell(page, 1)).toBeVisible();
  } finally {
    await app.close();
  }
});
```

Run (dans `app/`) : `npx playwright test tests/e2e/comparator-ranged.spec.ts` → 4 tests PASS (la configuration compile d'abord l'appli en debug ; `E2E_SKIP_BUILD=1` saute la compilation si elle est déjà faite).

- [ ] **Step 3 : documentation**

`README.md`, section « ## Comparateur de dégâts » : remplacer les deux premiers paragraphes (« Accès : … » et « Limites … ») par :

```markdown
Accès : entrée « Comparateur » de la barre latérale, ou bouton « Comparer sur ce monstre » sur une fiche monstre. On choisit un monstre et son état, puis 1 à 4 configurations : une arme de corps à corps (tranchant, mécanique), un arc (niveau de charge, enrobage) ou une fusarbalète (munition avec sa capacité, nombre d'impacts), avec talents, objets et repas — seuls ceux qui s'appliquent à l'arme sont proposés. Le tableau donne les dégâts par partie : par coup moyen du combo de référence pour le corps à corps, par tir complet pour les arcs et fusarbalètes (« par tir complet : N impacts »), distance critique atteinte sauf si la case « Hors distance critique » est cochée. La meilleure case est en évidence et un détail du calcul s'ouvre au clic. Les configurations peuvent être enregistrées sous un nom et rechargées ; la dernière comparaison est retrouvée au redémarrage. Depuis l'assembleur de build, « Envoyer au comparateur » accepte toutes les armes.

Limites (rappelées sous le tableau) : hors défense de quête, sans recharge de tranchant ; tir rapide et tir accroupi des fusarbalètes non comptés. Une munition ou un niveau de charge marqué « * » demande un talent (note affichée sous le choix). Les valeurs non confirmées portent un badge « estimation ». Une base de schéma 7 ou plus ancienne affiche « base à mettre à jour » pour les arcs et fusarbalètes.
```

et remplacer le paragraphe « Corriger un chiffre : … » par :

```markdown
Corriger un chiffre : modifier `pipeline/rules/mh4u.yaml` (chaque valeur a sa source ; tirs : sections `ranged_shots` et `ranged_coatings`, recherche dans `docs/research/mh4u-tirs.md`), puis reconstruire la base : `.venv/Scripts/python -m pipeline build mh4u --offline`.
```

Dans la section « ## Tests », remplacer « Après le passage au schéma v7, la base doit être reconstruite » par « Après le passage au schéma v8, la base doit être reconstruite ».

`docs/roadmap.md`, ligne du sous-projet 8 : remplacer `| En cours (spec 2026-11-17) |` par `| ✅ Terminé (spec et plan 2026-11-17) |`.

Spec `docs/superpowers/specs/2026-11-17-comparateur-distance-design.md`, ajouter à la fin (compléter la liste avec tout autre écart décidé pendant l'implémentation, notamment au point de contrôle de la Task 1) :

```markdown
## Écarts d'implémentation

- Deux tables de liaison s'ajoutent à `ranged_shots` et `ranged_coatings` : `weapon_shots` (munitions d'une fusarbalète dans l'ordre GHS, avec capacité et « * » ; niveaux de charge d'un arc) et `weapon_coatings` (enrobages d'un arc). Le pipeline lit les chaînes GHS une fois ; l'appli ne les relit pas.
- GHS écrit « Blast » pour deux munitions : celle rangée avant les munitions de soutien est la munition Dragon (vérifié avec Kiranico), l'autre la munition explosive. La capacité illisible « Exhaust2 ^ » du Bouclier vert est gardée inconnue (avertissement du build).
- Portée des modificateurs : colonne `modifiers.scope` (`melee`, `ranged`, `both`) ; effets de tir `shot_mult`, `shot_groups`, `fixed_mult`. Les talents qui ne s'appliquent pas à l'arme ne sont pas proposés ; cochés quand même (configuration ancienne, changement d'arme), ils sont ignorés avec un message ; l'envoi depuis l'assembleur les range dans « Ignorés par le comparateur ».
- Un tir est une liste de composantes (`count`, valeur de mouvement, dégâts fixes, élément fixe, proportionnel à l'attaque ou repris de l'arc). Le nombre d'impacts choisi remplace celui de la première composante ; « N impacts » est la somme des composantes. Pour un arc, le nombre d'impacts n'est pas réglable.
- Le jeu français nomme « Antiblindage » les munitions que la spec appelle « Explosive 1–3 » (Crag) ; le test « Explosive à dégâts fixes » porte sur une munition Antiblindage. « Munition explosive » désigne la munition Blast.
- Pas de multiplicateur de défense de quête : le corps à corps n'en a pas non plus (sous-projet 9).
- Tir rapide et tir accroupi (`special_ammo`) non modélisés.
- Configuration enregistrée : champ facultatif `ranged` (`shotId`, `charge`, `coatingId`, `hits`, `outOfRange`) ; une configuration sans ce champ est relue telle quelle ; charger une configuration nommée remplace le choix de tir de la colonne.
- Le « * » de GHS est expliqué par une note (constante `ranged_star_note`) ; la munition ou le niveau marqué reste sélectionnable. Un enrobage choisi absent de l'arc est ignoré avec un message.
- Une constante de tir estimée ne met pas la marque « estimation » sur les résultats de corps à corps.
- Base de schéma 7 ou plus ancienne : la colonne d'une arme à distance affiche « base à mettre à jour » ; tous les modificateurs valent alors pour le corps à corps.
```

- [ ] **Step 4 : vérification complète et commit**

Run : `.venv/Scripts/python -m pytest -q` ; dans `app/` : `npm test`, `npm run typecheck`, `npm run test:e2e` → tout passe.

```bash
git add app/tests README.md docs/roadmap.md docs/superpowers/specs/2026-11-17-comparateur-distance-design.md
git commit -m "test: comparateur à distance sur la vraie base et de bout en bout ; documentation

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

## Couverture de la spec (auto-relecture)

| Spec | Tâche |
|---|---|
| Objectif : arcs, fusarbalètes légères et lourdes ; munition ou niveau de charge et enrobage ; tir complet par partie, à côté du corps à corps | 4, 5, 6 |
| 1. Données déjà en base (`charges`, `coatings`, `ammo`, hitzone `shot`) | 2 (lecture GHS), 3 (`partHitzones` avec `shot`) |
| 1. Recherche : munitions (valeur, type, impacts, élément), arc (tirs par niveau, multiplicateur de charge), enrobages, distance critique, talents et portée ; « estimé » ; point d'arrêt joueur | 1 |
| 1. Stockage : sections de `mh4u.yaml` (source, estimé), schéma v8, `ranged_shots`, `ranged_coatings`, constantes de tir | 1, 2 |
| 1. Contrôles : valeur sans source, munition ou tir d'arc d'une arme absent des règles → échec du build | 2 |
| 2. Brut d'un impact (attaque ÷ affichage × valeur × hitzone `shot` × modificateurs, affinité, distance, enrobage, talents) | 4 |
| 2. Élémentaire (élément du tir ou de l'arme × hitzone, diviseur, plafond) ; fixe sans hitzone | 4 |
| 2. Tir complet = impact × nombre d'impacts (défaut des règles, modifiable) | 4, 5 |
| 2. Règles communes (attaque, ordre des multiplications, état du monstre ; pas de défense de quête, comme le corps à corps) | 4 (fonctions communes), 5 (état) |
| 2. Distance critique supposée ; case « hors distance critique » | 4, 5 |
| 3. Écran inchangé (monstre, état, 4 configurations, tableau) | 5 |
| 3. Fusarbalète : munition avec capacité, nombre d'impacts | 5, 6 |
| 3. Arc : niveau de charge (type de tir), enrobage | 5, 6 |
| 3. Case « hors distance critique » ; talents et objets limités au tir | 5, 6 |
| 3. Résultats : « par tir complet : N impacts » ; marque « estimé » | 5, 6 |
| 3. Assembleur : envoi des arcs et fusarbalètes | 5, 6 |
| 4. Architecture : pipeline, `LIRE_LES_DONNEES.md`, bases v5 à v8, « base à mettre à jour », `rangedDamage.ts` avec fonctions communes, format enregistré compatible | 2, 3, 4, 5 |
| 5. Munition ou charge absente de l'arme → première disponible avec un message | 4, 5 |
| 5. Valeur estimée → « estimé » ; configuration ancienne lue sans changement ; base sans tables de tir → « base à mettre à jour », le reste fonctionne | 3, 4, 5, 6 |
| 6. Tests pipeline : import, sources obligatoires, références inconnues refusées | 2 |
| 6. Tests calcul : Normal 2 ; Perforante 3 avec 3 impacts ; Grenaille ; arc avec enrobage de puissance ; distance critique on/off ; munition élémentaire ; munition à dégâts fixes (Antiblindage) ; 2 ou 3 exemples communautaires | 1 (exemples), 4 |
| 6. Vraie base : une fusarbalète et un arc réels = calcul manuel | 6 |
| 6. Bout en bout : fusarbalète + munition ; nombre d'impacts ; arc et épée longue côte à côte ; build d'arc envoyé ; tout retrouvé après redémarrage | 6 |
