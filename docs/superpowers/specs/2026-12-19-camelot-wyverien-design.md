# Camelot wyvérien : matériaux obtenus par échange — design

Date : 2026-12-19. Statut : design validé par le joueur en conversation, spec à relire.

## Objectif

Certains matériaux ne s'obtiennent qu'au Camelot wyvérien (Wyporium), en échange d'un matériau de monstre. L'appli répond aujourd'hui qu'aucune quête ne les donne, et la recherche de builds les croit accessibles dès le début. Elle doit dire :

1. contre quel matériau les échanger ;
2. quelle quête débloque l'échange, et ce qu'il reste à faire pour y accéder ;
3. quelles quêtes farmer pour le matériau à donner.

## Décisions du joueur

- Un échange se fait à **1 contre 1**. L'appli n'indique aucun coût en zennies.
- Dans le farm, un échange pas encore débloqué devient une **étape en tête du plan**.
- La recherche de builds est corrigée **en même temps**.

## Données (pipeline, schéma 12)

- Source : table `wyporium` de GHS, 128 lignes. `item_in_id` est le matériau **reçu**, `item_out_id` le matériau **donné**, `unlock_quest_id` la quête qui débloque l'échange.
- Nouvelle table :
  - `trades(id, item_id, offer_item_id, unlock_quest_id)`, `id` = `mh4u:trade:<n° GHS>` (les corrections du YAML visent un `id`), couple `(item_id, offer_item_id)` unique, trois clés étrangères vers `items`, `items` et `quests`, aucune colonne nulle ;
  - index sur `offer_item_id`.
- **Correction** : la ligne GHS 17 donne « Rasoir Nargacuga + » (1184, rareté 8) contre « Griffe Zinogre » (744, rareté 4). Elle devient « Alfange Nargacuga » (1110, rareté 4). Indices : 1110 suit 1109 dans la série des reçus et n'apparaît dans aucun échange, alors que 10 recettes l'utilisent et qu'aucune quête, aucun monstre ni aucun lieu ne le donne ; 1184 a déjà son échange (ligne 99, contre « Serre Zinogre »). La correction est écrite dans `pipeline/corrections/mh4u.yaml`, avec ces indices et la mention « à confirmer en jeu ».
- Le build échoue si un échange cite un objet ou une quête inconnus, si un objet s'échange contre lui-même, ou si un matériau donné est lui-même un matériau reçu : l'appli ne suit qu'un seul niveau d'échange, ce qui suffit aux données actuelles.
- `SCHEMA_VERSION = 12`. `SUPPORTED` de `app/scripts/prepare-game-db.mjs` et les versions acceptées par l'appli suivent ; les schémas 5 à 11 restent lisibles.
- La base de test contient au moins : un échange dont le matériau reçu n'a aucune autre source, et un échange dont le matériau reçu se trouve aussi en quête.

## Règles communes

- **Échange débloqué** : sa quête de déblocage est cochée « faite » dans la Progression. Une quête seulement disponible ne suffit pas.
- Sans Progression lisible (base trop ancienne ou illisible), l'état n'est pas affiché et l'échange compte comme débloqué, comme les quêtes aujourd'hui.
- Base de schéma 11 ou plus ancienne : aucun échange n'est connu, tout se comporte comme avant.

## Fiche d'un matériau

### Matériau reçu

Dans « Où l'obtenir », un bloc **« Camelot wyvérien »** / « Wyporium » précède les quêtes. Pour chaque échange :

- « 1 [matériau donné] → 1 [ce matériau] », le matériau donné ouvre sa fiche ;
- l'état : « échange débloqué », ou « à débloquer : [quête] ». Dans ce second cas, la chaîne de quêtes à faire (`unlockChain`, déjà utilisée par la fiche de quête) est repliée sous la quête ;
- les 3 meilleures quêtes pour le matériau donné, avec les filtres et le classement de la fiche (`rankQuests`), et un lien vers sa fiche pour voir les autres. Si aucune ne correspond aux filtres, le bloc le dit.

Le message « aucune quête ne donne ce matériau » ne s'affiche plus quand un échange existe. La barre de filtres reste visible, puisqu'elle agit sur les quêtes du bloc.

