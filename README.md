# Wyvern Codex

<img src="app/src-tauri/icons/128x128@2x.png" alt="Logo Wyvern Codex" width="128" align="right">

Compagnon de bureau hors ligne, en français et en anglais, pour Monster Hunter 4 Ultimate. Il rassemble les informations que le jeu ne montre pas : faiblesses des monstres, chances de récompense par quête, arbres de forge, talents d'armure. Il sert aussi à suivre ta partie, quêtes faites et objectifs de forge compris. L'architecture prévoit les autres épisodes (de Monster Hunter à Generations Ultimate), mais seul MH4U est disponible aujourd'hui.

Application Windows (Tauri 2, React, TypeScript), sans compte ni connexion : tout est stocké sur ton ordinateur.

## Fonctionnalités

- **Encyclopédie** : monstres (zones de dégâts, états, récompenses par rang), armes, armures, objets, quêtes, talents et arbres de talent (pièces d'armure et joyaux qui donnent des points), avec recherche rapide (Ctrl+K) et « Où l'obtenir » pour chaque matériau.
- **Listes d'équipement** : armes et armures filtrables (type, rareté, élément, résistances, talent) et triables (brut réel, élément, affinité, emplacements, défense).
- **Comparateur de dégâts** : jusqu'à 4 configurations comparées partie par partie sur un monstre, corps à corps, arcs et fusarbalètes, avec talents, objets, repas et défense de quête.
- **Collection** : arbres de forge, armes et armures forgées ou en objectif, liste de courses des matériaux.
- **Farm** : stock de matériaux, marge de sécurité et plan de quêtes pour obtenir ce qui manque.
- **Camelot wyvérien** : 128 échanges de matériaux, avec la quête qui débloque chacun et les quêtes à farmer pour le matériau à donner.
- **Progression** : quêtes faites, règles d'ouverture des quêtes, prochaine étape. Les quêtes à apparition aléatoire sont signalées et filtrables.
- **Builds** : assembleur manuel (talents, joyaux, talismans) et recherche automatique des meilleurs builds.
- **Cantine** : quels repas donnent quel talent de félyne, ingrédients débloqués.
- **Retour arrière** (boutons ← →, Alt+←/→, boutons latéraux de la souris) : retrouve la page, l'onglet et la position de défilement.
- **Panneau Paramètres** (⚙) : langue, affichage, hypothèses de calcul, sauvegarde / restauration des données du joueur, À propos.

Le détail de chaque écran est décrit plus bas.

## Données de jeu et sources

Le dépôt ne contient **pas** la base de jeu. Tu la construis toi-même avec le pipeline Python (section « Générer la base de jeu »), à partir de deux sources :

- la base de l'application [MonsterHunter4UDatabase](https://github.com/gatheringhallstudios/MonsterHunter4UDatabase) de Gathering Hall Studios ;
- les pages de [Kiranico](https://kiranico.com) (noms français, récompenses, zones de dégâts…). Le pipeline les télécharge une par une, au plus une par seconde, et les garde en cache pour ne les demander qu'une fois.

Des règles et corrections documentées s'y ajoutent (`pipeline/rules/`, `pipeline/corrections/`, recherches dans `docs/research/`). Merci à ces projets : sans eux, cette appli n'existerait pas. Les données restent la propriété de leurs auteurs.

L'installeur public, qui embarque la base de jeu, est distribué gratuitement sur un dépôt séparé ([wyvern-codex-releases](https://github.com/pierreRoche/wyvern-codex-releases/releases/latest)) ; le texte de sa page est dans [`docs/release/README.md`](docs/release/README.md). Contact, y compris pour toute demande d'ayant droit : studio.roche.officiel@gmail.com. L'appli ou une donnée est retirée sur simple demande.

Wyvern Codex est un projet de fan, non officiel, sans lien avec Capcom. Monster Hunter est une marque de Capcom Co., Ltd.

## Licence

Le code est distribué sous licence [MIT](LICENSE). Cette licence ne couvre pas les données de jeu ni les marques citées plus haut.

## Langue

L'appli s'affiche en français ou en anglais. Au premier lancement, elle prend la langue de Windows (français si Windows est en français, anglais sinon) ; le sélecteur FR / EN des Paramètres (⚙) change la langue tout de suite, et le choix est retenu (réglage `app.language` de `user.db`). En anglais, les noms du jeu sont ceux de la version US. La recherche (Ctrl+K) trouve un nom dans les deux langues. Tous les écrans sont traduits. Les textes de la base de jeu (états des monstres, conditions de récompense, munitions, conditions d'ouverture des quêtes, règles) sont aussi traduits ; une base construite avec une version plus ancienne du pipeline les affiche en français (« Game database out of date » dans la barre latérale) : reconstruis-la.

Pour les tests, la variable d'environnement `MHAPP_LANG` (ex. `en-US`) remplace la langue de Windows.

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

Accès : entrée « Comparateur » de la barre latérale, ou bouton « Comparer sur ce monstre » sur une fiche monstre. On choisit un monstre, son état et, si on veut, une quête où il apparaît : son multiplicateur de défense s'affiche et reste modifiable (de 0,1 à 2 ; « valeur manuelle » ; « défense inconnue, saisis-la » quand la quête n'a pas de donnée). Puis 1 à 4 configurations : une arme de corps à corps (coup — combinaison de référence par défaut ou n'importe quel coup de l'arme, groupé par mode —, tranchant, mécanique), un arc (niveau de charge, enrobage) ou une fusarbalète (munition avec sa capacité, nombre d'impacts), avec talents, objets et repas — seuls ceux qui s'appliquent à l'arme sont proposés. Le tableau donne les dégâts par partie : par coup moyen de la combinaison de référence ou pour le coup choisi en entier (tous ses impacts) au corps à corps, par tir complet pour les arcs et fusarbalètes (« par tir complet : N impacts »), distance critique atteinte sauf si la case « Hors distance critique » est cochée ; la défense de quête s'applique en dernier à tout (« défense de quête ×0,70 »). La meilleure case est en évidence et un détail du calcul s'ouvre au clic. Les configurations (coup compris) peuvent être enregistrées sous un nom et rechargées ; la dernière comparaison, sa quête et la défense saisie sont retrouvées au redémarrage. Depuis l'assembleur de build, « Envoyer au comparateur » accepte toutes les armes.

Limites (rappelées sous le tableau) : sans recharge de tranchant ; tir rapide et tir accroupi des fusarbalètes non comptés ; défense de quête connue pour quelques quêtes de Fatalis seulement (sinon à saisir). Un nom de coup traduit faute de nom officiel porte « nom à confirmer ». Une munition ou un niveau de charge marqué « * » demande un talent (note affichée sous le choix). Les valeurs non confirmées portent un badge « estimation » ; c'est le cas du brut des fusarbalètes (correction ×1,3 légère, ×1,48 lourde). Une base de schéma 7 ou plus ancienne affiche « base à mettre à jour » pour les arcs et fusarbalètes ; une base de schéma 8 ou plus ancienne ne propose que la combinaison de référence et une défense saisie à la main.

Corriger un chiffre : modifier `pipeline/rules/mh4u.yaml` (chaque valeur a sa source ; coups : section `moves` ; tirs : sections `ranged_shots`, `ranged_coatings` et `ammo_corrections`) ou `pipeline/rules/mh4u-quest-mods.yaml` (défense de quête), recherches dans `docs/research/mh4u-coups-defense.md` et `docs/research/mh4u-tirs.md`, puis reconstruire la base : `.venv/Scripts/python -m pipeline build mh4u --offline`.

## Collection

Accès : entrée « Collection » de la barre latérale, ou boutons « Forgée » et « Voir dans l'arbre » sur une fiche d'arme. L'onglet Armes affiche l'arbre de forge d'un type d'arme (puces de types, recherche) ; l'onglet Armures liste les sets avec un profil Lame ou Artilleur, un filtre de rang et de sexe. Chaque arme ou pièce peut être marquée « forgée » ou « objectif » : un objectif affiche le chemin de forge (création la plus proche ou arme forgée, puis améliorations) et ses matériaux. La liste de courses additionne les matériaux de tous les objectifs sans double compte. Les pourcentages de progression tiennent compte du profil ; le contenu japonais (masqué par défaut) est exclu sauf si « Afficher le contenu masqué » est coché.

Les cases cochées sont enregistrées dans la table `progress` de la base utilisateur (`user.db`, dans `%APPDATA%\MonsterHunterAppli`) ; la base de jeu n'est jamais modifiée.

## Farm

Accès : entrée « Farm » de la barre latérale, ou bouton « Ouvrir le plan de farm » de la liste de courses de la collection. L'écran part des objectifs marqués dans la collection : il liste les matériaux nécessaires (zennys compris) et tu y saisis ce que tu possèdes déjà. La saisie accepte la virgule ou le point, arrondit à l'entier le plus proche (2,5 → 3), ramène un négatif à 0 et plafonne au besoin ; une saisie non numérique est refusée (champ en rouge, dernière valeur valide conservée) et validée à la sortie du champ ou sur Entrée.

La marge de sécurité (Aucune ×1, Prudente ×1,5 par défaut, Large ×2) multiplie ce qui manque pour fixer la cible. Le plan de farm est glouton : à chaque étape, la quête qui rapporte le plus de matériaux encore manquants, avec son nombre de passages estimé (tuer ou capturer selon ce qui rapporte le plus), au plus 30 étapes (« plan tronqué » au-delà). Les filtres sont les mêmes que « Où l'obtenir ». Le détail par matériau montre les quêtes qui le fournissent.

Camelot wyvérien : un matériau qu'aucune quête ne donne avec les filtres choisis, mais qui s'échange, est remplacé dans le plan par le matériau à donner (1 contre 1), ajouté à « Ce qu'il te faut ». Si l'échange n'est pas débloqué, « À débloquer d'abord » donne la quête à faire et les étapes pour y accéder. Un échange compte comme débloqué quand sa quête est cochée « faite » dans Progression. Si une quête donne aussi le matériau avec les filtres choisis, le plan garde la quête. Après un échange en jeu, mets les deux quantités à jour toi-même, dans l'ordre que tu veux : le matériau donné reste affiché, avec sa quantité réelle non plafonnée, tant qu'il t'en reste en stock.

Limites : les matériaux qui ne s'obtiennent pas en quête (achetés, combinés…) sont listés comme introuvables ; les passages sont des espérances statistiques, pas des garanties. Stock et marge sont enregistrés par jeu dans `user.db`.

## Progression

Accès : entrée « Progression » de la barre latérale. Deux onglets, Caravane et Guilde (le dernier choisi est retenu) ; les quêtes d'événement n'y figurent pas. L'en-tête contient le rang de chasseur (facultatif), le raccourci « J'en suis à … ★N », qui coche après confirmation les quêtes clés et urgentes de ★1 à ★N−1 sans toucher aux quêtes normales ni rien décocher, et le bouton « Règles d'ouverture et sources » (panneau).

« Prochaine étape » donne le niveau actuel, les quêtes clés restantes (les disponibles d'abord), la quête urgente, les quêtes nouvellement débloquées (disponibles grâce à une condition autre que le niveau) et les quêtes proches (bloquées par une seule condition, affichée). Toutes les quêtes du lieu sont listées par niveau. Une condition non vérifiée, de texte libre, ou un rang requis alors que le rang n'est pas saisi, donne l'état « à vérifier » (« condition à vérifier en jeu »).

Chaque fiche de quête a une case « Quête faite », une section « Comment la débloquer » (quêtes à faire dans l'ordre, conditions spéciales et sources) et une section « Débloque ».

Les quêtes faites sont enregistrées dans la table `progress` de `user.db` ; rang et onglet sont des réglages par jeu. Les règles viennent de `pipeline/rules/mh4u-unlocks.yaml` (recherche : `docs/research/mh4u-unlocks.md`) ; après une correction, reconstruire la base : `.venv/Scripts/python -m pipeline build mh4u --offline`. Une base de schéma 5 affiche « base à mettre à jour » dans cet écran.

## Builds

Accès : entrée « Builds » de la barre latérale, ou bouton ⚒ « Essayer dans un build » d'une pièce dans Collection > Armures (la pièce va dans le build courant, sinon dans un nouveau build).

L'en-tête choisit le build enregistré (Nouveau, Dupliquer, Renommer, Supprimer avec confirmation), le profil Lame / Artilleur, le personnage (homme / femme) et l'interrupteur « Seulement mes pièces forgées ». À gauche, une ligne par emplacement (arme, tête, torse, bras, taille, jambes, talisman) : recherche par nom, filtre de rang (Rang Bas, Rang Haut, Rang G), points de talent de l'élément, emplacements (● occupé, ○ libre) et joyaux qui tiennent dans la place restante ; une pièce ou une arme non forgée affiche « non forgée », sa recette et « + objectif » (état « objectif » de la collection). Les pièces incompatibles avec le profil ou le personnage ne sont pas proposées ; une incohérence (pièce déjà choisie, profil changé) est signalée, le build reste calculé.

À droite : talents actifs (positifs puis négatifs, en rouge), points par arbre avec la distance au prochain palier (« Attaque 13/15 : encore 2 »), défense « base → max », les 5 résistances, les avertissements (incohérence, élément disparu de la base, joyau retiré) et « Envoyer au comparateur », qui crée une nouvelle configuration avec l'arme (corps à corps) et les modificateurs des talents actifs ; les talents sans modificateur sont listés « ignorés par le comparateur ». Une pièce « Torse + » recopie les points du torse, joyaux du torse compris.

« Mes talismans » : talent principal et points, second talent facultatif (points positifs ou négatifs), 0 à 3 emplacements, nom facultatif. Supprimer un talisman utilisé demande confirmation et retire le talisman des builds concernés.

Onglet « Recherche » : profil, personnage, rang, « seulement mes pièces forgées », « seulement ce que je peux fabriquer », « exclure les pièces d'événement », arme (pour ses emplacements) et talisman choisis d'avance ; 1 à 6 talents voulus (palier, par exemple « Attaque +3 (Attaque 20) ») ; résistances minimales facultatives ; « Aucun talent négatif » ou une liste de talents négatifs interdits ; tri par défense maximale, nombre de joyaux, résistance à un élément ou nombre de pièces déjà forgées. La recherche (dans un Web Worker, progression affichée, « Annuler », arrêt au bout de 60 s avec les résultats partiels) fait varier les 5 pièces et les joyaux et garde les 50 meilleurs builds : pièces, joyaux par élément, talents actifs (négatifs en rouge), défense, résistances. « Ouvrir dans l'assembleur » crée le build « Recherche N ». Sans résultat, un diagnostic donne le maximum atteignable pour chaque talent ou résistance impossible avec ces filtres.

Filtres de fabrication (cochés par défaut) :
- « Seulement ce que je peux fabriquer (selon Progression) » : une pièce ou un joyau n'est proposé que si chacun de ses matériaux s'obtient dans une quête déjà débloquée dans Progression (quêtes cochées « faites », rang de chasseur ; une condition « à vérifier » compte comme remplie). Un matériau qui ne vient d'aucune quête (acheté, combiné) ne bloque pas ; ce n'est pas le cas d'un matériau de monstre (voir Limites). Si un matériau est à la fois « événement » et « pas encore accessible », « événement » l'emporte. Une pièce marquée « forgée » dans Progression n'est jamais écartée par aucun des deux filtres et ne porte aucune mention dans l'assembleur. Un joyau qui a plusieurs recettes est proposé dès qu'une seule est faisable. Ce filtre écarte aussi ce dont la recette est inconnue : 87 joyaux composites (Shogun, Furie, Trésor…) et 55 pièces d'armure (ensembles GX, Haut-métal S, cinq pièces de tête).
- « Exclure les pièces d'événement » : écarte ce dont un matériau ne vient que de quêtes d'événement (tickets, coupons…). Les pièces et joyaux sans recette connue ne sont pas écartés par ce filtre.
- Une ligne indique combien de pièces et de joyaux sont écartés, et un rappel invite à cocher ses quêtes dans Progression quand moins de 5 le sont. Sans résultat, le diagnostic cite les filtres actifs. Dans l'assembleur, ces éléments restent choisissables avec la mention « pas encore accessible », « événement » ou « recette inconnue ».
- Limites : l'appli ne connaît ni les expéditions ni les quêtes de guilde aléatoires. Un matériau de monstre sans aucune quête normale connue est donc compté comme obtenable dès qu'une quête normale du rang où il tombe (Rang Bas, Rang Haut ou Rang G) est débloquée. Exception : Fatalis, Fatalis blanc, Dalamadur, Rathian d'or et Rathalos d'argent de rang G, affrontés seulement par événement (`pipeline/rules/mh4u-event-monsters.yaml`), comptent comme « événement ». Les objets achetés ne sont pas jugés. Les recettes des joyaux viennent de Kiranico (repli sur GHS) : une base de jeu de schéma 10 ou plus ancienne n'a pas ces recettes et ne filtre pas les joyaux (la ligne d'écartés le précise ; régénérer la base). Avec une base de schéma 10 ou plus ancienne, 12 pièces (Khezu S…, Poudre de vie) sont aussi marquées « événement » à tort : régénérer la base. Un matériau du Camelot wyvérien est aussi obtenable par échange si la quête qui débloque l'échange est cochée « faite » et si le matériau à donner est obtenable.

Builds, talismans et dernière demande de recherche sont enregistrés par jeu dans `user.db` (réglages `build.saved`, `build.talismans` et `build.search` ; les résultats de recherche ne sont pas enregistrés) ; aucune donnée n'est écrite dans la base de jeu.

## Cantine

Accès : entrée « Cantine » de la barre latérale. Trois onglets :

- « Chercher un talent » : on tape le nom d'un talent de félyne ; l'appli liste les repas qui le donnent (catégories, cuisson, bonus, autres talents, chance), garantis d'abord, puis par chance décroissante. Pour chaque catégorie, les ingrédients concrets sont marqués ✓ (débloqué) ou ✗ (à débloquer, avec un lien vers la quête). Les repas où le talent n'arrive que par le « Talent du jour » sont regroupés à part.
- « Composer un repas » : deux catégories, un ingrédient par catégorie (le meilleur débloqué par défaut) et une cuisson donnent le bonus (avec sa taille selon le niveau des ingrédients quand la règle est connue) et les talents possibles (avec leur chance, sinon « non vérifiée »).
- « Ingrédients » : les 24 ingrédients par catégorie et niveau, débloqués ou non, avec leur quête de déblocage et le compteur « N / 24 débloqués ».

Les noms des ingrédients n'ont pas de version française connue : le nom anglais est affiché avec « nom FR à confirmer ». Les règles (Talent du jour, Pompette, chances, taille des bonus, améliorations) sont rappelées en bas de l'écran avec leurs sources ; une règle non confirmée est marquée « non vérifié ». Un ingrédient se débloque quand sa quête est cochée « faite » (Progression ou fiche de quête) ; la fiche d'une quête de déblocage affiche « Débloque l'ingrédient : … ». Noms et règles viennent de `pipeline/rules/mh4u-cantine.yaml` (recherche : `docs/research/mh4u-cantine.md`) ; après une correction, reconstruire la base : `.venv/Scripts/python -m pipeline build mh4u --offline`. Une base de schéma 5 ou 6 affiche « base à mettre à jour » dans cet écran.

## Tests

```bash
.venv/Scripts/python -m pytest -q    # pipeline (racine)
cd app
npm test                             # tests unitaires (Vitest)
npm run test:e2e                     # bout en bout (Playwright, compile l'appli en mode debug)
```

Les tests de bout en bout ont besoin de la vraie base de jeu : exécuter d'abord l'étape « Générer la base de jeu ».

`npm test` inclut aussi des tests sur la vraie base (`app/tests/unit/realDb.test.ts`), sautés si `data/mh4u.game.db` n'existe pas. Après le passage au schéma v9, la base doit être reconstruite (`python -m pipeline build mh4u --offline`).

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
