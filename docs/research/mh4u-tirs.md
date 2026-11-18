# Recherche : tirs MH4U (munitions, arcs, enrobages, distance critique)

Date : 2026-11-17. Produit : ajouts à `pipeline/rules/mh4u.yaml` (constantes `display_multiplier` complétée, `critical_distance`, `bow_charge`, `ranged_star_note` ; `scope` de Tranchant +1 ; modificateurs `normal_up`, `pierce_up`, `pellet_up`, `artillery_*` ; sections `ranged_shots`, 52 entrées, et `ranged_coatings`, 8 entrées) et `app/tests/fixtures/ranged-community.json` (1 exemple, voir la section « Exemples communautaires »). Mise à jour du 2026-11-18 (constante `ranged_raw_correction`, section `ammo_corrections`, effet `shot_mult_by_class`, 5 exemples) : voir la dernière section, « Décisions du joueur (2026-11-18) », qui prime sur le reste du rapport.

> **Point le plus important pour la suite.** Trois sources MH4G indépendantes disent que les **munitions physiques des fusarbalètes** reçoivent un « 武器補正 » égal au coefficient d'affichage : leurs dégâts bruts se calculent sur l'**attaque affichée** (attaque réelle × 1,3 légère, × 1,5 lourde, × 1,7 lourde au limiteur retiré), alors que l'élément des munitions élémentaires se calcule sur l'attaque réelle. Le modèle de calcul du plan (brut = attaque réelle × mv) sous-estime donc tous les tirs de fusarbalète d'un facteur 1,3 ou 1,5. Les arcs, eux, utilisent bien l'attaque réelle. Voir « Trouvé / non trouvé / contradictoire » et « Exemples communautaires ». Aucune constante n'a été ajoutée au YAML pour cela : décision à prendre au point de contrôle. **Décidé le 2026-11-18** : constante `ranged_raw_correction` ajoutée (voir « Décisions du joueur (2026-11-18) »).

## Méthode et sources

Toutes les pages ont été lues le 2026-11-17, mises en cache disque (`pipeline/sources/mh4u/kiranico/` pour Kiranico via le client du pipeline, `pipeline/sources/mh4u/research/cache/` pour le reste via `fetch.py`), au moins 1 s entre deux requêtes, agent « usage personnel ». Recherche web pour trouver les URL.

Base et cache locaux (sans réseau) :
- `data/mh4u.game.db` (schéma 7) : libellés GHS des 456 armes à distance (`extract_tirs.py` → `tirs_ghs.json`) : 37 munitions, 15 tirs d'arc, 8 enrobages ; talents 84–86, 108, 122–125, 130–147.
- Kiranico FR en cache : `/fr/mh4u/arme/fusarbaleteleger`, `/fr/mh4u/arme/fusarbaletelourd`, `/fr/mh4u/arme/arc` (capacités, multiplicateurs d'affichage, noms français des objets de munition et des fioles, abréviations FR des tirs d'arc « Rap. / Dis. / Per. »). 292 fusarbalètes comparées, 41 écarts (voir « Écarts avec Kiranico »).

Pages téléchargées (sigles utilisés dans les tableaux et le YAML) :
- **[KIR-W]** Kiranico, MH4U Wiki « Weapons » — https://kiranico.com/en/mh4u/wiki/weapons (section Bow : « Shot Type / Power / Status / Hits »). Pas de table de munitions de fusarbalète.
- **[KIR-I]** Kiranico, MH4U Wiki « Items », tableau « Fixed Damage » — https://kiranico.com/en/mh4u/wiki/items (Crag S Lv1–3 : 25/30/40 ; Clust S Lv1–3 : 32).
- Kiranico FR, pages d'objets : https://kiranico.com/fr/mh4u/article/fiole-de-combat, …/fiole-de-faiblesse, …/munition-anti-dragon, …/munition-explosive, …/feu-de-wyverne (descriptions traduites automatiquement, mais noms et capacités maximales du jeu).
- **[AT-DAN]** MH4G@wiki « 弾性能 » — https://w.atwiki.jp/3dsmh4g/pages/88.html : table complète des munitions (威力, HIT数, 特性), distance (飛距離補正), formule, talents. La page avertit qu'elle a été bâtie sur les données MH3G (elles-mêmes issues de MHP3) puis corrigée.
- **[AT-HG]** MH4G ライトボウガン&ヘビィボウガン@wiki « 弾に関して » — https://w.atwiki.jp/heavygunner/pages/72.html (munitions physiques, antiblindage, fragmentation, Feu de wyverne ; « 一部データは3Gwikiより転用 »).
- **[AT-HG2]** même wiki, « 考察・ネタなど » — https://w.atwiki.jp/heavygunner/pages/94.html (formule, 武器補正, exemples chiffrés).
- **[AT-SK]** MH4G@wiki « スキル一覧 » — https://w.atwiki.jp/3dsmh4g/pages/143.html (talents de tir, Artilleur, Bombardier).
- **[AT-DMG]** MH4G@wiki « ダメージ計算 » — https://w.atwiki.jp/3dsmh4g/pages/90.html (coefficients, « 物理弾には武器係数と同じ値の武器補正が乗る »).
- **[YUMI77] / [YUMI38] / [YUMI24] / [YUMI29]** MH4G 弓@wiki — https://w.atwiki.jp/mh4_yumi/pages/77.html (ダメージ計算 ; signale reprendre des valeurs P3/3G), …/38.html (bases, fioles), …/24.html (talents), …/29.html (gabarit : niveau de charge entre parenthèses = 装填数UP).
- **[LAX] / [LAXM] / [LAXC]** Laxaria's Bow Guides (MH4U) — http://laxgg.blogspot.com/p/mh4u-bow-damage-calculation-and-motion.html, http://laxgg.blogspot.com/p/mh4u-bow-mechanics.html, http://laxgg.blogspot.com/p/mh4u-bow-armour-skills.html, http://laxgg.blogspot.com/p/laxarias-bow-compendium.html.
- Exemples chiffrés : http://allaboutlivingandplaying.blogspot.com/2015/11/mh4u-magnificent-power-shot-type-bows.html (arc), https://kuroyonhon.com/mh4g/d/dame.php (notes de la simulateur MH4G, mesures), https://bassy-mh.info/syuryoukihon-damegekeisan-gun.html (série, valeurs MHX : non retenu pour les valeurs).
- Sans résultat utile : モンスターハンター大辞典 « アイテム/通常弾 », « 貫通弾 », « 散弾 », « 徹甲榴弾 », « 拡散弾 » (descriptions sans tableau MH4G) ; https://monsterhunterwiki.org/wiki/Pierce_S_Lv1_(MH4U) (pas de dégâts).

