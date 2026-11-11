# Monster Hunter Appli

Compagnon personnel de bureau pour Monster Hunter 4 Ultimate : fiches de monstres, armes, armures et objets, recherche rapide et suivi de progression. Voir la [feuille de route](docs/roadmap.md).

## Prérequis

- Python 3.12 ou plus récent
- Node 22.13 ou plus récent (26 recommandé) : `node:sqlite` est utilisé sans option dans les tests
- Rust (via rustup, chaîne MSVC) et les outils de compilation C++ de Visual Studio
- WebView2 (déjà présent sur Windows 11)

## Générer la base de jeu

À la racine du dépôt :

```bash
python -m venv .venv
.venv/Scripts/python -m pip install -e ".[dev]"
.venv/Scripts/python -m pipeline fetch mh4u
.venv/Scripts/python -m pipeline build mh4u --offline
```

Le fichier produit est `data/mh4u.game.db` (non versionné).

La base de test des tests unitaires (`app/tests/fixtures/test.game.db`) se régénère avec :

```bash
.venv/Scripts/python -m pipeline build-fixture app/tests/fixtures/test.game.db
```

## Lancer l'appli

```bash
cd app
npm install
npm run tauri dev
```

La première compilation prend quelques minutes. Si `cargo` est introuvable dans Git Bash : `export PATH="$HOME/.cargo/bin:$PATH"` (ou ouvrir un nouveau terminal après l'installation de rustup).

## Comparateur de dégâts

Accès : entrée « Comparateur » de la barre latérale, ou bouton « Comparer sur ce monstre » sur une fiche monstre. On choisit un monstre et son état, puis 1 à 4 configurations (arme de corps à corps, tranchant, mécanique, talents, objets, repas) ; le tableau donne les dégâts moyens par partie, avec la meilleure case en évidence et un détail du calcul. Les configurations peuvent être enregistrées sous un nom et rechargées ; la dernière comparaison est retrouvée au redémarrage.

Limites (rappelées sous le tableau) : dégâts par coup moyen du combo de référence, hors défense de quête, sans recharge de tranchant ; arcs et fusarbalètes exclus. Les valeurs non confirmées portent un badge « estimation ».

Corriger un chiffre : modifier `pipeline/rules/mh4u.yaml` (chaque valeur a sa source), puis reconstruire la base : `.venv/Scripts/python -m pipeline build mh4u --offline`.

## Collection

Accès : entrée « Collection » de la barre latérale, ou boutons « Forgée » et « Voir dans l'arbre » sur une fiche d'arme. L'onglet Armes affiche l'arbre de forge d'un type d'arme (puces de types, recherche) ; l'onglet Armures liste les sets avec un profil Lame ou Artilleur, un filtre de rang et de sexe. Chaque arme ou pièce peut être marquée « forgée » ou « objectif » : un objectif affiche le chemin de forge (création la plus proche ou arme forgée, puis améliorations) et ses matériaux. La liste de courses additionne les matériaux de tous les objectifs sans double compte. Les pourcentages de progression tiennent compte du profil ; le contenu japonais (masqué par défaut) est exclu sauf si « Afficher le contenu masqué » est coché.

Les cases cochées sont enregistrées dans la table `progress` de la base utilisateur (`user.db`, dans `%APPDATA%\MonsterHunterAppli`) ; la base de jeu n'est jamais modifiée.

## Tests

```bash
.venv/Scripts/python -m pytest -q    # pipeline (racine)
cd app
npm test                             # tests unitaires (Vitest)
npm run test:e2e                     # bout en bout (Playwright, compile l'appli en mode debug)
```

Les tests de bout en bout ont besoin de la vraie base de jeu : exécuter d'abord l'étape « Générer la base de jeu ».

`npm test` inclut aussi des tests sur la vraie base (`app/tests/unit/realDb.test.ts`), sautés si `data/mh4u.game.db` n'existe pas. Après le passage au schéma v3, la base doit être reconstruite (`python -m pipeline build mh4u --offline`).

Variables d'environnement utiles (tests et débogage) :

- `MHAPP_DATA_DIR` : dossier contenant les `*.game.db` (remplace les ressources embarquées).
- `MHAPP_USER_DIR` : dossier de progression, réglages et journaux (remplace `%APPDATA%\MonsterHunterAppli`).
- `E2E_SKIP_BUILD=1` : `npm run test:e2e` réutilise le binaire debug existant au lieu de le recompiler.
- L'appli n'autorise qu'une instance à la fois : fermer l'appli installée (ou `tauri dev`) avant de lancer `npm run test:e2e`.
- `npm run typecheck` vérifie les types de `src` et des tests.

## Installateur

```bash
cd app
npm run tauri build
```

Les installateurs sont produits dans `app/src-tauri/target/release/bundle/`. La base de jeu `data/mh4u.game.db` doit exister avant la compilation : elle est embarquée dans les ressources.

## Où sont les fichiers

- Progression, réglages et journaux : `%APPDATA%\MonsterHunterAppli`
- Lecture des données de jeu : [`pipeline/schema/LIRE_LES_DONNEES.md`](pipeline/schema/LIRE_LES_DONNEES.md)
