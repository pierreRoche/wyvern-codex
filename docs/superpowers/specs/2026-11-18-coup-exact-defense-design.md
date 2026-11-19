# Sous-projet 9 — Comparateur : coup exact et défense de quête (MH4U)

Date : 2026-11-18. Dépend des sous-projets 2 (comparateur de dégâts, corps à corps) et 8 (arcs et fusarbalètes).

## Objectif

Dans le comparateur, pouvoir choisir le coup exact de chaque arme de corps à corps parmi toutes ses valeurs de mouvement (au lieu de la seule combinaison de référence), et appliquer le multiplicateur de défense du monstre dans la quête choisie, à tous les dégâts, corps à corps et distance.

## 1. Données

### Recherche (première tâche du plan, point d'arrêt joueur)

- **Valeurs de mouvement** : pour chacun des 11 types d'armes de corps à corps, la liste complète des coups : nom français (celui du jeu si trouvé, sinon traduction marquée « à confirmer »), valeur(s) (un coup peut toucher plusieurs fois), type de dégâts (tranchant, contondant, ou les deux), particularités utiles (coup chargé et niveau de charge, mode démon, phiale, obus, mode épée/hache ou épée/bouclier…). Sources : tableurs communautaires, wikis MH4U/MH4G ; contradictions relevées.
- **Défense de quête** : pour chaque couple quête × monstre, le multiplicateur de défense ; la vie et l'attaque si la source les donne. Sources candidates : tables de quêtes des wikis MH4G, extractions communautaires. Un couple non trouvé reste sans valeur.

### Stockage

- Valeurs de mouvement : la table `motion_values` est complétée (même format qu'aujourd'hui, avec source et « estimé »), avec un ordre d'affichage et un regroupement par mode. Les 15 combinaisons de référence existantes restent marquées référence et restent le choix par défaut.
- Défense de quête : nouveau fichier `pipeline/rules/mh4u-quest-mods.yaml` (source par entrée) et nouvelle table `quest_monster_mods` (quête, monstre, défense, vie et attaque facultatives, source, estimé).
- Base de jeu schéma v9. Contrôles : quête ou monstre inconnus, couple absent de `quest_monsters`, valeur sans source → échec du build.

## 2. Calcul

- **Coup isolé** : même calcul qu'aujourd'hui, avec les valeurs du coup choisi à la place de la combinaison de référence ; les impacts d'un coup multiple s'additionnent comme pour la combinaison de référence.
- **Défense de quête** : facteur final appliqué à tous les dégâts (brut, élémentaire, fixe), corps à corps et distance — étape « multiplicateur de défense » prévue depuis le sous-projet 2. Valeur 1 tant qu'aucune quête n'est choisie.

## 3. Écran du comparateur

