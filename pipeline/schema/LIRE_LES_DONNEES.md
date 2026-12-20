# Lire les données `<jeu>.game.db`

Ce document explique comment interpréter correctement les bases générées par le pipeline (schéma : `pipeline/schema/game_schema.sql`, version 12). Les exemples SQL utilisent les tables et colonnes réelles du schéma.

## 1. Drops des monstres

Les tirages de butin d'un monstre sont dans `monster_drops` (`monster_id`, `rank`, `condition`, `condition_fr`, `condition_kind`, `item_id`, `percentage`, `quantity`).

- **Le rang à utiliser est celui du drop, pas celui de la quête.** Pour savoir ce que donne un monstre dans une quête, joindre `quest_monsters.drop_rank = monster_drops.rank`, **jamais** `quests.rank`. Certaines quêtes (par exemple des quêtes de Caravane ★6/★10) donnent le butin d'un autre rang que le leur ; `drop_rank` est calculé par le pipeline pour cela. Il peut être `NULL` pour les petits monstres.
- **Un tirage** est un triplet (monstre, rang, condition), par exemple `Rathalos / G / tail_carve`. Un tirage totalise **100 %**.
- **Sommer les pourcentages.** Un même objet peut apparaître plusieurs fois dans un tirage avec des quantités différentes (lignes distinctes de `monster_drops`). La probabilité d'obtenir l'objet est donc `SUM(percentage)` regroupé par (`monster_id`, `rank`, `condition`, `item_id`), et non la valeur d'une seule ligne.

```sql
SELECT item_id, SUM(percentage)
FROM monster_drops
WHERE monster_id = ? AND rank = ? AND condition = ?
GROUP BY item_id;
```

- **Filtrer par `condition_kind`** pour regrouper les conditions : `carve` (découpes), `break` (parties brisées), `capture`, `shiny` (objets brillants), `reward` et `other`. `condition` est la clé technique (`body_carve`, `break_head`…), `condition_fr` le libellé affiché.
- `quest_monsters.quantity` est le **nombre de lignes source** pour ce monstre, **pas un nombre de monstres fiable** (une soixantaine de quêtes ont un objectif « Hunt/Slay/Capture N … » avec N ≥ 2 dont le total de `quantity` est inférieur à N). Le texte de l'objectif (`goal_fr` / `goal_en`) fait foi pour le nombre à chasser ; la colonne peut aussi être `NULL`.
- `quest_monsters.unstable = 1` signale un **intrus non garanti** : le monstre peut ne pas apparaître. À afficher comme tel.

## 1 bis. Monstres

- `monsters.body_carves` : nombre de découpes du corps. `NULL` = valeur par défaut du jeu (3 dans MH4U pour un gros monstre, 1 pour un petit). Seules les exceptions sont renseignées, depuis `pipeline/corrections/<jeu>.yaml` (source citée dans le commentaire de chaque correction).

## 2. Récompenses de quête

`quest_rewards` (`quest_id`, `slot`, `item_id`, `percentage`, `quantity`). Les récompenses viennent des pages Kiranico ; pour les quêtes dont la page n'est pas identifiable ou ne contient aucune récompense (en particulier les quêtes absentes de la version française), elles sont reprises de GHS (traçabilité dans la table `sources`, `source = 'ghs'`, `ref = 'quest_rewards'`).