Pages inaccessibles (non contournées) : https://gamefaqs.gamespot.com/boards/762804-monster-hunter-4-ultimate/71701402 (403) — la FAQ fusarbalète MH4U de GameFAQs (https://gamefaqs.gamespot.com/3ds/762804-monster-hunter-4-ultimate/faqs/71429), qui contiendrait un exemple « Normal 2, tête de Rathalos », n'a pas été demandée (même site) ; https://monsterhunter.fandom.com/wiki/Dragon_S et …/Pierce_S (403) ; https://gameplay.tips/guides/monster-hunter-4-ultimate-skills-numbers-modifiers-guide.html (404). Aucune vérification anti-robot rencontrée.

Règle `estimate` : valeur lue telle quelle pour MH4U, ou pour MH4G sur une page MH4G : pas d'`estimate`. Valeur déduite, interprétée, choisie entre sources contradictoires ou approximée par le modèle : `estimate: true`, raison dans `ref`. Les wikis MH4G disent avoir repris une partie de leurs tables de MH3G puis corrigé : leurs valeurs sont gardées comme sourcées (pages MH4G, deux wikis concordants pour les munitions physiques), mais c'est une faiblesse connue.

Bilan : 52 tirs (11 estimés : `crag_3`, `clust_1–3`, `slicing`, `wyvernfire`, `bow_pierce_1–5`), 8 enrobages (1 estimé : `paint`), constante `ranged_star_note` estimée. `pellet_up` n'est plus estimé (`estimate: false`, décision du joueur du 2026-11-18 : `shot_mult_by_class`).

## Munitions des fusarbalètes

Composantes : `count × mv` = impacts × valeur de mouvement brute ; « fixe » = dégâts fixes par impact (sans hitzone) ; « élém. … attack 0.45 » = élément = attaque réelle × 0,45 × hitzone élémentaire.

| Libellé GHS | id | Nom FR | Groupe | Composantes (count × mv, fixe, élément) | Distance critique | Source | Estimé |
|---|---|---|---|---|---|---|---|
| Normal1 | normal_1 | Munit. normale NV1 | normal | 1 × 6 | oui (1.5 / 1.0) | [AT-DAN], [AT-HG] | non |
| Normal2 | normal_2 | Munit. normale NV2 | normal | 1 × 12 | oui (1.5 / 1.0) | [AT-DAN], [AT-HG] | non |
| Normal3 | normal_3 | Munit. normale NV3 | normal | 1 × 10 | oui (1.5 / 1.0) | [AT-DAN], [AT-HG] | non |
| Pierce1 | pierce_1 | Balle perçante NV1 | pierce | 3 × 10 | oui (1.5 / 1.0) | [AT-DAN], [AT-HG] | non |
| Pierce2 | pierce_2 | Balle perçante NV2 | pierce | 4 × 9 | oui (1.5 / 1.0) | [AT-DAN], [AT-HG] | non |
| Pierce3 | pierce_3 | Balle perçante NV3 | pierce | 5 × 8 | oui (1.5 / 1.0) | [AT-DAN], [AT-HG] | non |
| Pellet1 | pellet_1 | Grenaille NV1 | pellet | 3 × 5 | non | [AT-DAN], [AT-HG] | non |
| Pellet2 | pellet_2 | Grenaille NV2 | pellet | 4 × 5 | non | [AT-DAN], [AT-HG] | non |
| Pellet3 | pellet_3 | Grenaille NV3 | pellet | 5 × 5 | non | [AT-DAN], [AT-HG] | non |
| Crag1 | crag_1 | Antiblindage NV1 | crag | 1 × 3; 1 × 0, fixe 25; 1 × 0, fixe 30 | non | [AT-DAN], [AT-HG], [KIR-I] | non |
| Crag2 | crag_2 | Antiblindage NV2 | crag | 1 × 3; 1 × 0, fixe 30; 1 × 0, fixe 45 | non | [AT-DAN], [AT-HG], [KIR-I] | non |
| Crag3 | crag_3 | Antiblindage NV3 | crag | 1 × 3; 1 × 0, fixe 40; 1 × 0, fixe 60 | non | [AT-DAN], [AT-HG], [KIR-I] | oui |
| Clust1 | clust_1 | Fragmentation NV1 | clust | 1 × 6; 3 × 0, fixe 32 | non | [AT-DAN], [KIR-I] | oui |
| Clust2 | clust_2 | Fragmentation NV2 | clust | 1 × 6; 4 × 0, fixe 32 | non | [AT-DAN], [KIR-I] | oui |
| Clust3 | clust_3 | Fragmentation NV3 | clust | 1 × 6; 5 × 0, fixe 32 | non | [AT-DAN], [KIR-I] | oui |
| Recov1 | recov_1 | Guérison NV1 | support | aucun dégât | non | [AT-DAN] | non |
| Recov2 | recov_2 | Guérison NV2 | support | aucun dégât | non | [AT-DAN] | non |
| Poison1 | poison_1 | Toxique NV1 | status | 1 × 10 | non | [AT-DAN] | non |
| Poison2 | poison_2 | Toxique NV2 | status | 1 × 15 | non | [AT-DAN] | non |
| Para1 | para_1 | Paralysant NV1 | status | 1 × 10 | non | [AT-DAN] | non |
| Para2 | para_2 | Paralysant NV2 | status | 1 × 15 | non | [AT-DAN] | non |
| Sleep1 | sleep_1 | Somnifère NV1 | status | aucun dégât | non | [AT-DAN] | non |
| Sleep2 | sleep_2 | Somnifère NV2 | status | aucun dégât | non | [AT-DAN] | non |
| Exhaust1 | exhaust_1 | Léthargique NV1 | status | 1 × 15 | non | [AT-DAN] | non |
| Exhaust2 | exhaust_2 | Léthargique NV2 | status | 1 × 20 | non | [AT-DAN] | non |
| Flaming | flaming | Munition de feu | element | 1 × 7, élém. fire attack 0.45 | non | [AT-DAN], [AT-HG2] | non |
| Water | water | Munition aquatique | element | 1 × 7, élém. water attack 0.45 | non | [AT-DAN], [AT-HG2] | non |
| Thunder | thunder | Munition de foudre | element | 1 × 7, élém. thunder attack 0.45 | non | [AT-DAN], [AT-HG2] | non |
| Freeze | freeze | Munition de glace | element | 1 × 7, élém. ice attack 0.45 | non | [AT-DAN], [AT-HG2] | non |
| Dragon | dragon | Munition anti-dragon | element | 5 × 1, élém. dragon attack 0.4 | non | [AT-DAN] | non |
| Tranq | tranq | Tranquillisant | support | aucun dégât | non | [AT-DAN] | non |
| Paint | paint | Paintball | support | aucun dégât | non | [AT-DAN] | non |
| Demon | demon | Munition démoniaque | support | aucun dégât | non | [AT-DAN] | non |
| Armor | armor | Munition défensive | support | aucun dégât | non | [AT-DAN] | non |
| Slicing | slicing | Munition tranchante | slicing | 1 × 1; 3 × 8 | non | [AT-DAN] | oui |
| Blast | blast | Munition explosive | status | 1 × 10 | non | [AT-DAN] | non |
| WyvernFire | wyvernfire | Feu de wyverne | special | 2 × 25, fixe 35 | non | [AT-DAN], [AT-HG] | oui |


