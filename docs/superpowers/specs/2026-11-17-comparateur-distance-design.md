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

## Décisions du joueur après la recherche (2026-11-18)

Rapport : `docs/research/mh4u-tirs.md`, section « Décisions du joueur (2026-11-18) ». Les trois décisions changent les données (`pipeline/rules/mh4u.yaml`, `app/tests/fixtures/ranged-community.json`), le pipeline (Task 2) et le calcul (Task 4) ; la lecture des règles (Task 3) suit.

### 1. Correction du brut des fusarbalètes (`ranged_raw_correction`)

- Nouvelle constante `rules_constants.ranged_raw_correction` = `{bow: 1.0, light_bowgun: 1.3, heavy_bowgun: 1.48}`, sourcée, `estimate: true`. Lourde : 1.48 retenu par le joueur, confirmé par des mesures ; 1.5 est une variante d'autres sources. Le multiplicateur d'affichage de la lourde reste 1.5. Limiteur retiré (1.7) non modélisé.
- **Quand elle s'applique** : à la part brute (`mv`) de **chaque composante** d'un tir, selon le type de l'arme (`weapon.type`), munitions élémentaires comprises (leur part brute de 7). Jamais à l'élément (modes `attack`, `fixed`, `weapon`), jamais aux dégâts fixes (`fixed`). Arc : 1.0, sans effet.
- **Pipeline (Task 2)** : `RANGED_CONSTANT_KEYS` (Python et TypeScript) gagne `ranged_raw_correction` ; contrôle : `{bow, light_bowgun, heavy_bowgun}`, nombres > 0, source ; constante absente alors que la base a des armes à distance → échec du build.
- **Calcul (Task 4)** : brut d'une composante = `count` × attaque réelle × `mv`/100 × **`ranged_raw_correction[type de l'arme]`** × facteur critique × hitzone `shot`/100 × distance × `raw_mult` de l'enrobage × `shot_mult` × `bow_charge.raw` (arc). La marque « estimé » de cette constante ne vaut que pour les fusarbalètes (`rawCorrectionEstimate`). `ranged_star_note`, un texte affiché, ne rend aucun résultat « estimé ».
- Exemples communautaires : champ `rawCorrection` ajouté au format de `ranged-community.json` ; 5 exemples (1 arc, 3 fusarbalètes lourdes, 1 fusarbalète légère), tous reproduits.

### 2. Corrections des munitions (`ammo_corrections`)

- Nouvelle section de premier niveau de `mh4u.yaml` : `ammo_corrections: [{weapon, ammo: {libellé GHS: "N" | "N*" | null}, ref}]`. 6 entrées (`mh4u:weapon:7035` à `7040`) : Guérison NV1 retirée, Guérison NV2 et munition explosive aux capacités de Kiranico (GHS a interverti les deux colonnes).
- **Pipeline (Task 2)** : la correction s'applique à la liste lue par `parse_bowgun_ammo` (munition Dragon déjà reconnue), avant les contrôles et l'écriture de `weapon_shots` ; `null` retire la munition, une valeur remplace capacité et étoile en gardant la place, une munition ajoutée prend sa place dans l'ordre des munitions bowgun de `ranged_shots` (= ordre GHS). Contrôles (échec du build) : arme inconnue ou pas une fusarbalète, libellé absent de `ranged_shots`, valeur invalide, correction sans effet (munition retirée absente, capacité déjà égale), arme en double, source manquante.
- **Calcul (Task 4)** : aucun changement (il lit `weapon_shots`).

### 3. Plomb/Dispers. + par type de tir (`shot_mult_by_class`)

- Nouvel effet de modificateur `shot_mult_by_class: {bow?: nombre, bowgun?: nombre}` : pour un tir de cette classe, il **remplace** `shot_mult` ; `shot_groups` filtre toujours les tirs. `pellet_up` : `{shot_mult: 1.2, shot_groups: [pellet], shot_mult_by_class: {bow: 1.3}}` (grenaille × 1.2, flèches dispersées × 1.3, sourcé ; plus estimé).
- **Pipeline (Task 2)** : `EFFECT_KEYS` gagne `shot_mult_by_class` ; contrôle : dictionnaire non vide, clés `bow` / `bowgun`, nombres ; écrit tel quel dans `modifiers.effects`.
- **Calcul (Task 4)** : multiplicateur d'un modificateur retenu pour le tir = `shot_mult_by_class[classe du tir] ?? shot_mult ?? 1`.
