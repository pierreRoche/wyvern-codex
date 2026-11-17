# Sous-projet 7 — Cantine (MH4U)

Date : 2026-11-17. Dépend des sous-projets 0 (pipeline, base de jeu) et 5 (Progression : quêtes « faites »).

## Objectif

Savoir quel repas de la cantine donne un talent de félyne voulu (par exemple « Félyne dépeceur+ »), ce que donne un repas composé, et quels ingrédients sont débloqués d'après les quêtes faites.

## 1. Données (base de jeu, schéma v7)

### Sources

- Base GHS (`pipeline/sources/mh4u/mh4u.db`, en anglais) : `felyne_skills` (67 talents, description), `food_combos` (84 combinaisons : catégorie 1, catégorie 2, cuisson, bonus, jusqu'à 3 talents), `ingredients` (24 ingrédients : catégorie, nom, niveau 0 à 3, quête de déblocage, 0 = disponible d'emblée).
- Fichier versionné `pipeline/rules/mh4u-cantine.yaml`, produit par une recherche (Kiranico FR d'abord, puis wikis ; une source par entrée) : noms français (talents, descriptions, ingrédients, catégories, cuissons, bonus) et règles de la cantine.

### Tables

- `felyne_skills` (id, name_fr, name_en, description_fr, description_en).
- `food_ingredients` (id, category, name_fr, name_en, level, unlock_quest_id nullable).
- `food_combos` (id, category1, category2, cooking, bonus, skill1_id, skill2_id, skill3_id ; talents nullables, ordre de GHS).
- `food_rules` (key, value JSON, source, verified) : taille du bonus selon le niveau des ingrédients, règle d'activation des talents (toujours, ou probabilité), effet de « Talent du jour » (Daily Skill) et de « Pompette » (Tipsy), et toute autre règle utile trouvée.
- Libellés français des catégories, cuissons et bonus : dans `food_rules` ou une table de libellés, au choix du plan.

### Contrôles du pipeline

- Talent, ingrédient ou quête inconnus : échec du build.
- Nom français manquant, ou règle sans source, sauf entrée marquée non vérifiée : échec du build.
- Les quêtes de déblocage existent dans `quests`.

## 2. Logique (module pur)

- **Combinaisons pour un talent** : toutes les combinaisons qui listent ce talent, classées selon les règles trouvées (talent garanti d'abord, puis par probabilité décroissante quand elle est connue, puis par ordre de GHS).
- **Repas composé** : pour deux catégories (ordre indifférent) et une cuisson, la combinaison correspondante (ou « aucune combinaison »), son bonus avec sa taille selon le niveau des ingrédients choisis quand la règle est connue, et ses talents avec leur chance quand elle est connue.
- **Ingrédients débloqués** : un ingrédient est débloqué s'il n'a pas de quête de déblocage, ou si sa quête est cochée « faite » dans la Progression (table `progress`, état `done`).

## 3. Écran « Cantine »

- **Accès** : entrée « Cantine » dans la barre latérale ; sur la fiche de quête, « Débloque l'ingrédient : … » quand c'est le cas.
- **Onglet « Chercher un talent »** : choix d'un talent (recherche par nom, description affichée) → combinaisons classées : catégories, cuisson, bonus, autres talents du repas ; pour chaque catégorie, ingrédients concrets avec leur état (✓ débloqué, ✗ à débloquer avec lien vers la quête).
- **Onglet « Composer un repas »** : deux catégories et une cuisson → bonus (taille selon le niveau quand connue) et talents possibles (chance quand connue, sinon « non vérifié »).
- **Onglet « Ingrédients »** : les 24 ingrédients par catégorie et niveau, état débloqué / à débloquer, quête de déblocage en lien, compteur « N / 24 débloqués ».
- « Talent du jour » et « Pompette » expliqués selon la recherche.

## 4. Architecture

- Pipeline : import GHS + YAML, schéma v7, contrôles, contrat dans `pipeline/schema/LIRE_LES_DONNEES.md`. L'appli accepte les bases v5, v6 et v7 ; sans les tables de cantine, l'écran Cantine affiche « base à mettre à jour » et le reste de l'appli fonctionne.
- Données appli : `app/src/data/queries/canteen.ts`.
- Domaine pur : `app/src/domain/canteen.ts`.
- Écran : `app/src/modules/canteen/` ; entrée de barre latérale ; ligne sur la fiche de quête.
- Aucun nouveau réglage utilisateur.

## 5. Recherche

Première tâche du plan, confiée à un agent dédié : noms français (Kiranico FR en cache d'abord ; requêtes réseau mises en cache, au moins 1 s d'écart, usage personnel, sans contournement anti-robot), règles d'activation des talents, taille des bonus selon le niveau des ingrédients, effet de « Talent du jour » et de « Pompette ». Produit le YAML et un rapport (trouvé, non trouvé, contradictoire), montré au joueur avant la suite.

## 6. Erreurs

- Pipeline : référence inconnue, nom français manquant non marqué, règle sans source → échec du build.
- Appli : ancienne base → « base à mettre à jour » ; talent sans combinaison → message ; règle non vérifiée → affichée avec « non vérifié ».

## 7. Tests

- **Pipeline** : import ; refus des références inconnues et des sources manquantes ; quêtes de déblocage existantes.
- **Domaine** (cas calculés à la main) : combinaisons d'un talent et leur classement ; repas composé (ordre des catégories indifférent, combinaison absente) ; ingrédients débloqués après une quête faite ; taille du bonus selon le niveau.
- **Vraie base** : « Dépeceur +1 » (Felyne Carver (Hi)) est trouvable (au moins via le talent du jour) ; les 24 ingrédients ont un nom affiché (français, ou anglais marqué « nom FR à confirmer ») ; toutes les quêtes de déblocage existent.
- **De bout en bout** : chercher « Dépeceur +1 » → combinaisons (section « Possible via le talent du jour ») ; composer un repas ; cocher la quête d'un ingrédient dans la Progression → ingrédient débloqué dans la Cantine.

## Décisions du joueur après la recherche (2026-11-17)

- Noms des talents de félyne : ceux du guide Millenium (MGG), seule source française trouvée (ex. « Dépeceur +1 ») ; le joueur signalera les noms exacts du jeu s'ils diffèrent.
- Ingrédients : aucun nom français trouvé ; le nom anglais est affiché avec la mention « nom FR à confirmer », en attendant les noms donnés par le joueur.
- Talent du jour : dans « Chercher un talent », les recettes qui donnent le talent directement d'abord, puis une section repliable « Possible via le talent du jour » (tirage aléatoire).
