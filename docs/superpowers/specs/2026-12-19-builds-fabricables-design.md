# Recherche de builds : pièces fabricables et exclusivités d'événement — design

Date : 2026-12-19. Statut : design validé par le joueur en conversation ; règles des matériaux et joyaux sans recette corrigées avec son accord pendant l'implémentation (mesure sur la vraie base : 184 des 368 pièces « événement » l'étaient à tort).

## Objectif

La recherche de builds propose aujourd'hui des pièces d'armure de monstres que le joueur n'a pas encore débloqués, et des pièces dont les matériaux ne s'obtiennent que dans des quêtes d'événement. Deux filtres règlent ça :

1. **« Seulement ce que je peux fabriquer (selon Progression) »** : écarte les pièces et joyaux dont un matériau ne s'obtient dans aucune quête déjà débloquée.
2. **« Exclure les pièces d'événement »** : écarte les pièces et joyaux dont un matériau ne s'obtient que dans des quêtes d'événement.

Les deux filtres s'appliquent aux pièces d'armure et aux joyaux de la recherche. L'assembleur manuel les signale sans les retirer.

## Règle « fabricable »

### Sources d'un matériau

Les quêtes qui peuvent donner un matériau sont celles de « Où l'obtenir » (`app/src/data/queries/materialSources.ts`, requête `QS`) :
- drop d'un monstre de la quête, au rang de drop du monstre dans la quête (`quest_monsters.drop_rank`) ;
- récompense de la quête ;
- point de récolte du lieu de la quête, au rang de la quête, avec un pourcentage non nul ou inconnu.

### État d'un matériau

Les cas sont examinés dans cet ordre :

1. **Une quête normale (hors événement) le donne** : **obtenable** si l'une d'elles est disponible, sinon **pas encore accessible**.
2. **Aucune quête normale, mais il tombe d'un monstre** (`monster_drops`) : l'appli ne connaît ni les expéditions ni les quêtes de guilde aléatoires. Il est **obtenable** dès qu'une quête normale du rang d'un de ses drops (LR, HR ou G) est disponible, sinon **pas encore accessible**. Exception : les monstres affrontés seulement par événement à ce rang (`pipeline/rules/mh4u-event-monsters.yaml` → `monsters.extra.event_only_ranks` : Fatalis, Fatalis blanc, Dalamadur, Rathian d'or et Rathalos d'argent de rang G) ne comptent pas ici ; un matériau qui ne tombe que d'eux est « événement seulement », même si GHS ne contient pas la quête. Limite acceptée : les autres monstres sans quête connue comptent comme accessibles dès les premières quêtes de leur rang.
3. **Combinable** (`items.combinable`, table `combining` de GHS) : obtenable (exemple : Poudre de vie).
4. **Événement seulement** : toutes ses sources connues sont des quêtes d'événement (`quests.hub = 'event'` ; tickets, coupons…) ou des monstres d'événement (cas 2).
5. **Sans source** : objet acheté, etc. L'appli ne juge pas : obtenable.

« Disponible » a le même sens que dans le filtre « Quêtes disponibles » de « Où l'obtenir » : la fonction `isQuestAvailable` (`app/src/domain/progression.ts`) appliquée à la Progression du joueur (quêtes cochées « faites », rang de chasseur). Une quête dont une condition est « à vérifier » compte comme disponible. Les quêtes d'événement ne sont jamais disponibles pour ce filtre, puisque la Progression ne les suit pas.

### État d'une pièce ou d'un joyau

- Une **pièce d'armure** a une seule recette (`recipes`, `kind = 'create'`). Elle est :
  - **événement** si un de ses matériaux est « événement seulement » ;
  - sinon **pas encore accessible** si un de ses matériaux est « pas encore accessible » ;
  - sinon **fabricable**.
- Un **joyau** a une ou plusieurs recettes (variantes). Chaque recette reçoit un état par la même règle que les pièces. Le joyau prend le meilleur état de ses recettes, dans l'ordre fabricable, puis pas encore accessible, puis événement.
- Une pièce d'armure sans recette dans la base (55 pièces : ensembles GX, Haut-métal S, cinq pièces de tête) est en **recette inconnue**, quelle que soit la version de la base.
- Un joyau sans recette (87 joyaux composites : Shogun, Furie, Trésor…, sans recette ni chez Kiranico ni dans GHS) est en **recette inconnue**. Avec une base de schéma 10 ou plus ancienne, les joyaux n'ont jamais cet état.

### Filtres

- « Seulement ce que je peux fabriquer » écarte les éléments **pas encore accessibles**, **événement** et **recette inconnue**.
- « Exclure les pièces d'événement » écarte les éléments **événement**.
- Une pièce marquée **forgée** dans la Progression n'est **jamais écartée**, par aucun des deux filtres : le joueur l'a déjà. Elle compte comme fabricable.
- Le nombre « écartés » ne compte les éléments réservés au Japon que s'ils sont affichés (« Afficher le contenu masqué »). Si les recettes sont illisibles, la ligne le dit à la place (« Recettes illisibles : les filtres de fabrication sont sans effet. »).

## Données (pipeline, schéma 11)

