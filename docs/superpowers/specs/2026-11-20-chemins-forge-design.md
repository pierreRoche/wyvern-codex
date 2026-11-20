# Chemins de forge : lignée cochée et choix du chemin — conception

Correctif de la collection et du suivi de farm, demandé le 2026-11-20.

## Constat

1. Cocher une arme « Forgée » ne coche rien d'autre. Or une arme qu'on ne peut obtenir que par amélioration
   prouve que l'arme précédente a été forgée.
2. Une arme peut souvent s'obtenir de deux façons : en améliorant l'arme précédente, ou en la forgeant
   directement (plus cher, mais sans consommer ni reforger l'arme précédente). Exemple : Garde des ténèbres +.
   Cela concerne 212 armes de la base. `weaponPath` (`app/src/domain/forgePath.ts`) choisit seul, sans montrer l'autre chemin :
   - si une arme précédente de la lignée est forgée, il améliore depuis la plus proche ;
   - sinon, il forge directement l'arme la plus proche de l'objectif qui a une recette de forge.

## 1. Cocher la lignée certaine

Quand on coche une arme « Forgée » (bouton « ✓ Forgée » du détail d'arme), l'appli coche aussi les armes
précédentes dont l'obtention est certaine :

- on part de l'arme cochée X ;
- tant que l'arme courante a une arme précédente et **aucune recette de forge directe** (`create` vide),
  l'arme précédente est forcément passée entre les mains du joueur : on la coche « Forgée » et on continue depuis elle ;
- on s'arrête à la première arme qui a une forge directe (elle a pu être forgée sans ses précédentes),
  ou à la racine.

Précisions :

- Une arme précédente déjà « Forgée » est laissée telle quelle. On continue quand même de remonter, pour
  compléter une lignée cochée avant ce correctif.
- Une arme précédente marquée « Objectif » passe à « Forgée » : elle a été obtenue.
- Décocher « Forgée » ne décoche rien d'autre.
- Le calcul est une fonction pure du domaine, testée seule : `certainAncestors(id, weapons, recipes): string[]`.

Exemple : Garde des ténèbres + a une forge directe, donc la cocher ne coche rien d'autre. Garde des ténèbres
n'a pas de forge directe : la cocher coche Garde de l'ombre, et on continue ainsi de remonter.

## 2. Choisir le chemin d'un objectif

### Chemins possibles

Pour un objectif d'arme non forgé, les chemins possibles sont :

- **Améliorer depuis A**, où A est l'arme forgée la plus proche dans la lignée (s'il y en a une).
  Les étapes sont les améliorations de A jusqu'à l'objectif.
- **Forger W**, pour chaque arme W de la lignée (objectif compris) qui a une recette de forge directe et
  qui est plus proche de l'objectif que A. Les étapes sont la forge de W, puis les améliorations jusqu'à l'objectif.
  On s'arrête à A : forger une arme plus éloignée que celle qu'on possède déjà n'a pas d'intérêt.

Une arme qu'on ne peut obtenir ni par forge ni depuis une arme forgée garde le comportement actuel : on part
de la racine, avec la mention « matériaux incomplets ».

### Choix par défaut

Le choix par défaut reste celui d'aujourd'hui :

- s'il y a une arme forgée dans la lignée, on améliore depuis elle ;
- sinon, on forge l'arme forgeable la plus proche de l'objectif.

### Choix mémorisé

- Le détail d'arme (collection) d'un objectif liste **tous** les chemins possibles quand il y en a plus d'un.
  Chaque chemin a son libellé, ses étapes, ses matériaux et son total en zennys.
  - Le chemin retenu est sélectionné par un bouton radio ; on peut en sélectionner un autre.
  - Avec un seul chemin, l'affichage reste celui d'aujourd'hui.
- Le choix est enregistré par objectif dans un réglage du jeu, la clé `forge.pathChoices` (dans `GAME_SETTING_KEYS`).
  - Format JSON : `{ [goalId]: "upgrade:<idA>" | "create:<idW>" }`.
  - Choisir le chemin par défaut retire l'entrée de l'objectif.
- Un choix devenu impossible est ignoré, et le chemin par défaut s'applique. C'est le cas quand l'arme
  de départ n'est plus forgée ou ne fait plus partie des chemins possibles. L'entrée n'est pas effacée
  automatiquement : elle reprend effet si le chemin redevient possible.
- Un JSON illisible vaut « aucun choix » (même tolérance que les autres réglages).
- La liste de courses (`goalShopping`), donc la collection et le suivi de farm, utilise le chemin choisi.

### Domaine

Dans `forgePath.ts` :

- `weaponPathOptions(goalId, weapons, recipes, progress): PathOption[]`, où
  `PathOption = { key: string; path: ForgePath }`. Le premier élément est le chemin par défaut.
- `weaponPath(goalId, weapons, recipes, progress, choice?: string)` renvoie le chemin dont la clé vaut `choice`
  s'il existe, sinon le chemin par défaut.
  - Sans `choice`, le résultat est identique à aujourd'hui (non-régression).
- `goalShopping(data, armor, progress, choices?)` reçoit les choix et les transmet.

Une fonction pure lit et écrit le JSON des choix : `parsePathChoices(raw): Map<string, string>`.

## Hors périmètre

- Les armures : une pièce d'armure n'a qu'une recette de forge.
- La comparaison automatique « chemin le moins cher » : c'est le joueur qui choisit.

## Tests

- **Unitaires `certainAncestors`** :
  - une arme sans forge directe remonte jusqu'à la première arme forgeable ;
  - une arme avec une forge directe ne remonte rien ;
  - la racine est atteinte ;
  - un cycle de données ne bloque pas.
- **Unitaires `weaponPathOptions` / `weaponPath`** :
  - deux chemins (améliorer depuis A / forger l'objectif) ;
  - les forges plus éloignées que A sont exclues ;
  - le chemin par défaut est identique à l'ancien comportement ;
  - un choix valide est appliqué ;
  - un choix invalide retombe sur le chemin par défaut.
- **Unitaires `goalShopping`** : le choix change la liste de courses.
- **Base réelle** : Garde des ténèbres + avec Garde des ténèbres forgée propose deux chemins
  (60 000 z en amélioration, 90 000 z en forge directe).
- **E2E collection** :
  - cocher une arme sans forge directe coche ses précédentes certaines ;
  - pour un objectif à deux chemins, choisir l'autre chemin change le total affiché et la liste de courses ;
  - le choix survit à un redémarrage.
