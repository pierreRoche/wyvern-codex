# Sous-projet 0b — Appli squelette (design)

- **Date** : 2026-11-10
- **Statut** : validé en brainstorming
- **Contexte** : complète la section 6 de la spec des Fondations ([2026-11-09-fondations-design.md](2026-11-09-fondations-design.md)). La base de jeu MH4U est produite par le pipeline (0a, 0c, 0d) ; le contrat de lecture est [pipeline/schema/LIRE_LES_DONNEES.md](../../../pipeline/schema/LIRE_LES_DONNEES.md).

## 1. Objectif

Une appli PC Windows qui s'ouvre sur la base MH4U et qui offre :
- une barre latérale ;
- un sélecteur de jeu ;
- une recherche globale Ctrl+K ;
- des fiches minimales navigables ;
- une base de progression prête à l'emploi ;
- des écrans d'erreur clairs ;
- des tests de la logique et de bout en bout.

Les vraies fiches lisibles et la recherche « matériau → quêtes » relèvent du sous-projet 1.

### Critère de fin

1. `npm run tauri dev` (dans `app/`) ouvre l'appli sur MH4U.
2. Ctrl+K trouve n'importe quel monstre, objet, quête, arme ou talent par son nom français.
3. Chaque type d'élément a une fiche minimale, avec des liens cliquables vers les éléments liés.
4. Les 5 scénarios de bout en bout passent sur l'appli compilée.
5. Les tests Vitest et ceux du pipeline passent.
6. `npm run tauri build` produit un installateur qui embarque la base de jeu.

### Hors périmètre