- **Choix de la source, boîte par boîte** : les objets garantis (`percentage = 100`) viennent toujours de Kiranico (la sous-quête donne bien un objet garanti, absent de GHS). Le tirage aléatoire (`percentage < 100`) d'une boîte doit totaliser 100 % : il vient de Kiranico s'il totalise 100 % (à 1 près) ou si celui de GHS ne totalise pas 100 % non plus ; sinon (Kiranico ≠ 100 % et GHS = 100 %), le tirage de cette boîte est repris de GHS. Une boîte absente de Kiranico est reprise entièrement de GHS si son tirage totalise 100 %. Ces reprises sont tracées dans `sources` (`table_name = 'quest_rewards_box'`, `row_id = 'mh4u:quest:<id>:<boîte>'`, `source = 'ghs'`, `ref = 'random'` ou `'box'`).
- **Limite** : ce critère de 100 % ne détecte pas toutes les erreurs. Une boîte peut contenir une erreur de copie qui garde une somme de 100 % (par exemple la boîte B de la quête 123 ressemble à une copie de la boîte A sur Kiranico) ; ces cas ne sont pas corrigés. À l'inverse, une dizaine de boîtes gardent un tirage aléatoire dont la somme n'est pas 100 %, parce que ni Kiranico ni GHS n'est cohérent pour elles (par exemple 260/B, 427/A, 442/A, 701/A au build du 2026-11-10). L'appli ne doit donc pas supposer qu'un tirage fait toujours 100 %. Enfin, une dizaine d'objets garantis présents seulement dans GHS (par exemple le Gold Guild Ticket des quêtes 523, 528 et 544) ne sont pas repris : ils sont listés dans le rapport de build (catégorie « Récompenses : garantis GHS absents de Kiranico »).
- Trois boîtes (`slot`) : `A`, `B` et `sub` (récompense de sous-objectif). La boîte `sub` existe sur certaines quêtes sans sous-objectif (les quêtes 3 à 16, 530 et 532 au build du 2026-11-10) : ne l'afficher que si la quête a un sous-objectif (`quests.sub_goal_en` non `NULL`).
- Une boîte contient des **objets garantis** (`percentage = 100`) **et** un tirage aléatoire. La somme des pourcentages d'une boîte peut donc **dépasser 100** : c'est normal. Afficher séparément le garanti (`percentage = 100`) et l'aléatoire (`percentage < 100`).
- Un même objet peut figurer plusieurs fois dans une boîte (par exemple un garanti à 100 % et une ligne aléatoire).
- Quelques quêtes réelles n'ont aucune récompense dans aucune source (ex. `Research: Velocidrome`, `Research: Yian Kut-Ku`, `Gore Magala Drama`) : prévoir l'absence de lignes.

## 2 bis. Langues, repli et traçabilité

- **Langues / repli** : `quests.goal_fr` peut être `NULL` → afficher `goal_en`. Il n'existe pas de `sub_goal_fr` (seulement `sub_goal_en`). Les quêtes `not_in_fr = 1` affichent le nom anglais (`name_fr` reprend `name_en`). `quests.sub_goal_en` vaut `NULL` quand la quête n'a pas de sous-objectif (la chaîne « None » ou vide de GHS est normalisée en `NULL`).
- **`sources`** : table de traçabilité (`table_name`, `row_id`, `source`, `ref`). Les reprises de GHS y figurent avec `source = 'ghs'` : `table_name = 'quests'`, `ref = 'quest_rewards'` pour les récompenses reprises pour toute la quête, et le pseudo-nom de table `quest_rewards_box` (`row_id = 'mh4u:quest:<id>:<boîte>'`, `ref = 'random'` pour un tirage, `'box'` pour une boîte entière) pour les reprises boîte par boîte.

## 3. Récolte

`gathering_points` (`location_id`, `area_fr`, `area_en`, `kind`, `kind_fr`, `rank`, `item_id`, `percentage`, `quantity`).

