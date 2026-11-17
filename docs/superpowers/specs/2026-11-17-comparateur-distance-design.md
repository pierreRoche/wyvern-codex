# Sous-projet 8 — Comparateur : arcs et fusarbalètes (MH4U)

Date : 2026-11-17. Dépend du sous-projet 2 (comparateur de dégâts, corps à corps) et du sous-projet 6 (envoi d'un build au comparateur).

## Objectif

Étendre le comparateur de dégâts aux arcs, fusarbalètes légères et fusarbalètes lourdes : choisir une munition (fusarbalète) ou un niveau de charge et un enrobage (arc), et comparer les dégâts d'un tir complet par partie du monstre, y compris face à une arme de corps à corps.

## 1. Données

### Déjà dans la base

- Armes : `weapons.extra` contient pour l'arc `charges` (ex. « Rapid L1|Rapid L1|Rapid L2|Spread L2* ») et `coatings`, et pour les fusarbalètes `ammo` (munitions et capacités), `rapid_fire`, `recoil`, `reload_speed`, `deviation`.
- Hitzones : `monster_hitzones.shot` (arme à feu) et colonnes élémentaires.

### Recherche (première tâche du plan, point d'arrêt joueur)

À établir et sourcer, avec la mention « estimé » quand une valeur est incertaine :
- **Munitions** : pour chaque munition des fusarbalètes (Normal 1–3, Perforante 1–3, Grenaille 1–3, Explosive 1–3, Fragmentation 1–3, élémentaires, Tranchante, Wyvernfeu le cas échéant…) : valeur de base, type (brut, élémentaire, fixe, mixte), nombre d'impacts par défaut, élément.
- **Arc** : valeur de chaque type de tir (Rapide, Dispersion, Perçant, et leurs niveaux) par niveau de charge, multiplicateur de charge.
- **Enrobages** : effet de chaque enrobage sur les dégâts (puissance, élément…).
- **Distance critique** : multiplicateur en distance critique et hors distance critique.
- **Talents et modificateurs** qui s'appliquent au tir (Normal+, Perforant+, Grenaille+, Tireur d'élite, bonus d'arc…), ajoutés aux modificateurs existants du comparateur avec leur portée (corps à corps, distance, ou les deux).

### Stockage

- Nouvelles sections dans `pipeline/rules/mh4u.yaml`, même format que les valeurs de mouvement (source, « estimé »).
- Base de jeu schéma v8 : tables `ranged_shots` (munitions de fusarbalète et tirs d'arc), `ranged_coatings`, constantes de tir dans `rules_constants`.
- Contrôles : valeur sans source, munition ou tir d'arc d'une arme absent des règles → échec du build.

## 2. Calcul (module pur)

- **Brut d'un impact** : attaque affichée ÷ multiplicateur d'affichage × valeur du tir ÷ 100 × hitzone `shot` de la partie × modificateurs (affinité et coups critiques, distance critique, enrobage, talents).
- **Élémentaire** : élément du tir ou de l'arme × hitzone élémentaire, avec les règles élémentaires du sous-projet 2 (diviseur, plafond).
- **Fixe** : valeur fixe, sans hitzone, comme les dégâts fixes déjà gérés.
- **Tir complet** : impact × nombre d'impacts (hypothèse modifiable par configuration ; défaut issu des règles).
- Mêmes règles communes que le corps à corps : multiplicateur de défense, ordre des multiplications, état du monstre.
- Distance critique supposée atteinte ; une case « hors distance critique » applique le multiplicateur réduit.

## 3. Écran

- Le comparateur garde son écran : monstre, état, jusqu'à 4 configurations, tableau des dégâts par partie.
- Configuration avec une fusarbalète : choix de la munition parmi celles de l'arme (avec capacité), nombre d'impacts.
- Configuration avec un arc : niveau de charge parmi ceux de l'arc (type de tir associé), enrobage parmi ceux de l'arc.
- Dans les deux cas : case « hors distance critique » ; talents et objets limités à ceux qui s'appliquent au tir.
- Résultats : dégâts d'un tir complet par partie, avec la mention « par tir complet : N impacts » ; marque « estimé » comme pour le corps à corps.
- Assembleur de build : « Envoyer au comparateur » accepte désormais les arcs et fusarbalètes.

## 4. Architecture

- Pipeline : règles de tir dans `mh4u.yaml`, tables v8, contrôles, `LIRE_LES_DONNEES.md`. L'appli accepte les bases v5 à v8 ; sur une base sans les tables de tir, les armes à distance affichent « base à mettre à jour » dans le comparateur.
- Appli : lecture des règles de tir avec les règles du comparateur ; calcul pur `app/src/domain/rangedDamage.ts` réutilisant les fonctions communes du calcul existant ; colonne de configuration étendue ; format enregistré des configurations étendu de façon compatible ; envoi depuis l'assembleur autorisé pour les armes à distance.

## 5. Erreurs

- Munition ou charge absente de l'arme (changement d'arme) : retour à la première disponible, avec un message.
- Valeur estimée : marque « estimé ».
- Configuration enregistrée ancienne : lue sans changement.
- Base sans tables de tir : « base à mettre à jour » pour les armes à distance, le reste du comparateur fonctionne.

## 6. Tests

- **Pipeline** : import, sources obligatoires, références inconnues refusées.
- **Calcul** (cas faits à la main, dont 2 ou 3 recalculés depuis une source communautaire) : Normal 2 sur une partie ; Perforante 3 avec 3 impacts ; Grenaille ; tir d'arc avec enrobage de puissance ; distance critique on/off ; munition élémentaire ; Explosive à dégâts fixes.
- **Vraie base** : une fusarbalète et un arc réels donnent des dégâts identiques au calcul manuel.
- **De bout en bout** : fusarbalète + munition → résultats ; changer le nombre d'impacts ; arc et épée longue côte à côte ; envoyer un build d'arc depuis l'assembleur ; tout retrouvé après redémarrage.
