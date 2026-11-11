# Sous-projet 2 — Comparateur de dégâts (MH4U, armes de corps à corps)

Date : 2026-11-10. Dépend du sous-projet 0 (base de jeu, squelette) et réutilise les mécanismes du sous-projet 1 (requêtes typées, domaine pur, réglages JSON par jeu).
Contrat des données : `pipeline/schema/LIRE_LES_DONNEES.md`.

## Objectif

Répondre à la question du joueur : « avec telle arme, tels talents et tels bonus, combien de dégâts je fais en moyenne sur chaque partie de ce monstre ? », pour comparer de 1 à 4 configurations côte à côte.

Cas d'usage de référence : contre un Tetsucabra féroce (faible à la glace et à la foudre), comparer une volto-hache glace moins puissante (Casca Daora : 648 d'attaque affichée, glace 310, +5 % d'affinité, fiole Impact) à une volto-hache eau plus puissante (Galvanisecte : 792 d'attaque affichée, eau 300, fiole Élément), avec leur tranchant, leur fiole et les mêmes talents.

## Périmètre

- **Dans ce sous-projet** : les 11 types d'armes de corps à corps (grande épée, longue épée, épée et bouclier, lames doubles, marteau, corne de chasse, lance, lancecanon, morpho-hache, volto-hache, insecto-glaive) — noms de la version française : la volto-hache est la lame chargée (`charge_blade`), la morpho-hache est la `switch_axe`, avec leur mécanique principale ; un **combo de référence** par type d'arme ; talents, objets, repas et talents Félyne en cases à cocher ; monstre + état ; configurations nommées.
- **Hors périmètre** (roadmap) : arcs et fusarbalètes ; choix du coup exact parmi tous les coups ; multiplicateur de défense de la quête ; remplissage des talents depuis un build d'armure (sous-projet 6 : il remplira les cases d'une configuration).

## 1. Données de règles (pipeline)

Fichier versionné `pipeline/rules/mh4u.yaml`, chargé et validé par un nouveau module du pipeline, écrit dans la base de jeu (tables prévues par les fondations : `rules_constants`, `motion_values`, `modifiers` ; schéma v4 pour les colonnes ou tables manquantes). Chaque valeur porte un commentaire de **source** ; une valeur non confirmée porte un drapeau `estimate: true`.

Contenu :

- **Constantes** (`rules_constants`) :
  - multiplicateur d'affichage par type d'arme (attaque affichée = attaque réelle × multiplicateur ; ex. volto-hache 3,6, morpho-hache 5,4) ; élément affiché = élément réel × 10 ;
  - multiplicateurs de tranchant brut et élément pour chaque couleur (rouge, orange, jaune, vert, bleu, blanc, violet) ;
  - bonus de coup critique (+25 %) et malus d'affinité négative (−25 %) ;
  - seuil de hitzone d'Exploitation des faiblesses.
- **Mécaniques d'armes** (options de configuration) : fiole de morpho-hache (selon le type de fiole de l'arme), fiole de volto-hache (Impact ou Élément), extrait rouge de l'insecto-glaive, jauge de la longue épée, obus de la lancecanon (dégâts fixes). Chaque option a un libellé FR, les types d'armes concernés, une condition éventuelle sur l'arme (type de fiole, type d'obus) et un effet chiffré.
- **Combos de référence** (`motion_values`) : un combo par type d'arme de corps à corps (nom FR, valeur de chaque coup, type de dégâts tranchant ou contondant par coup). Le format accepte déjà la liste complète des coups (étape « coup exact » ultérieure).
- **Modificateurs** (`modifiers`) : talents, objets (Démoniaque, Méga démoniaque, Charme et Griffe de puissance, Graine de puissance, Poudre démoniaque…), repas (Attaque +), talents Félyne liés aux dégâts. Chaque modificateur a :
  - un **effet** (addition d'attaque réelle, multiplicateur d'attaque, affinité, multiplicateur ou addition d'élément, niveaux de tranchant, éveil) ;
  - un **groupe de cumul** : dans un même groupe, seul le plus fort s'applique (un seul démoniaque, un seul niveau d'un même talent…) ; des bonus cumulables sont dans des groupes différents ;
  - pour un talent, l'identifiant du talent existant dans la base.
