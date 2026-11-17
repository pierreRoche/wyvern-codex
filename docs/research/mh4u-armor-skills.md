# Recherche : points de talent des pièces d'armure MH4U (GHS / Kiranico)

Date : 2026-11-16. Produit : section `armor_skill_fixes` de `pipeline/corrections/mh4u.yaml` (148 lignes).

## Point de départ

La revue du sous-projet 6 avait comparé les totaux de talents par set (`skillTotals`, Torse + appliqué) à la page Kiranico FR `/fr/mh4u/armure/ensemble/tout` : 31 sets en écart sur 629. Le script de cette recherche compte autrement (il compare aussi la ligne « Torse + » et inclut les sets d'une seule pièce) : **37 sets en écart sur 643**.

## Méthode et sources

- Base de jeu `data/mh4u.game.db` (GHS, `item_to_skill_tree`).
- Kiranico FR, résumé `/fr/mh4u/armure/ensemble/tout` (déjà en cache).
- Kiranico FR, **pages des 179 pièces des 37 sets en écart** (`/fr/mh4u/armure/<partie>/<slug>`), téléchargées le 2026-11-16 par `KiranicoClient` (cache disque, 1 s entre requêtes, usage personnel), puis lues hors-ligne. Les points sont pris dans le JSON embarqué (`window.js_vars.armor.skilltrees[].pivot.points`). Les identifiants d'arbre Kiranico sont ceux de GHS (noms FR vérifiés identiques sur les 180 pages en cache).
- Contrôle croisé : pièce Manieur de lame équivalente (dans GHS) pour les pièces Artilleur.

Scripts (non versionnés, `pipeline/sources/mh4u/research/`) :
- `compare_armor_skills.py` : compare chaque set au résumé, puis chaque pièce à sa page en cache (cache seul, aucune requête réseau). Code de sortie 1 s'il reste une pièce en écart ou une page manquante.
- `fetch_armor_pieces.py` : met en cache les pages des pièces des sets en écart.
- `gen_armor_skill_fixes.py` : génère les lignes YAML (sur une base construite sans la section `armor_skill_fixes`).

## Résultats

### 1. Résumé Kiranico faux, pièces identiques (20 sets) : rien à corriger

Toutes les pièces concordent avec leur page Kiranico. Seul le total du résumé diffère. Ce sont les sets avec pièces Torse + : Arzuros (Blade, Gunner), Chevalier, Soubrette, Obi noir, Voracité (Blade, Gunner chacun), 伝説Ｊ (Blade, Gunner), Chevalier X (Blade, Gunner), Soubrette X, Exclusif X, Voracité Z (Blade, Gunner), Tempête GX et Céleste GX (ces deux derniers après la correction de la section 2). Exemple Obi noir : le torse, la taille et les jambes ont chacun Chasse +2 ; avec la tête et les bras en Torse +, le jeu donne 2 + 2 + 2 + 2 + 2 = 10. Le résumé affiche 18. Sur ces 20 sets (parmi les 60 qui ont un Torse + et une pièce), le résumé Kiranico diffère pour certains arbres de talent, alors que chaque pièce concorde avec sa propre page ; la cause exacte n'est pas établie. Le calcul de l'appli (`skillTotals`, qui recopie les points du torse) donne les totaux attendus.

### 2. GHS faux, corrigé depuis Kiranico (16 sets, 148 lignes)

| Pièce (GHS) | GHS | Kiranico (retenu) | Pièce Manieur de lame |
|---|---|---|---|
| Gardes Arzuros | Chapardeur 1, Gastronome 3 | 3, 1 | 3, 1 : confirme Kiranico |
| Taille Arzuros | Chapardeur 1, Gastronome 2 | 2, 1 | 2, 1 : confirme Kiranico |
| Gardes Ludroth | Stamina 3, Eau 1 | 1, 3 | 1, 3 : confirme Kiranico |
| Taille Ludroth | Stamina 1, Eau 2 | 2, 1 | 3, 1 : plus proche de Kiranico |
| Taille Duramboros | Attaque 2 | 1 | 2 : comme GHS, **non confirmé** |
| Cuissard Zamtrios S | Destruction 2, Glace 1, Carnivore 3 | 3, 2, 1 | 3, 2, 3 : partiel |
| Tunique Rhenoplos X | Artillerie 2 | 3 | 2 : comme GHS, **non confirmé** |
| Calot Lagombi X | Esquive 2 | 3 | 2 : comme GHS, **non confirmé** |
| Hakama Océan | Vie 4 | 5 | Hakama Hokushin 5 : confirme Kiranico |
| Ampliplumes | aucun talent | Druide 6 | — |
| 40 pièces GX (Chasseur, Voracité, Tempête/Céleste, Fatalis rouge ; Blade et Gunner) | aucun talent | talents de la page | — |

Pour la plupart de ces pièces, les pages Kiranico des pièces s'additionnent aux totaux du résumé ; ce n'est pas le cas pour Arzuros (Gunner), Tempête GX et Céleste GX. Les trois cas **non confirmés** (Duramboros, Rhenoplos X, Lagombi X) suivent Kiranico (données extraites du jeu), mais leur pièce Manieur de lame donne la valeur GHS. Une recherche web rapide n'a pas trouvé de troisième source. À revoir si une source en jeu les contredit (retirer la ligne YAML correspondante). Zamtrios S est un cas partiel (la pièce Manieur de lame confirme seulement deux valeurs sur trois).

### 3. Kiranico incohérent, GHS gardé (4 sets) : écarts restants

Sets **Anat** (Heaume/Calot Anat, Blade et Gunner) et **« of Rage »** (hérétique, Blade et Gunner). Pour la tête, le torse, les bras et les jambes, Kiranico donne aux deux sets des talents identiques (Cupidité, Supplice, Expert, Dextérité − / Artillerie, KO, Fusilier −). Sa pièce de taille (pages « dummy ») n'appartient pas à cette famille de talents : c'est celle de 反逆王Ｊ (Arcane, Cupidité, Dépeçage, Restaurer −). Dans GHS, chaque set reste cohérent avec sa propre taille. Anat : Protection −, Dépeçage, Destin, Capture. « of Rage » : tête et bras en Torse +, comme 伝説Ｊ, avec Arcane/Kyudo, Cupidité, Dépeçage et Restaurer −, comme la taille 反逆王Ｊ confirmée par Kiranico. Ce sont des sets de collaboration remplacés en Occident. GHS est gardé. Ces 4 sets restent en écart dans `compare_armor_skills.py` (signalés « pièces en écart »).

## Bilan après correction (build du 2026-11-16)

`compare_armor_skills.py` : 643 sets comparés, 619 identiques au résumé, 24 en écart. 20 écarts viennent du résumé Kiranico (section 1). Les 4 autres sont Anat et « of Rage », gardés de GHS (section 3). Aucune autre pièce ne diffère de sa page Kiranico.
