# Sous-projet 0c — Qualité des données MH4U (design)

- **Date** : 2026-11-09
- **Statut** : validé en brainstorming, en attente de relecture
- **Contexte** : suite du sous-projet 0a (pipeline, fusionné dans `master`). Relecture finale de 0a et build réel : voir `data/mh4u.report.md`.
- **Précède** : le plan 0b (appli Tauri), qui doit être construit sur le schéma issu de cette passe.

## 1. Objectif

Rendre la base MH4U fiable pour la recherche de matériaux (sous-projet 1), et stabiliser le schéma commun avant que l'appli ne l'utilise.

### Critère de fin

1. `python -m pipeline build mh4u --offline` produit une base `schema_version = 2` avec 0 erreur.
2. Aucun tirage de drop de monstre n'est à 0 % ou vide (Fatalis corrigé).
3. Chaque couple quête × grand monstre a un `drop_rank` pour lequel le monstre a des drops.
4. Les 60 quêtes événement vides sont absentes, et le contenu japonais est marqué `jp_only`.
5. Les points de récolte sont présents, en FR.
6. Tous les tests passent, y compris les nouvelles valeurs de référence.

### Hors périmètre

- Les améliorations mineures de la relecture de 0a qui ne touchent pas un fichier modifié ici.
- Les drops des petits monstres absents de Kiranico, si le cas se présente : ils sont signalés, pas inventés.
- L'appli (plan 0b).

## 2. Décisions (brainstorming du 2026-11-09)

| Sujet | Décision |
|---|---|
| Source des drops de monstres | **Kiranico** (pages monstres en cache). GHS sert uniquement à la vérification croisée |
| Libellés des conditions de drop | Libellés **officiels FR de Kiranico** (« Blesser tête », « Étoile scintillante »…) ; repli sur la table de correspondances quand Kiranico donne un libellé vide |
| Monstres « hors rang » dans une quête | `drop_rank` = rang de la quête si le monstre y a des drops, sinon **le plus bas rang où il en a** (rang de première rencontre, confirmé par l'utilisateur en jeu) |
| Contenu japonais (DLC JP) | Gardé, marqué `jp_only = 1`, masqué par défaut dans l'appli (option pour l'afficher) |
| 60 quêtes événement sans nom ni contenu | Exclues à l'import |
| Hitzones foudre/glace en désaccord | Au cas par cas, en comparant avec MH Generations Ultimate (même génération, base GHS MHGU) : GHS pour Diablos, Diablos noir, Zinogre et Gogmazios (ce dernier absent de MHGU, appuyé par MH Wilds) ; Kiranico pour Fatalis (confirmé par MHGU) |
| Schéma | `schema_version` passe à 2 ; les vocabulaires (lieu, catégorie, rang) quittent les CHECK SQL pour la validation par jeu |

## 3. Changements de données

### 3.1 Drops depuis Kiranico