- **Validation au build** : un combo pour chacun des 11 types ; des multiplicateurs pour chaque couleur ; tout modificateur de talent pointe vers un talent existant ; aucune valeur sans source.
- **Recherche des chiffres** : pendant l'implémentation, sur des sources publiques (wikis, Kiranico, tableurs communautaires), avec la source citée. Les valeurs introuvables ou non vérifiables sont marquées `estimate` et signalées.

## 2. Moteur de dégâts (`app/src/domain/damage.ts`, pur)

Entrées : l'arme (type, attaque réelle, affinité, éléments avec drapeau éveil, barre de tranchant), la configuration (couleur de tranchant, option de mécanique, modificateurs cochés), les hitzones du monstre pour l'état choisi, les règles.

1. **Modificateurs** (`modifierStack.ts`) : règles de cumul appliquées ; résultat : attaque réelle finale ((attaque de base + additions) × multiplicateurs, ordre du calculateur MH4U-Tool), multiplicateurs d'élément des talents plafonnés à ×1,2, affinité, élément, niveaux de tranchant ; liste des modificateurs retenus et écartés avec la raison.
2. **Tranchant** : par défaut la meilleure couleur disponible (y compris les niveaux ajoutés par les talents) ; le joueur peut choisir une couleur plus basse ; une couleur absente de la barre est refusée. Arme sans tranchant connu : pas de multiplicateur, mention « tranchant inconnu ».
3. **Élément** : un élément « éveil » ne compte qu'avec le talent Éveil ; une arme à deux éléments compte la moyenne des deux ; un « élément » de statut (poison, paralysie, sommeil, explosion) ne fait pas de dégâts élémentaires et est ignoré du calcul.
4. **Par partie**, avec la valeur moyenne d'un coup du combo de référence :
   - brut = attaque × valeur du coup × tranchant brut × (1 + affinité effective × 0,25 si positive, ou × −0,25 si négative) × hitzone du type de dégâts ÷ 100, Point faible (Exploitation des faiblesses) ajoutant, dans MH4U, +5 à la hitzone brute quand elle atteint le seuil de 45 (et non de l'affinité comme dans les jeux suivants) ;
   - élément = élément × tranchant élément × hitzone élémentaire ÷ 100 × multiplicateur de la mécanique éventuelle ;
   - total = brut + élément ; les dégâts fixes (obus) s'ajoutent sans hitzone.
5. **Sortie** : pour chaque partie, brut, élément, total, affinité effective ; plus le détail des modificateurs. Les dégâts sont **hors défense de quête**, « par coup moyen du combo de référence », sans recharge de tranchant simulée : ces limites sont affichées.

## 3. Écran Comparateur

- **Accès** : entrée « Comparateur » dans la barre latérale ; bouton « Comparer sur ce monstre » sur la fiche monstre (ouvre le comparateur avec ce monstre).
- **En haut** : choix du monstre (recherche) et de son état (Normal, Enragé…).
- **Configurations** : de 1 à 4 colonnes. Chacune : nom modifiable ; arme (recherche limitée aux armes de corps à corps, affichage des valeurs en jeu et de la conversion en réel) ; tranchant (barre de couleur, la meilleure présélectionnée) ; option de l'arme si elle en a ; talents, objets, repas et talents Félyne à cocher, rangés par groupes repliables (cocher un modificateur décoche l'autre du même groupe de cumul) ; boutons Dupliquer, Supprimer, Enregistrer sous… (configuration nommée), Charger….
- **Résultats** : tableau une ligne par partie, une colonne par configuration ; chaque case affiche le total par coup et, en petit, brut + élément ; meilleure configuration de chaque partie surlignée ; clic sur une case : détail du calcul ; dernière ligne « Moyenne des parties ».
- **Mémorisation** : la comparaison en cours est retrouvée au redémarrage ; les configurations nommées sont gardées par jeu dans `user.db` (même mécanisme de réglages JSON que le sous-projet 1), en ne référençant que des identifiants stables (arme, modificateurs).

## 4. Architecture

