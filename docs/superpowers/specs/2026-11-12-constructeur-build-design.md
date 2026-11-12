# Sous-projet 6 — Constructeur de build, assembleur manuel (MH4U)

Date : 2026-11-12. Dépend des sous-projets 0 (base de jeu, `user.db`), 2 (comparateur de dégâts) et 3 (collection : état « forgée », objectifs, recettes).

Découpage décidé avec le joueur : ce sous-projet couvre l'**assembleur manuel**, la liste des talismans et les builds enregistrés. La **recherche automatique** de builds par talents et résistances devient le sous-projet 6b ; elle réutilisera cet assembleur pour afficher ses résultats.

## Objectif

Composer un build (arme, 5 pièces d'armure, talisman, joyaux) et voir immédiatement les talents actifs, les points par arbre, la défense et les résistances ; enregistrer des builds nommés ; envoyer un build au comparateur de dégâts.

## 1. Règles de calcul (module pur)

- **Composition** : arme (pour ses emplacements de joyaux), tête, torse, bras, taille, jambes, talisman (un talent principal, un second talent facultatif, 0 à 3 emplacements), joyaux placés dans les emplacements de chaque élément.
- **Points de talent** : pour chaque arbre, somme des points des pièces, du talisman et des joyaux.
- **Torse +** : une pièce qui porte des points dans l'arbre « Torse + » ne donne pas ses propres points (hors « Torse + ») ; elle recopie les points du torse, joyaux du torse compris. Chaque pièce « Torse + » recopie le torse une fois.
- **Talents actifs** : pour un seuil positif, un talent est actif quand le total de son arbre est supérieur ou égal au seuil ; pour un seuil négatif, quand il est inférieur ou égal. Par arbre, on retient le palier le plus haut atteint (positif) ou le plus bas atteint (négatif). L'absence de limite au nombre de talents actifs en MH4U est vérifiée et sourcée pendant l'implémentation ; si une limite existe, elle est appliquée et indiquée.
- **Joyaux** : un joyau de taille N consomme N emplacements d'un même élément ; la somme des tailles des joyaux d'un élément ne dépasse pas ses emplacements. Les joyaux `jp_only` ne sont pas proposés.
- **Cohérence** : pièces de profil Lame ou Artilleur (`hunter_type`, « Both » compatible avec tout) et compatibles avec le sexe choisi (`gender`, « Both » compatible avec tout). Une incohérence est signalée ; le build reste calculé.
- **Défense** : somme des défenses de base et somme des défenses maximales, affichées « base → max ».
- **Résistances** : somme des 5 pièces pour feu, eau, foudre, glace, dragon.

## 2. Écran « Builds »

- **Accès** : entrée « Builds » dans la barre latérale ; bouton « Essayer dans un build » sur la fiche d'armure (ouvre l'écran avec la pièce placée dans le build courant ou un nouveau build).
- **En-tête** : choix du build enregistré ; Nouveau, Dupliquer, Renommer, Supprimer (confirmation) ; profil Lame / Artilleur ; sexe ; interrupteur « seulement mes pièces forgées ».
- **Colonne gauche** : une ligne par emplacement (arme, tête, torse, bras, taille, jambes, talisman) :
  - sélecteur avec recherche par nom et filtre de rang (Rang Bas, Rang Haut, Rang G) ; les pièces incompatibles avec le profil ou le sexe ne sont pas proposées ;
  - points de talent de l'élément et ses emplacements ; pour chaque emplacement libre, choix d'un joyau qui tient dans la place restante ;
  - pièce non forgée : mention « non forgée », lien vers sa recette, bouton « + objectif » (état « objectif » de la collection).
- **Colonne droite** :
  - talents actifs, positifs puis négatifs (en rouge) ;
  - points par arbre avec la distance au prochain palier (« Attaque 13/15 : encore 2 ») ;
  - défense « base → max », les 5 résistances ;
  - avertissements (incohérence, élément disparu, joyau retiré) ;
  - bouton « Envoyer au comparateur ».
- **Mes talismans** : section de l'écran ; ajouter, modifier, supprimer ; un talisman = talent principal + points, second talent facultatif + points (positifs ou négatifs), 0 à 3 emplacements, nom facultatif. Le sélecteur de talisman du build puise dans cette liste.

## 3. Lien avec le comparateur

« Envoyer au comparateur » crée une nouvelle configuration du comparateur avec l'arme du build et les modificateurs correspondant aux talents actifs (via `modifiers.source_kind = 'skill'` et `modifiers.source_id`). Les talents actifs sans modificateur sont listés « ignorés par le comparateur ». Pas de lien vivant : la configuration est indépendante ensuite.

## 4. Architecture

