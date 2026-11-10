# Sous-projet 1 — Encyclopédie et recherche de drops (MH4U)

Date : 2026-11-10. Dépend du sous-projet 0 (pipeline, base de jeu v2, squelette Tauri).
Contrat des données : `pipeline/schema/LIRE_LES_DONNEES.md` (fait foi en cas de doute).

## Objectif

1. Une **fiche monstre riche** : faiblesses par phase, drops par rang, hitzones avec le meilleur type de dégâts par partie, objets et statuts, parties cassables.
2. Une **recherche « où obtenir ce matériau ? »** sur la fiche objet : les quêtes classées par **chance d'obtenir au moins un exemplaire par quête**, avec le nombre moyen de quêtes nécessaires et des **conseils** (capturer ou tuer, parties à casser…).

Hors périmètre : sources hors quêtes (expéditions, boutique, combinaisons, Wyporium), liste des quêtes sur la fiche monstre, cantine (sous-projet 7), suivi de farm multi-exemplaires (sous-projet 4).

## 1. Moteur de calcul des chances

Module TypeScript pur, sans accès à la base : `app/src/domain/dropChance.ts`.

### Entrées

- Une liste de **sources** pour une quête, chacune avec : type, monstre éventuel, condition, `p` (% par tirage, peut être inconnu), garanti ou non, boîte de récompense éventuelle.
- Les **hypothèses de calcul** (section 4).

### Nombre de tirages par type de source

| Type (`condition_kind` / origine) | Tirages `n` par défaut | Statut |
|---|---|---|
| Découpe corps (`body_carve` et variantes « haut/bas du corps ») | `monsters.body_carves`, sinon 3 | 3 confirmé par le joueur ; exceptions par monstre |
| Découpe queue (`tail_carve`) | 1 | confirmé |
| Autres découpes (tête, bouche, « feint la mort », KO…) | 1 | estimation |
| Casse de partie (`break`) | 1 par partie | estimation |
| Capture (`capture`) | 2 | estimation |
| Étoile scintillante (`shiny`) | 1 | estimation |
| Autres (`other` : virus, minage sur le dos…) | 1 | estimation |
| Ligne aléatoire de boîte de récompense (A, B, sub) | 3 par boîte | estimation |
| Point de récolte (un couple zone + type de point) | 1 par point | estimation |

### Formules

- Source aléatoire : `P = 1 − (1 − p)^n`. Les lignes en double (même objet, même condition) sont additionnées avant le calcul.
- Source garantie (`percentage = 100` en récompense) : `P = 1`.
- **Repas dépeceur** (choix : aucun, Félyne dépeceur, Félyne dépeceur+, avec un taux `q` modifiable, 25 % et 50 % par défaut, valeurs arbitraires) : s'applique aux découpes du corps et de la queue d'un monstre, au plus un dépeçage en plus. Pour une source de découpe : `P = (1 − q)·P(n) + q·P(n + 1)`.
- **Scénarios** pour la quête :
  - **Tuer** = toutes les découpes + casses + étoiles + autres + boîtes + récolte.
  - **Capturer** = captures + découpe de queue + casses + étoiles + autres + boîtes + récolte. N'existe que si **au moins un** monstre non instable de la quête est capturable (il a des drops de capture à son `drop_rank`) ; dans ce scénario, les monstres capturables sont capturés et les autres sont tués (leurs sources « Tuer » s'appliquent).
  - Chance du scénario : `P = 1 − Π(1 − P_source)` sur toutes ses sources, tous monstres confondus.