- `pipeline/rules/mh4u.yaml` + module de chargement et de validation ; schéma v4.
- `app/src/data/queries/damageRules.ts` (règles, modificateurs, combos, options) et `app/src/data/queries/weapon.ts` (statistiques d'une arme, tranchant décodé).
- `app/src/domain/damage.ts` et `app/src/domain/modifierStack.ts` (purs).
- `app/src/modules/comparator/` (écran, colonnes, tableau).
- Réglages : clés JSON par jeu dans `user.db` pour la comparaison en cours et les configurations nommées.

## 5. Erreurs

- Arme ou modificateur introuvable dans une configuration enregistrée (données mises à jour) : colonne « arme introuvable » ; modificateurs inconnus ignorés avec notification.
- Arme sans tranchant connu : calcul sans multiplicateur de tranchant, mention affichée.
- Valeurs de règles `estimate` utilisées : badge « estimation » sur la colonne.
- Monstre sans hitzone : message « hitzones inconnues ».
- Réglages illisibles : valeurs par défaut et notification (comme le sous-projet 1).

## 6. Tests

- **Moteur** : cas calculés à la main pour chaque étape (attaque réelle, tranchant, critique positif et négatif, Exploitation des faiblesses, éveil, double élément, fiole, obus, cumul des modificateurs) ; le cas réel Casca Daora contre Galvanisecte sur le Tetsucabra féroce, vérifié une fois à la main.
- **Pipeline** : validation du fichier de règles (sources, groupes cohérents, combo pour les 11 types), schéma v4.
- **Requêtes** : sur la base de test, enrichie d'une arme à fiole et d'une arme à deux éléments.
- **Vraie base** : les 11 types de corps à corps ont un combo ; le tranchant se décode pour toutes les armes de corps à corps.
- **De bout en bout** : choisir un monstre et deux armes et voir le tableau ; dupliquer une configuration ; enregistrer puis recharger une configuration nommée ; comparaison retrouvée après redémarrage.

## Écarts d'implémentation

Constatés pendant la réalisation (détails dans les rapports de tâche) :

- **Exploitation des faiblesses** : dans MH4U, c'est un bonus de +5 de hitzone sur une partie dont la valeur est ≥ 45, et non un bonus d'affinité (constante `weakness_exploit` = `{threshold: 45, hitzone_add: 5}`).
- **Ordre de calcul de l'attaque**, d'après MH4U-Tool : (valeur affichée ÷ multiplicateur de l'arme + somme des `attack_add`) × produit des `attack_mult`.
- **Élément des armes à deux emplacements** : le dégât d'élément est la somme des éléments de dégâts divisée par le nombre d'emplacements de l'arme, statut compris (les lames doubles alternent les éléments d'un coup à l'autre ; ex. Casseurs Megiddo : feu 410 + poison).
- **Plafond élémentaire** : le produit des multiplicateurs d'élément des modificateurs est plafonné à ×1,2 (constante `element_mult_cap`) ; le multiplicateur de fiole s'applique par-dessus.
- **Valeurs corrigées par la recherche** : Œil critique +2 / +3 = 15 % / 20 % d'affinité ; jauge rouge de l'épée longue ×1,3 ; Démoniaque +5 et Méga-démoniaque +7 ; les repas d'attaque sont dans le groupe `demondrug` (pas de cumul avec les potions).
- **Correction de données** : la barre de tranchant +1 de l'Emperor's Speech (mh4u:weapon:7324) avait 8 valeurs ; corrigée dans `pipeline/corrections/mh4u.yaml` d'après Kiranico.
- **Valeurs en estimation** : 16 (11 modificateurs, 5 options) : Force latente 1–2, Adrénaline, Ténacité 1–2, repas d'attaque petit/moyen/grand, Charme et Griffe de puissance, Graine de puissance, jauge rouge + jauge pleine de l'épée longue, obus du lancecanon, trois options de la volto-hache (fiole Impact, fiole Élément, bouclier chargé).
- **Modificateurs écartés faute de source chiffrée** : Poudre démoniaque, talents des Félyns.
- **Mécaniques non modélisées** : explosions de fioles de la volto-hache (options marquées estimation, dégâts sous-estimés), Artillerie.
- **Enregistrement** : champ de nom intégré à la colonne (et non une boîte de dialogue).
- **Modificateurs inconnus** : l'avertissement s'affiche dans la colonne de la configuration, à la place d'une notification.
