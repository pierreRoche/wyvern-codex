# Ergonomie : retour arrière, listes en colonnes, panneau Paramètres — design

Date : 2026-12-04. Statut : validé par le joueur (design présenté en conversation).

## Objectif

Quatre remarques d'ergonomie du joueur :

1. Comparateur : la section « Talents » d'une configuration est repliée par défaut, comme « Objets » et « Repas ».
2. Après avoir suivi un lien d'un écran à l'autre (farm → quête), revenir simplement là où on était.
3. Les longues listes (cases à cocher du comparateur, listes de noms) s'affichent sur plusieurs colonnes au lieu d'une seule colonne qui oblige à défiler.
4. Un panneau « Paramètres » regroupe les réglages existants et en ajoute (données du joueur), avec une section « À propos ».

## 1. Comparateur : talents repliés

`app/src/modules/comparator/ConfigColumn.tsx` : les trois sections (Talents, Objets, Repas) sont des `<details>` fermés à l'ouverture (aujourd'hui `open={kind === "skill"}`).

## 2. Retour arrière

L'appli garde déjà un historique de navigation (`app/src/shell/history.ts` : `push`, `back`, `forward`, `current`), sans aucun moyen de s'en servir.

- **Boutons** ← et → dans l'en-tête, à gauche du titre (test ids `nav-back`, `nav-forward`), désactivés quand il n'y a rien avant / après ; `title` et `aria-label` traduits (« Précédent (Alt+←) » / « Back (Alt+←) », « Suivant (Alt+→) » / « Forward (Alt+→) »).
- **Clavier** : Alt+← / Alt+→, sauf quand le focus est dans un champ de saisie (`input`, `textarea`, `select`, contenu éditable) ou quand la palette Ctrl+K est ouverte.
- **Souris** : boutons latéraux précédent / suivant (`mouseup`, `button` 3 et 4), avec `preventDefault` pour éviter un comportement par défaut de la WebView.
- **Position retrouvée** : chaque entrée de l'historique garde
  - `scrollTop` : la position de défilement de `main` au moment où on la quitte ;
  - `tab` : l'onglet ouvert pour les écrans qui en ont (fiche monstre ; Builds : assembleur / recherche ; Cantine). La Collection garde déjà son onglet dans la route.
  En revenant (bouton, clavier ou souris), l'écran rouvre sur cet onglet et redescend à `scrollTop`. Les pages chargent leurs données après coup : l'appli réessaie de défiler à chaque changement de taille du contenu (`ResizeObserver` sur `main`) jusqu'à atteindre la position, pendant 2 secondes au plus, puis s'arrête (position la plus proche possible).
