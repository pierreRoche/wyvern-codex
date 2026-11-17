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

1. **Candidats par emplacement (K-dominance, top 50 exact)** : pièces qui passent les filtres. Une pièce a domine une pièce b du même emplacement si elles sont de même nature (Torse + ou non) et si a a des emplacements ≥, une défense max ≥, des résistances ≥ pour les éléments contraints et l'élément du tri par résistance, « forgée » ≥ pour le tri par pièces forgées, et des points ≥ dans chaque arbre surveillé (talents voulus et talents négatifs surveillés). Une pièce n'est écartée que si au moins K = 50 (la limite de résultats) pièces filtrées du même emplacement la dominent **et** font passer leur build strictement avant le sien quelles que soient les autres pièces : défense strictement plus haute (si la défense de toutes les pièces des autres emplacements est connue), résistance du tri strictement plus haute (même condition), pièce forgée contre non forgée (tri « forgées »), sinon identifiant plus petit (départage final du classement). Justification : remplacer b par un tel dominateur dans un build valide donne un build valide (mêmes joyaux) classé strictement avant ; un build qui emploie b a donc au moins 50 builds avant lui et n'est jamais parmi les 50 premiers. Les 50 résultats sont ainsi exactement les 50 premiers sur toutes les pièces filtrées, pour tous les tris.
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

## Écarts d'implémentation

