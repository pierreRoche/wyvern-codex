# Langue anglaise — design

Date : 2026-12-03. Statut : validé par le joueur (design présenté en conversation).

## Objectif

Wyvern Codex s'affiche en français ou en anglais. La langue choisie s'applique à toute l'appli : interface (boutons, écrans, messages, aides) **et** noms du jeu (monstres, objets, armes, armures, quêtes, talents…). En anglais, les noms du jeu sont les noms officiels de la version US de MH4U.

## Décisions du joueur

- Une seule langue pour l'interface et les noms du jeu (pas deux réglages séparés).
- Premier lancement : langue de Windows (`navigator.language` commence par `fr` → français, sinon anglais). Ensuite, sélecteur FR / EN ; changement immédiat, sans redémarrer ; choix retenu.
- Textes qui n'existent qu'en français dans la base : ajouter la version anglaise officielle si elle existe ; sinon Kiranico (pages anglaises) sert de source pour les noms anglais. Les textes rédigés (notes, sources des règles, conditions d'ouverture) sont traduits.

## Approche

Système de traduction maison, sans nouvelle dépendance :

- `app/src/i18n/fr.ts` : dictionnaire de référence (objet imbriqué par écran : `common`, `sidebar`, `monster`, `comparator`, `builds`…). Les valeurs sont des chaînes ou des fonctions pour les textes paramétrés (`(n: number) => \`${n} quêtes\``).
- `app/src/i18n/en.ts` : typé `Messages` (= `typeof fr` dont les valeurs gardent la même signature). Une clé manquante ou une signature différente est une erreur de compilation.
- `app/src/i18n/index.tsx` : `type Lang = "fr" | "en"`, `LangProvider`, hook `useI18n()` → `{ lang, t, fmt, setLang }` où `t` est le dictionnaire de la langue active (`t.monster.weaknesses`, `t.farm.runs(3)`), et `fmt` les formats de nombres de la langue.
- Rejetés : i18next (dépendance lourde, clés non vérifiées par TypeScript) ; textes dupliqués par écran (ingérable).

## Réglage de langue

- Clé de réglage **globale** (non préfixée par le jeu) `app.language`, valeur `"fr"` ou `"en"`, dans la table `settings` de `user.db`. Valeur absente ou invalide → langue de Windows.
- Sélecteur FR / EN dans la barre latérale (test id `lang-switch`, boutons `lang-fr` / `lang-en`).
- `document.documentElement.lang` suit la langue.
- Les données saisies par le joueur (noms de builds, de talismans, de configurations) ne sont jamais traduites.

## Interface

- Tous les textes des écrans (`app/src/modules`, `app/src/shell`, `App.tsx`) et les libellés produits par les modules de calcul (`app/src/domain` : `gameTerms.ts`, `format.ts`, avertissements, diagnostics de recherche de builds, filtres…) passent par le dictionnaire. Un module de domaine qui produit un texte reçoit le dictionnaire (ou la langue) en paramètre ; il ne lit pas de contexte React.
- Le Web Worker de recherche de builds ne produit pas de texte : il renvoie des codes, traduits par l'écran.
- Nombres : `Intl.NumberFormat("fr-FR")` ou `("en-US")` selon la langue (« 0,70 » / « 0.70 », « 4,2 % » / « 4.2% »). Les formats de `format.ts` deviennent des fonctions de la langue.
- Termes du jeu en anglais, d'après la version US : Low Rank / High Rank / G Rank, Guild / Caravan / Event, « G★1 », Blademaster / Gunner, etc.

## Noms du jeu

- Les requêtes de `app/src/data/queries` reçoivent la langue et lisent la colonne correspondante (`name_en` / `name_fr`, `description_en` / `description_fr`, `part_en` / `part_fr`, `goal_en` / `goal_fr`…), avec repli sur l'autre langue si la valeur est vide.
- Changer de langue recharge les données affichées (la langue fait partie des dépendances des chargements).
- Le badge « nom FR à confirmer » (ingrédients, coups) n'apparaît qu'en français.
- **Recherche Ctrl+K** : trouve un nom dans les deux langues quelle que soit la langue affichée ; le résultat est affiché dans la langue active.

## Textes qui n'existent qu'en français (pipeline, schéma 10)

- Colonnes qui ont déjà une valeur anglaise brute à côté de la française (`monster_status.status`, `monster_hitzones.state`, `monster_weakness.state`, `monster_drops.condition`) : l'appli affiche la valeur brute en anglais, après passage par un libellé lisible si la valeur brute est un code.
- Colonnes sans pendant anglais : nouvelles colonnes `_en` dans `pipeline/schema/game_schema.sql` — au minimum `ranged_shots.name_en`, `ranged_coatings.name_en`, `weapon_options.name_en`, `modifiers.name_en`, `motion_values.mode_en`, `quest_unlocks.label_en`, `gathering_points.kind_en`, plus toute autre colonne de texte affiché sans pendant anglais (inventaire exact fait au plan).
- Source de l'anglais, par ordre : nom officiel présent dans GHS ; page anglaise Kiranico (en cache, mêmes règles de téléchargement qu'aujourd'hui) ; sinon traduction écrite dans les fichiers de règles (`pipeline/rules/*.yaml`, nouveaux champs `*_en` à côté des champs français).
- Textes rédigés des règles (notes, sources, conditions d'ouverture, règles de la cantine) : champs `*_en` dans les fichiers de règles, traduits à la main. Le pipeline signale (rapport) un texte affiché sans version anglaise.
- `meta.schema_version` passe à 10. L'appli accepte toujours les schémas 5 à 9 : en anglais, ce qui manque s'affiche en français, avec la mention « base à mettre à jour » dans la barre latérale.

## Erreurs et cas limites

- Réglage illisible → langue de Windows, sans message.
- Valeur anglaise vide dans la base → valeur française (jamais de case vide).
- Les réglages enregistrés (filtres, tris, builds) ne contiennent pas de texte traduit, seulement des identifiants ; ils restent valables dans les deux langues. Un réglage existant qui contiendrait un libellé français est vérifié au plan.

## Tests

- Unitaire : `fr` et `en` ont exactement les mêmes clés (en plus de la vérification de types) ; aucune valeur anglaise vide.
- Unitaire : choix de la langue (réglage valide, absent, invalide ; `navigator.language` `fr-FR`, `fr`, `en-US`, `de-DE`).
- Unitaire : formats de nombres dans les deux langues ; requêtes en anglais sur la base de test (nom, repli).
- Pipeline (pytest) : colonnes `_en` remplies, repli et rapport des textes manquants.
- Bout en bout : les tests existants forcent le français (réglage `app.language` posé avant le lancement) et gardent leurs sélecteurs ; nouveaux tests : passage en anglais via le sélecteur (barre latérale, fiche monstre avec nom anglais, Ctrl+K trouvant un nom français alors que l'appli est en anglais), choix retenu au redémarrage.

## Découpage (chaque étape fusionnable seule)

1. **Infrastructure et noms du jeu** : module `i18n`, réglage et sélecteur, détection de la langue de Windows, formats de nombres, requêtes en deux langues, recherche bilingue, barre latérale et en-têtes traduits. Les autres écrans restent en français à cette étape.
2. **Interface complète** : tous les écrans et modules de domaine passent par le dictionnaire.
3. **Pipeline, schéma 10** : colonnes `_en`, traductions des règles, affichage en anglais des textes qui n'existaient qu'en français.

## Hors périmètre

- Traduction du README, des documents de recherche (`docs/`) et des messages du pipeline.
- Autres langues que le français et l'anglais (le système le permet plus tard : un nouveau dictionnaire typé `Messages`).
- Noms japonais.
