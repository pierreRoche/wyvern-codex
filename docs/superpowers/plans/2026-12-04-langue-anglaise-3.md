# Langue anglaise, étape 3 (textes de la base, schéma 10) — plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal :** en anglais, les textes de la base de jeu qui n'existaient qu'en français s'affichent en anglais : états des monstres, conditions de récompense, types de récolte, modes des coups, tirs, enrobages, modificateurs, options d'arme, conditions d'ouverture des quêtes, règles de la cantine et sources affichées.

**Architecture :** le pipeline passe au schéma 10 et écrit une colonne `_en` à côté de chaque texte affiché qui n'avait que du français. L'anglais vient, dans l'ordre : du libellé anglais GHS (codes des états, conditions, récoltes), du nom officiel US (objets GHS, Kiranico en cache), sinon d'une traduction écrite dans les fichiers de règles (champs `*_en` à côté des champs `*_fr`). L'appli lit ces colonnes avec un nouvel assistant `locText`, qui tombe sur le français si la base est en schéma 5 à 9 ou si la valeur anglaise est vide.

**Tech Stack :** Python 3.14 (pipeline, pytest), SQLite, React 19, TypeScript, Vitest, Playwright.

Spec : `docs/superpowers/specs/2026-12-03-langue-anglaise-design.md` (section « Textes qui n'existent qu'en français », étape 3). Étapes 1 et 2 : `docs/superpowers/plans/2026-12-03-langue-anglaise-1.md`, `…-2.md`.

## Global Constraints