- Ouvrir un écran autrement (barre latérale, lien, Ctrl+K) crée une nouvelle entrée, en haut de page, onglet par défaut (comportement actuel ; la fiche monstre garde son « dernier onglet utilisé »).
- Le retour ne touche à aucun réglage enregistré (filtres, cases, objectifs).
- L'historique vit le temps de la session ; il repart de l'accueil au changement de jeu (comme aujourd'hui). Changer de langue le garde.

## 3. Listes sur plusieurs colonnes

Colonnes CSS (`columns: <largeur> auto`, `break-inside: avoid` sur chaque élément) : autant de colonnes que la largeur le permet, lecture de haut en bas puis colonne suivante.

- Cases Talents / Objets / Repas d'une configuration du comparateur : largeur de colonne minimale `14rem`.
- Listes de noms ouvertes depuis la barre latérale (`app/src/modules/EntityList.tsx` : monstres, objets, quêtes, talents, joyaux…) : `16rem`.
- Les tableaux (armes, armures, zones de dégâts, récompenses, résultats) ne changent pas.

## 4. Panneau Paramètres

### Accès

- En bas de la barre latérale : bouton **⚙** « Paramètres » (test id `open-settings`) et bouton **i** « À propos » (test id `open-about`).
- Le panneau s'ouvre à droite par-dessus l'écran en cours (même présentation que le panneau actuel des hypothèses de calcul, `app/src/modules/settings/AssumptionsPanel.tsx`), test id `settings-panel`. Il se ferme par ✕, Échap ou un clic à côté. Il ne change pas l'historique de navigation.
- Le panneau a des sections, chacune avec un id d'ancre ; on peut l'ouvrir sur une section précise (`openSettings(section?)`). Le bouton **i** l'ouvre sur « À propos ».

### Sections

1. **Général** (`general`) : langue FR / EN (le sélecteur quitte la barre latérale ; test ids `lang-fr` / `lang-en` gardés), choix du jeu (le sélecteur quitte l'en-tête), « Toujours au premier plan » (quitte l'en-tête ; test id `toggle-on-top` gardé).
2. **Affichage** (`display`) : « Afficher le contenu caché » (quitte l'en-tête ; test id `toggle-hidden` gardé).
3. **Calculs** (`calculations`) : les hypothèses de calcul (le contenu actuel d'`AssumptionsPanel` devient cette section) et la marge de sécurité du farm (×1 / ×1,5 / ×2, même réglage `farm.margin` que l'écran Farm, qui garde aussi son sélecteur). L'entrée « Hypothèses de calcul » de la barre latérale disparaît ; les liens « hypothèses » des écrans (`onOpenAssumptions`) ouvrent le panneau sur cette section.
4. **Données du joueur** (`data`) :
   - **Exporter** : fenêtre native « Enregistrer sous » (nom proposé `wyvern-codex-sauvegarde-AAAA-MM-JJ.json`), qui écrit toute la base du joueur : tables `settings` et `progress` entières (tous les jeux). Format : `{ "app": "wyvern-codex", "format": 1, "exported_at": "<ISO>", "settings": [{ "key", "value" }], "progress": [{ "entity_id", "state", "updated_at" }] }`.
   - **Importer** : fenêtre native « Ouvrir » (filtre `.json`), lecture, validation (`app === "wyvern-codex"`, `format === 1`, tableaux bien formés ; sinon message d'erreur et rien n'est changé), confirmation (« Remplacer ta progression et tes réglages actuels ? »), puis remplacement complet des deux tables et rechargement des données de l'appli.
   - **Réinitialiser le jeu en cours** : confirmation qui propose d'exporter d'abord ; efface la progression (`progress`) et les réglages préfixés par le jeu en cours ; garde les réglages globaux (langue, jeu choisi, premier plan, contenu caché).
5. **À propos** (`about`) : nom et version de l'appli (version Tauri), « Projet de fan non officiel, sans lien avec Capcom », licence MIT et auteur (pierreRoche), sources des données avec leurs adresses en texte sélectionnable (GHS — base MH4U sous licence MIT ; Kiranico), informations de la base de jeu chargée (jeu, version de schéma, date de construction `meta.built_at`, nombre de pages Kiranico en cache `meta.source_versions`).

### Conséquences sur l'existant

- L'en-tête ne garde que les boutons ← → et le titre.
- La barre latérale perd le sélecteur de langue et l'entrée « Hypothèses de calcul », gagne ⚙ et i. La mention « base à mettre à jour » (`db-outdated`) reste dans la barre latérale.
- Tous les textes passent par les dictionnaires (`app/src/i18n`), en français et en anglais.

### Dépendance

Ajout du module officiel Tauri `@tauri-apps/plugin-dialog` / `tauri-plugin-dialog` (fenêtres natives Ouvrir / Enregistrer sous), avec la permission minimale dans `app/src-tauri/capabilities`. La lecture et l'écriture du fichier choisi passent par deux commandes Rust de l'appli (`export_user_data(path, json)`, `import_user_data(path) -> json`), limitées au chemin renvoyé par la fenêtre native.

## Erreurs et cas limites

- Export : échec d'écriture → notification d'erreur, rien d'autre.
- Import : fichier illisible, JSON invalide, autre format → notification d'erreur, données inchangées. Les clés de réglage inconnues sont importées telles quelles (version future de l'appli).
- Annulation d'une fenêtre native ou d'une confirmation → rien ne se passe.
- Retour arrière vers une fiche qui n'existe plus (changement de jeu) : impossible, l'historique est remis à zéro au changement de jeu.

## Tests

- Unitaires : historique (garde `scrollTop` et `tab` par entrée, `back`/`forward` aux bornes) ; export → import redonne les mêmes tables ; import refusé pour un fichier d'un autre format ; réinitialisation limitée au jeu en cours ; décision « raccourci actif ou non » selon l'élément qui a le focus.
- Bout en bout : farm → clic sur une quête → Alt+← → retour au farm, même hauteur ; fiche monstre sur l'onglet Récompenses → objet → bouton ← → onglet Récompenses ; comparateur : section Talents fermée à l'ouverture ; liste des objets sur plusieurs colonnes à largeur normale ; panneau Paramètres : changer la langue, cocher « contenu caché », lien « hypothèses » qui ouvre la section Calculs, bouton i qui montre la version. Les tests existants qui utilisent `toggle-hidden`, `toggle-on-top`, `lang-fr`, `lang-en`, `sidebar-assumptions` ouvrent d'abord le panneau (aide commune dans le harness).

## Hors périmètre

- Historique conservé entre deux lancements.
- Liens cliquables vers des sites externes (« À propos » montre les adresses en texte).
- Fusion d'une sauvegarde avec les données actuelles (l'import remplace).
