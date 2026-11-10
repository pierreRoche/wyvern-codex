# Sous-projet 0d — Quêtes fiables (design)

- **Date** : 2026-11-10
- **Statut** : validé en brainstorming (passe courte, suite de 0c)
- **Précède** : le plan 0b (appli Tauri)

## 1. Objectif

Fiabiliser les quêtes avant que l'appli ne s'appuie sur la base. Trois volets : récompenses de quête issues de Kiranico, quêtes absentes de la version FR signalées, et monstres manquants complétés.

### Critère de fin

1. `python -m pipeline build mh4u --offline` donne 0 erreur.
2. Toute quête réelle a au moins une récompense, sauf 5 quêtes sans récompense dans aucune des deux sources (listées dans le test réel : 26 Research: Velocidrome, 27 Research: Yian Kut-Ku, 47 « ??? », 59 Gore Magala Drama, 561 The Silver King's Slumber). Rien n'est inventé.
3. 12 quêtes ont `not_in_fr = 1`.
4. Les quêtes 524 et 525 ont leur monstre.
5. Le document `pipeline/schema/LIRE_LES_DONNEES.md` existe.
6. Tous les tests passent.

## 2. Décisions (2026-11-10)

| Sujet | Décision |
|---|---|
| Source des récompenses de quête | **Kiranico** (pages quêtes en cache). GHS sert à la vérification croisée, et de **repli** quand la page Kiranico d'une quête n'est pas identifiable |
| Quêtes sans nom FR sur Kiranico (12, dont USJ et « Bonus ») | Gardées, `quests.not_in_fr = 1`, masquées par défaut dans l'appli (même option que le contenu japonais) |
| Quêtes 524 « Tower of Trouble » et 525 « Royal Restoration » | Monstre ajouté manuellement (Rathalos argenté, Rathian dorée), d'après l'objectif de la quête : aucune source ne les liste |

## 3. Récompenses depuis Kiranico

- **Pages** : la commande `fetch` télécharge la page Kiranico de chaque quête importée (~509, une seule fois), via les chemins de la liste FR, dans l'ordre GHS.
- **Identification** : on n'utilise une page que si `js_vars.quest.id` vaut l'`_id` GHS de la quête. Plusieurs quêtes partagent en effet le même chemin : les 72 quêtes « #N/A » ont `/na`, et deux quêtes Guilde ★7 portent le même nom. Si la page n'est pas identifiable **ou ne contient aucun objet** (pages `/na` des quêtes absentes de la version FR), on reprend les récompenses GHS de la quête, on trace une ligne `sources` (`ghs`, ref `quest_rewards`), et le rapport le signale dans la catégorie « Récompenses : repli GHS ».
- **Règle par boîte** (quand la page est identifiée) :
  - les objets **garantis** (`percentage = 100`) viennent toujours de Kiranico (la sous-quête donne un garanti absent de GHS) ; les garantis présents seulement dans GHS ne sont pas repris mais signalés (catégorie « Récompenses : garantis GHS absents de Kiranico ») ;
  - le tirage **aléatoire** (`percentage < 100`) d'une boîte doit totaliser 100 % (à 1 près) : Kiranico est gardé s'il totalise 100 % ou si GHS ne totalise pas 100 % non plus ; sinon le tirage de la boîte est repris de GHS ;
  - une boîte **présente seulement dans GHS** est reprise entièrement si son tirage totalise 100 %.
  Ces reprises sont tracées dans `sources` (`quest_rewards_box`, ref `random` ou `box`) et signalées (« Récompenses : tirage repris de GHS »).
- **Correspondance des boîtes** : `pivot.type` Kiranico A → `A`, B → `B`, C → `sub`, via la section `reward_types` de `mappings/mh4u.yaml`. Un type inconnu est une erreur.
- **Identifiant stable** : `mh4u:qreward:{quest_id}:{slot}:{item_id}:{quantité}:{pourcentage}`, avec un suffixe `:{n}` à partir du deuxième doublon.
- **Vérification croisée** : on compare, pour chaque quête dont les récompenses viennent de Kiranico, le tirage **aléatoire** (boîte, objet, quantité) → % avec GHS, uniquement pour les boîtes où **les deux sources** ont des lignes aléatoires et qui n'ont pas été reprises de GHS. Les boîtes où GHS n'a pas de tirage alors que Kiranico en a sont comptées dans une note. Les écarts sont des avertissements dans la catégorie « Vérification croisée : récompenses ».
- **Validation** : une quête sans aucune récompense déclenche un avertissement.

## 4. Quêtes absentes de la version FR

- Une nouvelle colonne `quests.not_in_fr INTEGER NOT NULL DEFAULT 0` (`schema_version` reste 2 : aucune appli ne lit encore la base).
- Elle vaut 1 quand la ligne Kiranico FR de la quête n'a pas de nom (`#N/A`).
- Le rapport liste ces quêtes dans la catégorie « Quêtes absentes de la version FR ». Elles ne figurent plus dans « Noms FR manquants » : leur `name_fr` reste le nom anglais.

## 5. Ajouts manuels de monstres

- Une nouvelle section `quest_monster_additions` dans `corrections/mh4u.yaml`, avec des entrées `{quest_id, monster_id, quantity, comment}`.
- Ces entrées sont insérées dans `quest_monsters` (`unstable = 0`) avant le calcul de `drop_rank`.
- Une quête ou un monstre inconnu est une erreur, de même qu'un lien déjà présent.
- **Avertissement de validation** : une quête dont `goal_en` commence par Hunt, Slay ou Capture et qui n'a **aucun monstre** (grand ou petit : « Slay 12 Konchu » est une chasse de petits monstres).

## 6. Document pour l'appli

`pipeline/schema/LIRE_LES_DONNEES.md` explique la lecture des données :
- sens des pourcentages dans chaque table ;
- addition des doublons ;
- jointure drops ↔ quêtes par `drop_rank` ;
- récolte par `location_id` et rang de la quête ;
- valeurs vides = inconnues ;
- `jp_only` et `not_in_fr` masqués par défaut ;
- vocabulaires.

## 7. Tests

- **Unitaires** :
  - chargement des récompenses Kiranico (boîtes, doublons, page d'une autre quête → repli GHS, type inconnu → erreur) ;
  - `not_in_fr` ;
  - ajouts manuels (succès, quête inconnue, doublon) ;
  - avertissement objectif sans monstre ;
  - vérification croisée des récompenses.
- **Réels** :
  - « Duel With the Devil » (quête 180) : la boîte `sub` contient l'objet 727 à 100 % (absent de GHS) ;
  - les quêtes 524 et 525 ont leur monstre et des récompenses ;
  - 12 quêtes `not_in_fr` ;
  - aucune quête sans récompense ;
  - le nombre de quêtes en repli GHS est égal au nombre attendu, et chacune a des récompenses.