- Talents voulus : un palier (« Attaque +3 (Attaque 20) ») ; « Attaque +20 » s'entend comme 20 points d'Attaque, soit Attaque +3. Un seul palier par arbre : dans le formulaire, le dernier choisi remplace l'ancien ; dans une demande enregistrée qui en contient plusieurs, le plus haut est gardé, avec un avertissement ; l'arbre Torse + n'est pas proposé.
- Arme facultative (« Aucune arme » : aucun emplacement). Changer de profil retire l'arme de la demande.
- Candidats (décision du joueur du 2026-11-16, « Top 50 exact ») : la sélection heuristique des pièces « autres » (meilleure défense par nombre d'emplacements, complétée par critère) est remplacée par la K-dominance du §2.1, appliquée au pool filtré complet de chaque emplacement, avec K égal à la limite de résultats. Les points positifs dans un arbre négatif surveillé comptent dans la dominance (ils compensent un malus). À égalité parfaite, les deux pièces restent tant qu'aucune n'a K dominateurs qui passent avant elle ; le départage se fait par les identifiants, comme le classement. Une pièce dont une résistance contrainte est inconnue (NULL) n'est pas candidate.
- Exactitude : les 50 résultats sont les 50 premiers d'une recherche exhaustive sur toutes les pièces filtrées (tests sur une base inventée avec doublons, défense inconnue, résistances et pièces forgées, limite et K = 3, tous les tris ; sur la vraie base, la demande « Restauration - interdit » classe chacun de ses 50 builds au moins aussi bien que la demande « aucun talent négatif », plus contrainte). Le contrôle `computeBuild` vérifie toutes les contraintes de la demande (`prepare` complet), indépendamment de la réduction des arbres surveillés.
- Élagage supplémentaire, sans perte : borne combinée sur les emplacements (chaque joyau n'a de points positifs que dans un arbre, vérifié sur la vraie base ; borne désactivée sinon) et, une fois 50 résultats gardés, borne sur la clé de tri (défense, résistance, forgées ; aucune pour le tri par joyaux, qui peut donc atteindre la limite de 60 s sur une demande difficile).
- Passages à seuil décroissant (tris par défense, résistance, forgées) : le parcours est fait d'abord avec un seuil sur la clé de tri (meilleure clé atteignable − 4, puis − 8, − 16… et enfin sans seuil) ; un passage complet qui trouve 50 builds au-dessus du seuil donne les 50 premiers (tout build non vu est en dessous), sinon le passage suivant abaisse le seuil. Raison : avec la K-dominance, beaucoup de pièces de même défense restent candidates et le parcours en profondeur seul remplissait le classement avec des builds médiocres avant que la borne sur la clé de tri ne serve (« Attaque +3, aucun talent négatif, Rang G » : arrêt à 60 s sans les passages, 0,12 s avec). La progression affichée tient compte des passages.
- Joyaux : à nombre égal, les plus gros joyaux sont choisis d'abord ; avec des pièces Torse +, les joyaux qui profitent de la copie sont placés dans le torse.
- Annulation : le worker est terminé ; les derniers résultats reçus (déjà contrôlés) restent affichés avec « Recherche annulée : résultats partiels ». Limite de 60 s : contrôlée tous les 16 nœuds, elle peut être dépassée de quelques centaines de millisecondes.
- Changer le tri après une recherche retrie les résultats affichés ; un message invite à relancer pour obtenir les 50 meilleurs selon ce tri.
- Diagnostic : si chaque talent et chaque résistance est atteignable seul, une ligne indique qu'aucune combinaison ne réunit toute la demande.
- Demande enregistrée illisible : toute la demande revient aux valeurs par défaut (Lame, homme, tous les rangs, tri par défense).
- Onglets « Assembleur » et « Recherche » dans l'écran Builds ; l'onglet Recherche reste monté quand l'assembleur est affiché, une recherche en cours continue ; quitter l'écran Builds l'annule.
- Arbres négatifs surveillés : avec « Aucun talent négatif » (ou une liste interdite), seuls sont surveillés les arbres négatifs qui peuvent réellement passer sous leur seuil, c'est-à-dire dont le pire total atteignable (pire pièce par emplacement, pire remplissage de joyaux, arme et talisman compris) est inférieur au besoin ; le calcul est un point fixe, car surveiller un arbre rend utiles ses joyaux positifs, qui peuvent en faire descendre un autre. Raison : chaque arbre surveillé alourdit les bornes et les candidats ; ne pas surveiller un arbre qui ne peut jamais devenir négatif ne perd aucune solution et ramène la demande « Attaque +3, Œil critique +2, Tranchant + » en Rang G sans talent négatif de 20,7 s à 0,6 s. Effet modeste sur la vraie base (48 → 40 arbres pour « Attaque +3 »), presque tous les arbres pouvant descendre à -10 par combinaison de pièces et de joyaux.
- Ancienne limite levée par la K-dominance : avec la sélection heuristique des « autres », une demande moins contrainte pouvait renvoyer moins de résultats qu'une demande plus contrainte (la demande (h), « Restauration - » interdit, renvoyait 10 résultats et manquait le build à 763 ; la demande (c), « aucun talent négatif », 44). Désormais (h) et (c) renvoient chacune 50 résultats, et (h) classe chacun des siens au moins aussi bien que (c).
- Un seul palier voulu par arbre, le plus haut : le moteur ne reçoit jamais deux paliers d'un même arbre.
- Durées mesurées sur la vraie base (Lame, homme, sans arme ni talisman, limite de 60 s, avant → après la réduction des arbres surveillés et les bornes par valeur) : (a) « Attaque +3 », Rang G : 6 → 7 ms ; (b) idem, aucun talent négatif : 87 → 66 ms ; (c) « Attaque +3, Œil critique +2, Tranchant + », Rang G, aucun talent négatif : 20,7 s → 0,62 s (mêmes 44 résultats) ; (c') idem avec « Œil critique +1 » : arrêt à 60 s → 0,13 s ; (d) « Attaque +2, Œil critique +1, Tranchant +, Garde +1 », aucun talent négatif, Feu ≥ 10, Rang G : 58,5 s → 0,83 s ; (e) idem sans Feu : arrêt à 60 s → 1,34 s ; (f) 4 talents, aucun talent négatif, tous rangs, tri par joyaux : arrêt à 60 s → 5,9 s ; (g) idem trié par défense : 50,0 s → 1,8 s ; (h) les trois talents de (c), « Restauration - » interdit : 22 → 6 ms. Le contrôle `computeBuild` n'a rien rejeté.
- Durées avec le top 50 exact (même poste, mêmes conditions ; avant = sélection heuristique des candidats, après = K-dominance et passages à seuil ; candidats par emplacement après : environ 105 à 125 en Rang G, 260 à 300 tous rangs) : (a) 6 ms, 50 résultats 780 → 774 → 22 ms, 780 → 776 ; (b) 66 → 121 ms ; (c) 0,63 s, 44 résultats → 0,76 s, 50 résultats (764 → 735) ; (c') 0,13 → 0,18 s ; (d) 0,85 → 0,75 s ; (e) 1,44 → 1,29 s ; (f) 6,3 → 8,9 s ; (g) 1,7 → 2,1 s ; (h) 5 ms, 10 résultats → 27 ms, 50 résultats (764 → 735, dont le build à 763) ; (i) les trois talents de (c), aucun talent négatif, tous rangs : 1,09 s, 44 résultats → 1,79 s, 50 ; (j) les trois talents de (c), tous rangs, sans contrainte négative : 5 ms, 10 résultats → 0,11 s, 50. Aucune demande mesurée n'atteint la limite de 60 s ; le contrôle `computeBuild` n'a rien rejeté.