- **En-tête** (avec le monstre et l'état) : choix d'une quête parmi celles où ce monstre apparaît ; le multiplicateur s'affiche et reste modifiable ; une valeur saisie porte « valeur manuelle » ; une quête sans donnée affiche « défense inconnue, saisis-la ». Valeur saisie acceptée entre 0,1 et 2.
- **Colonne d'une arme de corps à corps** : sélecteur « Coup » à la place du libellé fixe : « Combinaison de référence (défaut) » puis tous les coups de l'arme, groupés par mode. Tranchant, talents et option inchangés.
- **Résultats** : le titre de colonne indique le coup choisi ; une ligne « défense de quête ×0,70 » quand elle s'applique.
- **Enregistrement** : les configurations retiennent le coup ; l'écran retient la quête et la valeur saisie ; les anciens réglages restent lisibles.

## 4. Architecture

- Pipeline : valeurs de mouvement complètes dans `mh4u.yaml`, `mh4u-quest-mods.yaml`, table v9, contrôles, `LIRE_LES_DONNEES.md`. L'appli accepte les bases v5 à v9 ; sur une base sans ces données, le choix du coup se limite à la combinaison de référence et la défense de quête est uniquement manuelle.
- Appli : lecture des coups d'une arme et des multiplicateurs d'une quête ; calcul (coup choisi, facteur de défense final) dans le code commun corps à corps et distance ; sélecteur de coup dans la colonne ; quête et défense dans l'en-tête ; format enregistré étendu de façon compatible.

## 5. Erreurs

- Coup disparu de la base ou arme changée : retour à la combinaison de référence, avec un message.
- Quête sans donnée : « défense inconnue », saisie manuelle.
- Valeur saisie hors de 0,1–2 ou non numérique : refusée, champ en rouge, dernière valeur valide conservée.
- Base sans les nouvelles données : comportement réduit décrit au §4, sans plantage.

## 6. Tests

- **Pipeline** : import ; sources obligatoires ; références inconnues et couples absents refusés.
- **Calcul** (cas faits à la main) : coup isolé à la place de la référence ; coup à plusieurs impacts ; défense de quête sur brut, élémentaire et fixe, en corps à corps et à distance ; 2 exemples communautaires si la recherche en trouve.
- **Vraie base** : chaque type d'arme de corps à corps a sa liste de coups ; une quête connue donne le bon multiplicateur.
- **De bout en bout** : choisir un coup → résultats différents ; choisir une quête → multiplicateur appliqué ; saisie manuelle ; tout retrouvé après redémarrage.

## Écarts d'implémentation

- Coups dans `motion_values` (section `moves` de `mh4u.yaml`) : colonnes ajoutées `kind` (`combo` ou `move`), `mode_fr`, `sort_order` (ordre du fichier), `name_to_confirm` ; identifiants `mh4u:move:<id>`. Les 15 combinaisons gardent leur identifiant et leur marque de référence ; l'appli lit les coups à part (`loadMoves`).
- Un coup choisi se calcule en entier (somme de ses impacts, élément et dégâts fixes comptés à chaque impact) ; la combinaison de référence reste « par coup moyen » : aucun résultat existant ne change. Le titre de colonne dit ce qui est mesuré. Les deux ne sont donc pas directement comparables : un coup entier est mis face à un coup moyen de la référence, pas à un impact moyen du même coup.
- Le coup choisi remplace aussi la combinaison imposée par une option (mode hache, extrait rouge, combo avec obus) ; les autres effets de l'option restent.
- Changer d'arme garde le coup : même type d'arme → coup conservé ; autre type ou coup disparu → combinaison de référence avec le message « Coup enregistré introuvable pour cette arme : combinaison de référence utilisée. ».
- Défense de quête : `pipeline/quest_mods.py` et table `quest_monster_mods` (clé liée à `quest_monsters`) ; contrôles en plus de la spec : couple en double, défense hors 0,1–2, vie ou attaque invalides, clé inconnue. Vie et attaque sont stockées mais pas affichées.
- Écran : la valeur saisie prime sur celle de la quête et vaut aussi sans quête ; changer de quête ou de monstre l'oublie ; bouton « Valeur de la quête ». Quête sans donnée : facteur 1 tant que rien n'est saisi. Liste : toutes les quêtes où figure le monstre (intrus marqués), Guilde, Caravane, Événement puis étoiles ; quêtes absentes de la version française masquées sauf option.
- Format enregistré : `moveId` (configuration), `questId` et `manualDefense` (écran), facultatifs ; une valeur mal formée est oubliée avec le message habituel de réglages corrigés.
- Base de schéma 8 ou plus ancienne : sélecteur de coup réduit à la combinaison de référence, quêtes listées sans défense (saisie manuelle).
- Couverture réelle des coups : 197 coups retenus sur les 11 types ; 89 portent un nom français « à confirmer » (traduit faute de nom officiel trouvé). Aucun exemple communautaire de corps à corps n'a été trouvé (0) ; les cas de test sont calculés à la main.
- Couverture réelle de la défense de quête : minime, 5 couples seulement, tous Fatalis : quêtes 342 et 526 (Fatalis, ×0,85), 187 (Fatalis rouge, ×0,95), 527 et 443 (Fatalis rouge, ×0,80). Les sources essayées et leurs limites sont dans `docs/research/mh4u-coups-defense.md`. Choix du joueur : garder « quête + saisie manuelle » ; pour les autres quêtes, l'appli affiche « défense inconnue, saisis-la ».
- Contradictions entre sources : la valeur de Kiranico est gardée à chaque fois ; les écarts sont notés dans le rapport de recherche.
- Mécaniques non modélisées : fiole de puissance (volto-hache), élément+ de la lame chargée, colonne du mode démon, élément chargé de la grande épée.