- **Chance affichée** = meilleur scénario. Chaque quête rend aussi la chance de l'autre scénario.
- **Espérance** (exemplaires par quête) : `Σ n·p·quantité` (+ quantité des garantis), avec le même choix de scénario.
- **Nombre de quêtes** : moyenne `1 / P` ; pour 90 % de chances `⌈ln(0,1) / ln(1 − P)⌉`. Si `P = 1` : 1. Si `P = 0` : non affiché.
- **Boîte `sub`** : comptée seulement si la quête a un sous-objectif (`sub_goal_en` non `NULL`). Elle est comptée comme obtenue (le joueur réussit le sous-objectif) et signalée « si objectif secondaire ».
- **Monstres instables** (`quest_monsters.unstable = 1`, intrus non garanti) : leurs sources sont **exclues** de la chance et listées à part (« bonus possible si l'intrus apparaît »).
- **Quantité de monstres** : `quest_monsters.quantity` n'est pas fiable ; chaque ligne `quest_monsters` compte pour un monstre (estimation prudente).
- **Petits monstres** (`size = 'small'`, par exemple les Jaggi d'une quête de chasse) : 1 découpe du corps, jamais capturables, et ils ne comptent pas pour le filtre « 1 seul monstre » (qui porte sur les gros monstres).
- **% inconnu** (`NULL`) : la source est affichée « — », ignorée du calcul, et la carte porte la mention « donnée incomplète ».

### Conseils générés

- **Capturer ou tuer** : si les deux scénarios existent et diffèrent d'au moins 1 point : « Capture plutôt que de tuer (+X pts) » ou l'inverse.
- **Casser** : pour chaque partie dont la casse contribue au moins 1 point à la chance du meilleur scénario : « Casse la tête ». La contribution est l'écart de chance avec et sans cette source.
- **Objectif secondaire** : si la boîte `sub` contient l'objet en garanti : « Objectif secondaire : garanti ».
- **Repas** : si le meilleur scénario contient des découpes et qu'aucun repas dépeceur n'est choisi : « Félyne dépeceur : +X pts » (calculé avec le taux de la version +).

### Sortie

Pour chaque quête : scénario retenu, chance, chance de l'autre scénario, espérance, nombre moyen de quêtes, nombre pour 90 %, détail par source (`p`, `n`, `P`), conseils, drapeaux (donnée incomplète, intrus).

## 2. Données et requêtes

### Pipeline : schéma v3

- Nouvelle colonne `monsters.body_carves INTEGER` : nombre de découpes du corps. `NULL` = inconnu (l'appli applique l'hypothèse par défaut).
- Valeurs : le défaut (3) n'est **pas** écrit dans la base ; seules les exceptions sont écrites, depuis `pipeline/corrections/mh4u.yaml` (section `body_carves`, chaque entrée avec sa source). Les monstres concernés (Fatalis, Dahren Mohran, etc.) sont vérifiés sur Kiranico ou le Monster Hunter Wiki pendant l'implémentation.
- `meta.schema_version` passe à 3 ; `LIRE_LES_DONNEES.md` documente la colonne.

### Déductions à partir des données existantes

- Type de source : `monster_drops.condition_kind` (`carve`, `break`, `capture`, `shiny`, `other`) et `condition` (`body_carve`, `tail_carve`…).
- Monstre capturable à un rang : il a au moins une ligne `capture` à ce rang.
- Parties cassables : conditions `break` (libellés « Casser … ») ; la queue est « coupable » s'il existe une ligne `tail_carve`.
- Faiblesses par phase : `monster_weakness` (une ligne par `state`), qui donne aussi pièges, bombes et viande.
- Hitzones par partie et par état : `monster_hitzones`.
- Seuils de statut : `monster_status`.

### Modules de requêtes typés (`app/src/data/queries/`)

- `monster.ts` → `loadMonsterPage(db, monsterId)` : identité, `body_carves`, faiblesses par état, hitzones par partie et état, drops par rang groupés par condition (doublons additionnés), statuts, parties cassables, rangs capturables.
- `materialSources.ts` → `loadMaterialSources(db, itemId)` : pour chaque quête qui peut donner l'objet :
  - quête : id, nom (repli anglais), hub, rang, étoiles, lieu, `not_in_fr`, `sub_goal_en` non nul ou non ;
  - monstres : id, nom, `unstable`, `drop_rank`, capturable, `body_carves` ;
  - sources monstre : drops de l'objet **et** drops de capture/découpe du monstre au `drop_rank` (nécessaires au scénario) ;
  - récompenses : lignes de l'objet par boîte, garanties et aléatoires séparées ;
  - récolte : points du lieu de la quête au rang de la quête (`location_id` et `rank`).
  - L'objet lui-même porte `jp_only`.
  - Pas de calcul de chance dans ce module.
- Le module `entities.ts` (pages génériques) reste en place pour les types sans page riche.

### Base de test

Le fixture Python (`pipeline/fixture_db.py`, `pipeline/tests/fixture_data.py`) gagne : un drop en double, une quête dont le `drop_rank` diffère du rang, un monstre non capturable avec `body_carves` renseigné, une boîte `sub` sur une quête sans sous-objectif, un intrus instable, des points de récolte au rang de la quête et à un autre rang.

### Données perso (`user.db`)

La table de réglages existante (`settings(key, value)`), sans migration : valeurs JSON sous des clés préfixées par le jeu (`mh4u:dropChance.assumptions`, `mh4u:materialSearch.filters`).

## 3. Fiche monstre (disposition A : résumé fixe + onglets)

Composants dans `app/src/modules/monster/`. Un **registre de routes** (`app/src/shell/routes.ts`) associe un type d'entité à sa page riche (`monster`, `item`) ; les autres types gardent `EntityPage`.

### En-tête toujours visible

- Nom français, nom anglais en petit.
- Faiblesses Feu, Eau, Foudre, Glace, Dragon et Poison, Paralysie, Sommeil : 0 à 3 étoiles, ✗ pour 0.
- Sélecteur de phase (Normal, Enragé, Chargé…) si plusieurs états dans `monster_weakness`.
- Parties cassables en puces ; « Queue (coupe) » si la queue se coupe.
- Mention « Non capturable » si aucun drop de capture.

### Onglet Drops

- Sous-onglets de rang (Inf., Sup., G) : seulement les rangs avec données ; le plus élevé ouvert par défaut.
- Un bloc par condition, ordre fixe : découpe corps (« ×n » selon `body_carves`), découpe queue, autres découpes, casses, capture, étoiles, autres.
- Lignes : matériau (lien vers sa fiche), %, quantité ; tri par % décroissant.

### Onglet Hitzones

- Colonnes Tranchant, Contondant, Tir, Feu, Eau, Foudre, Glace, Dragon, KO ; une ligne par partie.
- Sélecteur d'état si plusieurs états (`normal`, `enraged`, `broken`…).
- Meilleure valeur de chaque colonne surlignée.
- Colonne « Meilleur type » : le plus élevé entre tranchant, contondant et tir (plusieurs en cas d'égalité).

### Onglet Objets et statuts

- Efficacité : piège à fosse, piège électrique, bombe flash, bombe sonique, bombe de fumier, viande.
- Statuts : seuil initial, augmentation, maximum, durée, dégâts.

L'onglet et le rang ouverts sont gardés pendant la session. Toute valeur `NULL` s'affiche « — ».

## 4. Fiche objet et « Où l'obtenir » (disposition A : cartes)

Composants dans `app/src/modules/item/`. Accès par Ctrl+K ou par un clic sur un matériau.

### Fiche objet

En haut les infos actuelles (nom, rareté, prix, description), puis la section **« Où l'obtenir »**.

### Filtres (barre de puces)

| Filtre | Valeurs | Défaut |
|---|---|---|
| Lieu | Guilde, Caravane, Événement | tous |
| Rang | Inf., Sup., G | tous |
| Étoiles | min – max | tout l'intervalle |
| Sources | Monstres, Récompenses, Récolte | toutes |
| 1 seul monstre | masque les quêtes à plusieurs gros monstres non instables | non |
| Contenu JP / absent de la version FR | affiche les quêtes `not_in_fr` | non |

- Bouton **« Réinitialiser »** : remet les défauts.
- Filtres **mémorisés par jeu**, communs à tous les objets (`materialSearch.filters`).
- Un objet `jp_only` affiche un bandeau « Contenu de la version japonaise ».
- Décocher une source retire ses lignes du calcul (la chance est recalculée sans elles).
- Lien « Hypothèses de calcul » vers le panneau (section 5).

### Cartes

Une carte par quête, triée par chance décroissante puis par étoiles croissantes :

- chance en gros ; dessous : « ≈ 3,2 quêtes en moyenne · 7 pour 90 % · ≈ 0,4 par quête » ;
- nom de la quête (lien), lieu et étoiles, monstres (liens), intrus marqués « intrus » ;
- détail des sources : « Casse tête 6 % ×1 · Capture 9 % ×2 · Boîte A 4 % ×3 » ; garanti affiché « Garanti » ; boîte secondaire marquée « si objectif secondaire » ;
- conseils en vert (section 1) ;
- mentions « donnée incomplète » et « bonus possible si l'intrus apparaît » le cas échéant.

20 cartes, puis « Afficher plus » (20 de plus).

### Cas vides

- Filtres trop restrictifs : « Aucune quête ne donne cet objet avec ces filtres », avec un lien Réinitialiser.
- Aucune source en quête : « Cet objet ne s'obtient pas en quête ».

## 5. Panneau « Hypothèses de calcul »

- Panneau latéral ouvert depuis « Où l'obtenir » ou depuis la barre latérale (entrée Réglages).
- Champs : découpe corps par défaut, queue, autres découpes, casse, capture, étoile, autres, lignes par boîte, récolte (0 à 10, entiers) ; repas (aucun, dépeceur, dépeceur+) ; taux de chaque version (0 à 100 %).
- Une phrase d'explication par champ ; badge « estimation » sur les valeurs non confirmées (toutes sauf découpe corps et queue).
- Bouton « Valeurs par défaut ».
- Enregistrement dans `user.db` (`dropChance.assumptions`) ; tout changement recalcule les cartes immédiatement.

## 6. Erreurs

- Saisie hors bornes ou non numérique : refusée, champ signalé en rouge, dernière valeur valide conservée.
- Réglages illisibles dans `user.db` (JSON invalide, clés inconnues) : valeurs par défaut, clés inconnues ignorées, notification.
- Erreur SQL : écran d'erreur existant.
- Base de jeu en schéma v2 : `SUPPORTED_SCHEMA_VERSION` passe à `"3"`, et l'appli affiche l'erreur existante de version incompatible (`IncompatibleGameDb`) ; il faut relancer le build du pipeline.

## 7. Tests

- **Moteur** (Vitest, pur) : formule à 1 et n tirages ; garanti ; doublons ; repas dépeceur ; plusieurs monstres ; scénarios tuer et capturer ; monstre non capturable ; intrus exclu ; boîte `sub` avec et sans sous-objectif ; % inconnu ; conseils (capture, casse, objectif secondaire, repas) ; espérance ; nombre moyen de quêtes et pour 90 % (y compris `P = 1`).
- **Requêtes** (Vitest, base de test) : doublons additionnés ; `drop_rank` ≠ rang ; boîte `sub` ; `not_in_fr` / `jp_only` ; récolte au bon rang ; capturabilité ; parties cassables ; faiblesses par état.
- **Pipeline** (pytest) : colonne `body_carves`, application des corrections, `schema_version = 3`, validation.
- **Vraie base** (tests marqués, sautés si la base est absente) : le Rubis Rathalos a des sources en rang G ; Fatalis n'a pas de scénario capture ; Rathalos a des drops dans plusieurs rangs.
- **E2E** (Playwright via WebView2) : ouvrir une fiche monstre et changer d'onglet et de rang ; ouvrir un objet, filtrer, réinitialiser ; filtres retrouvés après redémarrage ; modifier une hypothèse et voir le % changer.

## Écarts d'implémentation

- **`body_carves` des monstres à découpes multiples** : Fatalis, Fatalis rouge et Fatalis ancien (`mh4u:monster:104`, `105`, `106`) = 9 ; Dah'ren Mohran (`mh4u:monster:96`) = 8. Sources : résumés de recherche non vérifiés (Fandom « Fatalis Carves », GameFAQs), valeurs choisies par le joueur le 2026-11-10. Les autres candidats n'ont pas été recherchés : valeur par défaut 3.
- **Fiche monstre, doublons** : les doublons d'un même objet et d'une même condition avec des quantités différentes forment une seule ligne, avec le % additionné et une fourchette de quantité ×min–max (`DropLine.minQuantity`), sur décision du joueur.
- **`useGameJson`** ignore les changements tant que les réglages du jeu courant ne sont pas chargés, pour ne jamais écrire les réglages d'un jeu dans un autre.
- **Schéma « 3 »** : `app/scripts/prepare-game-db.mjs` et le test e2e des erreurs (`errors.spec.ts`) passent au schéma `"3"`.
- **Test e2e supplémentaire** : un test de la fiche monstre a été ajouté à `navigation.spec.ts` lors de la Task 9, en plus de ceux de `encyclopedia.spec.ts`.
- **Bornes du panneau des hypothèses** : la section 5 indique 0 à 10 pour tous les champs numériques, mais « Découpes du corps » va de 1 à 10.
- **Récolte** : une ligne de `gathering_points` = un point de récolte avec son propre tirage ; les % de lignes différentes ne sont jamais additionnés (sinon > 100 %). Une carte par ligne, libellé suffixé « (point N) » quand zone et type sont identiques ; les lignes à 0 % sont ignorées, celles à % inconnu conservées.
- **Bornage des chances** : dans `dropChance.ts`, le % par tirage et le taux du Félyne sont bornés à [0, 1], pour qu'aucune chance ne sorte de [0, 1].
- **Fiche monstre, petits monstres** : les découpes du corps affichent ×1 pour un petit monstre (×3 par défaut seulement pour un grand monstre).
- **Quantités moyennes** : `formatCount` affiche « < 0,1 » pour une valeur non nulle inférieure à 0,05 au lieu de « 0 ».
- **Fiche objet** : « Cet objet ne s'obtient pas en quête » s'affiche quand aucune quête ne peut le donner, même tous filtres levés (ex. boîte secondaire sur des quêtes sans sous-objectif).
- **Réglages** : ils utilisent la table `settings` existante, avec des clés préfixées par le jeu (comme déjà indiqué dans la spec).
