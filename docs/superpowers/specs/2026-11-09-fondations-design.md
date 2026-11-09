# Sous-projet 0 — Fondations (design)

- **Date** : 2026-11-09
- **Statut** : validé en brainstorming, en attente de relecture
- **Contexte** : voir [roadmap](../../roadmap.md)

## 1. Objectif

Poser la base commune à tous les sous-projets :

- un **schéma de données commun à tous les jeux** ;
- un **pipeline d'import** qui produit la base MH4U en français ;
- une **appli Tauri** qui s'ouvre sur MH4U, avec navigation, recherche globale et fiches minimales ;
- une **base utilisateur** prête à stocker la progression ;
- la **stratégie de tests** appliquée dès le départ.

### Critère de fin

1. `python -m pipeline build mh4u` produit `data/mh4u.game.db` sans erreur de validation.
2. L'appli s'ouvre sur MH4U.
3. La recherche globale (Ctrl+K) trouve n'importe quel monstre, objet, quête, arme ou talent par son nom français.
4. Chaque type d'entité a une fiche minimale (nom FR, nom EN, données brutes).
5. Tous les tests (pytest, Vitest, Playwright) passent.

### Hors périmètre

- Fiches détaillées, recherche de drops par quête, filtres → sous-projet 1.
- Contenu des tables de calcul (valeurs de mouvement, modificateurs) et moteur de dégâts → sous-projet 2. Les Fondations n'en fixent que la forme.
- Édition des données dans l'appli, multi-profils, autres jeux que MH4U, macOS/Linux, mise à jour automatique.

## 2. Décisions

| Sujet | Décision |
|---|---|
| Plateforme | Windows, appli desktop, installateur généré en local |
| Stack appli | Tauri + React + TypeScript ; côté Rust minimal |
| Stack pipeline | Python |
| Stockage | SQLite : une base de jeu par jeu (lecture seule) + une base utilisateur |
| Langue | Français, noms identiques à la version FR du jeu (référence : Kiranico FR) |
| Sources | Base GHS `mh4u.db` (MIT) + Kiranico FR + saisies manuelles versionnées |
| Corrections | Fichier `corrections/<jeu>.yaml` versionné ; édition dans l'appli éventuellement plus tard |
| Progression | Une progression par jeu (pas de profils multiples) |
| Thème | Sombre par défaut |

## 3. Architecture

```
MonsterHunterAppli/
├── pipeline/                  # Python : construit les bases de jeu
│   ├── sources/               # sources brutes + cache Kiranico (non versionnés)
│   ├── importers/mh4u/        # extraction + correspondance + normalisation, par jeu
│   ├── corrections/mh4u.yaml  # corrections manuelles versionnées
│   ├── mappings/mh4u.yaml     # correspondances manuelles GHS ↔ Kiranico (homonymes…)
│   ├── calc_data/             # valeurs de mouvement, constantes, modificateurs (saisie manuelle)
│   ├── schema/                # DDL du schéma commun + validateurs
│   └── tests/
├── app/
│   ├── src-tauri/             # ouvre les bases SQLite, expose les requêtes
│   ├── src/
│   │   ├── data/              # accès typé à game.db / user.db
│   │   ├── engine/            # logique pure, sans interface ni SQLite
│   │   ├── modules/           # une page par module (monsters/, quests/, items/, weapons/, skills/)
│   │   └── shell/             # barre latérale, sélecteur de jeu, recherche, thème
│   └── tests/                 # Vitest + Playwright
├── data/                      # bases générées (<jeu>.game.db), non versionnées
└── docs/
```

### Règles d'isolation

1. **Le pipeline et l'appli ne se connaissent pas.** Leur seul contrat est le schéma de `game.db`, identifié par `meta.schema_version` (entier). L'appli déclare la version qu'elle supporte et refuse toute autre version.
2. **`engine/` ne dépend de rien** : il reçoit des objets TypeScript simples et renvoie des valeurs.
3. **Les spécificités de chaque jeu sont isolées** : un importeur par jeu côté pipeline, un « profil de règles » par jeu côté `engine/`.
4. **Le côté Rust ne contient aucune logique métier** : ouverture des bases et exécution des requêtes.