- Pour la récolte d'une quête, joindre `gathering_points.location_id = quests.location_id` **et** `gathering_points.rank = quests.rank`.
- **Chaque ligne de `gathering_points` est un point de récolte distinct, avec son propre tirage** (aucun identifiant de point n'existe dans GHS). Ne jamais additionner les pourcentages de lignes différentes (même zone et même type compris) : la somme peut dépasser 100 %.
- Ignorer les lignes dont `percentage` est vide (`NULL`) ou égal à 0.
- Certaines zones n'ont **aucune donnée de récolte** : ne pas en déduire qu'il n'y a rien à récolter, afficher « données absentes ».

## 3 bis. Recettes et sets d'armure

- `recipes` (`entity_id`, `kind`, `variant`, `item_id`, `quantity`) : recettes de forge communes aux armes (`mh4u:weapon:…`), aux armures (`mh4u:armor:…`) et aux joyaux (`mh4u:decoration:…`) ; `kind` ∈ `create`, `upgrade`. Clé primaire `(entity_id, kind, variant, item_id)`. Les armes gardent aussi leurs lignes dans `weapon_recipes`.
- `variant` (1, 2…) numérote les recettes alternatives d'un même élément ; armes et armures n'ont que `variant = 1`. Les **joyaux** ont une recette `create` (36 en ont deux variantes) importée de la page Kiranico `/fr/mh4u/armure/bijou` (variable JS `jewels`), avec repli sur la liste fusionnée de GHS (`components`, une seule variante) pour un joyau absent de Kiranico ou dont un matériau est inconnu (catégorie « Recettes de joyaux : repli GHS » du rapport). Les 87 joyaux composites (Shogun, Furie, Trésor…) n'ont **aucune recette** : à lire comme « recette inconnue », pas comme « gratuit ».
- GHS liste l'**arme parente comme matériau** des recettes d'amélioration : `recipes` l'exclut (l'arbre se lit avec `weapons.parent_id`). Une arme peut avoir à la fois une recette `create` (forge directe) et `upgrade`. Cas particulier : pour 21 armes, GHS range l'amélioration comme une recette `create` (parent en matériau, `upgrade_cost` NULL, prix dans `creation_cost`) ; le build les reclasse en `upgrade` et déplace le prix vers `weapons.upgrade_cost` (`creation_cost` NULL). `weapon_recipes` reste brute.
- Erreurs de recettes d'armes de GHS : section `weapon_recipe_fixes` de `pipeline/corrections/mh4u.yaml` (une entrée par arme, `kind` et objet ; `quantity: 0` retire la ligne). Elle corrige `recipes` et `weapon_recipes` ensemble.
- `items.combinable` : 1 si l'objet est créé par une combinaison (`combining.created_item_id` de GHS : Poudre de vie, potions…).
- `armor.creation_cost` : prix de forge de la pièce (`items.buy` GHS de l'objet de même numéro).
- `armor_sets` (`id`, `name_fr`, `name_en`, `rank`, `hunter_type`, `rarity`) et `armor.set_id` : sets d'armure ; une pièce sans set a `set_id` NULL. Origine : page Kiranico `/fr/mh4u/armure/ensemble/tout` (un bloc par set, identifiants Kiranico des pièces ; identifiant GHS = identifiant Kiranico + 1913). L'identifiant du set est `mh4u:armor_set:<premier identifiant Kiranico>`. Les blocs n'ont pas de nom : `name_fr` est le suffixe commun des noms français des pièces, `name_en` le préfixe commun des noms anglais (nom déduit, corrigeable par `fixes` sur `armor_sets.name_fr`). `rank` selon la rareté maximale des pièces (1–3 `LR`, 4–7 `HR`, 8 et plus `G`). Quelques pièces isolées n'ont pas de set (`set_id` NULL, signalées dans le rapport). Un set mal rattaché ou mal nommé se corrige dans `pipeline/corrections/mh4u.yaml`.
- `armor_skills` (`armor_id`, `skill_tree_id`, `points`) : points de talent **propres** à chaque pièce, tels que donnés par la source (une pièce Torse + porte seulement `Torse +` 1 : la recopie des points du torse se fait au calcul du build, pas dans la table). Origine GHS (`item_to_skill_tree`), corrigée par la section `armor_skill_fixes` de `pipeline/corrections/mh4u.yaml` (une entrée par pièce et arbre ; `points: 0` retire la ligne ; chaque correction est tracée dans `sources` avec `row_id` = `<armor_id>/<skill_tree_id>`). Les corrections MH4U (148 lignes, relevé du 2026-11-16) reprennent les **pages Kiranico des pièces** : quelques pièces Artilleur où GHS intervertit ou décale des points (Arzuros, Ludroth, Duramboros, Zamtrios S, Rhenoplos X, Lagombi X, Océan) et les pièces sans aucun talent dans GHS (sets GX Chasseur, Voracité, Tempête/Céleste, Fatalis rouge ; Ampliplumes). Exception : sets **Anat** et **« of Rage » (hérétique)**, où Kiranico donne les mêmes talents aux deux sets : GHS est gardé. Détail et cas non confirmés : `docs/research/mh4u-armor-skills.md`.
- Ne pas recalculer les totaux d'un set depuis le résumé Kiranico « ensemble/tout » : pour 20 des 60 sets qui ont un Torse + et une pièce, ce résumé diffère pour certains arbres de talent alors que chaque pièce concorde avec sa propre page (cause non établie).

## 4. Valeurs vides

`NULL` signifie **inconnu**, jamais 0. L'afficher « — ». Ne jamais convertir en 0 dans un calcul d'affichage. Cas notables : les hitzones (`monster_hitzones`) de **Crimson Fatalis** et de **White Fatalis** (les variantes rouge et ancienne/blanche de Fatalis) sont toutes à `NULL` (valeurs inconnues de la source) alors que celles de Fatalis (noir) sont renseignées ; d'autres colonnes facultatives (`rarity`, `buy`, `sell`, `time_limit`, `fee`…) peuvent aussi être `NULL`.

## 5. Éléments masqués par défaut

- `jp_only = 1` (tables `items`, `weapons`, `armor`, `decorations`) : contenu présent seulement dans la version japonaise. À **masquer par défaut** dans l'appli (option pour les afficher). Inclut les objets que GHS nomme « 42 » (collaborations japonaises sans traduction) : leur nom FR reprend le nom anglais.
- `quests.not_in_fr = 1` : quête absente de la version française (nom français repris de l'anglais). À **masquer par défaut**.

## 6. Vocabulaires

Les valeurs fermées (`hub`, `category`, `rank`, `slot`, `condition_kind`, `gathering_kind`) sont définies dans `pipeline/mappings/<jeu>.yaml`, section `vocabularies` ; la validation du build échoue si une valeur sort de ce vocabulaire. Le fichier de mapping est la référence, pas ce document.

## 7. Identifiants

- Les identifiants sont des textes de la forme `<jeu>:<type>:<id source>` (ex. `mh4u:quest:180`, `mh4u:item:727`, `mh4u:monster:74`). Ils sont **stables d'un build à l'autre**.
- Les données utilisateur de l'appli (favoris, inventaire, sets, notes…) ne doivent référencer que des entités : **objets, monstres, quêtes, armes, armures, décorations, compétences et arbres de compétences** (`items`, `monsters`, `quests`, `weapons`, `armor`, `decorations`, `skills`, `skill_trees`). Les talents de félyne, ingrédients et repas de la cantine (`felyne_skills`, `food_ingredients`, `food_combos`) ne sont pas référencés par les données utilisateur. Les configurations du comparateur référencent aussi des identifiants de règles (`mh4u:modifier:…`, `mh4u:option:…`, `mh4u:shot:…`, `mh4u:coating:…`, `mh4u:move:…`), stables tant que l'`id` du YAML ne change pas.
- Elles ne doivent **jamais** référencer des lignes de `monster_drops` ni de `quest_rewards` (identifiants de drops et de récompenses) : leur identifiant dépend du contenu (par exemple `mh4u:qreward:<quête>:<boîte>:<objet>:<quantité>:<pourcentage>`, avec un suffixe `:2`, `:3`… en cas de doublon exact) et change si la source corrige une valeur.

## 8. Règles de dégâts

Les règles de calcul des dégâts (corps à corps ; arcs et fusarbalètes : section 11) viennent de `pipeline/rules/<jeu>.yaml`, validées puis écrites par le build. Chaque valeur a une source (`ref`) ; une valeur non confirmée a `estimate = 1` et doit être affichée avec un badge « estimation ».

- `rules_constants(key, value JSON, estimate, ref)` : `display_multiplier` (par type d'arme), `sharpness_raw` et `sharpness_element` (7 valeurs, rouge → violet), `crit_multiplier`, `negative_crit_multiplier`, `element_divisor`, `weakness_exploit` (`{threshold, hitzone_add}` en MH4U, `affinity` optionnel), et la constante optionnelle `element_mult_cap` (plafond du produit des `element_mult` des modificateurs ; MH4U : 1,2).
- `motion_values` : combinaisons (`kind = 'combo'`, id `<jeu>:combo:<id>`, section `combos`) et coups exacts (`kind = 'move'`, id `<jeu>:move:<id>`, section `moves`) ; `"values"` = liste JSON des impacts `{mv, type}` (`type` = `cut` ou `impact`), `damage_type` = type commun des impacts ou `mixed`, `element_mult` (`NULL` = 1), `is_reference` (combinaisons seulement : une de référence par type d'arme présent ; toujours 0 pour un coup), `mode_fr` (coups : mode ou groupe affiché, ex. « Mode épée » ; `NULL` pour une combinaison), `sort_order` (coups : ordre d'affichage dans le type d'arme, 1, 2…), `name_to_confirm` (coups : 1 = nom français traduit, non trouvé dans le jeu), `estimate`, `ref`. Une combinaison se calcule « par coup moyen » (moyenne de ses impacts) ; un coup se calcule en entier (somme de ses impacts, élément et dégâts fixes à chaque impact).
- `modifiers` (id `<jeu>:modifier:<id>`) : `source_kind` (`skill`, `item`, `food`, `felyne`, `other`), `source_id` (identifiant du talent pour `skill`), `name_fr`, `effects` JSON, `stack_group` et `stack_rank` (au sein d'un groupe, seul le rang le plus élevé s'applique), `scope` (`melee`, `ranged` ou `both` : armes auxquelles le modificateur s'applique), `estimate`, `ref`.
- `weapon_options` (id `<jeu>:option:<id>`) : mécaniques d'armes (fioles, extraits, jauge, obus) ; `name_fr`, `weapon_types` JSON, `condition` JSON, `effects` JSON, `estimate`, `ref`.

Clés d'effets autorisées : `attack_add`, `attack_mult`, `affinity_add`, `element_add`, `element_mult`, `element_types` (liste d'éléments auxquels s'appliquent `element_add` et `element_mult` ; absent = tous), `sharpness_plus`, `awaken`, `weakness_exploit`, `combo` (option : combo utilisé à la place du combo de référence), `fixed_damage_table` (option : dégâts fixes par type d'obus, ex. `{"Normal 4": 30}`), `fixed_share` (option : part des coups qui déclenchent les dégâts fixes), `shot_mult` (multiplicateur du brut des tirs dont le groupe est dans `shot_groups`, tous si `shot_groups` est absent), `shot_groups` (groupes de tirs), `shot_mult_by_class` (`{bow?, bowgun?}` : remplace `shot_mult` pour cette classe d'arme), `fixed_mult` (multiplicateur des dégâts fixes des mêmes tirs).

Conditions d'option : `phial` (comparé à `weapons.extra.phial`) et `shelling_type` (préfixe comparé à `weapons.extra.shelling_type`, ex. `Normal`).

Sans fichier de règles pour un jeu, ces tables restent vides.

## 9. Déblocage des quêtes

- `quest_unlocks(quest_id, kind, value, label_fr, source, verified)` : une ligne par condition de déblocage d'une quête. `kind` :
  - `quest` : `value` = identifiant d'une quête à avoir terminée ;
  - `star` : `value` = `<lieu>:<étoiles>` (ex. `caravan:6`) : ce niveau d'un lieu doit être ouvert ;
  - `hunter_rank` : `value` = rang de chasseur minimum (entier écrit en texte) ;
  - `monster` : `value` = identifiant d'un monstre déjà chassé ou capturé, c'est-à-dire cible d'une quête terminée (les intrus, `quest_monsters.unstable = 1`, ne comptent pas) ;
  - `other` : condition en texte libre (`label_fr`), `value` vide.
- `source` = `GHS` pour les prérequis repris de `quest_prereqs` (tous `verified = 1`) ; sinon une URL ou une référence. `verified = 0` : condition non confirmée, à afficher « condition non vérifiée » ; elle ne verrouille jamais une quête (état « à vérifier »).
- `star_unlocks(hub, stars, quest_id, source, verified)` : le niveau `stars + 1` du lieu `hub` (`caravan` ou `guild`) s'ouvre quand toutes les quêtes listées pour (`hub`, `stars`) sont faites. ★1 est toujours ouvert ; un niveau est ouvert quand les règles de tous les niveaux inférieurs du lieu sont faites. Un niveau sans règle pour le niveau précédent s'ouvre dès que celui-ci est ouvert (signalé dans le rapport de build). Les quêtes d'événement n'ont pas de niveau à ouvrir. Le niveau propre d'une quête n'est pas répété dans `quest_unlocks`.
- Quête d'ouverture : une quête listée dans la règle du niveau N de son propre lieu et rangée par GHS au niveau N+1 (quelle que soit sa catégorie) est accessible dès que N est ouvert : son niveau effectif est N. Rangée en N ou N+2 et plus, elle garde son niveau rangé ; à N+2 ou plus, la règle est signalée en avertissement et le build échoue sur un cycle.
- Une règle d'ouverture ne peut lister que des quêtes clés ou urgentes (catégorie après `category_overrides`) du même lieu : le raccourci « J'en suis à ★N » de l'appli ne coche que celles-ci. Une quête normale ou d'un autre lieu dans une règle fait échouer le build.
- `quest_prereqs` est conservée telle quelle (source GHS brute).
- Contenu : prérequis GHS + `pipeline/rules/<jeu>-unlocks.yaml` (une source par entrée). Le build échoue sur une quête, un monstre ou un niveau inconnu, une condition sans source non marquée `verified: false`, une condition en double, ou un cycle de prérequis (niveaux compris). Les niveaux sans règle et les quêtes clés ou urgentes sans condition dans un niveau sans règle sont listés en avertissement (« Déblocage des quêtes »).
- Section `category_overrides` du YAML : liste de `{quest, category, source}` qui corrige `quests.category` (décision du joueur, voir la spec progression §1 ; aujourd'hui urgentes : 47, 105, 193). Appliquée avant les contrôles, qui voient donc les catégories corrigées. Le build échoue sur une quête inconnue, une catégorie hors `key` / `urgent` / `normal` ou une source absente.
- Une base de schéma 5 (sans ces tables) reste lisible par l'appli : l'écran Progression affiche « base à mettre à jour ».

## 10. Cantine

- `felyne_skills(id, name_fr, name_en, description_fr, description_en)` : talents de félyne de la cantine (`mh4u:felyne_skill:<n>`, `_id` GHS). Le talent « Daily Skill » (description GHS « Random Pick ») est le talent du jour : il désigne un talent tiré au hasard.
- `food_ingredients(id, category, name_fr, name_en, level, unlock_quest_id)` : ingrédients (`mh4u:food_ingredient:<n>`), `level` de 0 à 3 ; `unlock_quest_id` = quête qui le débloque, `NULL` = disponible d'emblée. Un ingrédient est débloqué quand cette quête est « faite » (`progress.state = 'done'` dans `user.db`).
- `food_combos(id, category1, category2, cooking, bonus, skill1_id, skill2_id, skill3_id)` : repas (`mh4u:food_combo:<n>`, ordre GHS) ; une combinaison vaut pour les deux ordres des catégories ; talents nullables, dans l'ordre des emplacements GHS.
- Catégories, cuissons et bonus sont des codes anglais GHS (`Meat`, `Saute`, `Attack Up`…) ; leurs libellés français sont dans `food_labels(kind, name_en, name_fr)` (`kind` : `category`, `cooking`, `bonus`).
- `food_rules(key, value, source, verified)` : règles de la cantine, `value` en JSON. `skill_chance` : `{basis, thresholds: [{min, by_slot: [p1, p2, p3]}]}` (chance de chaque emplacement, 1 = garanti, `null` = inconnu) ; `bonus_size` : `{basis, thresholds: [{min, size_fr}]}` ; `skill_upgrades` : `{basis, upgrades: [{from, to, min}]}` (identifiants de talents) ; `daily_skill` : `{text_fr, pool}` (`pool` = `"all"` ou liste d'identifiants) ; `tipsy` : `{text_fr}` ; `note:<nom>` : `{title_fr, text_fr}`. `basis` : `none` (0), `sum`, `min` ou `max` des niveaux des deux ingrédients ; on retient le dernier seuil dont `min` ≤ valeur. Une règle absente est inconnue ; `verified = 0` : à afficher « non vérifié ».
- Contenu : tables GHS + `pipeline/rules/<jeu>-cantine.yaml` (noms anglais GHS en clé, une source par entrée). Le build échoue sur un talent, un ingrédient, une catégorie, une cuisson ou un bonus inconnus de GHS, une entrée de GHS absente du YAML, un nom français (ou une description de talent) manquant sans `verified: false`, une entrée ou règle sans source non marquée `verified: false`, une règle de forme invalide, un talent de combinaison inconnu, ou une quête de déblocage absente de `quests`. Un nom absent marqué `verified: false` est remplacé par le nom anglais (ligne `sources` avec `source = 'fallback_en'`, `ref = 'name_fr'`) ; un nom français présent mais marqué `verified: false` est conservé et tracé par une ligne `source = 'unverified'`, `ref = 'name_fr'`. Dans les deux cas `table_name` / `row_id` désignent la ligne (`felyne_skills`, `food_ingredients`, ou `food_labels` avec `kind:name_en`) et l'appli affiche « non vérifié ».
- Une base de schéma 5 ou 6 (sans ces tables) reste lisible par l'appli : l'écran Cantine affiche « base à mettre à jour ».

## 11. Tirs (arcs et fusarbalètes)

- `rules_constants` : `display_multiplier` couvre aussi `bow`, `light_bowgun`, `heavy_bowgun` ; `critical_distance` = `{inside, outside}` (multiplicateur du brut en distance critique et hors distance critique) ; `bow_charge` = `{raw: [4 nombres], element: [4 nombres]}` (niveaux de charge 1 à 4 d'un arc) ; `ranged_star_note` = `{bow, bowgun}` (sens du « * » de GHS, texte affiché) ; `ranged_raw_correction` = `{bow, light_bowgun, heavy_bowgun}` (correction du brut des tirs par type d'arme : arc 1,0, légère 1,3, lourde 1,48 ; ne s'applique ni à l'élément ni aux dégâts fixes).
- `ranged_shots(id, weapon_class, ghs, name_fr, shot_group, hits, critical_distance, estimate, ref)` : `<jeu>:shot:<id>` ; `weapon_class` `bow` ou `bowgun` (fusarbalètes légères et lourdes) ; `ghs` = libellé de `weapons.extra.ammo` (« Normal2 ») ou de `weapons.extra.charges` sans « * » (« Rapid L3 ») — la munition Dragon a `ghs = 'Dragon'` (GHS l'écrit « Blast », voir plus bas) ; `shot_group` ∈ `normal`, `pierce`, `pellet`, `crag`, `clust`, `slicing`, `element`, `status`, `support`, `special` ; `hits` = liste JSON de composantes `{count, mv, fixed, element}` (liste vide = aucun dégât) ; `element` = `null` ou `{type, mode, value}` : `fixed` (élément réel par impact), `attack` (attaque réelle × `value`), `weapon` (arc : élément de l'arc × `value`, `type` `null`) ; `critical_distance` JSON = `true` (constante), `false` (sans effet) ou `{inside, outside}` propre au tir.
- `ranged_coatings(id, ghs, name_fr, effects, estimate, ref)` : `<jeu>:coating:<id>` ; `ghs` = libellé de `weapons.extra.coatings` (`Power`, `C. Range`…) ; `effects` = `{raw_mult?, element_mult?}`, `{}` = sans effet sur les dégâts.
- `weapon_shots(weapon_id, position, shot_id, capacity, starred)` : fusarbalète : munitions dans l'ordre de `weapons.extra.ammo`, `capacity` = capacité (`NULL` si GHS la rend illisible, ex. « ^ ») ; arc : `position` = niveau de charge (1 à 4), `capacity` `NULL` ; `starred = 1` : marqué « * » dans GHS (sens : `ranged_star_note`).
- `weapon_coatings(weapon_id, position, coating_id)` : enrobages utilisables par un arc (emplacements « - » omis).
- Lecture de GHS : `ammo` = « <libellé> <capacité>[*] » séparés par « | ». GHS libelle « Blast » deux munitions : celle rangée avant `Tranq`, `Paint`, `Demon`, `Armor` ou `Slicing` est la munition Dragon (Kiranico : `dragon`), celle rangée après est la munition explosive (Kiranico : `slime`). `weapons.extra.special_ammo` (tir rapide, tir accroupi) n'est pas lu.
- Calcul (appli) : brut d'une composante = `count` × attaque réelle × `mv`/100 × `ranged_raw_correction` du type d'arme × facteur critique × hitzone `shot`/100 (Point faible compris) × distance × `raw_mult` de l'enrobage × `shot_mult` des modificateurs du groupe (`shot_mult_by_class` de la classe de l'arme remplace `shot_mult` pour cette classe) × `bow_charge.raw[niveau − 1]` (arc) ; élément × hitzone de l'élément × `element_mult` de l'enrobage × `bow_charge.element[niveau − 1]` (arc) ; fixe = `count` × `fixed` × `fixed_mult`, sans hitzone ; tir complet = somme des composantes. La défense de quête (section 12) multiplie ensuite le résultat.
- `weapon_shots` suit `weapons.extra.ammo` corrigé par `ammo_corrections` de `mh4u.yaml` (Kiranico prime quand GHS a interverti des colonnes).
- Contrôles : le build échoue sur une constante de tir manquante (si la base a des armes à distance) ou mal formée, un tir ou enrobage sans source, en double ou de forme invalide, une portée ou un groupe de tirs inconnu, un multiplicateur d'affichage manquant, une munition, un tir d'arc ou un enrobage d'une arme absent des règles, un « Blast » ambigu ou une munition en double sur une arme ; pour `ammo_corrections` : entrée sans source, arme en double, absente ou qui n'est pas une fusarbalète (identifiant non texte compris), libellé inconnu, valeur autre que `null`, « N » ou « N* » (N ≥ 1), correction sans effet. Une portée de modificateur absente vaut « both » (corps à corps et tir). Une capacité illisible est un avertissement (« Tirs »).
- Une base de schéma 5 à 7 (sans ces tables ni `modifiers.scope`) reste lisible par l'appli : le comparateur affiche « base à mettre à jour » pour les arcs et fusarbalètes ; tous les modificateurs valent alors pour le corps à corps.

## 12. Défense de quête

- `quest_monster_mods(quest_id, monster_id, defense, hp, attack, estimate, source)` : multiplicateurs d'un monstre dans une quête, clé `(quest_id, monster_id)` liée à `quest_monsters`. `defense` = facteur appliqué en dernier aux dégâts reçus (brut, élément, fixe ; ex. 0,7) ; `hp` (points de vie) et `attack` (multiplicateur d'attaque) facultatifs, `NULL` = inconnu ; `estimate = 1` = valeur non confirmée ; `source` obligatoire.
- Un couple quête × monstre absent de la table = défense **inconnue** (l'appli demande une saisie), jamais 1 implicitement affiché comme donnée.
- Contenu : `pipeline/rules/<jeu>-quest-mods.yaml`, section `quest_mods` : `{quest, monster, defense, hp?, attack?, estimate?, source}` (numéros GHS). Le build échoue sur une quête ou un monstre inconnu, un couple absent de `quest_monsters`, un couple en double, une défense hors de 0,1–2, une vie (entier ≥ 1) ou une attaque (> 0) invalide, une clé inconnue ou une entrée sans source.
- Une base de schéma 5 à 8 (sans cette table ni les colonnes `kind`, `mode_fr`, `sort_order`, `name_to_confirm` de `motion_values`) reste lisible : le comparateur ne propose que la combinaison de référence et la défense de quête se saisit à la main.

## 13. Camelot wyvérien (échanges)

- `trades(id, item_id, offer_item_id, unlock_quest_id)` : on **donne** `offer_item_id` et on **reçoit** `item_id`, à 1 contre 1, une fois la quête `unlock_quest_id` terminée. Source : table `wyporium` de GHS (`item_in_id` = reçu, `item_out_id` = donné).
- Le taux de 1 contre 1 vient du joueur (2026-12-19) ; GHS ne donne aucune quantité.
- Un matériau donné n'est jamais lui-même un matériau reçu : le build échoue sinon.
- `mh4u:trade:17` est corrigé dans `pipeline/corrections/mh4u.yaml` (Alfange Nargacuga, à confirmer en jeu).
- Une base de schéma 11 ou plus ancienne (sans cette table) reste lisible : les échanges n'apparaissent pas.