- Aucune nouvelle dépendance (Python ou npm).
- `meta.schema_version` passe à `10` (`pipeline/schema/__init__.py` : `SCHEMA_VERSION = 10`). L'appli accepte les schémas 5 à 10 ; avec une base 5 à 9, en anglais, les textes listés ici s'affichent en français et la barre latérale montre « Game database out of date » (test id `db-outdated`).
- Le français affiché ne change pas : les colonnes françaises existantes gardent leur nom et leur contenu ; les tests existants (pytest, vitest, bout en bout) gardent leurs attentes françaises.
- Valeur anglaise vide → valeur française (jamais de case vide).
- Les colonnes et champs anglais ajoutés s'appellent `<nom>_en` (colonne SQL) et `<nom>_en` / `name_en` / `label_en` / `text_en` / `title_en` / `source_en` (YAML).
- Le pipeline signale dans le rapport (`report.warn(…, category="Anglais manquant")`) chaque texte affiché sans version anglaise ; à la fin de l'étape, ce compte est 0 pour MH4U.
- Termes du jeu : noms officiels de la version US de MH4U (glossaire de l'étape 2, rappelé plus bas).
- **Traduction des sources** (`source_en`) : traduire en anglais la prose française ; garder tels quels les URL, les titres de pages, les citations en anglais ou en japonais et les noms de projets (« Kiranico FR », « MH4G@wiki ») ; les guillemets « » deviennent “ ” ; les noms de quêtes français cités sont remplacés par leur nom anglais officiel (table `quests.name_en`).
- Les sources non affichées par l'appli (`ref` des coups, modificateurs, options, tirs, enrobages, constantes ; `sources.ref` ; `source` de `mh4u-random-quests.yaml`) ne sont pas traduites.
- Commits : message en français, terminé par `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` ; ne jamais committer `.superpowers/`, `data/`, `pipeline/sources/`.
- Pipeline : `.venv/Scripts/python -m pytest -q` depuis la racine ; reconstruire la base avec `.venv/Scripts/python -m pipeline build mh4u --offline` (sortie `data/mh4u.game.db`, non committée). Si une tâche change ce que la base d'essai de l'appli contient, régénérer `app/tests/fixtures/test.game.db` avec la sous-commande `fixture` de `python -m pipeline` (voir `pipeline/__main__.py`) et la committer.
- Appli : commandes depuis `app/` ; sous Git Bash, préfixer par `export PATH="$HOME/.cargo/bin:$PATH"` pour les tests de bout en bout ; ils tournent en français par défaut (`MHAPP_LANG=fr-FR`), l'anglais via `launchEn()` de `app/tests/e2e/language-screens.spec.ts`.

### Glossaire anglais (termes US de MH4U)

| Français | Anglais |
|---|---|
| Partie brisée, Enragé, Épuisé, Chargé, En garde | Broken part, Enraged, Exhausted, Charged, Guarded |
| Dépecer, Dépecer queue, Capturer, Blesser/Casser <partie>, Étoile scintillante | Carve, Tail carve, Capture, Break <part>, Shiny drop |
| Cueillette, Minage, Insectes, Pêche | Gather, Mine, Bug, Fish |
| Explosion, Épuisement, Saut, KO, Chevauchée, Paralysie, Poison, Sommeil | Blast, Exhaust, Jump, KO, Mount, Paralysis, Poison, Sleep |
| Coups de base, Coups chargés, Coups aériens, Mode épée, Mode hache, Mode démon, Mode archidémon, Extrait rouge, Garde et contre, Bouclier, Charge, Attaques musicales, Récital, Attaques spirituelles | Basic attacks, Charged attacks, Aerial attacks, Sword mode, Axe mode, Demon mode, Archdemon mode, Red extract, Guard and counter, Shield, Charge, Music attacks, Recital, Spirit attacks |
| Fiole (morpho-hache, volto-hache), Fiole d'arc | Phial, Coating |
| Munit. normale NV1, Balle perçante NV1 | Normal S Lv1, Pierce S Lv1 (nom de l'objet GHS) |
| Terminer « X » ; Rang de chasseur N ou plus ; Guilde G★1 (★8) ouverte | Complete “X”; Hunter Rank N or higher; Guild G★1 (★8) unlocked |
| Palico chef | Ace Palico |

## Fichiers (par tâche)

| Tâche | Pipeline | Appli |
|---|---|---|
| 1 | `pipeline/schema/game_schema.sql`, `pipeline/schema/__init__.py`, `pipeline/mappings/mh4u.yaml`, `pipeline/importers/mh4u/{mappings,ghs,drops}.py`, `pipeline/validate.py`, `pipeline/fixture_db.py`, tests | — |
| 2 | `pipeline/rules/mh4u.yaml`, `pipeline/rules.py`, `pipeline/ranged.py`, tests | — |
| 3 | `pipeline/rules/mh4u-unlocks.yaml`, `pipeline/rules/mh4u-quest-mods.yaml`, `pipeline/unlocks.py`, `pipeline/quest_mods.py`, tests | — |
| 4 | `pipeline/rules/mh4u-cantine.yaml`, `pipeline/canteen.py`, tests | — |
| 5 | `fixture_db.py` (si besoin) | `data/gameDb.ts`, `data/entities.ts`, `data/queries/{monster,materialSources,moves,progression,questDefense,canteen}.ts` + requêtes du comparateur (modificateurs, options, tirs, enrobages), `domain/gameTerms.ts` (`partName`), `domain/canteen.ts`, `shell/Sidebar.tsx`, `i18n/areas/common.ts`, tests |
| 6 | — | `tests/e2e/language-screens.spec.ts`, `README.md` |

---

### Task 1 : schéma 10 et libellés anglais des codes (états, statuts, conditions, récoltes)

**Files :** voir le tableau (ligne 1). Test : `pipeline/tests/test_schema.py`, `test_mappings.py`, `test_drops.py`, `test_build.py`, `test_fixture_db.py`.

**Interfaces :**
- Produces (schéma 10, colonnes ajoutées, toutes `TEXT`, nullables) :
  - `monster_hitzones.state_en`, `monster_weakness.state_en`, `monster_status.status_en`, `monster_drops.condition_en`, `gathering_points.kind_en` (remplies par cette tâche) ;
  - `motion_values.mode_en`, `modifiers.name_en`, `weapon_options.name_en`, `ranged_shots.name_en`, `ranged_coatings.name_en` (Task 2) ;
  - `quest_unlocks.label_en`, `quest_unlocks.source_en`, `star_unlocks.source_en`, `quest_monster_mods.source_en` (Task 3) ;
  - `food_rules.source_en` (Task 4).
  Les colonnes des Tasks 2 à 4 sont créées ici et restent `NULL` jusqu'à leur tâche.
- `SCHEMA_VERSION = 10`.
- Mappings : chaque entrée de `states`, `statuses`, `gathering_kinds` et `kiranico_methods` porte un champ `en` ; chaque entrée de `conditions` (aujourd'hui `Libellé GHS: libellé FR`) garde sa forme, et l'anglais est la clé GHS. Valeur de `en` par défaut = clé GHS, corrigée si elle est fautive ou peu lisible (« Fatiqued » → « Exhausted », « Break Part » → « Broken part », « Para » → « Paralysis »). Les libellés anglais des conditions de cassure gardent la forme « Break <part> » (utilisée par `partName` en Task 5).

- [ ] **Step 1 :** tests qui échouent : `test_schema.py` vérifie `SCHEMA_VERSION == 10` et la présence des 15 colonnes ci-dessus ; `test_mappings.py` vérifie que chaque entrée de `states`, `statuses`, `gathering_kinds`, `kiranico_methods` a un `en` non vide ; un test de construction (base d'essai de `fixture_db.py` ou `test_build.py`) vérifie, pour une hitzone « enraged », `state_en == "Enraged"`, pour un drop « tail_carve » `condition_en == "Tail Carve"` (ou le libellé choisi), pour un point de récolte `kind_en == "Gather"`, pour un statut `status_en == "Paralysis"`.
- [ ] **Step 2 :** `.venv/Scripts/python -m pytest -q pipeline/tests/test_schema.py pipeline/tests/test_mappings.py` → échec attendu.
- [ ] **Step 3 :** implémentation : colonnes dans `game_schema.sql` ; `SCHEMA_VERSION = 10` ; champs `en` dans `mappings/mh4u.yaml` ; `importers/mh4u/mappings.py` expose le libellé anglais à côté du français ; `ghs.py` et `drops.py` écrivent `state_en`, `status_en`, `condition_en`, `kind_en` partout où ils écrivent la colonne `_fr` correspondante ; `validate.py` signale par `report.warn(msg, category="Anglais manquant")` chaque ligne de ces tables dont la colonne `_fr` est remplie et la colonne `_en` vide ; `fixture_db.py` remplit les nouvelles colonnes de sa base d'essai (mêmes valeurs que le pipeline).
- [ ] **Step 4 :** `.venv/Scripts/python -m pytest -q` (tout vert) ; `.venv/Scripts/python -m pipeline build mh4u --offline` ; vérifier dans `data/mh4u.report.md` qu'aucun « Anglais manquant » ne concerne ces 5 colonnes ; régénérer `app/tests/fixtures/test.game.db` ; `cd app && npx vitest run` (l'appli lit encore le schéma 9 : les tests qui vérifient la version de schéma de la base d'essai peuvent échouer — dans ce cas, ajouter `"10"` à `SUPPORTED_SCHEMA_VERSIONS` et passer `SUPPORTED_SCHEMA_VERSION` à `"10"` dans `app/src/data/gameDb.ts`, rien de plus).
- [ ] **Step 5 :** commit `feat(pipeline): schéma 10, libellés anglais des états, statuts, conditions et récoltes`.

---

### Task 2 : règles de calcul en anglais (modes des coups, modificateurs, options, tirs, enrobages)

**Files :** voir le tableau (ligne 2). Test : `pipeline/tests/test_rules.py`, `test_ranged.py`.

**Interfaces :**
- Consumes : colonnes `motion_values.mode_en`, `modifiers.name_en`, `weapon_options.name_en`, `ranged_shots.name_en`, `ranged_coatings.name_en` (Task 1).
- `pipeline/rules/mh4u.yaml` :
  - nouvelle section de tête `mode_names:` (dictionnaire `libellé FR: libellé EN`, les 14 modes, glossaire) ; le pipeline remplit `mode_en` à partir de `mode_fr` ; un `mode_fr` absent de `mode_names` est une erreur (`report.error`).
  - `modifiers` : `name_en` facultatif ; s'il manque et que l'entrée a un `skill_id`, `name_en` = `skills.name_en` de ce talent (nom GHS officiel) ; s'il manque sans `skill_id`, erreur. Écrire `name_en` dans le YAML pour toutes les entrées sans `skill_id` (objets, repas, félyne, autres : noms US officiels, p. ex. « Demondrug », « Powercharm », « Felyne Heroics »).
  - `options` : `name_en` obligatoire sur les 15 entrées (glossaire : « Sword, Power Phial », « Axe mode (no phial effect) », « Red extract », « Red gauge »…).
  - `ranged_shots` : `name_en` obligatoire sur les 52 entrées : munitions = nom de l'objet GHS (« Normal S Lv1 », « Pierce S Lv2 », « Crag S Lv1 »…) ; tirs d'arc = nom Kiranico EN (« Rapid Lv1 », « Spread Lv3 », « Pierce Lv2 »…).
  - `ranged_coatings` : `name_en` obligatoire sur les 8 entrées = nom de l'objet GHS (« Power C », « Poison C », « Para C », « Sleep C », « C.Range C », « Paint C », « Exhaust C », « Blast C »).
- Un `name_en` obligatoire manquant est une erreur de validation (`report.error`), comme un `name_fr` manquant aujourd'hui.

- [ ] **Step 1 :** tests qui échouent (`test_rules.py`, `test_ranged.py`) : `mode_en` rempli depuis `mode_names` (« Coups de base » → « Basic attacks ») ; erreur si un `mode_fr` n'a pas de traduction ; modificateur avec `skill_id` sans `name_en` → nom anglais du talent ; option sans `name_en` → erreur ; tir et enrobage écrivent `name_en`.
- [ ] **Step 2 :** lancer ces tests → échec attendu.
- [ ] **Step 3 :** implémentation dans `rules.py` et `ranged.py` ; traductions dans `mh4u.yaml` (vérifier les noms d'objets dans la base GHS : `pipeline/sources/mh4u/…`, table des objets, et les pages Kiranico EN en cache pour les tirs d'arc).
- [ ] **Step 4 :** `.venv/Scripts/python -m pytest -q` ; `.venv/Scripts/python -m pipeline build mh4u --offline` ; aucun « Anglais manquant » ni erreur sur ces tables dans le rapport ; joindre au rapport de tâche la liste `mode_fr → mode_en`, et les noms anglais des 15 options et 8 enrobages.
- [ ] **Step 5 :** commit `feat(pipeline): noms anglais des modes, modificateurs, options, tirs et enrobages`.

---

### Task 3 : conditions d'ouverture et défense de quête en anglais

**Files :** voir le tableau (ligne 3). Test : `pipeline/tests/test_unlocks.py`, `test_quest_mods.py`.

**Interfaces :**
- Consumes : `quest_unlocks.label_en`, `quest_unlocks.source_en`, `star_unlocks.source_en`, `quest_monster_mods.source_en` (Task 1) ; `quests.name_en`.
- Libellés générés par `unlocks.py` : à côté de `f"Terminer « {name} »"`, écrire `label_en = f"Complete “{name_en}”"` ; source générée `"GHS"` → `source_en = "GHS"`.
- `mh4u-unlocks.yaml`, section `conditions` : chaque entrée garde `label_fr` et reçoit `label_en` (obligatoire, sinon `report.error` comme pour `label_fr`) ; chaque `source` non vide reçoit `source_en`. Modèles : « Rang de chasseur N ou plus » → « Hunter Rank N or higher » ; « Guilde G★1 (★8) ouverte » → « Guild G★1 (★8) unlocked » ; « Avoir un Palico chef (Ace Palico) dans l'équipe » → « Have an Ace Palico deployed » ; « Selon le wiki, une seule des quêtes prérequises suffit » → « According to the wiki, one of the prerequisite quests is enough » ; noms de quêtes cités → noms anglais officiels.
- `mh4u-unlocks.yaml`, section `star_rules` : chaque `source` reçoit `source_en`.
- `mh4u-quest-mods.yaml` : chaque `source` reçoit `source_en`.
- Une `source` non vide sans `source_en` → `report.warn(…, category="Anglais manquant")`.
- Règles de traduction des sources : voir Global Constraints.

- [ ] **Step 1 :** tests qui échouent : condition générée « quest » → `label_en == "Complete “<nom EN>”"` ; condition YAML sans `label_en` → erreur ; `source_en` écrit pour une condition, une règle d'étoile et une défense de quête ; source sans `source_en` → avertissement « Anglais manquant ».
- [ ] **Step 2 :** lancer `test_unlocks.py` et `test_quest_mods.py` → échec attendu.
- [ ] **Step 3 :** implémentation ; traductions des 148 `label_fr`, des sources de `conditions` et `star_rules` (≈ 110 textes distincts) et des 5 sources de défense de quête.
- [ ] **Step 4 :** `.venv/Scripts/python -m pytest -q` ; reconstruire la base ; aucun « Anglais manquant » sur ces tables ; vérification « plus de français » sur les valeurs anglaises : `PYTHONIOENCODING=utf-8 .venv/Scripts/python -c "import sqlite3,re; db=sqlite3.connect('data/mh4u.game.db'); [print(t,v[:120]) for t,c in [('quest_unlocks','label_en'),('quest_unlocks','source_en'),('star_unlocks','source_en'),('quest_monster_mods','source_en')] for (v,) in db.execute(f'select distinct {c} from {t}') if v and re.search(r'[éèêàçù«»]|\\b(Terminer|quête|ouverte|selon)\\b', v)]"` — chaque ligne restante est justifiée dans le rapport (nom propre, citation, titre de page).
- [ ] **Step 5 :** commit `feat(pipeline): conditions d'ouverture et sources des quêtes en anglais`.

---

### Task 4 : règles de la cantine en anglais

**Files :** voir le tableau (ligne 4). Test : `pipeline/tests/test_canteen.py`.

**Interfaces :**
- Consumes : `food_rules.source_en` (Task 1).
- `mh4u-cantine.yaml`, section `rules` : à côté de chaque `text_fr` / `title_fr` dans `value`, ajouter `text_en` / `title_en` (écrits dans le JSON `food_rules.value`, aucune colonne en plus) ; chaque `source` reçoit `source_en`. Termes : Daily skill, Felyne skill, ingredient, cooking, Ticket, Gourmet Ticket, Fresh, Extra.
- `canteen.py` : un `text_fr`/`title_fr` sans pendant anglais → `report.warn(…, category="Anglais manquant")` ; écrit `source_en`.

- [ ] **Step 1 :** tests qui échouent : `value` contient `text_en` pour `daily_skill` et `title_en`/`text_en` pour une note ; `source_en` écrit ; avertissement quand `text_en` manque.
- [ ] **Step 2 :** `test_canteen.py` → échec attendu.
- [ ] **Step 3 :** implémentation et traductions (5 règles).
- [ ] **Step 4 :** `.venv/Scripts/python -m pytest -q` ; reconstruire la base ; rapport sans « Anglais manquant » ; le rapport du pipeline ne doit plus contenir aucune ligne « Anglais manquant » (toutes tâches confondues).
- [ ] **Step 5 :** commit `feat(pipeline): règles de la cantine en anglais`.

---

### Task 5 : l'appli lit les textes anglais de la base

**Files :** voir le tableau (ligne 5). Tests : `app/tests/unit/localizedQueries.test.ts`, `entities.test.ts`, `gameTerms.test.ts` (ou le test existant de `partName`), `canteen.test.ts`, `gameDb.test.ts`, `progression*.test.ts`.

**Interfaces :**
- Consumes : colonnes `_en` du schéma 10 (Tasks 1 à 4) ; `app/tests/fixtures/test.game.db` régénérée en schéma 10 avec ces colonnes remplies.
- `app/src/data/gameDb.ts` :
  - `SUPPORTED_SCHEMA_VERSIONS = ["5", "6", "7", "8", "9", "10"]`, `SUPPORTED_SCHEMA_VERSION = "10"` ;
  - `GameDb` gagne `readonly schemaVersion: number` (lu dans `meta`, conservé par `withLang`) ; `QueryDb` gagne `readonly schemaVersion?: number` ;
  - nouvel assistant :

```ts
/**
 * Texte qui n'existait qu'en français avant le schéma 10.
 * fr : expression SQL française (ex. "h.state_fr") ; en : colonne anglaise du schéma 10 (ex. "h.state_en") ;
 * raw : repli final facultatif (ex. "h.state", code brut).
 * Français, ou base < 10 : COALESCE(fr, raw). Anglais et base ≥ 10 : COALESCE(NULLIF(en, ''), fr, raw).
 */
export function locText(db: QueryDb, fr: string, en: string, raw?: string): string {
  const tail = raw ? `, ${raw}` : "";
  if (db.lang !== "en" || (db.schemaVersion ?? 0) < 10) return `COALESCE(${fr}${tail})`;
  return `COALESCE(NULLIF(${en}, ''), ${fr}${tail})`;
}
```

- Requêtes à convertir (chaque lecture de colonne française listée devient `locText(...) AS <alias actuel>`, le code TypeScript qui lit le résultat ne change pas) : `queries/monster.ts` (états, statuts, conditions) ; `entities.ts` (lignes 43, 48, 54 : `condition_fr`, `state_fr`) ; `queries/materialSources.ts` (`condition_fr`, `kind_fr`) ; `queries/moves.ts` (`mode_fr`) ; `queries/progression.ts` (`label_fr`, `source` de `quest_unlocks` et `star_unlocks`) ; `queries/questDefense.ts` (`source`) ; `queries/canteen.ts` (`source` de `food_rules`) ; les requêtes du comparateur qui lisent `modifiers.name_fr`, `weapon_options.name_fr`, `ranged_shots.name_fr`, `ranged_coatings.name_fr` (les trouver avec `grep -rn "name_fr" app/src/data`).
- Tri des conditions de drop (`queries/monster.ts:93`) : `localeCompare(…, db.lang)` au lieu de `"fr"`.
- `domain/gameTerms.ts` `partName` : retire aussi le préfixe anglais (`/^(Blesser|Casser|Break)\s+/i`).
- `domain/canteen.ts` : reçoit la langue (déjà disponible via `Canteen.lang` ou paramètre existant) et lit `text_en` / `title_en` en anglais, repli sur `text_fr` / `title_fr` ; les champs du type gardent leur nom (`textFr`, `titleFr`), avec un commentaire « texte dans la langue active ».
- `shell/Sidebar.tsx` : si `lang === "en"` et `db.schemaVersion < 10`, afficher sous le sélecteur de langue `t.common.dbOutdated` (FR « Base de jeu à mettre à jour », EN « Game database out of date »), test id `db-outdated`.

- [ ] **Step 1 :** tests qui échouent : `locText` (4 cas : fr, en + schéma 10, en + schéma 9, `raw`) ; requêtes en anglais sur la base d'essai : état d'une hitzone, statut, condition de drop, type de récolte, mode d'un coup, nom d'un tir, d'un enrobage, d'un modificateur, d'une option, condition d'ouverture et sa source, défense de quête et sa source, règle de cantine (`text_en`) ; les mêmes en français inchangés ; `partName("Break Tail") === "Tail"` ; `GameDb.schemaVersion`.
- [ ] **Step 2 :** `npx vitest run <fichiers>` → échec attendu.
- [ ] **Step 3 :** implémentation.
- [ ] **Step 4 :** `npm run typecheck` ; `npx vitest run` ; vérification « plus de français » de l'étape 2 sur les fichiers modifiés ; `npm run test:e2e -- tests/e2e/language-screens.spec.ts tests/e2e/monster*.spec.ts tests/e2e/progression*.spec.ts tests/e2e/comparator*.spec.ts tests/e2e/cantine.spec.ts` (relancer une fois un test qui échoue par dépassement de délai).
- [ ] **Step 5 :** commit `feat(i18n): textes de la base de jeu en anglais`.

---

### Task 6 : vérification de bout en bout et README

**Files :** `app/tests/e2e/language-screens.spec.ts`, `README.md`.

- [ ] **Step 1 :** dans `language-screens.spec.ts`, en anglais (`launchEn()`) : fiche d'un grand monstre → onglet des zones de dégâts montre « Enraged », onglet des récompenses montre « Tail Carve » (ou le libellé anglais retenu en Task 1) et aucun « Dépecer » ; comparateur → un mode de coup anglais (« Basic attacks ») dans la liste des coups ; progression → une condition d'ouverture « Hunter Rank … or higher » ; cantine → la note « Ingredient level » (titre anglais retenu en Task 4).
- [ ] **Step 2 :** le test « tour en anglais » ne tolère plus d'exception : retirer le passe-droit du mot repère « Aucun » sur la cantine.
- [ ] **Step 3 :** README, section « Langue » : supprimer la phrase « Restent en français, en attendant leur traduction dans la base de jeu : … » ; ajouter « Les textes de la base de jeu (états des monstres, conditions de récompense, munitions, conditions d'ouverture des quêtes, règles) sont aussi traduits ; une base construite avec une version plus ancienne du pipeline les affiche en français (« Game database out of date » dans la barre latérale) : reconstruis-la. »
- [ ] **Step 4 :** `.venv/Scripts/python -m pytest -q` ; `cd app && npm run typecheck && npx vitest run && npm run test:e2e` (suite complète, relancer une fois un test qui échoue par dépassement de délai).
- [ ] **Step 5 :** commit `test(i18n): textes de la base en anglais de bout en bout, README`.