## 4. Schéma commun de `game.db`

Une base par jeu, mêmes tables pour tous les jeux. Les attributs propres à un jeu vont dans une colonne `extra` (JSON).

**Identifiants** : chaque entité a un `id` texte stable de la forme `<jeu>:<type>:<id source>` (ex. `mh4u:weapon:6634`). Il ne change pas d'un réimport à l'autre.

**Noms** : chaque entité affichée a `name_fr` (obligatoire) et `name_en`.

| Table | Colonnes principales |
|---|---|
| `meta` | `game`, `schema_version`, `built_at`, `source_versions` (JSON), `row_counts` (JSON) |
| `items` | `id`, `name_fr`, `name_en`, `type`, `rarity`, `buy`, `sell`, `description_fr` |
| `monsters` | `id`, `name_fr`, `name_en`, `size` (`large`/`small`), `extra` |
| `monster_hitzones` | `monster_id`, `part_fr`, `part_en`, `state` (`normal` par défaut), `cut`, `impact`, `shot`, `fire`, `water`, `thunder`, `ice`, `dragon`, `ko` |
| `monster_status` | `monster_id`, `status`, `initial`, `increase`, `max`, `duration`, `damage` |
| `monster_weakness` | `monster_id`, `state`, efficacité par élément, statut, piège, bombe, viande |
| `monster_drops` | `monster_id`, `rank` (`LR`/`HR`/`G`), `condition` (code normalisé, ex. `carve_body`, `carve_tail`, `capture`, `break_head`, `shiny`), `condition_fr`, `item_id`, `percentage`, `quantity` |
| `quests` | `id`, `name_fr`, `name_en`, `hub` (`caravan`/`guild`/`event`), `category` (`normal`/`key`/`urgent`), `rank`, `stars`, `location_id`, `goal_fr`, `goal_en`, `time_limit`, `fee`, `reward_z`, `hrp` |
| `quest_monsters` | `quest_id`, `monster_id`, `quantity`, `unstable` |
| `quest_rewards` | `quest_id`, `slot` (`A`/`B`/`sub`), `item_id`, `percentage`, `quantity` |
| `quest_prereqs` | `quest_id`, `prereq_quest_id` |
| `locations` | `id`, `name_fr`, `name_en` |
| `weapons` | `id`, `name_fr`, `name_en`, `weapon_type`, `parent_id`, `rarity`, `attack`, `affinity`, `elements` (JSON), `sharpness` (JSON), `slots`, `defense`, `extra` (fioles, notes, munitions…) |
| `weapon_recipes` | `weapon_id`, `kind` (`create`/`upgrade`), `item_id`, `quantity` |
| `skill_trees`, `skills` | arbres de talents, paliers, `name_fr`, `description_fr` |
| `armor`, `armor_skills`, `decorations` | importés pour les sous-projets 2 et 6 |
| `motion_values` | `weapon_type`, `attack_fr`, `attack_en`, `values` (JSON, une ou plusieurs frappes), `damage_type`, `element_mult`, `extra` |
| `rules_constants` | `key`, `value` (JSON) — multiplicateurs de tranchant, affinité, etc. |
| `modifiers` | `id`, `source_kind` (`skill`/`item`/`food`/`felyne`/`other`), `source_id`, `name_fr`, `effects` (JSON, ex. `{"attack_add": 20}`) |
| `sources` | `table_name`, `row_id`, `source` (`ghs`/`kiranico`/`manual`), `ref` |

Le **rang** d'une quête (`LR`/`HR`/`G`) est déduit du lieu et du nombre d'étoiles par une table explicite définie dans l'importeur MH4U, couverte par des tests.

`motion_values`, `rules_constants` et `modifiers` peuvent être vides à la fin des Fondations. Leur contenu sera spécifié par le sous-projet 2.

## 5. Pipeline d'import

Commande : `python -m pipeline build <jeu>`. Sortie : `data/<jeu>.game.db`, plus un rapport `data/<jeu>.report.md`.

