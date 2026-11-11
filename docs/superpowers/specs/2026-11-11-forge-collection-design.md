# Sous-projet 3 — Arbres de forge et collection (MH4U)

Date : 2026-11-11. Dépend du sous-projet 0 ; réutilise la fiche objet (« Où l'obtenir ») du sous-projet 1. Prépare les sous-projets 4 (suivi de farm) et 6 (constructeur de build).
Contrat des données : `pipeline/schema/LIRE_LES_DONNEES.md`.

## Objectif

Suivre sa collection d'armes et d'armures : voir les arbres d'amélioration des armes comme en jeu, cocher ce qui est forgé, marquer des objectifs, connaître le chemin et les matériaux pour chaque objectif, et la progression en %.

## Périmètre

- **Armes** : les 14 types, arbres d'amélioration en graphe horizontal, états « forgée » et « objectif ».
- **Armures** : pièces regroupées par set, états « forgée » et « objectif », filtrées par profil (Lame / Artilleur / les deux ; homme / femme).
- **Objectifs** : chemin depuis la dernière arme forgée de la lignée, matériaux et zennys ; liste de courses de tous les objectifs.
- **Hors périmètre** : « où obtenir » chaque matériau manquant de la liste de courses au-delà du lien vers la fiche objet (sous-projet 4) ; joyaux et talismans (sous-projet 6).

## 1. Données (pipeline, schéma v5)

- **Recettes d'armure** : importées depuis GHS (`components`, lignes dont l'objet créé est une armure) dans une table commune `recipes(entity_id, kind, item_id, quantity)` (`kind` : `create` / `upgrade`, comme pour les armes). Les recettes d'armes y sont aussi écrites ; `weapon_recipes` reste en place sans changement pour ne rien casser. Coût en zennys : `weapons.creation_cost` / `upgrade_cost` (existants) et une colonne équivalente pour les armures si GHS la fournit.
- **Sets d'armure** : nouvelle table `armor_sets(id, name_fr, name_en, rank, hunter_type, rarity)` et colonne `armor.set_id`. Le regroupement et le nom français viennent de Kiranico FR (pages de sets d'armure de MH4U), en cache, une requête par seconde au plus, comme les autres pages Kiranico. Corrections possibles dans `pipeline/corrections/mh4u.yaml` (forcer le set d'une pièce).
- **Validation au build** : chaque pièce d'armure a un set ou est signalée dans le rapport ; les pièces d'un set ont un seul type de chasseur.
- **Arbres d'armes** : déjà en base (`weapons.parent_id`) ; une arme peut aussi se créer directement en milieu d'arbre (recette `create`).
- **Progression perso** : table existante `progress(entity_id, state, updated_at)` de `user.db`, sans migration. `state` ∈ `forged`, `goal` ; absence de ligne = ni l'un ni l'autre. Identifiants stables (`mh4u:weapon:…`, `mh4u:armor:…`). Le profil d'armure (type de chasseur, sexe) est un réglage JSON par jeu.

## 2. Logique (modules purs)

- **Mise en page des arbres** (`forgeLayout.ts`) : armes d'un type groupées par arme racine ; chaque arme reçoit une colonne (profondeur) et une ligne (les branches s'empilent sous leur parent) ; sortie : positions et liens.
- **Chemin d'un objectif** (`forgePath.ts`) :
  1. remonter depuis l'objectif jusqu'à la dernière arme **forgée** de sa lignée ; le chemin est la suite des améliorations depuis celle-ci ;
  2. sans arme forgée dans la lignée, partir de l'**arme créable directement** (recette `create`) la plus proche de l'objectif ;
  3. sortie : étapes (créer / améliorer), matériaux et zennys de chaque étape, total cumulé ;
  4. une armure en objectif : une étape, sa recette de création.
- **Liste de courses** (`shoppingList.ts`) : total des matériaux et zennys de tous les objectifs ; une étape commune à plusieurs objectifs n'est comptée qu'une fois.
- **Progression** (`collectionStats.ts`) : par type d'arme et au total, armes forgées / armes visibles ; par set et au total, pièces forgées / pièces du profil. Le contenu japonais masqué n'est pas compté, sauf s'il est affiché.
- **États** : cocher « forgée » sur un objectif le fait passer en forgée (il quitte les objectifs) ; décocher « forgée » ne modifie pas les armes dérivées.

## 3. Écrans