Fiches détaillées et mises en forme, recherche de drops, calculateur, édition de la progression (la base existe, aucun écran ne l'utilise encore), autres jeux que MH4U, macOS/Linux, mise à jour automatique.

## 2. Décisions (brainstorming du 2026-11-10)

| Sujet | Décision |
|---|---|
| Technologie | Tauri 2 + React + TypeScript + Vite. Rust et les outils de compilation MSVC sont installés (2026-11-10) |
| Périmètre | Squelette seulement |
| Accès aux données | Plugin officiel `tauri-plugin-sql` (SQLite) ; requêtes en TypeScript derrière une interface `SqlExecutor` |
| Rust | Minimal : plugins `sql` et `log`, et 4 commandes (`app_paths`, `list_game_dbs`, `quarantine_file`, `backup_file`) |
| Tests de la logique | Vitest ; `SqlExecutor` branché sur le SQLite intégré à Node (`node:sqlite`) et sur une petite base de test générée par le pipeline |
| Tests de bout en bout | Playwright connecté à la fenêtre WebView2 de l'appli compilée, via le protocole de débogage Chrome (CDP) |

## 3. Architecture

```
app/
├── package.json, vite.config.ts, tsconfig.json, vitest.config.ts, playwright.config.ts
├── scripts/prepare-game-db.mjs   # copie data/*.game.db dans src-tauri/resources/ (vérifie meta.schema_version)
├── src-tauri/
│   ├── Cargo.toml, build.rs, tauri.conf.json, capabilities/default.json
│   └── src/lib.rs, main.rs
├── src/
│   ├── main.tsx, App.tsx, styles.css
│   ├── data/   executor.ts, tauriExecutor.ts, gameDb.ts, userDb.ts, search.ts, entities.ts, paths.ts
│   ├── shell/  Sidebar.tsx, GameSelector.tsx, SearchPalette.tsx, history.ts, ErrorScreen.tsx, Notifications.tsx
│   └── modules/ EntityPage.tsx, entityConfig.ts (une configuration par type : monstres, quêtes, objets, armes, talents)
└── tests/
    ├── unit/   (Vitest)
    ├── fixtures/test.game.db (générée par le pipeline)
    └── e2e/    (Playwright)
```

### Règles

1. **`data/` ne dépend ni de React ni de Tauri** (sauf `tauriExecutor.ts` et `paths.ts`). Toute la logique se teste avec `node:sqlite`.
2. **Le côté Rust ne contient aucune logique métier.**
3. **Le contrat de lecture est `LIRE_LES_DONNEES.md`** :
   - valeurs vides affichées « — » ;
   - `jp_only` et `not_in_fr` masqués par défaut ;
   - la progression ne référence que des identifiants stables (objets, monstres, quêtes, armes, armures, joyaux, talents).

## 4. Composants

### 4.1 Chemins et fichiers

- La commande Rust `app_paths()` renvoie `{ dataDir, userDir }` :
  - `dataDir` vaut les ressources embarquées de l'appli, ou la variable d'environnement `MHAPP_DATA_DIR` si elle est définie ;
  - `userDir` vaut `%APPDATA%\MonsterHunterAppli`, ou `MHAPP_USER_DIR` si elle est définie.
- `list_game_dbs(dir)` liste les fichiers `*.game.db`.
- `quarantine_file(path)` renomme le fichier en `<nom>.corrupt-<horodatage>` et renvoie le nouveau chemin.
- `backup_file(path, suffix)` copie le fichier en `<nom>.bak-<suffix>`.
- Journal : le plugin `log` écrit dans `<userDir>\logs`.

### 4.2 Base de jeu (`gameDb.ts`)

- Ouverture via l'exécuteur, puis lecture de `meta`. Si `schema_version` ≠ 2, l'erreur typée `IncompatibleGameDb(trouvée, attendue)` est levée. Si le fichier est absent, c'est `MissingGameDb`.
- Le plugin ne permet pas d'ouvrir une base en lecture seule. On s'interdit donc toute écriture côté appli : l'interface `GameDb` n'expose que des lectures.

### 4.3 Base de progression (`userDb.ts`)

- Tables :
  - `schema_migrations(version, applied_at)` ;
  - `settings(key, value)` ;
  - `progress(entity_id, state, updated_at)`.
- **Migrations versionnées** : une sauvegarde `user.db.bak-<version>` est faite avant chaque migration.
- **Fichier illisible** (ouverture ou `PRAGMA integrity_check` en échec) : il est mis en quarantaine, une base neuve est créée, et une notification indique le chemin du fichier mis de côté.
- **Réglages** : `last_game`, `always_on_top`, `show_hidden_content` (contenu japonais et quêtes absentes de la version FR).

### 4.4 Recherche (`search.ts`)

- **Index en mémoire** construit au chargement du jeu : monstres, objets (hors armes, armures et joyaux, qui ont leur propre type), quêtes, armes, talents.
- **Normalisation** : minuscules, sans accents, ponctuation remplacée par des espaces.
- **Classement** : exact > début du nom > contient > approché. L'approché utilise une distance d'édition ≤ 2, seulement pour les requêtes de 5 caractères ou plus.
- Au plus 50 résultats, groupés par type.
- Les entrées `jp_only` et `not_in_fr` sont exclues, sauf si `show_hidden_content` est activé.

### 4.5 Fiches (`entities.ts`, `EntityPage.tsx`)

- Une fiche affiche : le nom FR, le nom EN, un tableau clé/valeur de toutes les colonnes (« — » pour une valeur vide), et des **sections de liens**.
- Liens par type :
  - **monstre** : drops (avec rang et condition), quêtes, hitzones ;
  - **objet** : monstres qui le donnent, quêtes qui le donnent, recettes qui l'utilisent ;
  - **quête** : monstres (avec rang de drop), récompenses par boîte ;
  - **arme** : parent, enfants, matériaux ;
  - **talent** : arbre de talent.
- Les sections et leurs requêtes sont décrites dans `entityConfig.ts`, une configuration par type, et non écrites à la main dans chaque page.

### 4.6 Structure de l'appli (`shell/`)

- **Barre latérale** : Monstres, Quêtes, Objets, Armes, Talents. Chaque entrée ouvre une liste simple et filtrable des éléments.
- **Sélecteur de jeu** dans l'en-tête.
- **Palette Ctrl+K** : saisie, résultats groupés, navigation ↑ ↓ Entrée Échap.
- **Historique de navigation** : Alt+← pour revenir, Alt+→ pour avancer.
- **Écrans d'erreur** : base absente (avec la commande pour la générer), base incompatible (versions trouvée et attendue).
- **Notifications** non bloquantes.
- **Option « toujours au premier plan »**.
- **Thème sombre**, largeur minimale de 600 px.

### 4.7 Base embarquée

`scripts/prepare-game-db.mjs`, lancé avant `tauri dev` et `tauri build`, copie `../data/mh4u.game.db` dans `src-tauri/resources/`. Il échoue avec un message clair si le fichier est absent ou si `schema_version` ≠ 2.

## 5. Tests

- **Base de test** : le pipeline Python gagne une commande pour générer la base de test (`python -m pipeline build-fixture <chemin>`), à partir de la mini base GHS et des fixtures Kiranico de ses tests. On obtient ainsi le vrai schéma v2 avec quelques entités.
- **Vitest** :
  - recherche : accents, casse, fautes de frappe, classement, limite de 50, contenu masqué ;
  - base de progression : création, migration et sauvegarde, quarantaine ;
  - base de jeu : version incompatible, base absente ;
  - fiches : sections de liens, valeurs « — ».
- **Playwright de bout en bout** : l'appli compilée en mode debug est lancée avec la variable d'environnement qui ouvre un port de débogage à WebView2, ainsi que `MHAPP_DATA_DIR` et `MHAPP_USER_DIR` pointant vers des dossiers temporaires. Les 5 scénarios de la section 1 sont joués.
- **Commandes** (dans `app/`) : `npm test` (Vitest), `npm run test:e2e` (build debug + Playwright).

## 6. Risques

- **Pilotage de WebView2 par Playwright via CDP** : c'est la partie la plus délicate. On la valide dès la première tâche du plan, avec un test « l'appli s'ouvre et affiche son titre ».
- **Pas de lecture seule avec le plugin SQL** : on compense par une interface de lecture seule et par un test qui vérifie qu'aucune requête d'écriture n'est envoyée à la base de jeu.
- **Temps de première compilation Rust** : plusieurs minutes, une seule fois. Il est indiqué dans le README.

## 7. Écarts d'implémentation

- Les `SECTIONS` (requêtes de liens des fiches) vivent dans `data/entities.ts`, et non dans `modules/entityConfig.ts` : elles sont ainsi testables sans l'interface.
- `paths.ts` est devenu `fileOps.ts` (chemins et opérations sur fichiers).
- Commande Rust supplémentaire : `file_exists`.
- Connexions SQL comptées par chemin (`refCountedOpen.ts`) : le plugin SQL clé ses pools par chemin, fermer un handle périmé couperait la connexion d'un autre ouvreur.
- Instance unique (`tauri-plugin-single-instance`) : deux instances ne doivent jamais se disputer `user.db`.
- Quarantaine de `user.db` uniquement en cas de corruption avérée (contrôle d'intégrité, « not a database », etc.) ; une base verrouillée ou une erreur d'accès/E/S remonte à l'écran d'erreur sans toucher au fichier.
- Lecture seule : contrairement à ce que dit la section 6, le plugin SQL accepte `sqlite:<chemin>?mode=ro` ; la base de jeu est ouverte ainsi (`openTauriReadOnly`), en plus du test « aucune écriture ».
- Les commandes Rust `quarantine_file` et `backup_file` refusent tout chemin hors du dossier utilisateur ; la quarantaine n'écrase jamais un fichier existant.