- Données (`app/src/data/queries/builds.ts`) : pièces d'armure (talents, emplacements, résistances, défenses, profil, sexe, rang du set), joyaux et leurs talents, arbres et paliers de talents, emplacements des armes.
- Domaine pur (`app/src/domain/build.ts`) : points, Torse +, talents actifs, place des joyaux, cohérence, défense, résistances, lecture et validation du JSON enregistré.
- `app/src/domain/buildToComparator.ts` : conversion en configuration du comparateur.
- Écran : `app/src/modules/builds/` ; entrée de barre latérale ; bouton sur la fiche d'armure.
- Réglages par jeu dans `user.db` : `build.saved` (builds nommés), `build.talismans`. Aucune modification du pipeline ni de la base de jeu.

## 5. Erreurs

- Builds ou talismans illisibles en base : liste vide et notification.
- Pièce, arme ou joyau disparu de la base : emplacement vidé, avertissement sur le build.
- Joyau qui ne tient plus (pièce changée) : retiré, avec un message.
- Suppression d'un talisman utilisé : confirmation indiquant le nombre de builds touchés ; ces builds passent à « aucun talisman ».

## 6. Tests

- **Domaine** (cas calculés à la main) : somme des points ; Torse + (une et deux pièces) ; seuils positifs, négatifs, palier le plus haut ; joyaux de taille 1, 2, 3 et refus faute de place ; incohérences profil et sexe ; défense et résistances ; validation du JSON.
- **Comparateur** : talents convertis et talents ignorés.
- **Vraie base** : un build documenté par une source joueur donne les talents attendus.
- **De bout en bout** : composer un build → un talent s'active ; ajouter un talisman et l'utiliser ; « seulement mes pièces forgées » filtre ; « Envoyer au comparateur » crée la configuration ; tout est retrouvé après redémarrage.

## Écarts d'implémentation

- Limite de talents actifs (MH4U) : non établie, donc aucune limite appliquée (`MAX_ACTIVE_SKILLS = null`). Le cache Kiranico local ne contient aucune mention d'un plafond. Le manuel officiel de Capcom (https://game.capcom.com/manual/MH4U/en/page-73.html) décrit l'activation par points d'arbre sans mentionner de plafond, et le guide https://gamerguides.com/monster-hunter-4/guide/equipment/armor/armor-skills n'en parle pas non plus ; l'absence de mention n'est pas une preuve formelle. Pages consultées le 2026-11-12 (via le cache de recherche).
- Talisman : en MH4U seul le second talent peut être négatif ; le talent principal est toujours positif. Les points du talent principal sont donc limités à 1..20 (formulaire et lecture du JSON), ceux du second talent restent entiers non nuls de -20 à 20.
- « Fiche d'armure » : l'appli n'a pas de fiche d'armure ; le bouton « Essayer dans un build » (⚒) est sur chaque pièce de Collection > Armures. La pièce va dans le build courant ; s'il n'y en a pas, un nouveau build est créé avec le profil de la pièce.
- « Essayer dans un build » et profil en conflit : si le profil de la pièce est incompatible avec celui du build courant, la pièce va dans un nouveau build (avec le profil de la pièce), avec une notification ; les joyaux sont reposés selon les emplacements de la pièce (ceux qui ne tiennent plus sont retirés).
- Garde « loaded » : `useGameJson` renvoie un troisième élément `loaded`. L'écran Builds est recréé à chaque changement de jeu (clé) et reçoit `loaded` ; le nettoyage des éléments disparus attend que les builds et les talismans soient tous deux chargés. « Essayer dans un build » refuse avec une notification tant que ce n'est pas le cas, ignore les doubles clics et met en cache les données de build.
- Recette d'une pièce non forgée : affichée sous la ligne (matériaux de fabrication et d'amélioration, liens vers les fiches des objets), faute de fiche d'armure ; même présentation pour l'arme.
- « Non forgée », recette et « + objectif » valent aussi pour l'arme ; « Seulement mes pièces forgées » filtre aussi les armes et est enregistré avec les builds (`build.saved`).
- Torse + : arbre repéré par son nom anglais « Torso Up » (`mh4u:skilltree:1` dans la vraie base) ; il n'est ni compté ni affiché comme talent. Les joyaux posés sur une pièce Torse + comptent normalement.
- Rang d'une pièce : rang de son set, sinon d'après sa rareté (1–3 Rang Bas, 4–7 Rang Haut, 8 et plus Rang G) ; rang d'une arme d'après sa rareté. Un élément de rareté inconnue n'apparaît qu'avec « Tous les rangs ».
- Profil : l'arme est aussi contrôlée (arc et fusarbalètes = Artilleur, autres armes = Lame).
- Défense et résistances : une valeur inconnue (NULL) d'une pièce portée donne « — » ; la défense éventuelle de l'arme n'est pas comptée.
- Distance au prochain palier : seulement pour les totaux positifs.
- Comparateur : pour un talent lié à plusieurs modificateurs (Ténacité), celui de rang le plus bas ; un seul modificateur par groupe de cumul (rang le plus haut) ; une arme à distance n'est pas envoyée ; comparateur plein (4 configurations) : message, rien n'est envoyé.
- Messages des éléments retirés (pièce changée, élément disparu) : affichés dans les avertissements jusqu'à « Effacer les messages » ou un changement de build.