- **Accès** : entrée « Collection » dans la barre latérale (onglets Armes / Armures) ; sur la fiche d'une arme, boutons « Forgée », « Objectif » et « Voir dans l'arbre ».
- **Armes** : puces par type d'arme avec leur %, % global ; arbres du type choisi en graphe horizontal (une case par arme : nom, rareté, attaque ; verte si forgée, dorée si objectif ; liens vers ses améliorations) ; clic sur une case : panneau avec Forgée / Objectif / Fiche et, pour un objectif, le chemin et les matériaux ; défilement horizontal ; champ « Chercher une arme » qui centre l'arbre sur l'arme.
- **Armures** : profil (Lame / Artilleur / les deux ; homme / femme) mémorisé par jeu, % global ; sets regroupés par rang (Inf. / Sup. / G), une ligne par set : nom, pièces en cases (✓ forgée, ★ objectif), % du set.
- **Liste de courses** : panneau accessible depuis la collection ; total des matériaux (liens vers leur fiche, donc vers « Où l'obtenir ») et des zennys de tous les objectifs.
- **Mémorisation** : progression et profil dans `user.db`, conservés lors des mises à jour.

## 4. Architecture

- Pipeline : import des recettes d'armure, récupération et rattachement des sets Kiranico, schéma v5.
- Requêtes typées (`app/src/data/queries/`) : `forge.ts` (armes d'un type avec parent, rareté, attaque, recettes), `armorSets.ts` (sets et pièces avec type de chasseur et sexe), `progress.ts` (lecture et écriture des états).
- Domaine pur (`app/src/domain/`) : `forgeLayout.ts`, `forgePath.ts`, `shoppingList.ts`, `collectionStats.ts`.
- Écrans (`app/src/modules/collection/`) : graphe, liste des sets, panneau de détail, liste de courses ; boutons sur la fiche d'arme.

## 5. Erreurs

- Progression vers un identifiant disparu : ignorée dans les %, conservée en base.
- Arme ou pièce sans recette : « recette inconnue » ; l'objectif est marqué « matériaux incomplets ».
- Échec d'écriture de la progression : notification, la case revient à son état précédent.
- Pièce d'armure sans set : groupe « Sans set ».

## 6. Tests

- **Pipeline** : recettes d'armure importées, sets rattachés, validation, schéma v5 ; vraie base : chaque pièce non japonaise a un set, hors les 26 pièces tolérées (voir Écarts) ; les sets Rathalos ont une version Lame et une version Artilleur.
- **Domaine** : mise en page (branches, profondeur) ; chemin avec et sans arme forgée, création en milieu d'arbre ; liste de courses sans double compte ; % selon le profil.
- **Requêtes** : base de test enrichie d'un petit arbre avec une branche et d'un set Lame et Artilleur.
- **De bout en bout** : cocher une arme et voir le % changer ; marquer un objectif et voir le chemin et la liste de courses ; filtrer les armures par profil ; tout retrouver après un redémarrage.

## Écarts d'implémentation

- **Noms de sets** : les blocs Kiranico n'ont pas de nom ; il est déduit des noms des pièces (suffixe commun en français, préfixe commun en anglais). 18 noms ont été corrigés à la main dans `pipeline/corrections/mh4u.yaml`.
- **Rang des sets** : déduit de la rareté (1 à 3 : bas rang ; 4 à 7 : haut rang ; 8 et plus : rang G).
- **Pièces sans set** : 26 pièces non japonaises absentes de la page Kiranico des sets sont tolérées et regroupées sous « Sans set ».
- **Recettes d'amélioration** : l'arme parente, listée comme matériau par GHS, est exclue des recettes. 21 armes (dont l'Épée découpeuse 5003 et la Lame ravageuse 5005) ont leur amélioration stockée par GHS comme recette `create` listant le parent, avec `upgrade_cost` NULL et le prix dans `creation_cost` : le pipeline les range en `upgrade` (parent retiré) et déplace le prix vers `upgrade_cost` (`weapon_recipes` reste fidèle à la source).
- **Racines d'événement sans recette** : 3 armes racines (5575, 5963, 5965) n'ont aucune recette de création ; leur chemin est signalé « matériaux incomplets ».
- **Armes améliorées depuis une autre arme que leur parent d'arbre** (5257, 5694, 7098, 7303) : laissées telles quelles.
- **Prix de forge d'une armure** : `items.buy` GHS de l'objet de même numéro.
- **Contrôleur de progression** : écritures ordonnées par élément, retour arrière fiable en cas d'échec, modifications ignorées tant que la progression n'est pas chargée.
- **Centrage de l'arbre** : uniquement sur recherche ou focus, pas à chaque sélection.
- **Objectifs sur pièces masquées** : un objectif posé sur une pièce masquée par le profil compte toujours dans la liste de courses (un objectif reste un objectif).
