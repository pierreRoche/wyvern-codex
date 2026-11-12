# Sous-projet 5 — Progression (MH4U)

Date : 2026-11-11. Dépend des sous-projets 0 (base de jeu, `user.db`) et 1 (fiches de quête).

## Objectif

Savoir où on en est dans les quêtes de Caravane et de Guilde, quoi faire pour passer au niveau d'étoiles suivant, et comment débloquer n'importe quelle quête (chaîne de prérequis et conditions spéciales).

## 1. Données

### Base de jeu (schéma v6)

- Nouvelle table `quest_unlocks` : une ligne par condition de déblocage d'une quête.
  - `quest_id` : la quête concernée ;
  - `kind` ∈ `quest` (autre quête faite), `star` (niveau d'étoiles ouvert dans un lieu), `hunter_rank` (rang de chasseur minimum), `monster` (monstre déjà chassé ou capturé), `other` (texte libre) ;
  - `value` : identifiant de quête, `"<lieu>:<étoiles>"`, nombre ou identifiant de monstre selon `kind` ; vide pour `other` ;
  - `label_fr` : libellé affiché ;
  - `source` : référence (URL ou « GHS ») ; `verified` : 1 si la condition est sourcée et confirmée, 0 sinon.
- Nouvelle table `star_unlocks` : règles d'ouverture des niveaux. Une ligne par (lieu, niveau N, quête requise) : le niveau N+1 du lieu s'ouvre quand toutes les quêtes listées pour le niveau N sont faites. Avec `source` et `verified`.
- Les prérequis GHS (`quest_prereqs`, 319 liens) sont repris en `kind = quest`, `source = GHS`, `verified = 1`. La table `quest_prereqs` est conservée.
- Le reste vient d'un fichier versionné `pipeline/rules/mh4u-unlocks.yaml` (règles d'ouverture des niveaux, conditions spéciales), rempli par une recherche (Kiranico, wikis) avec une source par entrée.
- Corrections de catégorie : le YAML peut corriger la catégorie d'une quête (section `category_overrides`, avec source), appliquée par le pipeline à `quests.category`. Décision du joueur (2026-11-12) : suivre Kiranico, donc « ??? » (47), « Recherche : Kirin » (105) et « Avancé : Épreuve du Maître » (193) deviennent urgentes.
- Prérequis « l'une ou l'autre » : quand le wiki dit qu'une seule quête prérequise suffit alors que GHS les exige toutes, on garde « toutes » (décision du joueur) et on ajoute une condition `other` « Selon le wiki, une seule de ces quêtes suffit ».
- Contrôles du pipeline :
  - toute quête ou tout monstre référencé doit exister, sinon échec du build ;
  - une condition sans source est refusée, sauf si elle est marquée non vérifiée ;
  - un cycle de prérequis entre quêtes est refusé ;
  - les quêtes clés ou urgentes sans aucune condition, dans un niveau sans règle d'ouverture, sont listées en avertissement dans le rapport de build.

### Base utilisateur

- Quêtes faites : table `progress` existante, `state = "done"` pour `mh4u:quest:N`.
- Rang de chasseur : réglage par jeu `progression.hunterRank` (entier ou vide).
- Lieu affiché : réglage par jeu `progression.hub` (`caravan` par défaut).

## 2. Logique (module pur)