- La table `recipes` gagne une colonne `variant INTEGER NOT NULL DEFAULT 1`, qui entre dans sa clé primaire : `(entity_id, kind, variant, item_id)`. Les armes et armures gardent `variant = 1`.
- **Recettes des joyaux** : importées depuis la page Kiranico de la liste des joyaux (`/fr/mh4u/armure/bijou`, variable JS `jewels`, 325 entrées pour 289 joyaux, dont 36 à deux recettes). Une entrée Kiranico donne une variante :
  - `entity_id = mh4u:decoration:<item_id>` ;
  - `kind = 'create'` ;
  - `variant` = 1, 2… dans l'ordre de la page ;
  - matériaux : `items[].id` → `mh4u:item:<id>`, quantité `items[].pivot.quantity`.
  Les identifiants d'objets Kiranico et GHS sont les mêmes (`Joyau Poison 2` = 1573 des deux côtés).
- **Repli** : un joyau absent de la page Kiranico, ou dont un matériau est inconnu de la base, reçoit la liste fusionnée de GHS (`components`) en une seule variante. Le rapport le signale dans une catégorie « Recettes de joyaux : repli GHS ».
- La page est ajoutée à `PAGES` (`pipeline/importers/mh4u/pages.py`) et téléchargée par `fetch`.
- `items` gagne une colonne `combinable INTEGER NOT NULL DEFAULT 0`, à 1 pour les objets créés par une combinaison (`combining.created_item_id` de GHS).
- `SCHEMA_VERSION = 11`, `SUPPORTED` de `app/scripts/prepare-game-db.mjs` et les versions acceptées par l'appli suivent. La base de test (`build-fixture`) contient au moins un joyau à deux recettes.

## Appli

### Calcul

- Une requête charge, pour toute la base :
  - les recettes des armures et des joyaux : élément, variante, matériau ;
  - les quêtes source de chaque matériau utilisé par ces recettes : matériau, quête, lieu de la quête.
- Une fonction pure de `app/src/domain/craftability.ts` prend ces données, le test « quête disponible » et la liste des quêtes d'événement. Elle rend un état par pièce et par joyau : `"ok" | "locked" | "event" | "unknown"`.
- Le calcul se fait sur le fil principal, une fois les données et la Progression chargées. Il est refait quand la Progression change. La recherche (Web Worker) reçoit dans `SearchInput` deux ensembles d'identifiants écartés (pièces, joyaux), déjà filtrés selon les deux cases. `prepare()` retire ces éléments des candidats, comme il le fait déjà pour « Seulement mes pièces forgées ».

### Recherche

- `SearchRequest` gagne deux champs, enregistrés avec la demande (réglage `build.search`) :
  - `craftableOnly: boolean`, vrai par défaut ;
  - `noEvent: boolean`, vrai par défaut.
  Une demande enregistrée sans ces champs les reçoit à vrai.
- Deux cases sous « Seulement mes pièces forgées » :
  - **« Seulement ce que je peux fabriquer (selon Progression) »** / « Only what I can craft (from Progress) » ;
  - **« Exclure les pièces d'événement »** / « Exclude event pieces ».
- Sous les cases, une ligne indique ce qui est écarté : « N pièces et M joyaux écartés » / « N pieces and M decorations excluded ». Elle ne s'affiche que si un filtre est coché.
- Si moins de 5 quêtes sont cochées « faites » et que le premier filtre est actif, un rappel s'affiche : « Coche tes quêtes faites dans Progression pour que ce filtre suive ta partie. »
- Sans résultat, le diagnostic ajoute une ligne qui rappelle les filtres actifs et le nombre d'éléments écartés.

### Assembleur manuel

- Une pièce marquée forgée ne porte aucune mention, ni dans la liste ni sur la ligne de l'élément choisi.
- Dans les listes de choix des pièces et des joyaux, et sur la ligne de l'élément choisi, une mention **« pas encore accessible »**, **« événement »** ou **« recette inconnue »** suit le nom, comme « non forgée » aujourd'hui. Rien n'est retiré.

### Base ancienne

Avec une base de schéma 10 ou plus ancienne :
- la colonne `variant` manque, donc les joyaux n'ont pas de recette : ils sont tous fabricables ;
- les pièces d'armure sont filtrées normalement ;
- la ligne « écartés » ajoute « (joyaux non filtrés : base à mettre à jour) ».

## Tests

- **Pipeline** :
  - import des recettes Kiranico, deux variantes pour un joyau ;
  - repli GHS signalé ;
  - schéma 11 ;
  - fixture.
- **Unitaires** (`craftability`) :
  - matériau sans source, événement seulement, obtenable, pas encore accessible ;
  - priorité événement sur pas accessible pour une pièce ;
  - joyau fabricable grâce à sa seconde recette ;
  - pièce sans recette ;
  - les deux filtres ;
  - lecture d'une demande enregistrée sans les nouveaux champs.
- **Recherche** : `prepare()` ignore les identifiants écartés.
- **Bout en bout** :
  - avec une Progression vide, une recherche de talent de rang G ne propose pas de pièce d'un monstre de fin de jeu ; décocher le filtre la fait revenir ;
  - la mention « pas encore accessible » apparaît dans l'assembleur.

## Hors périmètre

- Afficher les recettes sur les fiches des joyaux.
- Filtrer l'arme choisie d'avance.
- Juger les objets achetés ; connaître les monstres de chaque expédition ou quête de guilde aléatoire.
- Suivre les quêtes d'événement une par une.
