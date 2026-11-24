# Tableaux Armes et Armures : filtres et tri — conception

Demande du 2026-11-24. Les pages « Armes » et « Armures » de la barre latérale (aujourd'hui `EntityList` :
une liste de noms et un champ texte) deviennent des tableaux filtrables et triables. Les autres catégories
(monstres, objets, quêtes, talents) ne changent pas.

## Tableau des armes

Colonnes :

| Colonne | Contenu |
|---|---|
| Nom | `name_fr` |
| Type | libellé de `WEAPON_TYPE_LABELS` |
| Rareté | `rarity` |
| Attaque | `attack` (valeur affichée en jeu) |
| Affinité | `affinity` en %, signé (« +10 % », « −20 % », « 0 % ») |
| Élément | chaque élément ou statut : « Feu 200 », « (Glace 300) » s'il est à éveiller ; plusieurs séparés par « · » ; « — » sinon |
| Emplacements | `slots` en ◯ sur 3 (« ◯◯– ») |
| État | « ✓ » forgée, « ★ » objectif, vide sinon (même progression que la collection) |

Filtres :

- **Type d'arme** : choix multiple parmi les 14 types (aucun coché = tous).
- **Rareté** : min et max (1 à 10).
- **Élément / statut** : Tous, Aucun (brut), Feu, Eau, Foudre, Glace, Dragon, Poison, Paralysie, Sommeil,
  Explosion. Une arme correspond si l'un de ses éléments (actif ou à éveiller) est celui choisi.
- **Mes armes** : Toutes, Forgées, Objectifs, Finales (`is_final = 1`).

Tri (menu « Trier par » + bouton de sens ↑/↓) :

- **Nom** (ordre alphabétique français).
- **Rareté**.
- **Dégâts bruts** : attaque réelle = `attack / display_multiplier[type]` (règle de la base déjà utilisée
  par le comparateur). La colonne affiche toujours l'attaque du jeu.
- **Dégâts élémentaires** : valeur de l'élément choisi dans le filtre, sinon la plus forte valeur de l'arme.
  À valeur égale, un élément actif passe avant un élément à éveiller. Les armes sans élément vont toujours en bas.
- **Affinité**.
- **Emplacements**.

## Tableau des armures

Colonnes :

| Colonne | Contenu |
|---|---|
| Nom | `name_fr` |
| Partie | Tête, Torse, Bras, Taille, Jambes (`slot`) |
| Rareté | `rarity` |
| Défense | « base → max » |
| Feu, Eau, Foudre, Glace, Dragon | résistances, signées |
| Total | somme des résistances cochées ; visible seulement avec le tri « Défense élémentaire » |
| Points | points du talent filtré ; visible seulement si un talent est filtré |
| Emplacements | ◯ sur 3 |
| Talents | résumé « Expert +3, Tranchant +1 » (points décroissants) |
| État | « ✓ » forgée, « ★ » objectif |

Filtres :

- **Partie** : choix multiple (aucune cochée = toutes).
- **Rareté** : min et max.
- **Lame / Tireur** : Tous, Lame, Tireur. Les pièces `hunter_type = 'Both'` restent toujours visibles.
- **Résistance** : élément (aucun, ou l'un des cinq) et valeur minimale (1 par défaut) ; garde les pièces
  dont la résistance à cet élément est ≥ la valeur.
- **Talent** : arbre de talent choisi dans une liste avec recherche ; garde les pièces qui ont des points
  positifs dans cet arbre.
- **Mes armures** : Toutes, Forgées, Objectifs.

Tri :

- **Nom**, **Rareté**, **Emplacements**.
- **Défense** : défense max.
- **Défense élémentaire** : on coche un ou plusieurs éléments ; tri sur la somme des résistances cochées
  (colonne « Total »). Tous cochés par défaut.
- **Points du talent** : proposé seulement si un talent est filtré ; devient le tri par défaut (décroissant)
  quand on choisit un talent.

## Commun

- Le champ « Filtrer… » sur le nom est conservé (même normalisation que la recherche).
- Cliquer sur un en-tête de colonne triable trie sur cette colonne ; recliquer inverse le sens. Le menu
  « Trier par » reflète le même état.
- Départage : rareté décroissante, puis nom.
- Sens par défaut : décroissant pour les nombres, croissant pour le nom.
- Compteur « N résultats » et bouton « Réinitialiser » (filtres et tri par défaut).
- Cliquer sur le nom ouvre la fiche.
- Les objets JP-only restent masqués selon le réglage existant.
- Filtres et tri mémorisés par jeu dans deux réglages : `lists.weaponTable` et `lists.armorTable`
  (JSON, lus avec un parseur tolérant : une valeur invalide revient aux valeurs par défaut).

## Architecture

- `app/src/data/queries/gearTables.ts` : `loadWeaponRows(db, showHidden)` et `loadArmorRows(db, showHidden)`
  (une requête chacune ; talents des armures en une requête groupée ; multiplicateurs d'affichage lus dans la
  règle `display_multiplier`).
- `app/src/domain/gearTable.ts` : types `WeaponRow`, `ArmorRow`, `WeaponTableState`, `ArmorTableState`,
  valeurs par défaut, parseurs, et fonctions pures `filterWeapons`, `sortWeapons`, `filterArmor`, `sortArmor`.
- `app/src/modules/gear/GearTable.tsx` : tableau générique (colonnes, en-têtes triables, lignes).
- `app/src/modules/gear/WeaponTablePage.tsx` et `ArmorTablePage.tsx` : filtres + tableau.
- `App.tsx` : la route liste de `weapon` et `armor` affiche ces pages au lieu d'`EntityList`.

## Tests

- Unitaires : filtres (chaque critère), tris (brut réel entre types, élément actif/éveil, armes sans élément
  en bas, somme des résistances cochées, points du talent), départage, parseurs d'état.
- Requêtes sur la base de test et la base réelle (nombre de lignes, multiplicateurs présents).
- e2e : armes filtrées par rareté et élément puis triées ; armures filtrées par talent avec la colonne
  Points ; état mémorisé au redémarrage ; clic sur un nom ouvre la fiche.