- **Niveau ouvert** : ★1 de chaque lieu est toujours ouvert. Le niveau N+1 s'ouvre quand toutes les quêtes de la règle d'ouverture du niveau N sont faites. Le niveau actuel d'un lieu est son plus haut niveau ouvert.
- **Quêtes d'ouverture** : une quête listée dans la règle d'ouverture du niveau N est accessible dès que N est ouvert, à condition qu'elle soit classée au niveau N+1 du même lieu (quelle que soit sa catégorie ; c'est le cas de la plupart des urgentes). Pour l'état et la prochaine étape, son niveau effectif est N. Classée au niveau N, elle reste au niveau N ; classée en N+2 ou plus, elle garde son niveau classé (le pipeline l'avertit et échoue sur le cycle).
- **Monstre chassé** : monstre cible d'au moins une quête faite (les intrus, `unstable = 1`, ne comptent pas).
- **État d'une quête** :
  - faite : cochée ;
  - verrouillée : son niveau n'est pas ouvert, ou une condition vérifiable n'est pas remplie (on liste lesquelles) ;
  - à vérifier : toutes les conditions vérifiables sont remplies, mais au moins une est de type `other` ou non vérifiée ; affichée comme disponible avec la mention « condition à vérifier en jeu » ;
  - disponible : le reste.
  - Une condition `hunter_rank` est non remplie si le rang saisi est inférieur ; si le rang est vide, elle est traitée comme « à vérifier ».
- **Prochaine étape** d'un lieu :
  1. quêtes clés non faites du niveau actuel, disponibles en premier ;
  2. quête(s) urgente(s) du niveau actuel avec leur état ;
  3. **nouvellement débloquées** : quêtes non faites, disponibles ou à vérifier, ayant au moins une condition autre que `star` ;
  4. **proches** : quêtes verrouillées par une seule condition manquante, avec cette condition.
- **Chaîne de déblocage** d'une quête : les conditions non remplies, remontées récursivement (quêtes prérequises et leurs propres conditions, puis ouverture des niveaux), sans doublons, dans l'ordre où il faut les faire. Garde-fou contre les cycles.
- **Raccourci « J'en suis à <lieu> ★N »** : coche les quêtes clés et urgentes du lieu de ★1 à ★N−1. Les quêtes normales ne sont pas touchées. Rien n'est décoché.

## 3. Écran « Progression »

- **Accès** : entrée « Progression » dans la barre latérale.
- **Onglets** : Caravane, Guilde. Les quêtes d'événement sont hors de cet écran.
- **En-tête** : champ « Rang de chasseur » ; raccourci « J'en suis à … » (choix du niveau, confirmation indiquant le nombre de quêtes qui seront cochées) ; lien vers les hypothèses (règles d'ouverture et sources).
- **Prochaine étape** : niveau actuel ; quêtes clés restantes (case « faite », lien vers la fiche) ; quête urgente ; sections « Nouvellement débloquées » et « Proches » avec ce qui manque.
- **Toutes les quêtes du lieu par niveau** (repliables) : case, nom, catégorie (clé / urgente / normale), état.
- **Cas vide** : aucune quête cochée → message qui propose le raccourci.

### Fiche de quête

