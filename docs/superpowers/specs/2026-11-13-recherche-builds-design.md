# Sous-projet 6b — Recherche de builds (MH4U)

Date : 2026-11-13. Dépend du sous-projet 6 (assembleur de build : règles de calcul dans `app/src/domain/build.ts`, données dans `app/src/data/queries/builds.ts`, talismans, builds enregistrés).

## Objectif

À partir d'une arme, d'un talisman, d'une liste de talents voulus et de contraintes (résistances, talents négatifs), trouver automatiquement les combinaisons de 5 pièces d'armure et de joyaux qui y arrivent, les classer, et ouvrir celle choisie dans l'assembleur.

## 1. Demande et résultats

### Demande (onglet « Recherche » de l'écran Builds)

- Profil Lame / Artilleur, sexe, filtre de rang (Rang Bas, Rang Haut, Rang G, tous), « seulement mes pièces forgées » : mêmes filtres et mêmes règles de compatibilité que l'assembleur.
- Arme (pour ses emplacements de joyaux) et talisman (un des talismans enregistrés, ou aucun) choisis d'avance ; la recherche ne fait varier que les 5 pièces d'armure et les joyaux.
- Talents voulus : 1 à 6 talents, chacun avec son palier (un seuil positif de son arbre).
- Résistances minimales : facultatives, par élément.
- Talents négatifs : case « Aucun talent négatif » ; liste facultative de talents négatifs interdits quand la case n'est pas cochée. La recherche peut placer des joyaux pour ramener un arbre au-dessus de son seuil négatif.

### Résultats

- Au plus 50 builds, classés selon le tri choisi : défense maximale (défaut), nombre de joyaux (le moins d'abord), résistance à un élément choisi (la plus haute d'abord), nombre de pièces déjà forgées (le plus d'abord). Égalité : défense maximale, puis moins de joyaux, puis identifiants des pièces.
- Pour chaque résultat : les 5 pièces, les joyaux placés par élément, les talents actifs (voulus et bonus, négatifs en rouge), défense « base → max », résistances.
- « Ouvrir dans l'assembleur » : crée un nouveau build nommé (« Recherche 1 », « Recherche 2 »…) avec l'arme, le talisman, les pièces et les joyaux, et l'ouvre.
- Aucun résultat : pour chaque talent voulu, le maximum atteignable seul avec ces filtres (« Attaque +20 impossible avec ces filtres : au mieux 15 points ») ; même diagnostic pour une résistance minimale inatteignable.

## 2. Moteur (module pur, exécuté dans un Web Worker)

1. **Candidats par emplacement** : pièces qui passent les filtres. On garde les pièces avec des points dans un talent voulu, les pièces Torse +, et, parmi les autres, la meilleure défense maximale par nombre d'emplacements (0 à 3). On écarte une pièce dominée par une autre du même emplacement (points voulus tous ≥, emplacements ≥, défense max ≥, résistances ≥ pour les éléments contraints, et pas de point supplémentaire dans un talent négatif surveillé).
2. **Parcours en profondeur** : torse d'abord, puis tête, bras, taille, jambes. À chaque étape, borne supérieure par talent voulu = points acquis + meilleurs points possibles des emplacements restants + emplacements restants (pièces restantes au maximum, arme, talisman) remplis du joyau le plus rentable pour ce talent. Branche abandonnée si une borne est sous le palier voulu, ou si une résistance minimale ne peut plus être atteinte.
3. **Torse +** : le torse étant choisi en premier, une pièce Torse + vaut exactement les points du torse (joyaux du torse compris), conformément aux règles de l'assembleur.
4. **Joyaux** : pour une armure complète, recherche exacte d'une répartition des joyaux dans les emplacements disponibles (pièces, arme, talisman ; un joyau de taille N consomme N emplacements d'un même élément) qui atteint tous les paliers voulus et, si demandé, ramène chaque talent négatif interdit au-dessus de son seuil. Parmi les répartitions valides, celle qui utilise le moins de joyaux. Les joyaux `jp_only` ne sont pas utilisés.
5. **Classement** : les 50 meilleurs selon le tri sont gardés au fil de l'eau.
6. **Garde-fous** : progression envoyée à l'écran ; annulation ; arrêt après 60 secondes avec « recherche interrompue, résultats partiels ».
7. **Contrôle** : chaque résultat est recalculé avec `computeBuild` de l'assembleur ; un résultat qui ne vérifie pas la demande est écarté (et signalé dans le journal).

## 3. Architecture

- `app/src/domain/buildSearch.ts` (pur) : candidats, bornes, parcours, joyaux, classement, diagnostic ; s'appuie sur `build.ts`.
- `app/src/workers/buildSearch.worker.ts` : reçoit les données et la demande, renvoie progression et résultats, gère l'annulation.
- Écran : onglet « Recherche » dans `app/src/modules/builds/` (formulaire, progression, résultats, « Ouvrir dans l'assembleur »).
- Réglage par jeu `build.search` : dernière demande (pas les résultats).
- Aucune modification du pipeline ni de la base de jeu.

## 4. Erreurs

- Aucun talent voulu : bouton « Rechercher » désactivé, message.
- Échec du worker : « Recherche impossible », erreur journalisée, le reste de l'écran fonctionne.
- Demande enregistrée illisible : formulaire vide et notification.
- Talent, arme ou talisman de la demande disparu : retiré de la demande, avertissement.

## 5. Tests

- **Domaine** sur une petite base inventée : mêmes résultats qu'une recherche brute exhaustive ; élagage ; Torse + ; joyaux de taille 1, 2, 3 ; annulation d'un talent négatif par joyau ; résistances minimales ; tris et égalités ; limite de 50 ; diagnostic sans résultat ; contrôle par `computeBuild`.
- **Vraie base** : une demande connue (« Attaque +20 », Rang G, Lame, sans talisman) trouve au moins un build qui vérifie la demande ; une demande impossible donne le bon diagnostic ; durée mesurée et sous un seuil fixé dans le plan.
- **De bout en bout** : demande → résultats → « Ouvrir dans l'assembleur » → mêmes talents actifs ; annulation ; demande retrouvée après redémarrage.