1. **Extraction**
   - Lecture de `pipeline/sources/mh4u/mh4u.db`. Si le fichier est absent, il est téléchargé depuis le dépôt GitHub GHS (commande `fetch` distincte).
   - Lecture de Kiranico FR. Chaque page est mise en cache dans `pipeline/sources/mh4u/kiranico/`, avec au moins 1 seconde entre deux requêtes. Un build avec le cache complet ne fait aucune requête réseau.
2. **Correspondance GHS ↔ Kiranico** : par nom anglais normalisé (casse, espaces, ponctuation). Les cas ambigus ou introuvables sont résolus par `mappings/mh4u.yaml`. Une entité sans correspondance et sans mapping est listée dans le rapport.
3. **Normalisation** vers le schéma commun : codes de condition de drop, hub, catégorie, rang, identifiants stables. Les noms FR viennent de la base GHS quand ils existent (objets, monstres, talents, lieux), sinon de Kiranico FR (quêtes notamment). En cas de désaccord entre les deux, Kiranico FR l'emporte.
4. **Corrections** : application de `corrections/mh4u.yaml`, prioritaire sur tout. Chaque correction cible une entité par son identifiant stable et indique un champ, une valeur et un commentaire. Une correction qui cible une entité inexistante fait échouer le build.
5. **Validation**. Le build échoue si l'une de ces règles est violée :
   - intégrité référentielle de toutes les clés étrangères ;
   - `name_fr` non vide pour chaque entité affichée, sauf exception listée dans `corrections/mh4u.yaml` (`missing_fr_allowed`) ;
   - pourcentages entre 0 et 100 ;
   - arbre d'armes sans cycle ni parent manquant ;
   - identifiants uniques.

   Ces anomalies sont seulement **signalées dans le rapport**, sans échec :
   - somme des % d'un tirage de drop monstre (monstre × rang × condition) différente de 100 ± 1. On en relève 33 dans la base GHS actuelle, toutes sur un seul monstre ;
   - divergences de la vérification croisée (étape 6).

   Les récompenses de quête ne sont pas soumises à la règle de somme : les objets garantis y apparaissent à 100 % en plus du tirage aléatoire.
6. **Vérification croisée** : sur un échantillon (tous les grands monstres pour les hitzones ; 10 % des drops et des armes, tirés de façon déterministe), comparaison GHS vs Kiranico, avec les écarts listés dans le rapport.
7. **Écriture** de `game.db` (fichier temporaire puis renommage atomique) et remplissage de `meta`.

**Priorité des sources** : correction manuelle > Kiranico FR > base GHS.

**Étapes communes et spécifiques** : les étapes 1 à 3 sont spécifiques à chaque jeu (une interface `Importer` commune), les étapes 4 à 7 sont partagées.

## 6. Appli

### Shell