- Case « faite » (aussi pour les quêtes d'événement).
- Section « Comment la débloquer » : chaîne des quêtes à faire dans l'ordre (liens, état) et conditions spéciales avec leur source ; « condition non vérifiée » le cas échéant.
- Section « Débloque » : quêtes dont celle-ci est une condition.

## 4. Architecture

- Pipeline : lecture de `pipeline/rules/mh4u-unlocks.yaml`, tables `quest_unlocks` et `star_unlocks`, schéma v6, contrôles, avertissements. Contrat documenté dans `pipeline/schema/LIRE_LES_DONNEES.md`.
- Données appli : `app/src/data/queries/progression.ts` (quêtes du jeu, conditions, règles d'ouverture, cibles des quêtes).
- Domaine pur : `app/src/domain/progression.ts`.
- Écran : `app/src/modules/progression/` ; entrée de barre latérale ; sections ajoutées à la fiche de quête.
- Réglages par jeu : `progression.hunterRank`, `progression.hub`.

## 5. Recherche

Première tâche du plan, confiée à un agent dédié : règles d'ouverture des niveaux de Caravane et de Guilde (dont les niveaux sans quête urgente et les quêtes clés sans prérequis GHS), conditions spéciales (rang de chasseur, monstre chassé, quêtes cachées). Sources : Kiranico FR (cache), wikis. Respect des règles Kiranico : cache, au moins 1 s entre requêtes, usage personnel. Produit le YAML et un rapport (trouvées, non trouvées, contradictoires), montré au joueur avant la suite.

## 6. Erreurs

- Pipeline : référence inconnue, condition sans source non marquée, cycle → échec du build.
- Rang de chasseur illisible en base → vide et notification.
- Quête cochée inconnue de la base → ignorée.
- Base de jeu sans `quest_unlocks` (ancienne version) → l'écran affiche « base à mettre à jour », le reste de l'appli fonctionne.

## 7. Tests

- **Pipeline** : import des prérequis GHS et du YAML ; refus des références inconnues, des conditions sans source et des cycles ; avertissements.
- **Domaine** (cas calculés à la main) : ouverture des niveaux ; états (faite, disponible, verrouillée, à vérifier, rang vide) ; nouvellement débloquées ; proches ; chaîne ordonnée sans doublons ; raccourci qui ne coche que clés et urgentes ; monstre chassé sans les intrus.
- **Vraie base** : depuis zéro, ★1 Caravane et ★1 Guilde ouverts ; après les quêtes de la règle de ★1, ★2 ouvert ; la chaîne d'une quête de Rang G remonte jusqu'à ★1.
- **De bout en bout** : raccourci → prochaine étape ; cocher une quête → une quête apparaît en « nouvellement débloquées » ; fiche de quête « Comment la débloquer » ; tout retrouvé après redémarrage.

## Écarts d'implémentation

- L'appli lit les bases de schéma 5 et 6 ; une base 5 affiche « base à mettre à jour » dans la progression et sur les fiches de quête.
- Un niveau sans règle d'ouverture s'ouvre dès que le niveau précédent l'est (avertissement dans le rapport de build).
- Une condition non vérifiée donne toujours l'état « à vérifier », même remplie ; elle reste listée dans la chaîne tant qu'elle n'est pas remplie.
- « Proches » ne compte pas le niveau fermé comme condition manquante (sinon tout le niveau suivant y figurerait) ; « Nouvellement débloquées » et « Proches » n'affichent pas les quêtes déjà montrées en clés ou urgentes.
- « Débloque » liste aussi l'ouverture du niveau suivant quand la quête fait partie d'une règle d'ouverture.
- Le raccourci et le rang de chasseur sont validés par confirmation (raccourci) ou à la sortie du champ / sur Entrée (rang).
- Une quête est une quête d'ouverture quand elle figure dans la règle d'ouverture ★N de son lieu et qu'elle est classée ★N+1, quelle que soit sa catégorie : elle compte alors comme de niveau N partout (`effectiveLevel`, exporté en plus des fonctions prévues) et l'écran affiche « (classée ★N+1) ». Le pipeline (`is_opening_quest`) applique la même règle.
- Décisions du joueur (§1) : les catégories des quêtes 47, 105 et 193 passent à « urgente » via `category_overrides` ; six quêtes « l'une ou l'autre » portent une note `other` ; la règle de Caravane ★9 est [185, 186].
- Le panneau « Règles d'ouverture et sources » (bouton de l'en-tête) remplace un lien séparé vers les hypothèses.
- « Nouvellement débloquées » et « Proches » ne gardent que les quêtes de niveau effectif ★(niveau actuel − 1) ou ★(niveau actuel) : une quête débloquée bien plus bas n'est plus d'actualité.
- Invariant du raccourci : « J'en suis à ★N » donne toujours le niveau actuel N. Le pipeline refuse donc (erreur de build) une règle d'ouverture qui liste une quête normale (après `category_overrides`) ou d'un autre lieu, car le raccourci ne coche que les clés et urgentes du lieu ; `realDb.test.ts` vérifie l'invariant sur la vraie base.
- Dans la chaîne de déblocage, une condition qui concerne une autre quête que celle affichée est suivie de « (pour « <quête> ») » ; une condition `quest` vers une quête d'un autre lieu affiche le lieu entre parenthèses (ajout fait à l'affichage).