- **Source** : `js_vars.monster.items[]` de chaque page `/fr/mh4u/monstre/<slug>` (106 pages, déjà en cache). Chaque entrée porte `local_name` (nom FR de l'objet), `pivot.rank_id` (1 = `LR`, 2 = `HR`, 3 = `G`), `pivot.monsteritemmethod_id`, `pivot.monsteritemmethod.local_name`, `pivot.percentage` et `pivot.quantity`.
- **Correspondance des objets** : par nom FR normalisé, comparé à `items.name_fr`, en cherchant d'abord parmi les objets qui ne sont ni des armes, ni des armures, ni des joyaux (les armures existent en double, épéiste et artilleur). Un objet introuvable ou ambigu est une **erreur** (résolution dans `mappings/mh4u.yaml`, section `item_aliases`).
- **Correspondance des monstres** : via `monster_pages`, déjà construit en 0a (nom EN → slug FR).
- **Conditions** : une nouvelle section `kiranico_methods` dans `mappings/mh4u.yaml` associe à chaque `monsteritemmethod_id` un `code` (ex. `carve_body`), un `kind` (`carve`, `break`, `capture`, `shiny`, `reward`, `other`) et un `fr` de repli. Le libellé FR affiché est celui de Kiranico s'il n'est pas vide, sinon le `fr` de repli. Un `method_id` absent de la table est une erreur. Les 52 méthodes observées dans le cache doivent toutes y figurer.
- **Identifiant stable** : `mh4u:drop:<slug monstre>:<rang>:<method_id>:<item id>`. Il ne dépend plus des `_id` GHS.
- **Corrections obsolètes** : les 4 corrections de pourcentages Gogmazios (identifiants GHS) sont supprimées, car Kiranico fournit les valeurs.
- **Vérification croisée** : pour chaque tirage (monstre, rang, condition), on compare l'ensemble objet → % avec GHS. Les écarts sont des avertissements, pour 10 % des tirages tirés de façon déterministe, plus tous ceux dont la somme GHS est 0 ou ≠ 100.

### 3.2 Rang de drop par quête

- Une nouvelle colonne `quest_monsters.drop_rank`, calculée après le chargement des drops. Elle vaut le rang de la quête si le monstre a au moins un drop à ce rang, sinon le rang le plus bas (dans l'ordre `LR` < `HR` < `G`) où il en a.
- Elle reste `NULL` pour un monstre sans aucun drop (petits monstres). Cela fait l'objet d'un avertissement pour un grand monstre.
- **Vérification** : la commande `fetch` télécharge en plus les pages Kiranico des quêtes où `drop_rank` ≠ rang de la quête (17 attendues). Un test vérifie que les objets de monstre listés par chacune de ces pages appartiennent bien aux drops du monstre au `drop_rank` calculé.

### 3.3 Contenu japonais

- Une nouvelle colonne `jp_only INTEGER NOT NULL DEFAULT 0` sur `items`, `weapons`, `armor` et `decorations`.
- Elle vaut 1 si `name_fr` contient des caractères japonais (plages Unicode hiragana, katakana et idéogrammes CJK).
- Le rapport donne le nombre par table et la liste.
- Une arme `jp_only` qui sert de parent à une arme non-JP est signalée en avertissement : l'arbre reste intact.

### 3.4 Quêtes vides exclues

- Les quêtes dont le nom est vide **et** qui n'ont ni monstre, ni récompense, ni objectif ne sont pas importées. On en attend 60.
- Leurs identifiants sont retirés de `missing_fr_allowed`.
- Le nombre attendu de quêtes passe de 569 à 509.

### 3.5 Hitzones

- Référence de comparaison : la base GHS de MH Generations Ultimate (`MHGenDatabase`, `mhgu.db`). Pour ces monstres, MHGU reprend les hitzones élémentaires de MH4U.
- Corrections explicites dans `corrections/mh4u.yaml` (champs `thunder` et `ice`), avec leur justification :
  - **Fatalis**, toutes ses parties (Face, Neck, Chest, Head, Back/Tail, Back Legs, Wing) : foudre 5, glace 10 (valeurs Kiranico). MHGU donne foudre 5 et glace 10 sur toutes les parties de Fatalis.
- Pas de correction (on garde GHS), décision tracée par un commentaire YAML :
  - **Diablos, Diablos noir** : MHGU donne pattes glace 8 / foudre 5, et queue glace 15 / foudre 10, comme GHS.
  - **Zinogre** queue : MHGU donne glace 5, comme GHS. La faiblesse à la glace est portée par le bout de la queue.
  - **Gogmazios** tête : absent de MHGU ; MH Wilds le donne plus sensible à la foudre qu'à la glace, comme GHS.
- **Vérification croisée** : une partie GHS est considérée comme concordante si elle correspond à **au moins un** des états Kiranico (entrées A, B, C de même nom). Cela supprime les fausses divergences liées aux états.
- `monster_weakness` gagne une colonne `state_fr`.

### 3.6 Familles de conditions

- Une nouvelle colonne `monster_drops.condition_kind` ∈ `carve`, `break`, `capture`, `shiny`, `reward`, `other`, issue de `kiranico_methods`.
- La validation contrôle que la valeur appartient au vocabulaire.

### 3.7 Points de récolte

Une nouvelle table `gathering_points` :

| Colonne | Contenu |
|---|---|
| `id` | `mh4u:gathering:<_id GHS>` |
| `location_id` | lieu |
| `area_fr`, `area_en` | `Camp` → « Camp », `Area N` → « Zone N » |
| `kind` | `fish`, `gather`, `bug`, `mine` |
| `kind_fr` | Pêche, Cueillette, Insectes, Minage |
| `rank` | rang |
| `item_id` | objet obtenu |
| `percentage`, `quantity` | |

- **Source** : la table GHS `gathering` (7 419 lignes).
- **Validation** : intégrité des références et % entre 0 et 100. Les sommes ne sont pas contrôlées.
- **Vérification croisée** : non prévue dans cette passe. GHS est la seule source chargée.

## 4. Schéma version 2

- `SCHEMA_VERSION = 2`.
- **CHECK retirés** : `quests.hub`, `quests.category`, `quests.rank`, `monster_drops.rank`, `quest_rewards.slot`. Les vocabulaires deviennent une section `vocabularies` de `mappings/<jeu>.yaml` (hub, category, rank, slot, condition_kind, gathering kind), et la validation en fait des **erreurs** si une valeur sort du vocabulaire.
- **CHECK conservés** : ceux qui sont indépendants du jeu (`monsters.size`, `sources.source`, `modifiers.source_kind`, `weapon_recipes.kind`).
- **Colonnes ajoutées** :
  - `quests.extra` et `items.extra` (JSON, `'{}'` par défaut) ;
  - `quest_monsters.drop_rank` ;
  - `jp_only` sur `items`, `weapons`, `armor` et `decorations` ;
  - `monster_drops.condition_kind` ;
  - `monster_weakness.state_fr`.
- **Table ajoutée** : `gathering_points`. Elle est comptée dans `meta.row_counts`.

## 5. Robustesse

- **Épinglage GHS** : `mappings/mh4u.yaml` contient `ghs_sha1` (empreinte attendue de `mh4u.db`). Si l'empreinte diffère, le build échoue avec un message clair, car les corrections et les valeurs de référence visent des lignes précises. `fetch` affiche l'empreinte obtenue.
- **Client Kiranico** : un corps de réponse vide, ou une page sans `<html`, n'est pas mis en cache et lève une erreur claire.
- **Rapport** : les avertissements sont regroupés par catégorie, avec le compte de chacune en tête de section.

## 6. Tests

- **Fixtures** : des pages Kiranico réelles raccourcies dans `pipeline/tests/fixtures/kiranico/` (un extrait de la liste des quêtes, une page d'arme, une page de monstre avec ses items et ses parties). Les tests des parsers et de l'import des drops tournent dessus.
- **Unitaires** :
  - correspondance objets/méthodes Kiranico (succès, objet introuvable → erreur, méthode inconnue → erreur) ;
  - calcul de `drop_rank` (rang présent, repli vers le haut, aucun drop) ;
  - détection `jp_only` ;
  - exclusion des quêtes vides ;
  - validation des vocabulaires ;
  - épinglage sha1 ;
  - client qui refuse une page vide ;
  - vérification croisée des hitzones multi-états et des drops.
- **Valeurs de référence**, ajoutées à `tests/golden/mh4u.yaml` et vérifiées dans Kiranico :
  - Fatalis, rang `HR`, découpe : objet et % relevés sur la page Kiranico (62 % pour le premier objet) ;
  - `drop_rank` de Seltas du désert dans la quête « Wasteland Warrior » (Caravane ★10) = `G` ;
  - `drop_rank` de Teostra dans « Advanced: Deep Trouble » (Caravane ★6) = `HR` ;
  - trois points de récolte relevés dans GHS ;
  - un libellé de condition officiel (« Blesser tête ») ;
  - les hitzones corrigées de Fatalis (tête : foudre = 5, glace = 10) ;
  - la queue de Zinogre conservée (glace = 5).
- **Couverture** : quêtes = 509 ; drops = 4 336 ; `gathering_points` = 7 419 ; 0 drop à 0 % ou vide ; 0 grand monstre en quête sans `drop_rank`.
- **Tests réels** : ils échouent (au lieu d'être ignorés) quand on lance `pytest -m real` et que la base est absente.