Remarques :
- **Normal3** : 1+α impacts (ricochet) ; les ricochets n'ont pas de distance critique ([AT-DAN]) ; un impact par défaut.
- **Crag** : impact de 3 (hitzone) puis explosion = puissance fixe + feu fixe (« 肉質無視ダメージと固定火ダメージ », [AT-HG]). Feu NV3 : 60 ([AT-DAN]) contre 70 ([AT-HG]) → `crag_3` estimé. Talent Artilleur sur l'explosion ([AT-SK]).
- **Clust** : impact de 6 puis 3/4/5 sous-bombes ; 32 par sous-bombe selon [KIR-I] contre « 25+火2? » selon les wikis MH4G → 32 retenu, estimé.
- **Munitions élémentaires** : 7 brut + attaque réelle × 45 % (anti-dragon : 1 + 40 % par impact, 5 impacts) ; pas de distance critique, pas de critique ni de multiplicateur d'arme sur l'élément ([AT-DAN], [AT-HG2]).
- **Slicing** : éclats tranchants (hitzone de coupe en jeu) → estimé, le modèle n'a que la hitzone de tir.
- **WyvernFire** : en jeu, 2 × (attaque réelle × 25 % sans hitzone + 35 feu fixe) ([AT-HG]) ; le modèle ne sait pas exprimer « attaque sans hitzone » → `mv: 25` (avec hitzone) + `fixed: 35`, estimé.
- Statut, soutien : seuls les dégâts bruts sont comptés (accumulation d'état, soins, bonus non modélisés).

**« Blast » de GHS : confirmation.** Kiranico FR distingue deux champs : `dragon` (objet « Munition anti-dragon », 3 au plus, « munition mystérieuse ») et `slime` (« Munition explosive », 12 au plus, « Cause une explosion »). Les capacités maximales correspondent à [AT-DAN] : 滅龍弾 所持数 3, 爆破弾 所持数 12. La comparaison automatique (Step 1) ne trouve aucun écart sur le champ Dragon, hormis l'artefact « Krasnojarsk le Dément » expliqué plus bas. Le premier « Blast » (avant Tranq) est donc bien la munition anti-dragon, le second (après Slicing) la munition explosive.

## Tirs d'arc et niveaux de charge

Élément « arc weapon 1.0 » : chaque flèche (ou impact) porte l'élément entier de l'arc ([LAX] : « True Element x … x Number of Arrows » ; [YUMI77] : formule d'élément sans valeur de mouvement). Noms : les descriptions françaises des talents 123 à 125 parlent de « flèches rapides », « flèches perçantes », « flèches dispersées » ; Kiranico FR abrège « Rap. », « Per. », « Dis. ». Aucun nom de type « Rapide NV1 » n'a été trouvé : « Flèches rapides NV1 »… est une composition à partir de ces textes.

|---|---|---|---|---|---|---|---|
| Rapid L1 | bow_rapid_1 | Flèches rapides NV1 | normal | 1 × 12, élém. arc weapon 1.0 | oui (1.5 / 1.0) | [KIR-W], [LAX], [YUMI77] | non |
| Rapid L2 | bow_rapid_2 | Flèches rapides NV2 | normal | 1 × 12, élém. arc weapon 1.0; 1 × 4, élém. arc weapon 1.0 | oui (1.5 / 1.0) | [KIR-W], [LAX], [YUMI77] | non |
| Rapid L3 | bow_rapid_3 | Flèches rapides NV3 | normal | 1 × 12, élém. arc weapon 1.0; 1 × 4, élém. arc weapon 1.0; 1 × 3, élém. arc weapon 1.0 | oui (1.5 / 1.0) | [KIR-W], [LAX], [YUMI77] | non |
| Rapid L4 | bow_rapid_4 | Flèches rapides NV4 | normal | 1 × 12, élém. arc weapon 1.0; 1 × 4, élém. arc weapon 1.0; 1 × 3, élém. arc weapon 1.0; 1 × 2, élém. arc weapon 1.0 | oui (1.5 / 1.0) | [KIR-W], [LAX], [YUMI77] | non |
| Rapid L5 | bow_rapid_5 | Flèches rapides NV5 | normal | 1 × 12, élém. arc weapon 1.0; 1 × 4, élém. arc weapon 1.0; 1 × 3, élém. arc weapon 1.0; 1 × 3, élém. arc weapon 1.0 | oui (1.5 / 1.0) | [KIR-W], [LAX], [YUMI77] | non |
| Spread L1 | bow_spread_1 | Flèches dispersées NV1 | pellet | 1 × 4, élém. arc weapon 1.0; 1 × 5, élém. arc weapon 1.0; 1 × 4, élém. arc weapon 1.0 | oui (1.5 / 1.0) | [KIR-W], [LAX], [YUMI77] | non |
| Spread L2 | bow_spread_2 | Flèches dispersées NV2 | pellet | 1 × 5, élém. arc weapon 1.0; 1 × 6, élém. arc weapon 1.0; 1 × 5, élém. arc weapon 1.0 | oui (1.5 / 1.0) | [KIR-W], [LAX], [YUMI77] | non |
| Spread L3 | bow_spread_3 | Flèches dispersées NV3 | pellet | 1 × 4, élém. arc weapon 1.0; 1 × 5, élém. arc weapon 1.0; 1 × 5, élém. arc weapon 1.0; 1 × 5, élém. arc weapon 1.0; 1 × 4, élém. arc weapon 1.0 | oui (1.5 / 1.0) | [KIR-W], [LAX], [YUMI77] | non |
| Spread L4 | bow_spread_4 | Flèches dispersées NV4 | pellet | 1 × 4, élém. arc weapon 1.0; 1 × 5, élém. arc weapon 1.0; 1 × 6, élém. arc weapon 1.0; 1 × 5, élém. arc weapon 1.0; 1 × 4, élém. arc weapon 1.0 | oui (1.5 / 1.0) | [KIR-W], [LAX], [YUMI77] | non |
| Spread L5 | bow_spread_5 | Flèches dispersées NV5 | pellet | 1 × 5, élém. arc weapon 1.0; 1 × 5, élém. arc weapon 1.0; 1 × 6, élém. arc weapon 1.0; 1 × 5, élém. arc weapon 1.0; 1 × 5, élém. arc weapon 1.0 | oui (1.5 / 1.0) | [KIR-W], [LAX], [YUMI77] | non |
| Pierce L1 | bow_pierce_1 | Flèche perçante NV1 | pierce | 3 × 4, élém. arc weapon 1.0 | oui (1.5 / 1.0) | [KIR-W], [LAX], [LAXC] | oui |
| Pierce L2 | bow_pierce_2 | Flèche perçante NV2 | pierce | 4 × 4, élém. arc weapon 1.0 | oui (1.5 / 1.0) | [KIR-W], [LAX], [LAXC] | oui |
| Pierce L3 | bow_pierce_3 | Flèche perçante NV3 | pierce | 5 × 4, élém. arc weapon 1.0 | oui (1.5 / 1.0) | [KIR-W], [LAX], [LAXC] | oui |
| Pierce L4 | bow_pierce_4 | Flèche perçante NV4 | pierce | 5 × 4, élém. arc weapon 1.0 | oui (1.5 / 1.0) | [KIR-W], [LAX], [LAXC] | oui |
| Pierce L5 | bow_pierce_5 | Flèche perçante NV5 | pierce | 5 × 4, élém. arc weapon 1.0 | oui (1.5 / 1.0) | [KIR-W], [LAX], [LAXC] | oui |


**Flèches perçantes : trois sources, trois valeurs.** [KIR-W] : 4 par impact (« 4*3 », « 4*4 », « 4*5 ») ; [LAX] : 5 × 3 puis 4 × n ; [LAXC] (même auteur, autre page) : 6 × n. Le tableau « Status » de Kiranico (5*3 puis 4*n) correspond exactement au tableau de dégâts de [LAX] : celui-ci a peut-être recopié les valeurs de statut. Kiranico retenu, les 5 tirs perçants sont estimés.

`bow_charge` (constante) : brut **[0.4, 1.0, 1.5, 1.7]**, élément **[0.7, 0.85, 1.0, 1.125]** ([LAX], [LAXM], [YUMI77] ; niveau 4 = 1,7 aussi dans l'exemple du blog cité plus bas). Non estimé. La valeur 1,85 donnée en illustration dans le plan n'apparaît dans aucune source. Statut (non modélisé) : poison 0,5/1,0/1,5/1,5, paralysie et sommeil 0,5/1,0/1,3/1,3 ([LAX]).

## Enrobages

| GHS | id | Nom FR (Kiranico) | Effet retenu | Source | Estimé |
|---|---|---|---|---|---|
| Power | power | Fiole de force | `raw_mult: 1.5` | [LAXM] « 1.5x Raw Multiplier » ; [YUMI38] 強撃ビン 1,5 倍 | non |
| Poison | poison | Fiole de poison | `element_mult: 0` (l'élément de l'arc disparaît) | [YUMI38] « 武器の固有属性が一時的に上書きされる（消える） » ; [LAXM] « Bow Coatings will override the element » | non |
| Para | para | Fiole de paralysie | `element_mult: 0` | idem | non |
| Sleep | sleep | Fiole de sommeil | `element_mult: 0` | idem | non |
| C. Range | close_range | Fiole de combat | `{}` | [LAXM] « does not add additional shot damage » (rend critique la zone trop proche) ; [YUMI38] 接撃ビン | non |
| Paint | paint | Fiole de peinture | `{}` | [LAXM] ; effet sur l'élément incertain | oui |
| Exhaust | exhaust | Fiole de faiblesse | `element_mult: 0` | [YUMI38] (減気ビン parmi les fioles d'état) ; [LAXM] (8 épuisement, 4 KO par flèche) | non |
| Blast | blast | Fiole explosive | `element_mult: 0` | [YUMI38] (爆破ビン parmi les fioles d'état) | non |

Noms : « Fiole de combat » est décrite par Kiranico FR comme augmentant « l'attaque et le tranchant des armes de mêlée » (effet de la fiole C. Range sur le coup au corps à corps de l'arc) et « Fiole de faiblesse » comme drainant l'endurance : ce sont C. Range et Exhaust. Non modélisés : l'arc Seregios « Close Range Coating Boost » (fiole de combat = 1,5x, [LAXM]) et le bonus « Coating Boost » de 50 % des fioles d'état.

## Distance critique

`critical_distance` = **{inside: 1.5, outside: 1.0}**. [AT-DAN] : 近い (perçantes) 100 %, クリティカル距離 150 %, やや遠い 100 %, 遠い 80 %, 遠すぎる 50 %. Même table pour l'arc ([LAXM], [YUMI38], [YUMI77]). « outside » prend la tranche la plus proche hors distance critique (1,0) ; 0,8 et 0,5 (plus loin) ne sont pas modélisés.

Tirs particuliers :
- Distance critique : munitions normales et perçantes (« 距離補正有 »), tous les tirs d'arc.
- Sans distance critique (`critical_distance: false`) : grenaille (« クリティカル距離も存在しない », [AT-DAN] ; [AT-HG] parle pourtant d'un « 適正距離 » qui s'allonge avec le niveau), antiblindage, fragmentation, élémentaires (vérifié par les exemples de [AT-HG2] : pas de × 1,5 sur les munitions de feu), tranchante, Feu de wyverne, munitions d'état et de soutien.
- Ricochets de Normal3 : sans distance critique ; perçantes : la distance est jugée à chaque impact ([LAXM]) ; flèches perçantes NV4+ : fin de distance plus lointaine ; talent « Trajectoire » (弾導強化) non modélisé.

## Talents et modificateurs

Talents de tir ajoutés (`scope: ranged`) :

| id | Talent | Effet | Groupes | Source |
|---|---|---|---|---|
| normal_up | Normale/Rapide + (123) | `shot_mult: 1.1` | normal (munitions normales, flèches rapides) | [AT-SK] « 通常弾と連射矢の威力1.1倍 » ; [AT-DAN] ; [LAX] |
| pierce_up | Perçante/Perç.+ (124) | `shot_mult: 1.1` | pierce | [AT-SK] ; [LAX] |
| pellet_up | Plomb/Dispers. + (125) | `shot_mult: 1.2`, `shot_mult_by_class: {bow: 1.3}` (non estimé) | pellet (grenaille, flèches dispersées) | [AT-SK] « 散弾の威力1.2倍。拡散矢の威力1.3倍 » ; [LAX], [YUMI24] : arc 1,3 |
| artillery_novice / _expert / _god | Artilleur novice / expert / champion (86/85/84) | `fixed_mult: 1.15 / 1.3 / 1.4` | crag | [AT-SK] ; [AT-DAN] (砲術師 115 %, 砲術王 130 %) |

- `pellet_up` : le modèle n'admet qu'un multiplicateur par talent ; 1,2 (grenaille) retenu, les flèches dispersées (1,3 en jeu) sont sous-estimées de 8 %. Correction possible à la Task 2 : un second modificateur du talent 125 limité aux arcs, ou un champ `shot_mult` par classe d'arme.
- **Artilleur** : l'appli ne le propose que pour les fusarbalètes (ses tirs visés sont les munitions antiblindage ; filtre par groupe de tirs, jamais proposé pour un arc). Effet sur Fragmentation et Feu de wyverne : non vérifié, non modélisé. Ajout non demandé par le plan, mais sourcé et utile (antiblindage) ; à retirer si le joueur préfère. [AT-HG] dit que Feu de wyverne n'est pas concerné (la description du jeu cite « Wyvern's Fire », probablement l'attaque de la lancecanon).
- **Bombardier (108)** : non ajouté. [AT-SK] : « 爆弾系のダメージが1.3倍 » (bombes, et accumulation d'explosion × 1,2) ; aucune source ne chiffre son effet sur les munitions (fragmentation, antiblindage) ; [LAXM] : les tirs en cloche explosifs de l'arc ne sont pas concernés.
- **Attaque élémentaire, Élémentaire +** : s'appliquent aux munitions élémentaires ([AT-SK] « 火属性攻撃と火炎弾の威力が上がる (1.05倍+40) » ; [AT-HG2] « 武器倍率×弾属性威力／１００に補正を加える ») et à l'élément de l'arc ([LAX]). Le modèle applique les `element_mult` (plafond 1,2) ; le `+4/+6/+9` sur les munitions n'est pas appliqué par la formule `attack` (sous-estimation légère ; [AT-HG2] note que la règle exacte est mal connue).
- Hors talents : « ネコの射撃術 » (repas, × 1,1 sur munitions normales et perçantes, cité par [AT-HG2]) non modélisé ; « Munitions + » (122) et « Expert … » (130–140) : chargement seulement.

Portée des modificateurs existants (`scope`, absent = `both`) :
- `sharpness_plus_1` : **melee** — les armes à distance n'ont pas de tranchant (« 射撃武器では斬れ味補正は存在しない », [AT-DMG]).
- Tous les autres : **both** (pas de champ). Attaque, Œil critique, Vision critique, Challenger, Perfection, Adrénaline, Ténacité, repas, Démoniaque, charmes, graine : ajouts à l'attaque réelle, cités pour l'arc par [LAX] et pour les fusarbalètes par [AT-HG2] / [AT-DMG]. Point faible : +5 sur la hitzone ≥ 45, utilisé par [LAX] et dans l'exemple de [AT-HG2]. Réveil : arcs à élément caché. Élémentaire + et attaques élémentaires : voir ci-dessus.

## Le « * » de GHS

- **Arcs** : le « * » n'apparaît que sur le dernier niveau de charge (146 arcs au niveau 4, 6 au niveau 3). Laxaria (« Load Up … Adds another Charge Level to Bows ») et le gabarit de MH4G 弓@wiki (niveau entre parenthèses, « 装填数UP必須 ») : ce niveau demande le talent **Munitions +** (Load Up, talent 122). Kiranico ne marque pas ce niveau.
- **Fusarbalètes** : « * » de GHS = parenthèses de Kiranico. Aucune source ne l'explique directement. Déduction : le « * » ne touche que les munitions qu'un talent « Vous pouvez utiliser… » peut ajouter (talents 130–140 : Expert munition, Expert perçant, Perçant NV1, Expert grenaille, Grenaille NV1, Expert antiblind., Antiblindage NV1, Expert frag, Frag NV 1, Tranchant +, Explosion +) et Feu de wyverne (93 armes sur 93) ; jamais Normal1, ni les munitions élémentaires, d'état ou de soutien. [AT-DAN] : « 各弾種追加で本来対応していない弾も装填できる » (les talents d'ajout permettent de charger des munitions que l'arme n'accepte pas) ; [AT-HG2] donne la capacité obtenue par un talent d'ajout (« 貫通弾全Lv追加によって得られる装填数は5/6/6 »). Feu de wyverne : « リミッター解除した ヘビィボウガン のみ使用可能 » ([AT-DAN]).
- Texte retenu (`ranged_star_note`, `estimate: true`) :
  - bow : « Niveau de charge accessible seulement avec le talent Munitions +. »
  - bowgun : « Munition chargeable seulement avec le talent qui l'autorise (Expert munition, Expert perçant, Perçant NV1, Expert grenaille, Grenaille NV1, Expert antiblind., Antiblindage NV1, Expert frag, Frag NV 1, Tranchant +, Explosion +) ; Feu de wyverne : fusarbalète lourde au limiteur retiré. »

## Écarts avec Kiranico

Comparaison du Step 1 : 292 fusarbalètes, **41 écarts sur 8 noms d'armes**. Aucune correction appliquée.

**1. Krasnojarsk le Dément : 22 écarts, artefact de la comparaison.** Deux armes portent ce nom français, dans GHS comme dans Kiranico : `mh4u:weapon:6998` (« Krasnojarsk the Mad ») et `mh4u:weapon:7011` (« Heavy Grisfire »), et chez Kiranico les armes 1999 et 2012. Le script indexe GHS par nom et garde la dernière (7011) ; il compare donc Kiranico 1999 aux munitions de 7011. Comparées arme par arme, 6998 = Kiranico 1999 et 7011 = Kiranico 2012, sans aucun écart. **Rien à corriger dans les munitions.** Le nom français de 7011 (« Heavy Grisfire » en anglais) reste douteux, mais Kiranico FR donne le même : hors périmètre.

**2. Reine / impériale (5 armes, 15 écarts) et Tetsu Pyrothéose (3 écarts) : champs Guérison NV2 et Explosion inversés.**

| Arme | GHS | Kiranico |
|---|---|---|
| Long feu de reine (7036), Long vol de reine (7037), Scion de reine (7038), Cerisier impérial (7039), Fleur impériale (7040) | Recov1 2, (pas de Recov2), Blast 3 | recov1 0, recov2 3, slime (explosive) 2 |
| Tetsu Pyrothéose (7035) | Recov1 3, (pas de Recov2), Blast 1* | recov1 0, recov2 (1), slime 3 |

Dans les 6 cas, la valeur GHS de Recov1 est la valeur Kiranico de la munition explosive, et la valeur GHS de Blast celle de Recov2 (étoile comprise pour Tetsu). Une des deux sources a décalé deux colonnes. Source la plus crédible : **Kiranico** (données extraites du jeu ; GHS est un tableur communautaire et le décalage se reproduit sur une même lignée). Correction appliquée (section `ammo_corrections` de `pipeline/rules/mh4u.yaml`, décision du joueur du 2026-11-18) : pour 7036–7040, `ammo` « …|Recov2 3|…|Blast 2|… » sans Recov1 ; pour 7035, « …|Recov2 1*|…|Blast 3|… » sans Recov1.

**3. Briseur explosif + (7052) : 1 écart.** Kiranico `exhaust_1` vide, GHS « Exhaust1 2 ». Kiranico n'a pas de valeur : GHS plus crédible, rien à corriger.

**Bouclier vert (`mh4u:weapon:7063`), « Exhaust2 ^ »** : Kiranico donne aussi « ^ » (`exhaust_2: "^"`). Les deux sources reprennent la même donnée illisible : capacité inconnue, aucune correction possible depuis ces sources. Le pipeline garde `NULL` et l'avertissement.

## Exemples communautaires

**Exemple retenu (JSON) — arc, Révolte Kama.** Source : « MH4U: The Magnificent Power Shot Type Bows! » (AnotherMeek, 8 novembre 2015) — http://allaboutlivingandplaying.blogspot.com/2015/11/mh4u-magnificent-power-shot-type-bows.html.

Données de la source : Révolte Kama aiguisée, 408 affiché (340 réel) ; + 15 (charme et griffe), + 7 (repas Attaque L), + 15 (Attaque +2), + 10 (graine de puissance) = 387 ; Normale/Rapide + ; Point faible (tête de Shagaru Magala 60 → 65) ; charge 3 (1,5) ; fiole de force (1,5) ; distance critique (1,5) ; coup critique compté × 1,25 ; valeur de mouvement 0,22 (Flèches rapides NV5 : 12 + 4 + 3 + 3 ; la Révolte Kama a « Rapid L3|Rapid L5|Rapid L5* », la charge 3 demande Munitions +, que le set a) ; défense de quête 0,65. Calcul publié : 387 × 1,5 × 1,5 × 1,5 × 1,25 × 1,1 × 0,22 × 0,65 × 0,65 = 166,9.

Calcul avec ce modèle (`affinity: 100` pour reproduire le × 1,25 forcé de la source ; arme sans élément) :
- attaque = 408 / 1,2 + 15 + 7 + 15 + 10 = 387 ; hitzone 60 + 5 = 65 ;
- par flèche : 387 × mv/100 × 1,25 × 0,65 × 1,5 (distance) × 1,5 (fiole) × 1,1 × 1,5 (charge 3) → 12 : 140,08 ; 4 : 46,69 ; 3 : 35,02 ; 3 : 35,02 ;
- total 256,82 ; source sans la défense : 166,93 / 0,65 = 256,82. **Écart 0,0** (tolérance 1,0 : le jeu tronque chaque impact, 140 + 46 + 35 + 35 = 256).

Réserves : (a) le total publié (166,9) contient une défense de quête (0,65) que le modèle n'a pas ; elle est retirée explicitement (`expectedTotal` 256,8) ; (b) la source force le critique (affinité réelle 30 + 15 = 45 %) ; (c) l'aiguisage de l'attaque n'est pas modélisé : l'attaque affichée aiguisée (408) est prise telle quelle. À valider au point de contrôle.

**Exemples non reproduits par le modèle (contradictoires, hors JSON).** Tous les exemples de fusarbalète trouvés appliquent le 武器補正 (× 1,3 / 1,5 / 1,7) que le modèle n'a pas :

1. [AT-HG2], « 例 » — https://w.atwiki.jp/heavygunner/pages/94.html : fusarbalète lourde 衝重砲【怒頭】 limiteur retiré, canon de puissance (220 × 1,1), + 22 (charme, griffe, repas), Normale/Rapide + (1,1) et ネコの射撃術 (1,1), Point faible, tête d'un herbivore (hitzone 0,8), Munit. normale NV2 en distance critique, sans critique : [[[[220 × 1,1 + 22] × 12 × 1,1 × 1,1 / 100] × 1,5] × 1,7 × 0,8] = **77** (« もちろん実測と一致する »). Modèle du plan : 264 × 0,12 × 1,21 × 1,5 × 0,8 = **46,0** ; il manque × 1,7 (limiteur, non modélisé) ; le canon et le repas ネコ ne sont pas modélisés non plus.
2. kuroyonhon, notes du simulateur MH4G — https://kuroyonhon.com/mh4g/d/dame.php : fusarbalète lourde, attaque réelle 100, Munit. normale NV2 (12), distance critique 1,5, 武器補正 1,48, hitzone 0,85 → 22,6 (« これはあってる », mesure 22) ; hitzone 0,45 → 12,0. Modèle du plan : 100 × 0,12 × 1,5 × 0,85 = **15,3**. La même page note un cas non expliqué : attaque 110, calcul 24,9, mesure 23.
3. [AT-HG2], munition de feu en tir rapide (fusarbalète légère) : ((2,20 × 1,067 × 1,3 × 7 × 0,7) + (2,20 × 1,067 × 45 × 0,7)) × 3 : le brut porte le × 1,3, l'élément non ; en plus, le tir rapide (× 0,7) est hors périmètre.

Le JSON ne contient donc qu'**un** exemple (le plan en demande 2 ou 3) : `check_tirs_yaml.py` échoue sur « au moins 2 exemples attendus ». Si le joueur fait ajouter le 武器補正 au modèle (constante proposée ci-dessous), l'exemple 2 deviendrait reproductible (avec 1,5 : 100 × 1,5 × 0,12 × 1,5 × 0,85 = 22,95, tronqué 22, mesure 22) et pourrait entrer dans le JSON, à condition d'ajouter au format un champ pour ce facteur.

Constante proposée (non écrite dans le YAML) :

```yaml
  ranged_raw_correction:          # multiplicateur du brut des tirs (武器補正) ; l'élément des munitions n'en a pas
    value: {bow: 1.0, light_bowgun: 1.3, heavy_bowgun: 1.5}
    ref: "MH4G@wiki « ダメージ計算 » (物理弾には武器係数と同じ値の武器補正が乗る) ; MH4G@wiki « 弾性能 » (ボウガン補正) ; MH4G ボウガン@wiki « 考察・ネタなど » (ライト 1.3, ヘビィ 1.48, リミカ 1.7) ; bassy-mh.info (ヘビィ 1.5 en MH4/4G, 1.48 avant)"
```

## Trouvé / non trouvé / contradictoire

**Trouvé**
- Les 37 munitions : valeur de mouvement, impacts, fixe, élément, groupe, distance critique, nom FR (Q1) — deux wikis MH4G concordants pour les munitions physiques, Kiranico pour les explosions d'antiblindage et de fragmentation, objets Kiranico FR pour les noms.
- Les 15 tirs d'arc : valeurs de mouvement de Flèches rapides et dispersées (Kiranico = Laxaria), élément entier par flèche ; noms FR composés depuis les textes du jeu (Q2).
- `bow_charge` : [0.4, 1.0, 1.5, 1.7] / [0.7, 0.85, 1.0, 1.125] (Q3).
- Enrobages : force × 1,5 ; fioles d'état sans élément ; fiole de combat sans bonus de dégâts ; noms FR (Q4).
- Distance critique 1,5 / 1,0 (0,8 et 0,5 plus loin), tirs concernés (Q5).
- « * » des arcs = talent Munitions + (Q6).
- « Blast » de GHS : anti-dragon puis explosive (Q7).
- Talents 123–125 (1,1 / 1,1 / 1,2 ; arc dispersé 1,3), Artilleur sur l'antiblindage, portées des modificateurs (Q8).
- Les écarts Kiranico/GHS expliqués (Q10) ; Bouclier vert : « ^ » aussi chez Kiranico (Q9).
- Coefficients d'affichage arc 1,2, légère 1,3, lourde 1,5.

**Non trouvé**
- Sens du « * » des fusarbalètes dit en toutes lettres (déduit, `ranged_star_note` estimé).
- Effet de Bombardier (108) sur les munitions (aucun `bomb_boost`).
- Effet exact des attaques élémentaires sur l'élément des munitions (multiplicateur et `+4/+6/+9`).
- Valeurs de dégâts propres au limiteur retiré, au canon de puissance/long, au silencieux ; Feu de wyverne sans hitzone (non exprimable).
- Effet de la fiole de peinture sur l'élément de l'arc.
- Un second exemple communautaire reproductible par le modèle.
- Hors périmètre, mentionné seulement (Q11) : tir rapide (× 0,7 à 1,0 par balle selon la munition, [AT-DAN]), tir accroupi (sans bonus par balle, [AT-DAN]), recul, rechargement, déviation ; tirs en cloche et tir puissant de l'arc ; accumulation d'états.

**Contradictoire**
- **Brut des fusarbalètes** : le plan calcule sur l'attaque réelle ; [AT-DMG], [AT-DAN], [AT-HG2] (et les exemples mesurés) appliquent le 武器補正 (× 1,3 / 1,5 / 1,7). Lourde : 1,48 ([AT-HG2], kuroyonhon, MH3G) ou 1,5 ([AT-DMG], bassy-mh.info « MH4・4Gでは1.5 »).
- Flèches perçantes : 4 ([KIR-W]), 5/4 ([LAX]), 6 ([LAXC]) par impact.
- Fragmentation : 32 ([KIR-I]) ou 25 (+ 2 feu ?) par sous-bombe (wikis MH4G).
- Antiblindage NV3 : feu 60 ([AT-DAN]) ou 70 ([AT-HG]).
- Grenaille : « pas de distance critique » ([AT-DAN]) contre « 適正距離 » ([AT-HG]).
- Plomb/Dispers. + : 1,2 (grenaille) et 1,3 (arc) pour un seul talent ; un commentaire de [YUMI24] (« 拡散強化の倍率下がったって聞いた ») suggère une baisse en MH4G, non confirmée.
- Fioles : [LAXM] dit que toutes les fioles remplacent l'élément de l'arc, [YUMI38] seulement les fioles d'état (fiole de force et de combat gardent l'élément : retenu).
- Exemples de fusarbalète (section précédente) : non reproduits par le modèle.
- Écarts GHS/Kiranico des lignées reine/impériale et Tetsu Pyrothéose (Guérison NV2 / Explosion inversés).

## Décisions du joueur (2026-11-18)

Après le point de contrôle, le joueur a pris trois décisions. Les données sont dans `pipeline/rules/mh4u.yaml` et `app/tests/fixtures/ranged-community.json`. Ce qui change pour le pipeline et le calcul est décrit dans la spec, section « Décisions du joueur après la recherche (2026-11-18) ». Sources relues dans le cache, sans nouvelle requête réseau.

### 1. Correction du brut des fusarbalètes : `ranged_raw_correction`

Constante `ranged_raw_correction` = `{bow: 1.0, light_bowgun: 1.3, heavy_bowgun: 1.48}`, `estimate: true`. La lourde a d'abord été fixée à 1.5, puis le joueur a choisi **1.48** le même jour, au vu des mesures de kuroyonhon.

- **Application.** Elle multiplie la part brute (`mv`) de chaque composante d'un tir de fusarbalète. Les munitions élémentaires sont comprises (part brute de 7). Elle ne touche ni l'élément ni les dégâts fixes. Les arcs restent à 1.0.
- **Sources du 1.3 / 1.48.** [AT-DAN] : « 武器係数はライト130%、ヘビィ148%(リミッター解除で170%) ». [AT-HG2] et kuroyonhon calculent aussi avec 1,48, et les mesures de kuroyonhon le confirment (exemples 2 à 4).
- **Variante 1.5 (écrite dans `ref`).** [AT-DMG] : « 物理弾には武器係数と同じ値の武器補正が乗る », avec le coefficient d'affichage de la lourde, 150 %. bassy-mh.info : « ヘビィボウガンには1.48倍（MH4・4Gは1.5倍） ».
- **Pourquoi `estimate: true`.** Les sources se contredisent pour la lourde.
- **Coefficient d'affichage inchangé.** Le multiplicateur d'affichage de la lourde reste 1.5 (Kiranico) : attaque réelle = affichée ÷ 1.5, puis brut × 1.48.
- **Limiteur retiré (1,7).** Non modélisé. Une lourde au limiteur retiré est calculée avec 1,48.
- **Part brute des munitions élémentaires.** [AT-HG2] la corrige (feu : « 2.20 × 1.067 × 1.3 × 7 »). bassy-mh.info dit le contraire : « 属性弾には、物理ダメージ部分にもボウガン補正が掛からない ». [AT-HG2] est suivi. L'écart est faible, 7 de valeur de mouvement contre 45 % de l'attaque en élément.
- **Feu de wyverne.** La correction s'applique aussi à sa part `mv: 25`, déjà estimée.

**Exemples communautaires** : `ranged-community.json` contient maintenant **5 exemples**, tous reproduits. Le format gagne le champ `rawCorrection`, qui vaut `ranged_raw_correction[weaponType]`. Le calcul de contrôle est refait par `check_tirs_yaml.py` avec les formules de la spec et cette correction.

Pour les exemples 2 à 4, la valeur attendue est le dégât en jeu. La source donne son calcul avec 1,48 et le dit conforme au jeu ; le jeu tronque ce calcul. La tolérance de 1,0 couvre cette troncature.

| # | Exemple | Source | Modèle | Attendu | Tolérance | Résultat |
|---|---|---|---|---|---|---|
| 1 | Arc Révolte Kama (inchangé, `rawCorrection: 1.0`) | blog AnotherMeek | 256,82 | 256,8 | 1,0 | reproduit |
| 2 | Lourde, attaque réelle 100 (150 affichée), Munit. normale NV2, distance critique, hitzone 85 | kuroyonhon, « ヘビィの与ダメ補正 », sous « これはあってる » | 100 × 0,12 × 1,48 × 1,5 × 0,85 = 22,644 | 22 | 1,0 | reproduit |
| 3 | Même arme, Munit. normale NV2, hitzone 45 | idem | 11,988 | 11 | 1,0 | reproduit |
| 4 | Même arme, Munit. normale NV1, hitzone 45 | idem | 5,994 | 5 | 1,0 | reproduit |
| 5 | Légère 260 affichée (200 réelle), munition de feu, feu 30 : part élémentaire seule | bassy-mh.info, « 属性部分の計算 » : « 200÷100 × 45 = 90 », « 90 × 30％ ＝ 27 » | 200 × 0,45 × 0,30 = 27,0 | 27 | 0,5 | reproduit |

Remarques sur les exemples :

- **Exemples 2 à 4.** Ce sont les seuls exemples qui exercent la correction, et tous les trois concernent la lourde. Aucun exemple ne teste le 1,3 de la légère sur une part brute.
- **Exemples 3 et 4, marge étroite.** L'écart vaut 0,988 et 0,994 pour une tolérance de 1,0. Avec 1,5, le modèle donnerait 12,15 et 6,075 : ces deux exemples échoueraient, c'est voulu.
- **Exemple 5.** La source ne calcule que la part élémentaire. La hitzone de tir est donc mise à 0 dans l'exemple pour annuler la part brute. L'exemple vérifie que l'élément se calcule sur l'attaque réelle, sans correction.
- **Doublon écarté.** Le cas NV1 sur hitzone 85 (11,322 contre 11) est reproduit mais pas ajouté, car il fait doublon avec l'exemple 2.

Non reproduits, gardés ici et hors du JSON (aucun chiffre ajusté) :

- **kuroyonhon, attaque 110** (« 実際は23ダメ »). Le modèle donne 24,9, comme la source. La mesure (23) n'est pas expliquée.
- **[AT-HG2], lourde au limiteur retiré (77).** Elle demande × 1,7, le canon et le repas ネコの射撃術, tous non modélisés.
- **[AT-HG2], munition de feu en tir rapide.** Le tir rapide est hors périmètre.

### 2. Munitions des armes 7035 à 7040 : `ammo_corrections`

Section de premier niveau `ammo_corrections`. Chaque entrée a la forme `{weapon, ammo: {libellé GHS: "N" | "N*" | null}, ref}`, et la source est la liste Kiranico FR des fusarbalètes lourdes, arme par arme.

| Arme | Correction | Kiranico |
|---|---|---|
| Tetsu Pyrothéose (7035) | `{Recov1: null, Recov2: "1*", Blast: "3"}` | 2036 : recov1 0, recov2 (1), slime 3 |
| Long feu de reine (7036), Long vol de reine (7037), Scion de reine (7038), Cerisier impérial (7039), Fleur impériale (7040) | `{Recov1: null, Recov2: "3", Blast: "2"}` | 2037–2041 : recov1 0, recov2 3, slime 2 |

Règles d'application :

- Les libellés sont ceux de GHS une fois la munition Dragon reconnue, si bien que `Blast` désigne la munition explosive.
- `null` retire la munition.
- Une munition déjà présente garde sa place.
- Une munition ajoutée (ici Guérison NV2) prend sa place dans l'ordre des munitions bowgun de `ranged_shots`. Cet ordre est celui de GHS : vérifié sur les 292 fusarbalètes, aucune n'est hors de cet ordre.

`check_tirs_yaml.py` applique les corrections et affiche le résultat. Il correspond à Kiranico pour les 6 armes, par exemple pour 7036 : « …|Clust3 1*|Recov2 3|Poison1 3|…|Slicing 2|Blast 2 ».

### 3. Plomb/Dispers. + par type de tir : `shot_mult_by_class`

- **Valeur 1,3 pour les flèches dispersées : source trouvée.**
  - [AT-SK] : « 散弾の威力1.2倍。拡散矢の威力1.3倍 ».
  - Laxaria, MH4U « Armor Skills » : « SpreadUp … 1.3x raw multiplier ».
  - Restriction : un commentaire anonyme de [YUMI24] (« 拡散強化の倍率下がったって聞いた ») parle d'une baisse en MH4G, sans valeur ni source. Il n'a pas été retenu.
- **Forme retenue.** Nouvel effet `shot_mult_by_class: {bow?, bowgun?}`, qui remplace `shot_mult` pour un tir de cette classe d'arme. `shot_groups` filtre toujours les tirs concernés.
- **`pellet_up`** = `{shot_mult: 1.2, shot_groups: [pellet], shot_mult_by_class: {bow: 1.3}}`. Le modificateur n'est plus estimé, et la sous-estimation de 8 % des flèches dispersées disparaît.

### Contrôle

`check_tirs_yaml.py` (non commité) contrôle désormais :

- la constante `ranged_raw_correction` ;
- la section `ammo_corrections`, avec la base de jeu : arme, libellés, valeurs, corrections sans effet ;
- l'effet `shot_mult_by_class` et la valeur de `pellet_up` ;
- le champ `rawCorrection` des exemples, et le recalcul de chaque exemple.

Sortie : `OK (52 tirs, 8 enrobages, 12 estimé(s), 5 exemple(s), 6 correction(s) de munitions)`.