### Matériau donné

Une ligne **« S'échange contre »** liste les matériaux reçus, chacun avec un lien et l'état de l'échange.

## Farm

### Quand l'échange sert

Pour un matériau qui manque, le plan garde les quêtes si au moins une le donne avec les filtres choisis. Sinon, et si un échange existe, il passe par l'échange. Si plusieurs échanges donnent le même matériau, un échange débloqué passe d'abord, puis le premier par numéro d'objet donné.

### Quantités

- Le besoin en matériau donné est la somme de son besoin direct (objectifs) et de la quantité **manquante** des matériaux reçus par échange.
- Le stock du matériau donné est déduit de ce total.
- La marge choisie (aucune, prudente, large) s'applique une seule fois, au manque du matériau donné.
- Exemple : il manque 5 Écailles Dire Miralis, et un objectif demande 2 exemplaires du matériau donné. Le besoin est de 7 ; avec 3 en stock, il en manque 4.

### Affichage

- **Liste des besoins** : le matériau donné y apparaît avec son besoin total, une quantité à saisir, et la mention « dont N à échanger contre [matériau reçu] ». La ligne du matériau reçu porte la mention « par échange ».
- **« À débloquer d'abord »** : cette section précède les étapes du plan quand un échange utilisé n'est pas débloqué. Une entrée par quête de déblocage, sans doublon : la quête (lien), les échanges qu'elle ouvre pour ce plan, et les étapes restantes pour y accéder. Elle ne compte pas dans le total des passages.
- **Étapes** : les quêtes à farmer rapportent le matériau donné. Le filtre « Seulement les quêtes disponibles » s'y applique ; la section « À débloquer d'abord » reste affichée avec ce filtre.
- **Tout est prêt** : si le stock couvre déjà tous les matériaux à donner et qu'il ne reste rien à farmer, le plan dit « Tu as de quoi faire tes échanges au Camelot wyvérien. »
- **Introuvables** : un matériau à échanger n'est plus annoncé comme absent des quêtes. Si c'est le matériau donné que les filtres écartent, c'est lui que le message cite.

## Recherche de builds et assembleur

L'état d'un matériau (`craftability.ts`) devient le **meilleur** entre ses sources directes et ses échanges :

- par échange, il est **fabricable** si l'échange est débloqué et si le matériau donné est obtenable ;
- il est **événement** si le matériau donné est « événement seulement » ;
- sinon il est **pas encore accessible**.

Le cas « sans source : obtenable » ne s'applique plus à un matériau qui a un échange. Les autres règles de `2026-12-19-builds-fabricables-design.md` ne changent pas.

## Erreurs

Si les échanges sont illisibles, l'erreur est journalisée :

- la fiche et le farm affichent « Échanges du Camelot indisponibles. » et continuent sans eux ;
- la recherche de builds suit la règle existante des recettes illisibles.

## Tests

- **Pipeline** : import des échanges, sens reçu/donné, correction de la ligne 17, erreurs de validation, schéma 12, fixture.
- **Unitaires, farm** : report du besoin, somme avec un besoin direct, stock déduit, marge appliquée une fois, quête préférée à l'échange, échange utilisé quand les filtres écartent les quêtes, section de déblocage sans doublon.
- **Unitaires, fabrication** : échange débloqué ou non, matériau donné inaccessible ou d'événement, meilleure source directe, ancienne base.
- **Vraie base** (sautés si elle est absente) : les matériaux Dire Miralis s'échangent contre ceux de Gogmazios par « Avancé : Dieu destructeur » ; une pièce Miralis n'est pas fabricable avec une Progression vide.
- **Bout en bout** : fiche d'un matériau reçu ; plan de farm avec « À débloquer d'abord », qui disparaît quand la quête est cochée « faite ».

Tous les textes existent en français et en anglais. Le README décrit la fonction.

## Hors périmètre

- Les échanges contre des objets de récolte auprès des anciens des lieux (table `veggie_elder` de GHS).
- La boutique et les autres services du Camelot.
- La mise à jour automatique du stock après un échange : le joueur corrige les quantités lui-même.
- Comparer la durée d'un farm par quête et par échange quand les deux existent.