- **Barre latérale** : Monstres, Quêtes, Objets, Armes, Talents. Les modules des sous-projets suivants s'y ajouteront.
- **Sélecteur de jeu** dans l'en-tête : liste les `*.game.db` trouvés dans le dossier de données. Le dernier jeu ouvert est mémorisé.
- **Recherche globale Ctrl+K** :
  - porte sur les monstres, objets, quêtes, armes et talents ;
  - insensible à la casse et aux accents ;
  - tolérante aux fautes de frappe (distance d'édition ≤ 2 pour les requêtes de 5 caractères ou plus) ;
  - correspondances exactes et préfixes classés en premier ; résultats groupés par type, 50 maximum ;
  - navigation au clavier (↑ ↓ Entrée Échap).
- **Liens** : tout nom d'entité affiché est un lien vers sa fiche. Historique de navigation, avec retour Alt+← et avancer Alt+→.
- **Fiches minimales** (Fondations) : nom FR, nom EN, et toutes les colonnes de l'entité sous forme de table clé/valeur, avec les relations directes listées et cliquables (par exemple les drops d'un monstre, les matériaux d'une arme).
- **Fenêtre** : largeur minimale de 600 px, option « toujours au premier plan » mémorisée.
- **Thème sombre**.

### Base utilisateur `user.db`

- Emplacement : `%APPDATA%/MonsterHunterAppli/user.db`.
- Tables :
  - `schema_migrations` ;
  - `settings` (clé/valeur) ;
  - `progress` (`entity_id` identifiant stable, `state`, `updated_at`).

  La progression est séparée par jeu grâce au préfixe de l'identifiant.
- **Migrations** versionnées, appliquées au démarrage. Une copie `user.db.bak-<version>` est faite avant chaque migration.

### Gestion des erreurs

| Situation | Comportement |
|---|---|
| Aucun `game.db` trouvé | Écran dédié expliquant comment générer la base |
| `game.db` de `schema_version` incompatible | Écran indiquant la version trouvée et la version attendue |
| `user.db` illisible | Renommé en `user.db.corrupt-<horodatage>`, nouvelle base créée, notification avec le chemin |
| Valeur absente dans une fiche | Affichée « — », jamais 0 |
| Erreur inattendue | Écrite dans `%APPDATA%/MonsterHunterAppli/logs/`, notification non bloquante |

## 7. Tests

Développement en TDD (test d'abord).

### Pipeline (pytest)

- **Unitaires** : normalisation (codes de condition, rang des quêtes), correspondance des noms, application des corrections, écriture atomique.
- **Validateurs** : un jeu de données volontairement cassé par règle (référence orpheline, % hors bornes, cycle d'arbre, nom FR manquant, correction orpheline). Pour chacun, le build échoue avec un message qui cite l'entité fautive.
- **Valeurs de référence** sur la vraie base générée (`tests/golden/mh4u.yaml`), vérifiées à la main. On démarre avec ces valeurs, issues de la base GHS :
  - Rathalos, rang G, découpe de la queue : Rathalos Lash à 48 % ;
  - Rathalos, rang G, découpe du corps : Rathalos Shard à 38 % ;
  - hitzone tranchant de la tête de Rathalos : 65 ;
  - Elite Blade+ (morpho-hache) a pour parent Elite Blade.

  Les noms FR correspondants seront confirmés sur Kiranico FR à l'implémentation. On ajoute ensuite au moins 20 valeurs couvrant les monstres, quêtes, armes et récompenses.
- **Couverture** : nombres attendus (monstres, quêtes, armes, objets) égaux à ceux de la base source, et aucun `name_fr` manquant hors exceptions.
- Les tests d'extraction Kiranico tournent sur des **pages HTML enregistrées** dans `tests/fixtures/`, jamais sur le réseau.

### Appli : logique (Vitest)

- `data/` et `engine/` testés sur une **petite base de test** générée par le pipeline à partir d'une source de test réduite.
- Recherche : accents (« seltas » trouve « Seltas »), casse, fautes de frappe (« rathlos » trouve « Rathalos »), classement (exact > préfixe > approché), limite de 50.
- Migrations de `user.db` : chaque version N → N+1 sans perte de données, sauvegarde créée.
- Contrôle de `schema_version`.

### Appli : bout en bout (Playwright)

1. Ctrl+K → « rathalos » → Entrée → la fiche Rathalos s'affiche.
2. Sur une fiche de monstre, clic sur un matériau → fiche de l'objet → Alt+← → retour à la fiche du monstre.
3. Démarrage sans `game.db` → écran « base absente ».
4. Démarrage avec un `game.db` de mauvaise version → écran d'incompatibilité.
5. Démarrage avec un `user.db` corrompu → fichier `.corrupt-*` créé, notification affichée, appli utilisable.

## 8. Risques et points ouverts

- **Correspondance avec Kiranico** : la structure de leurs pages peut changer. Le cache local rend le build reproductible. Une extraction cassée se détecte grâce aux tests sur fixtures.
- **Conditions d'utilisation de Kiranico** : usage personnel, requêtes espacées et mises en cache, une seule fois par jeu. À réévaluer en cas de publication.
- **Rang des quêtes** : la table lieu × étoiles → rang de MH4U est à confirmer à l'implémentation, en la comparant avec Kiranico.
- **Données de calcul** : leur forme est posée ici, leur contenu et leur validation relèvent du sous-projet 2.
