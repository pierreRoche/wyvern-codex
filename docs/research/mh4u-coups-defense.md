# MH4U — coups exacts des armes de corps à corps et défense de quête (recherche, sous-projet 9)

Relevé du 2026-11-19. Données écrites : section `moves` de `pipeline/rules/mh4u.yaml`, `pipeline/rules/mh4u-quest-mods.yaml`,
`app/tests/fixtures/melee-community.json` (vide : aucun exemple fiable). Contrôle : `check_coups_yaml.py` → `OK (197 coups :
great_sword 17, long_sword 20, sword_and_shield 15, dual_blades 18, hammer 17, hunting_horn 21, lance 17, gunlance 9,
switch_axe 21, charge_blade 24, insect_glaive 18 ; 89 nom(s) à confirmer, 0 estimé(s) ; défense : 5 couples sur 837,
5 quêtes sur 492, 2 monstres ; 0 exemple(s))`. Tests du pipeline : 369 passés (le pipeline actuel ignore encore ces données).

## Méthode et sources

**Coups.** Lecture automatique, sans réseau, de la page Kiranico en cache (`extract_coups.py`) : 198 lignes retenues,
54 écartées, toutes les valeurs des 15 combinaisons existantes retrouvées. Chaque ligne retenue devient un coup (un élément
`hits` par impact, type lu dans la colonne Type), sauf deux doublons ; « Blade Dance » est développé à partir de MH4G@wiki.
Les pages d'armes de MH4G@wiki ont servi de seconde source pour repérer les contradictions (seules les lames doubles,
l'épée et bouclier, la lancecanon, la morpho-hache et la volto-hache y ont des valeurs de mouvement).

**Noms français.** Ordre prévu : Kiranico FR, manuel officiel FR, autres sources. La page Kiranico FR n'existe pas (404).
Le manuel web officiel donne les noms des actions de base et des combos recommandés de chaque arme, en FR et en EN aux
mêmes places : un nom est « sourcé » quand le nom anglais de Kiranico est celui du manuel EN (ou le même coup sans
ambiguïté, rapprochement indiqué dans `ref`). Sinon : traduction fidèle du nom anglais, avec le vocabulaire du manuel
(« Attaque … », « Estocade », « Morpho-… », « Rappel »…), et `name_to_confirm: true`. Les noms « NV1/NV2/NV3 » des coups
chargés suivent la notation du manuel (marteau : « Attaque chargée NV1 ») ; ils sont comptés comme sourcés.
Modes (`mode_fr`) : « Coups de base », « Coups chargés », « Coups aériens », « Mode démon », « Mode archidémon » (manuel :
« Mode Démon », « Mode Archidémon »), « Mode épée », « Mode hache », « Attaques spirituelles », « Bouclier »,
« Garde et contre », « Charge », « Attaques musicales », « Récital », « Extrait rouge » (manuel : « Rouge : Améliore
l'attaque »). Les modes sont des regroupements d'affichage proposés par la recherche, à valider par le joueur.

**Règle `estimate`.** Valeur lue telle quelle pour MH4U (ou MH4G) : pas de marque. Valeur déduite, d'un autre jeu ou
rapprochement incertain : `estimate: true`, raison dans `ref` (coups) ou `source` (défense). Coups : aucune valeur estimée.
Défense : aucun couple estimé (le couple 443, d'abord estimé par élimination, est confirmé par Kiranico JA en 2e passe).

**Défense de quête.** Recherche dans les sources japonaises de MH4G (le jeu ne l'affiche pas ; GHS et Kiranico n'en ont pas :
les pages de quêtes Kiranico en cache ne donnent que la vie de base et les multiplicateurs de rang du monstre). Seules
données trouvées : la colonne « 全体防御率 » des tableaux de quêtes de MH4G@wiki, remplie pour quatre formes de Fatalis.

Sources consultées (toutes le 2026-11-19 ; pages mises en cache par `fetch.py` ou `kiranico_get.py`, 1 s entre requêtes) :

| Source | URL | Usage | État |
|---|---|---|---|
| Kiranico, MH4U Wiki « Weapons » (EN) | https://kiranico.com/en/mh4u/wiki/weapons | valeurs, types, impacts | cache existant |
| Kiranico, pages de quêtes FR (cache) | https://kiranico.com/fr/mh4u/quête/… | vérifier l'absence de défense | cache existant (pas de défense) |
| Kiranico, wiki FR | https://kiranico.com/fr/mh4u/wiki/weapons | noms FR | **inaccessible (404)** |
| Kiranico, version japonaise | https://kiranico.com/ja/mh4u/quest | noms JP des quêtes | **inaccessible (404)** ; la bonne adresse est `/ja/mh4g/クエスト` (2e passe, ci-dessous) |
| Manuel web officiel MH4U FR, pages 81, 91, 92, 101 à 109 | https://game.capcom.com/manual/MH4U/fr/page-101.html (etc.) | noms FR | lu |
| Manuel web officiel MH4U EN, mêmes pages | https://game.capcom.com/manual/MH4U/en/page-101.html (etc.) | correspondance EN ↔ FR | lu |
| MH4G@wiki, pages d'armes (大剣 46, 太刀 53, 片手剣 58, 双剣 76, ハンマー 72, 狩猟笛 67, ランス 48, ガンランス 75, スラッシュアックス 78, チャージアックス 57, 操虫棍 62) | https://w.atwiki.jp/3dsmh4g/pages/76.html (etc.) | seconde source des valeurs, types | lu |
| MH4G@wiki, « 大型モンスター一覧 » et les 76 pages « 大型モンスター情報/… » | https://w.atwiki.jp/3dsmh4g/pages/23.html, …/333.html, …/335.html, …/479.html, …/552.html (etc.) | défense de quête (colonne 全体防御率) | lu ; 4 pages remplies, 72 vides |
| MH4G@wiki, quêtes G★1 | https://w.atwiki.jp/3dsmh4g/pages/163.html | défense ? | lu (pas de colonne de défense) |
| MH4G@wiki, « ダメージ計算 » | https://w.atwiki.jp/3dsmh4g/pages/90.html | formule, exemple ? | lu (section 全体防御率 vide) |
| MH4@wiki (MH4, sans G), pages de monstres | https://w.atwiki.jp/3dsmh4/pages/72.html (8 pages) | défense ? | lu (colonnes vides) |
| モンスターハンター大辞典 Wiki* « システム/全体防御率 », « クエスト/伝説の黒龍 » | https://wikiwiki.jp/nenaiko/システム/全体防御率 | définition, contrôle croisé | lu |
| モンスターハンター大辞典 Wiki* « モンスター/ミラボレアス » | https://wikiwiki.jp/nenaiko/モンスター/ミラボレアス | contrôle croisé | **inaccessible (404, adresse devinée)** |
| kuroyonhon « モンスターハンター4G攻略.txt » (quêtes G1, quête 341, simulateur) | https://kuroyonhon.com/mh4g/quest.php?p=308 | défense ? | lu (pas de défense ; simulateur à saisie manuelle) |
| wizeweb, calculateur MH4G | https://wizeweb.net/mh4gcalc/ | défense ? exemples ? | lu (défense saisie à la main, pas d'exemple) |
| MH4G ボウガン@wiki « 考察・ネタなど » (cache existant) | https://w.atwiki.jp/heavygunner/pages/94.html | exemple chiffré | lu (exemple de tir seulement) |
| MH4G 弓@wiki « ダメージ計算 » (cache existant) | https://w.atwiki.jp/mh4_yumi/pages/77.html | définition du 全体防御率 | lu |
| GameFAQs, MH4U « How much are monsters' health/defense affected in multi-monster quests? » | https://gamefaqs.gamespot.com/boards/762804-monster-hunter-4-ultimate/72429796 | défense ? | **inaccessible (403)**, non contourné |

Recherches web sans résultat exploitable : « MH4U quest defense multiplier », « MH4G 全体防御率 クエスト 一覧 »,
« MH4G 解析 クエスト 個体 体力 攻撃倍率 防御率 », recherches chinoises équivalentes, « MH4U Data Dump ».

Deuxième passe sur la défense de quête (2026-11-19, demandée par le joueur ; mêmes outils, cache, 1 s entre requêtes) :

| Source | URL | Usage | État |
|---|---|---|---|
| Kiranico MH4U, pages de quêtes FR (505 en cache) et EN (`/en/mh4u/quest/…`, 6 lues) | https://kiranico.com/en/mh4u/quest/guild/7/advanced-fade-to-black (etc.) | défense, vie, attaque par quête ? | lu : `js_vars.quest.monsters[].pivot` = `{quest_id, monster_id}` seulement ; le reste (`base_hp`, `hp_mult_*` à 0, `rage_mod_*`) est propre au monstre, pas à la quête. **Pas de défense** |
| Kiranico MH4U, pages de monstres (106 en cache) | https://kiranico.com/fr/mh4u/monstre/… | idem | lu : `quests[].pivot` sans statistique |
| Kiranico MH4G (japonais), liste et pages de quêtes | https://kiranico.com/ja/mh4g/クエスト, …/クエスト/集会所/10/高難度来たれ破滅の鬨よ, …/イベント/10/外伝日輪沈蝕 | noms JP des quêtes | lu : **mêmes identifiants que la version EN = numéros GHS** ; 572 liens de quêtes ; aucune statistique de quête |
| Kiranico, `/en/mh4g/quest`, `/ja/mh4g/quest`, `/ja/mh4u/quest` | — | — | 404 |
| svanheulen/mhff, « MH4U rQuestData Format » | https://raw.githubusercontent.com/wiki/svanheulen/mhff/MH4U-rQuestData-Format.md | format des fichiers de quête | lu : chaque gros monstre porte des **indices** de table (Health, Attack, Defense, 1 octet) ; la table indice → multiplicateur et les fichiers des quêtes du jeu ne sont pas publiés |
| popzol/Monster-Hunter-4-Ultimate-PlusPlus (randomiseur, lecteur .mib) | https://github.com/popzol/Monster-Hunter-4-Ultimate-PlusPlus | tables de statistiques ? | **404** (dépôt retiré) |
| monsterhunterwiki.org, « Fatalis (MH4U)/Data », « Rathalos (MH4U)/Data » (wikitexte) | https://monsterhunterwiki.org/wiki/Rathalos_(MH4U)/Data?action=raw | défense ? | lu : gabarits vides ou sans statistique de quête |
| MH4G@wiki, quêtes 集会所上位 (149), 旅団上位 (150), G★2 (165), G★3 (168), イベント (173), 闘技大会/チャレンジ (115, 252) | https://w.atwiki.jp/3dsmh4g/pages/173.html (etc.) | défense ? | lu : aucune colonne ni mention de 全体防御率 |
| MH4G@wiki, 76 pages « 大型モンスター情報 » (recomptage automatique) | https://w.atwiki.jp/3dsmh4g/pages/23.html | défense, vie, attaque | relu : 642 lignes de quêtes ; défense remplie sur 9 lignes (Fatalis seulement), vie/attaque sur 1 ligne (expédition) |
| MH4@wiki (MH4 sans G), « リオレウス » | https://w.atwiki.jp/3dsmh4/pages/72.html | défense ? | lu : colonnes vides |
| wikiwiki.jp « mh4g » (交流&攻略), atwiki « mh4g » | https://wikiwiki.jp/mh4g/, https://w.atwiki.jp/mh4g/ | — | wikis vides |
| mh4g.wiki.fc2.com | https://mh4g.wiki.fc2.com/ | — | **403** |
| wiki.mh4g.org (ゲームレシピ), « イベントクエストG級 » | http://wiki.mh4g.org/data/1724.html | défense ? | lu : pas de statistique |
| gamers-high.com « モンスターデータ » (MH4) ; /mh4g/ | https://gamers-high.com/mh4/monster/ | — | MH4 seulement ; /mh4g/ 404 |
| hrs-game.main.jp (MH4G) | http://hrs-game.main.jp/mh4g/data/list_04.html | — | multiplicateurs d'armes seulement |
| wiki.gotvg.com (wiki chinois MH4G) | http://wiki.gotvg.com/mh4/ | — | **403**, non contourné |

Recherches web de la 2e passe sans résultat : « MH4G クエスト 全体防御率 体力 攻撃力 一覧 », « MH4G 解析 クエスト
全体防御率 体力倍率 », « "伝説の黒龍" 体力 全体防御率 », « MH4G 任务 怪物 体力 攻击 防御 倍率 », « MH4U quest file
format monster stat table », « MH4U quest editor health attack defense table », « MH4U every quest monster HP values ».

## Coups par arme

197 coups (Kiranico : 198 lignes retenues automatiquement, moins 2 doublons de la grande épée, plus « Blade Dance » des lames doubles développé) ; noms français : 108 tirés du manuel officiel FR, 89 « à confirmer ». Aucune valeur estimée. Source abrégée : « Kiranico » = Kiranico MH4U Wiki « Weapons » ; « MH4G@wiki » = page d'arme MH4G@wiki citée dans `ref` ; « manuel FR » = nom lu dans le manuel web officiel FR, « nom traduit » = à confirmer.

### Grande épée (17 coups, 3 noms à confirmer)

| id | Mode | Nom FR | À confirmer | Nom EN | Impacts (mv, type) | element_mult | Source | Estimé |
|---|---|---|---|---|---|---|---|---|
| `great_sword_overhead_slash` | Coups de base | Attaque verticale |  | Overhead Slash | 48 T | 1 | Kiranico, manuel FR |  |
| `great_sword_rising_slash` | Coups de base | Attaque montante |  | Rising Slash | 46 T | 1 | Kiranico, manuel FR |  |
| `great_sword_side_slash` | Coups de base | Attaque horizontale |  | Side Slash | 36 T | 1 | Kiranico, manuel FR |  |
| `great_sword_side_slap` | Coups de base | Coup sur le côté | oui | Side Slap | 18 C | 1 | Kiranico, nom traduit |  |
| `great_sword_unsheathe_attack` | Coups de base | Attaque en dégainant | oui | Unsheathe Attack | 48 T | 1 | Kiranico, nom traduit |  |
| `great_sword_overhead_slash_lv_1` | Coups chargés | Attaque chargée NV1 |  | Overhead Slash (Lv 1) | 65 T | 1 | Kiranico, manuel FR |  |
| `great_sword_overhead_slash_lv_2` | Coups chargés | Attaque chargée NV2 |  | Overhead Slash (Lv 2) | 77 T | 1 | Kiranico, manuel FR |  |
| `great_sword_overhead_slash_lv_3` | Coups chargés | Attaque chargée NV3 |  | Overhead Slash (Lv 3) | 110 T | 1 | Kiranico, manuel FR |  |
| `great_sword_overhead_slash_after_lv_3` | Coups chargés | Attaque chargée (surcharge) | oui | Overhead Slash (After Lv 3) | 77 T | 1 | Kiranico, nom traduit |  |
| `great_sword_strong_charged_slash` | Coups chargés | Attaque chargée violente (sans charge) |  | Strong Charged Slash | 52 T | 1 | Kiranico, manuel FR |  |
| `great_sword_strong_charged_slash_lv_1` | Coups chargés | Attaque chargée violente NV1 |  | Strong Charged Slash (Lv 1) | 70 T | 1 | Kiranico, manuel FR |  |
| `great_sword_strong_charged_slash_lv_2` | Coups chargés | Attaque chargée violente NV2 |  | Strong Charged Slash (Lv 2) | 85 T | 1 | Kiranico, manuel FR |  |
| `great_sword_strong_charged_slash_lv_3` | Coups chargés | Attaque chargée violente NV3 |  | Strong Charged Slash (Lv 3) | 115 T | 1 | Kiranico, manuel FR |  |
| `great_sword_strong_swiping_slash` | Coups chargés | Balayage violent (sans charge) |  | Strong Swiping Slash | 48 T | 1 | Kiranico, manuel FR |  |
| `great_sword_strong_swiping_slash_lv_1` | Coups chargés | Balayage violent NV1 |  | Strong Swiping Slash (Lv 1) | 52 T | 1 | Kiranico, manuel FR |  |
| `great_sword_strong_swiping_slash_lv_2` | Coups chargés | Balayage violent NV2 |  | Strong Swiping Slash (Lv 2) | 66 T | 1 | Kiranico, manuel FR |  |
| `great_sword_strong_swiping_slash_lv_3` | Coups chargés | Balayage violent NV3 |  | Strong Swiping Slash (Lv 3) | 110 T | 1 | Kiranico, manuel FR |  |

### Épée longue (20 coups, 8 noms à confirmer)

| id | Mode | Nom FR | À confirmer | Nom EN | Impacts (mv, type) | element_mult | Source | Estimé |
|---|---|---|---|---|---|---|---|---|
| `long_sword_step_slash` | Coups de base | Avancer-Attaquer |  | Step Slash | 26 T | 1 | Kiranico, manuel FR |  |
| `long_sword_overhead_slash` | Coups de base | Attaque verticale |  | Overhead Slash | 23 T | 1 | Kiranico, manuel FR |  |
| `long_sword_thrust` | Coups de base | Estocade |  | Thrust | 14 T | 1 | Kiranico, manuel FR |  |
| `long_sword_thrust_after_spirit_blade` | Coups de base | Estocade (après attaque spirituelle) |  | Thrust (After Spirit Blade) | 14 T | 1 | Kiranico, manuel FR |  |
| `long_sword_rising_slash` | Coups de base | Attaque montante |  | Rising Slash | 18 T | 1 | Kiranico, manuel FR |  |
| `long_sword_rising_slash_after_evade` | Coups de base | Attaque montante (après esquive) |  | Rising Slash (After Evade) | 15 T | 1 | Kiranico, manuel FR |  |
| `long_sword_fade_slash` | Coups de base | Esprit vigilant |  | Fade Slash | 24 T | 1 | Kiranico, manuel FR |  |
| `long_sword_side_fade_slash` | Coups de base | Esprit vigilant latéral | oui | Side Fade Slash | 24 T | 1 | Kiranico, nom traduit |  |
| `long_sword_aerial_attack_1` | Coups aériens | Attaque spirituelle sautée 1 | oui | Aerial Attack 1 | 30 T | 1 | Kiranico, nom traduit |  |
| `long_sword_aerial_attack_1_spirit_gauge_empty` | Coups aériens | Attaque spirituelle sautée 1 (jauge vide) | oui | Aerial Attack 1 (Spirit Gauge Empty) | 16 T | 1 | Kiranico, nom traduit |  |
| `long_sword_aerial_attack_2` | Coups aériens | Attaque spirituelle sautée 2 | oui | Aerial Attack 2 | 12 T + 36 T | 1 | Kiranico, nom traduit |  |
| `long_sword_aerial_attack_2_spirit_gauge_empty` | Coups aériens | Attaque spirituelle sautée 2 (jauge vide) | oui | Aerial Attack 2 (Spirit Gauge Empty) | 4 T + 16 T | 1 | Kiranico, nom traduit |  |
| `long_sword_aerial_attack` | Coups aériens | Attaque sautée | oui | Aerial Attack | 26 T | 1 | Kiranico, nom traduit |  |
| `long_sword_step_in_attack` | Attaques spirituelles | Esprit rageur | oui | Step In Attack | 30 T | 1 | Kiranico, nom traduit |  |
| `long_sword_step_in_attack_spirit_gauge_empty` | Attaques spirituelles | Esprit rageur (jauge vide) | oui | Step In Attack (Spirit Gauge Empty) | 18 T | 1 | Kiranico, nom traduit |  |
| `long_sword_spirit_blade_1` | Attaques spirituelles | Attaque spirituelle I |  | Spirit Blade 1 | 28 T | 1 | Kiranico, manuel FR |  |
| `long_sword_spirit_blade_1_spirit_gauge_empty` | Attaques spirituelles | Attaque spirituelle I (jauge vide) |  | Spirit Blade 1 (Spirit Gauge Empty) | 16 T | 1 | Kiranico, manuel FR |  |
| `long_sword_spirit_blade_2` | Attaques spirituelles | Attaque spirituelle II |  | Spirit Blade 2 | 30 T | 1 | Kiranico, manuel FR |  |
| `long_sword_spirit_blade_3` | Attaques spirituelles | Attaque spirituelle III |  | Spirit Blade 3 | 12 T + 14 T + 34 T | 1 | Kiranico, manuel FR |  |
| `long_sword_spirit_roundslash` | Attaques spirituelles | Esprit tournoyant |  | Spirit Roundslash | 42 T | 1 | Kiranico, manuel FR |  |

### Épée et bouclier (15 coups, 1 noms à confirmer)

| id | Mode | Nom FR | À confirmer | Nom EN | Impacts (mv, type) | element_mult | Source | Estimé |
|---|---|---|---|---|---|---|---|---|
| `sword_and_shield_forward_slash` | Coups de base | Attaque fulgurante |  | Forward Slash | 18 T | 1 | Kiranico, manuel FR |  |
| `sword_and_shield_rising_slash` | Coups de base | Attaque montante |  | Rising Slash | 14 T | 1 | Kiranico, manuel FR |  |
| `sword_and_shield_chop` | Coups de base | Brise-casque |  | Chop | 13 T | 1 | Kiranico, manuel FR |  |
| `sword_and_shield_sword_shield_combo` | Coups de base | Attaque spartiate |  | Sword/Shield Combo | 10 C + 20 T | 1 | Kiranico, manuel FR |  |
| `sword_and_shield_roundslash` | Coups de base | Attaque tournoyante |  | Roundslash | 24 T | 1 | Kiranico, manuel FR |  |
| `sword_and_shield_side_slash` | Coups de base | Attaque horizontale |  | Side Slash | 14 T | 1 | Kiranico, manuel FR |  |
| `sword_and_shield_lateral_slash` | Coups de base | Attaque latérale |  | Lateral Slash | 21 T | 1 | Kiranico, manuel FR |  |
| `sword_and_shield_return_stroke` | Coups de base | Attaque retournée |  | Return Stroke | 19 T | 1 | Kiranico, manuel FR |  |
| `sword_and_shield_shield_attack` | Bouclier | Coup de bouclier |  | Shield Attack | 8 C | 1 | Kiranico, manuel FR |  |
| `sword_and_shield_shield_bash` | Bouclier | Assaut de bouclier |  | Shield Bash | 16 C | 1 | Kiranico, manuel FR |  |
| `sword_and_shield_charged_slash` | Bouclier | Attaque chargée |  | Charged Slash | 20 C + 37 T | 1 | Kiranico, manuel FR |  |
| `sword_and_shield_guard_slash` | Bouclier | Attaque en garde | oui | Guard Slash | 14 T | 1 | Kiranico, nom traduit |  |
| `sword_and_shield_jump_forward_slash` | Coups aériens | Attaque fulgurante sautée |  | Jump Forward Slash | 20 T | 1 | Kiranico, manuel FR |  |
| `sword_and_shield_jumping_slash` | Coups aériens | Attaque sautée |  | Jumping Slash | 20 T | 1 | Kiranico, manuel FR |  |
| `sword_and_shield_jumping_rising_slash` | Coups aériens | Attaque montante sautée |  | Jumping Rising Slash | 18 T | 1 | Kiranico, manuel FR |  |

### Lames doubles (18 coups, 9 noms à confirmer)

| id | Mode | Nom FR | À confirmer | Nom EN | Impacts (mv, type) | element_mult | Source | Estimé |
|---|---|---|---|---|---|---|---|---|
| `dual_blades_unsheathe_attack` | Coups de base | Attaque en dégainant | oui | Unsheathe Attack | 7 T + 7 T + 7 T + 7 T | 1 | Kiranico, nom traduit |  |
| `dual_blades_spinning_blade_dance` | Coups de base | Ballet des lames | oui | Spinning Blade Dance | 7 T + 7 T + 7 T + 7 T + 10 T + 10 T | 1 | Kiranico, nom traduit |  |
| `dual_blades_rising_slash` | Coups de base | Attaque montante |  | Rising Slash | 18 T | 1 | Kiranico, manuel FR |  |
| `dual_blades_double_slash` | Coups de base | Double attaque |  | Double Slash | 10 T + 13 T | 1 | Kiranico, manuel FR |  |
| `dual_blades_double_slash_return_stroke` | Coups de base | Double attaque retournée |  | Double Slash Return Stroke | 10 T + 12 T | 1 | Kiranico, manuel FR |  |
| `dual_blades_circle_slash` | Coups de base | Cyclone mortel |  | Circle Slash | 12 T + 14 T + 14 T | 1 | Kiranico, manuel FR |  |
| `dual_blades_roundslash` | Coups de base | Attaque tournoyante |  | Roundslash | 7 T + 10 T | 1 | Kiranico, manuel FR |  |
| `dual_blades_jumping_slash_right` | Coups de base | Attaque sautée (droite) | oui | Jumping Slash (Right) | 16 T + 6 T + 8 T | 1 | Kiranico, nom traduit |  |
| `dual_blades_jumping_slash_left` | Coups de base | Attaque sautée (gauche) | oui | Jumping Slash (Left) | 9 T + 12 T | 1 | Kiranico, nom traduit |  |
| `dual_blades_jumping_slash_left_2` | Coups de base | Attaque sautée (gauche, 3 impacts) | oui | Jumping Slash (Left) | 16 T + 6 T + 8 T | 1 | Kiranico, nom traduit |  |
| `dual_blades_demon_mode_jumping_slashes_right` | Mode démon | Attaques sautées (droite) | oui | Demon Mode: Jumping Slashes (Right) | 18 T + 6 T + 10 T + 16 T + 6 T + 8 T | 1 | Kiranico, nom traduit |  |
| `dual_blades_demon_mode_jumping_slashes_left` | Mode démon | Attaques sautées (gauche) | oui | Demon Mode: Jumping Slashes (Left) | 18 T + 6 T + 10 T + 16 T + 6 T + 8 T | 1 | Kiranico, nom traduit |  |
| `dual_blades_demon_mode_basic_combo` | Mode démon | Combo de base (mode démon) | oui | Demon Mode: Basic Combo | 6 T + 8 T + 6 T + 8 T + 14 T + 14 T | 1 | Kiranico, nom traduit |  |
| `dual_blades_blade_dance` | Mode démon | Danse des lames |  | Blade Dance | 29 T + 4 T + 4 T + 4 T + 4 T + 4 T + 4 T + 4 T + 4 T + 18 T + 18 T | 1 | Kiranico, MH4G@wiki, manuel FR |  |
| `dual_blades_demon_flurry` | Mode archidémon | Fureur du démon |  | Demon Flurry | 8 T + 8 T + 6 T + 8 T + 8 T + 6 T + 20 T + 20 T | 1 | Kiranico, manuel FR |  |
| `dual_blades_double_slash_aerial` | Coups aériens | Double attaque sautée | oui | Double Slash (Aerial) | 10 T + 13 T | 1 | Kiranico, nom traduit |  |
| `dual_blades_aerial_spinning_blade_dance` | Coups aériens | Valse des lames aérienne |  | Aerial Spinning Blade Dance | 12 T + 15 T + 15 T + 12 T | 1 | Kiranico, manuel FR |  |
| `dual_blades_aerial_spinning_blade_dance_finisher` | Coups aériens | Valse des lames aérienne finale |  | Aerial Spinning Blade Dance Finisher | 23 T + 23 T | 1 | Kiranico, manuel FR |  |

### Marteau (17 coups, 9 noms à confirmer)

| id | Mode | Nom FR | À confirmer | Nom EN | Impacts (mv, type) | element_mult | Source | Estimé |
|---|---|---|---|---|---|---|---|---|
| `hammer_unsheathe_attack` | Coups de base | Attaque en dégainant | oui | Unsheathe Attack | 20 C | 1 | Kiranico, nom traduit |  |
| `hammer_ground_smash` | Coups de base | Coup au sol |  | Ground Smash | 42 C | 1 | Kiranico, manuel FR |  |
| `hammer_repeat_ground_smash` | Coups de base | Aplatissement |  | Repeat Ground Smash | 20 C | 1 | Kiranico, manuel FR |  |
| `hammer_side_smash` | Coups de base | Coup latéral |  | Side Smash | 15 C | 1 | Kiranico, manuel FR |  |
| `hammer_upswing` | Coups de base | Uppercut |  | Upswing | 90 C | 1 | Kiranico, manuel FR |  |
| `hammer_rising_smash_charge_lv_1` | Coups chargés | Attaque chargée NV1 extra | oui | Rising Smash (Charge Lv 1) | 25 C | 1 | Kiranico, nom traduit |  |
| `hammer_forward_smash_charge_lv_2` | Coups chargés | Frappe avant (charge NV2) | oui | Forward Smash (Charge Lv 2) | 20 C | 1 | Kiranico, nom traduit |  |
| `hammer_uppercut_smash_charge_lv_2` | Coups chargés | Attaque chargée NV2 | oui | Uppercut Smash (Charge Lv 2) | 40 C | 1 | Kiranico, nom traduit |  |
| `hammer_superpound_charge_lv_3` | Coups chargés | Attaque chargée NV3 | oui | Superpound (Charge Lv 3) | 15 C + 76 C | 1 | Kiranico, nom traduit |  |
| `hammer_spinning_bludgeon` | Coups chargés | Tourbillon fulgurant |  | Spinning Bludgeon | 20 C + 10 C + 10 C + 10 C + 10 C + 10 C | 1 | Kiranico, manuel FR |  |
| `hammer_spinning_bludgeon_hook` | Coups chargés | Tourbillon fulgurant : crochet | oui | Spinning Bludgeon Hook | 60 C | 1 | Kiranico, nom traduit |  |
| `hammer_spinning_bludgeon_upswing` | Coups chargés | Tourbillon fulgurant : uppercut | oui | Spinning Bludgeon Upswing | 90 C | 1 | Kiranico, nom traduit |  |
| `hammer_spinning_bludgeon_slam` | Coups chargés | Tourbillon fulgurant : frappe finale | oui | Spinning Bludgeon Slam | 40 C | 1 | Kiranico, nom traduit |  |
| `hammer_aerial_unsheathe_attack` | Coups aériens | Attaque sautée en dégainant | oui | Aerial Unsheathe Attack | 42 C | 1 | Kiranico, nom traduit |  |
| `hammer_aerial_attack_charge_lv_1` | Coups aériens | Attaque chargée (durant un saut) NV1 |  | Aerial Attack (Charge Lv 1) | 65 C | 1 | Kiranico, manuel FR |  |
| `hammer_aerial_attack_charge_lv_2` | Coups aériens | Attaque chargée (durant un saut) NV2 |  | Aerial Attack (Charge Lv 2) | 70 C | 1 | Kiranico, manuel FR |  |
| `hammer_aerial_attack_charge_lv_3` | Coups aériens | Attaque chargée (durant un saut) NV3 |  | Aerial Attack (Charge Lv 3) | 80 C | 1 | Kiranico, manuel FR |  |

### Corne de chasse (21 coups, 20 noms à confirmer)

| id | Mode | Nom FR | À confirmer | Nom EN | Impacts (mv, type) | element_mult | Source | Estimé |
|---|---|---|---|---|---|---|---|---|
| `hunting_horn_jumping_slam` | Attaques musicales | Frappe sautée | oui | Jumping Slam | 36 C | 1 | Kiranico, nom traduit |  |
| `hunting_horn_slam_right` | Attaques musicales | Frappe (droite) | oui | Slam (Right) | 30 C | 1 | Kiranico, nom traduit |  |
| `hunting_horn_slam_right_after_bounced_attack` | Attaques musicales | Frappe (droite, après rebond) | oui | Slam (Right, after bounced attack) | 27 C | 1 | Kiranico, nom traduit |  |
| `hunting_horn_slam_left` | Attaques musicales | Frappe (gauche) | oui | Slam (Left) | 30 C | 1 | Kiranico, nom traduit |  |
| `hunting_horn_slam_left_after_bounced_attack` | Attaques musicales | Frappe (gauche, après rebond) | oui | Slam (Left, after bounced attack) | 27 C | 1 | Kiranico, nom traduit |  |
| `hunting_horn_slam_forward` | Attaques musicales | Frappe (avant) | oui | Slam (Forward) | 33 C | 1 | Kiranico, nom traduit |  |
| `hunting_horn_slam_backward` | Attaques musicales | Frappe (arrière) | oui | Slam (Backward) | 45 C | 1 | Kiranico, nom traduit |  |
| `hunting_horn_slam_backward_after_bounced_attack` | Attaques musicales | Frappe (arrière, après rebond) | oui | Slam (Backward, after bounced attack) | 27 C | 1 | Kiranico, nom traduit |  |
| `hunting_horn_hilt_stab` | Attaques musicales | Coup de garde |  | Hilt Stab | 10 T | 1 | Kiranico, manuel FR |  |
| `hunting_horn_superpound` | Attaques musicales | Frappe écrasante | oui | Superpound | 15 C + 45 C | 1 | Kiranico, nom traduit |  |
| `hunting_horn_encore_flourish` | Récital | Rappel : final | oui | Encore Flourish | 12 C + 22 C | 1 | Kiranico, nom traduit |  |
| `hunting_horn_enter_recital` | Récital | Jouer | oui | Enter Recital | 20 C | 1 | Kiranico, nom traduit |  |
| `hunting_horn_side_recital_right_or_left` | Récital | Jouer (côté) | oui | Side Recital (Right or Left) | 35 C | 1 | Kiranico, nom traduit |  |
| `hunting_horn_backward_recital_horn_contact` | Récital | Jouer (arrière, pavillon) | oui | Backward Recital (Horn Contact) | 30 C | 1 | Kiranico, nom traduit |  |
| `hunting_horn_backward_recital_handle_contact` | Récital | Jouer (arrière, manche) | oui | Backward Recital (Handle Contact) | 25 C | 1 | Kiranico, nom traduit |  |
| `hunting_horn_encore_right_2nd_note` | Récital | Rappel (droite, 2e note) | oui | Encore (Right, 2nd Note) | 33 C | 1 | Kiranico, nom traduit |  |
| `hunting_horn_encore_right_3rd_note_or_above` | Récital | Rappel (droite, 3e note et plus) | oui | Encore (Right, 3rd Note or above) | 35 C | 1 | Kiranico, nom traduit |  |
| `hunting_horn_encore_left_2nd_note` | Récital | Rappel (gauche, 2e note) | oui | Encore (Left, 2nd Note) | 33 C | 1 | Kiranico, nom traduit |  |
| `hunting_horn_encore_left_3rd_note_or_above` | Récital | Rappel (gauche, 3e note et plus) | oui | Encore (Left, 3rd Note or above) | 35 C | 1 | Kiranico, nom traduit |  |
| `hunting_horn_encore_back_2nd_note` | Récital | Rappel (arrière, 2e note) | oui | Encore (Back, 2nd Note) | 33 C | 1 | Kiranico, nom traduit |  |
| `hunting_horn_encore_back_3rd_note_or_above` | Récital | Rappel (arrière, 3e note et plus) | oui | Encore (Back, 3rd Note or above) | 40 C | 1 | Kiranico, nom traduit |  |

### Lance (17 coups, 7 noms à confirmer)

| id | Mode | Nom FR | À confirmer | Nom EN | Impacts (mv, type) | element_mult | Source | Estimé |
|---|---|---|---|---|---|---|---|---|
| `lance_mid_thrust_1` | Coups de base | Estocade (moyenne) 1 |  | Mid Thrust 1 | 27 T | 1 | Kiranico, manuel FR |  |
| `lance_mid_thrust_2` | Coups de base | Estocade (moyenne) 2 |  | Mid Thrust 2 | 20 T | 1 | Kiranico, manuel FR |  |
| `lance_mid_thrust_3` | Coups de base | Estocade (moyenne) 3 |  | Mid Thrust 3 | 27 T | 1 | Kiranico, manuel FR |  |
| `lance_high_thrust_1_2` | Coups de base | Estocade (haute) 1 et 2 |  | High Thrust 1,2 | 22 T | 1 | Kiranico, manuel FR |  |
| `lance_high_thrust_3` | Coups de base | Estocade (haute) 3 |  | High Thrust 3 | 27 T | 1 | Kiranico, manuel FR |  |
| `lance_sweep` | Coups de base | Balayage |  | Sweep | 20 T | 1 | Kiranico, manuel FR |  |
| `lance_thrust_feint` | Garde et contre | Feinte | oui | Thrust Feint | 20 T | 1 | Kiranico, nom traduit |  |
| `lance_cancelled_counter_thrust` | Garde et contre | Contre-estocade annulée | oui | Cancelled Counter-thrust | 22 T | 1 | Kiranico, nom traduit |  |
| `lance_charged_counter_thrust` | Garde et contre | Contre-estocade chargée | oui | Charged Counter-thrust | 50 T | 1 | Kiranico, nom traduit |  |
| `lance_guard_thrust` | Garde et contre | Estocade en garde | oui | Guard Thrust | 20 T | 1 | Kiranico, nom traduit |  |
| `lance_shield_attack` | Garde et contre | Coup de bouclier |  | Shield Attack | 14 C | 1 | Kiranico, manuel FR |  |
| `lance_jumping_thrust` | Coups aériens | Estocade sautée | oui | Jumping Thrust | 30 T | 1 | Kiranico, nom traduit |  |
| `lance_dash_jump_finishing_blow` | Charge | Coup de grâce sauté | oui | Dash Jump Finishing Blow | 50 T | 1 | Kiranico, nom traduit |  |
| `lance_dash_attack` | Charge | Charge éclair |  | Dash Attack | 16 T | 0.5 | Kiranico, MH4G@wiki, manuel FR |  |
| `lance_dash_jump_thrust` | Charge | Charge éclair sautée | oui | Dash Jump Thrust | 25 T | 1 | Kiranico, nom traduit |  |
| `lance_finishing_blow` | Charge | Coup de grâce |  | Finishing Blow | 50 T | 1 | Kiranico, manuel FR |  |
| `lance_reverse_attack` | Charge | Attaque retournée |  | Reverse Attack | 50 T | 1 | Kiranico, manuel FR |  |

### Lancecanon (9 coups, 6 noms à confirmer)

| id | Mode | Nom FR | À confirmer | Nom EN | Impacts (mv, type) | element_mult | Source | Estimé |
|---|---|---|---|---|---|---|---|---|
| `gunlance_step_thrust` | Coups de base | Estocade en avançant | oui | Step Thrust | 32 T | 1 | Kiranico, nom traduit |  |
| `gunlance_dash_thrust` | Coups de base | Estocade en course | oui | Dash Thrust | 30 T | 1 | Kiranico, nom traduit |  |
| `gunlance_mid_thrust` | Coups de base | Estocade |  | Mid Thrust | 24 T | 1 | Kiranico, manuel FR |  |
| `gunlance_rising_slash` | Coups de base | Attaque montante |  | Rising Slash | 28 T | 1 | Kiranico, manuel FR |  |
| `gunlance_high_thrust_1_2_3` | Coups de base | Estocade haute | oui | High Thrust 1,2,3 | 18 T | 1 | Kiranico, nom traduit |  |
| `gunlance_slam_attack` | Coups de base | Écrasement | oui | Slam Attack | 40 T | 1 | Kiranico, nom traduit |  |
| `gunlance_jumping_overhead_smash` | Coups aériens | Écrasement sauté |  | Jumping Overhead Smash | 44 T | 1 | Kiranico, manuel FR |  |
| `gunlance_jump_reload_slam` | Coups aériens | Écrasement sauté avec rechargement | oui | Jump Reload Slam | 44 T | 1 | Kiranico, nom traduit |  |
| `gunlance_jump_thrust` | Coups aériens | Estocade sautée | oui | Jump Thrust | 25 T | 1 | Kiranico, nom traduit |  |

### Morpho-hache (21 coups, 8 noms à confirmer)

| id | Mode | Nom FR | À confirmer | Nom EN | Impacts (mv, type) | element_mult | Source | Estimé |
|---|---|---|---|---|---|---|---|---|
| `switch_axe_axe_jump_slash` | Mode hache | Attaque sautée | oui | Axe: Jump Slash | 43 T | 1 | Kiranico, nom traduit |  |
| `switch_axe_axe_step_slash` | Mode hache | Attaque en avançant | oui | Axe: Step Slash | 19 T | 1 | Kiranico, nom traduit |  |
| `switch_axe_axe_overhead_slash` | Mode hache | Lame aérienne |  | Axe: Overhead Slash | 40 T | 1 | Kiranico, manuel FR |  |
| `switch_axe_axe_side_slash` | Mode hache | Attaque horizontale |  | Axe: Side Slash | 23 T | 1 | Kiranico, manuel FR |  |
| `switch_axe_axe_rising_slash` | Mode hache | Attaque montante |  | Axe: Rising Slash | 28 T | 1 | Kiranico, manuel FR |  |
| `switch_axe_axe_hack_n_slash` | Mode hache | Berserk |  | Axe: Hack 'n' Slash | 24 T | 1 | Kiranico, manuel FR |  |
| `switch_axe_axe_finishing_sweep` | Mode hache | Balayage fatal |  | Axe: Finishing Sweep | 57 T | 1 | Kiranico, manuel FR |  |
| `switch_axe_axe_jump_morph_slash` | Mode hache | Morpho-épée sautée | oui | Axe: Jump Morph Slash | 30 T | 1 | Kiranico, nom traduit |  |
| `switch_axe_axe_morph_slash` | Mode hache | Morpho-épée |  | Axe: Morph Slash | 30 T | 1 | Kiranico, manuel FR |  |
| `switch_axe_sword_jump_morph_slash` | Mode épée | Morpho-attaque sautée | oui | Sword: Jump Morph Slash | 43 T | 1 | Kiranico, nom traduit |  |
| `switch_axe_sword_morph_slash` | Mode épée | Morpho-attaque |  | Sword: Morph Slash | 23 T | 1 | Kiranico, manuel FR |  |
| `switch_axe_sword_jump_slash` | Mode épée | Attaque sautée | oui | Sword: Jump Slash | 30 T | 1 | Kiranico, nom traduit |  |
| `switch_axe_sword_overhead_slash` | Mode épée | Lame aérienne |  | Sword: Overhead Slash | 30 T | 1 | Kiranico, manuel FR |  |
| `switch_axe_sword_side_slash` | Mode épée | Attaque horizontale |  | Sword: Side Slash | 25 T | 1 | Kiranico, manuel FR |  |
| `switch_axe_sword_rising_slash` | Mode épée | Attaque montante |  | Sword: Rising Slash | 25 T | 1 | Kiranico, manuel FR |  |
| `switch_axe_sword_double_slash` | Mode épée | Double attaque |  | Sword: Double Slash | 28 T + 36 T | 1 | Kiranico, manuel FR |  |
| `switch_axe_sword_jump_element_discharge` | Mode épée | Attaque élémentaire sautée | oui | Sword: Jump Element Discharge | 28 T | 1 | Kiranico, nom traduit |  |
| `switch_axe_sword_element_discharge` | Mode épée | Attaque élémentaire (par impact) |  | Sword: Element Discharge | 13 T | 1 | Kiranico, manuel FR |  |
| `switch_axe_sword_element_discharge_roll` | Mode épée | Attaque élémentaire en roulade (par impact) | oui | Sword: Element Discharge (Roll) | 13 T | 1 | Kiranico, nom traduit |  |
| `switch_axe_sword_element_discharge_burst` | Mode épée | Attaque élémentaire : explosion | oui | Sword: Element Discharge Burst | 50 T | 1 | Kiranico, nom traduit |  |
| `switch_axe_sword_element_discharge_finisher` | Mode épée | Attaque élémentaire finale |  | Sword: Element Discharge Finisher | 80 T | 1 | Kiranico, manuel FR |  |

### Volto-hache (24 coups, 12 noms à confirmer)

| id | Mode | Nom FR | À confirmer | Nom EN | Impacts (mv, type) | element_mult | Source | Estimé |
|---|---|---|---|---|---|---|---|---|
| `charge_blade_sword_forward_slash` | Mode épée | Attaque fulgurante |  | Sword: Forward Slash | 22 T | 1 | Kiranico, manuel FR |  |
| `charge_blade_sword_jump_slash_from_dash_slash` | Mode épée | Attaque sautée (après attaque en course) | oui | Sword: Jump Slash (From Dash Slash) | 35 T | 1 | Kiranico, nom traduit |  |
| `charge_blade_sword_dash_slash` | Mode épée | Attaque en course | oui | Sword: Dash Slash | 22 T | 1 | Kiranico, nom traduit |  |
| `charge_blade_sword_rising_slash` | Mode épée | Attaque montante | oui | Sword: Rising Slash | 14 T | 1 | Kiranico, nom traduit |  |
| `charge_blade_sword_return_stroke` | Mode épée | Attaque retournée |  | Sword: Return Stroke | 17 T | 1 | Kiranico, manuel FR |  |
| `charge_blade_sword_roundslash` | Mode épée | Attaque tournoyante |  | Sword: Roundslash | 30 T | 1 | Kiranico, manuel FR |  |
| `charge_blade_sword_charged_single_slash` | Mode épée | Attaque chargée simple | oui | Sword: Charged Single Slash | 16 T | 1 | Kiranico, nom traduit |  |
| `charge_blade_sword_charged_double_slash` | Mode épée | Double attaque chargée |  | Sword: Charged Double Slash | 30 T + 20 T | 1 | Kiranico, manuel FR |  |
| `charge_blade_shield_attack` | Mode épée | Estocade bouclier |  | Shield Attack | 8 T + 12 T | 1 | Kiranico, manuel FR |  |
| `charge_blade_morph_to_axe` | Mode épée | Morpho-attaque (épée vers hache) |  | Morph to Axe | 47 T | 1 | Kiranico, manuel FR |  |
| `charge_blade_morph_to_sword` | Mode hache | Morpho-attaque (hache vers épée) |  | Morph to Sword | 30 T | 1 | Kiranico, manuel FR |  |
| `charge_blade_axe_jump_slash` | Mode hache | Écrasement sauté | oui | Axe: Jump Slash | 47 T | 1 | Kiranico, nom traduit |  |
| `charge_blade_axe_jump_slash_from_dash_slash` | Mode hache | Écrasement sauté (après attaque en course) | oui | Axe: Jump Slash (From Dash Slash) | 50 T | 1 | Kiranico, nom traduit |  |
| `charge_blade_axe_slam_attack` | Mode hache | Écrasement |  | Axe: Slam Attack | 47 T | 1 | Kiranico, manuel FR |  |
| `charge_blade_axe_overhead_slash` | Mode hache | Attaque verticale | oui | Axe: Overhead Slash | 40 T | 1 | Kiranico, nom traduit |  |
| `charge_blade_axe_rising_slash` | Mode hache | Attaque montante | oui | Axe: Rising Slash | 40 T | 1 | Kiranico, nom traduit |  |
| `charge_blade_axe_side_slash` | Mode hache | Attaque horizontale | oui | Axe: Side Slash | 20 T | 1 | Kiranico, nom traduit |  |
| `charge_blade_axe_element_discharge_1` | Mode hache | Attaque élémentaire I |  | Axe: Element Discharge 1 | 26 T | 1 | Kiranico, manuel FR |  |
| `charge_blade_axe_dash_element_discharge_1` | Mode hache | Morpho-attaque élémentaire I | oui | Axe: Dash Element Discharge 1 | 26 T | 1 | Kiranico, nom traduit |  |
| `charge_blade_axe_element_discharge_2` | Mode hache | Attaque élémentaire II |  | Axe: Element Discharge 2 | 18 T + 80 T | 1 | Kiranico, manuel FR |  |
| `charge_blade_axe_amped_element_discharge` | Mode hache | Méga attaque élémentaire |  | Axe: Amped Element Discharge | 90 T | 1 | Kiranico, manuel FR |  |
| `charge_blade_axe_amped_element_discharge_phials_empty` | Mode hache | Méga attaque élémentaire (fioles vides) |  | Axe: Amped Element Discharge (Phials Empty) | 50 T | 1 | Kiranico, manuel FR |  |
| `charge_blade_axe_super_amped_element_discharge_phials_empty` | Mode hache | Méga attaque élémentaire, Élément + (fioles vides) | oui | Axe: Super Amped Element Discharge (Phials Empty) | 20 T + 90 T | 1 | Kiranico, nom traduit |  |
| `charge_blade_axe_super_amped_element_discharge` | Mode hache | Méga attaque élémentaire, Élément + | oui | Axe: Super Amped Element Discharge | 25 T + 99 T + 100 T | 1 | Kiranico, nom traduit |  |

### Insectoglaive (18 coups, 6 noms à confirmer)

| id | Mode | Nom FR | À confirmer | Nom EN | Impacts (mv, type) | element_mult | Source | Estimé |
|---|---|---|---|---|---|---|---|---|
| `insect_glaive_thrust` | Coups de base | Estocade |  | Thrust | 15 T | 1 | Kiranico, manuel FR |  |
| `insect_glaive_reaping_slash` | Coups de base | Éventrer |  | Reaping Slash | 18 T + 12 T | 1 | Kiranico, manuel FR |  |
| `insect_glaive_sweep` | Coups de base | Balayage |  | Sweep | 24 T | 1 | Kiranico, manuel FR |  |
| `insect_glaive_rising_slash` | Coups de base | Combo attaque montante |  | Rising Slash | 26 T + 20 T | 1 | Kiranico, manuel FR |  |
| `insect_glaive_slash_between_backward_sweep_rising_slash` | Coups de base | Taille (entre balayage arrière et attaque montante) | oui | Slash (Between Backward Sweep, Rising Slash) | 28 T | 1 | Kiranico, nom traduit |  |
| `insect_glaive_double_slash` | Coups de base | Double attaque |  | Double Slash | 18 T + 24 T | 1 | Kiranico, manuel FR |  |
| `insect_glaive_backward_sweep` | Coups de base | Balayage arrière | oui | Backward Sweep | 26 T | 1 | Kiranico, nom traduit |  |
| `insect_glaive_overhead_smash` | Coups de base | Écrasement |  | Overhead Smash | 28 T | 1 | Kiranico, manuel FR |  |
| `insect_glaive_backflip_slash` | Coups de base | Attaque en salto arrière | oui | Backflip Slash | 20 T | 1 | Kiranico, nom traduit |  |
| `insect_glaive_slam` | Coups de base | Frappe au sol | oui | Slam | 30 T | 1 | Kiranico, nom traduit |  |
| `insect_glaive_mark_target_aim_fire` | Coups de base | Fixer (tir du marqueur) |  | Mark Target (Aim, Fire) | 10 T | 1 | Kiranico, manuel FR |  |
| `insect_glaive_sweep_attack_up` | Extrait rouge | Balayage |  | Sweep (Attack up) | 16 T + 26 T | 1 | Kiranico, manuel FR |  |
| `insect_glaive_rising_slash_attack_up` | Extrait rouge | Combo attaque montante |  | Rising Slash (Attack up) | 28 T + 16 T + 18 T | 1 | Kiranico, manuel FR |  |
| `insect_glaive_double_slash_attack_up` | Extrait rouge | Double attaque |  | Double Slash (Attack up) | 16 T + 14 T + 28 T | 1 | Kiranico, manuel FR |  |
| `insect_glaive_backward_sweep_attack_up` | Extrait rouge | Balayage arrière | oui | Backward Sweep (Attack up) | 18 T + 30 T | 1 | Kiranico, nom traduit |  |
| `insect_glaive_slam_attack_up` | Extrait rouge | Frappe au sol | oui | Slam (Attack up) | 24 T + 38 T | 1 | Kiranico, nom traduit |  |
| `insect_glaive_jumping_slash_attack_up` | Extrait rouge | Attaque sautée |  | Jumping Slash (Attack up) | 20 T + 10 T | 1 | Kiranico, manuel FR |  |
| `insect_glaive_jumping_slash` | Coups aériens | Attaque sautée |  | Jumping Slash | 24 T | 1 | Kiranico, manuel FR |  |

T = tranchant (`cut`), C = contondant (`impact`).

## Lignes Kiranico écartées

Les 54 lignes écartées par la lecture automatique (Step 1), dans l'ordre de la page, et leur sort. S'y ajoutent deux doublons de la grande épée écartés à la main (fin de section).

| # | Arme | Ligne Kiranico (nom, puissance, type, impacts) | Raison de l'écart | Sort |
|---|---|---|---|---|
| 1 | Grande épée | Kick · 2 · Fixed · 1 | type « Fixed » (dégâts sans valeur de mouvement) | hors périmètre : coup de pied à dégâts fixes (2) |
| 2 | Épée et bouclier | Guard · — · — · — | puissance non numérique «  » | hors périmètre : garde (aucun dégât) |
| 3 | Lames doubles | Blade Dance · 29, 4*(4+4), 6, 18+18 · Cut · 11 | puissance non numérique « 29, 4*(4+4), 6, 18+18 » | **développée** : `dual_blades_blade_dance`, 11 impacts de MH4G@wiki (29, 4×8, 18, 18) |
| 4 | Lames doubles | (sans nom) · — · — · — | ligne sans nom (suite de la ligne précédente) | hors périmètre : ligne vide (aucune valeur ; seule la colonne « Poise » est remplie) |
| 5 | Lames doubles | (sans nom) · — · — · — | ligne sans nom (suite de la ligne précédente) | hors périmètre : ligne vide (aucune valeur ; seule la colonne « Poise » est remplie) |
| 6 | Lames doubles | (sans nom) · — · — · — | ligne sans nom (suite de la ligne précédente) | hors périmètre : ligne vide (aucune valeur ; seule la colonne « Poise » est remplie) |
| 7 | Lames doubles | (sans nom) · — · — · — | ligne sans nom (suite de la ligne précédente) | hors périmètre : ligne vide (aucune valeur ; seule la colonne « Poise » est remplie) |
| 8 | Marteau | (sans nom) · — · — · — | ligne sans nom (suite de la ligne précédente) | hors périmètre : ligne vide (aucune valeur ; seule la colonne « Poise » est remplie) |
| 9 | Lance | Guard · — · — · — | puissance non numérique «  » | hors périmètre : garde (aucun dégât) |
| 10 | Lance | (sans nom) · — · — · — | ligne sans nom (suite de la ligne précédente) | hors périmètre : ligne vide (aucune valeur ; seule la colonne « Poise » est remplie) |
| 11 | Lance | (sans nom) · — · — · — | ligne sans nom (suite de la ligne précédente) | hors périmètre : ligne vide (aucune valeur ; seule la colonne « Poise » est remplie) |
| 12 | Lance | (sans nom) · — · — · — | ligne sans nom (suite de la ligne précédente) | hors périmètre : ligne vide (aucune valeur ; seule la colonne « Poise » est remplie) |
| 13 | Lance | (sans nom) · — · — · — | ligne sans nom (suite de la ligne précédente) | hors périmètre : ligne vide (aucune valeur ; seule la colonne « Poise » est remplie) |
| 14 | Lancecanon | (sans nom) · — · Fixed · 1-6 | ligne sans nom (suite de la ligne précédente) | hors périmètre : suite d'une ligne d'obus de lancecanon (dégâts fixes, sans valeur de mouvement, sans nom) |
| 15 | Lancecanon | (sans nom) · — · Fixed · 4 | ligne sans nom (suite de la ligne précédente) | hors périmètre : suite d'une ligne d'obus de lancecanon (dégâts fixes, sans valeur de mouvement, sans nom) |
| 16 | Lancecanon | (sans nom) · — · Fixed · 1 | ligne sans nom (suite de la ligne précédente) | hors périmètre : suite d'une ligne d'obus de lancecanon (dégâts fixes, sans valeur de mouvement, sans nom) |
| 17 | Lancecanon | (sans nom) · — · Fixed · 1 | ligne sans nom (suite de la ligne précédente) | hors périmètre : suite d'une ligne d'obus de lancecanon (dégâts fixes, sans valeur de mouvement, sans nom) |
| 18 | Lancecanon | (sans nom) · — · Fixed · 1 | ligne sans nom (suite de la ligne précédente) | hors périmètre : suite d'une ligne d'obus de lancecanon (dégâts fixes, sans valeur de mouvement, sans nom) |
| 19 | Lancecanon | (sans nom) · — · — · — | ligne sans nom (suite de la ligne précédente) | hors périmètre : ligne vide (aucune valeur ; seule la colonne « Poise » est remplie) |
| 20 | Lancecanon | (sans nom) · — · — · — | ligne sans nom (suite de la ligne précédente) | hors périmètre : ligne vide (aucune valeur ; seule la colonne « Poise » est remplie) |
| 21 | Lancecanon | (sans nom) · — · — · — | ligne sans nom (suite de la ligne précédente) | hors périmètre : ligne vide (aucune valeur ; seule la colonne « Poise » est remplie) |
| 22 | Lancecanon | Shelling · Power · Fire · — | puissance non numérique « Power » | hors périmètre : en-tête du tableau des obus |
| 23 | Lancecanon | Normal Lv1 · 10 · 4 · — | type « 4 » (dégâts sans valeur de mouvement) | hors périmètre : obus (dégâts fixes + feu), déjà traités par l'option « obus » de `combos` |
| 24 | Lancecanon | Normal Lv2 · 14 · 5 · — | type « 5 » (dégâts sans valeur de mouvement) | hors périmètre : obus (dégâts fixes + feu), déjà traités par l'option « obus » de `combos` |
| 25 | Lancecanon | Normal Lv3 · 18 · 6 · — | type « 6 » (dégâts sans valeur de mouvement) | hors périmètre : obus (dégâts fixes + feu), déjà traités par l'option « obus » de `combos` |
| 26 | Lancecanon | Normal Lv4 · 21 · 7 · — | type « 7 » (dégâts sans valeur de mouvement) | hors périmètre : obus (dégâts fixes + feu), déjà traités par l'option « obus » de `combos` |
| 27 | Lancecanon | Normal Lv5 · 24 · 8 · — | type « 8 » (dégâts sans valeur de mouvement) | hors périmètre : obus (dégâts fixes + feu), déjà traités par l'option « obus » de `combos` |
| 28 | Lancecanon | Long Lv1 · 15 · 9 · — | type « 9 » (dégâts sans valeur de mouvement) | hors périmètre : obus (dégâts fixes + feu), déjà traités par l'option « obus » de `combos` |
| 29 | Lancecanon | Long Lv2 · 21 · 11 · — | type « 11 » (dégâts sans valeur de mouvement) | hors périmètre : obus (dégâts fixes + feu), déjà traités par l'option « obus » de `combos` |
| 30 | Lancecanon | Long Lv3 · 28 · 14 · — | type « 14 » (dégâts sans valeur de mouvement) | hors périmètre : obus (dégâts fixes + feu), déjà traités par l'option « obus » de `combos` |
| 31 | Lancecanon | Long Lv4 · 32 · 16 · — | type « 16 » (dégâts sans valeur de mouvement) | hors périmètre : obus (dégâts fixes + feu), déjà traités par l'option « obus » de `combos` |
| 32 | Lancecanon | Long Lv5 · 38 · 18 · — | type « 18 » (dégâts sans valeur de mouvement) | hors périmètre : obus (dégâts fixes + feu), déjà traités par l'option « obus » de `combos` |
| 33 | Lancecanon | Spread Lv1 · 20 · 6 · — | type « 6 » (dégâts sans valeur de mouvement) | hors périmètre : obus (dégâts fixes + feu), déjà traités par l'option « obus » de `combos` |
| 34 | Lancecanon | Spread Lv2 · 30 · 8 · — | type « 8 » (dégâts sans valeur de mouvement) | hors périmètre : obus (dégâts fixes + feu), déjà traités par l'option « obus » de `combos` |
| 35 | Lancecanon | Spread Lv3 · 40 · 10 · — | type « 10 » (dégâts sans valeur de mouvement) | hors périmètre : obus (dégâts fixes + feu), déjà traités par l'option « obus » de `combos` |
| 36 | Lancecanon | Spread Lv4 · 44 · 11 · — | type « 11 » (dégâts sans valeur de mouvement) | hors périmètre : obus (dégâts fixes + feu), déjà traités par l'option « obus » de `combos` |
| 37 | Lancecanon | Spread Lv5 · 48 · 12 · — | type « 12 » (dégâts sans valeur de mouvement) | hors périmètre : obus (dégâts fixes + feu), déjà traités par l'option « obus » de `combos` |
| 38 | Lancecanon | Wyvernfire Lv1 · 30 · 10 · — | type « 10 » (dégâts sans valeur de mouvement) | hors périmètre : obus (dégâts fixes + feu), déjà traités par l'option « obus » de `combos` |
| 39 | Lancecanon | Wyvernfire Lv2 · 35 · 11 · — | type « 11 » (dégâts sans valeur de mouvement) | hors périmètre : obus (dégâts fixes + feu), déjà traités par l'option « obus » de `combos` |
| 40 | Lancecanon | Wyvernfire Lv3 · 40 · 12 · — | type « 12 » (dégâts sans valeur de mouvement) | hors périmètre : obus (dégâts fixes + feu), déjà traités par l'option « obus » de `combos` |
| 41 | Lancecanon | Wyvernfire Lv4 · 45 · 13 · — | type « 13 » (dégâts sans valeur de mouvement) | hors périmètre : obus (dégâts fixes + feu), déjà traités par l'option « obus » de `combos` |
| 42 | Lancecanon | Wyvernfire Lv5 · 50 · 14 · — | type « 14 » (dégâts sans valeur de mouvement) | hors périmètre : obus (dégâts fixes + feu), déjà traités par l'option « obus » de `combos` |
| 43 | Morpho-hache | (sans nom) · — · — · — | ligne sans nom (suite de la ligne précédente) | hors périmètre : ligne vide (aucune valeur ; seule la colonne « Poise » est remplie) |
| 44 | Morpho-hache | (sans nom) · — · — · — | ligne sans nom (suite de la ligne précédente) | hors périmètre : ligne vide (aucune valeur ; seule la colonne « Poise » est remplie) |
| 45 | Volto-hache | (sans nom) · — · — · — | ligne sans nom (suite de la ligne précédente) | hors périmètre : ligne vide (aucune valeur ; seule la colonne « Poise » est remplie) |
| 46 | Volto-hache | Block · — · — · — | puissance non numérique «  » | hors périmètre : garde (aucun dégât) |
| 47 | Volto-hache | Charge Phials · — · Cut · 1 | puissance non numérique «  » | hors périmètre : chargement des fioles (aucune valeur) |
| 48 | Insectoglaive | Mark Target (Combo) · 0 · — · 1 | type «  » (dégâts sans valeur de mouvement) | hors périmètre : kinsecte / marqueur (dégâts du kinsecte, sans valeur de mouvement du chasseur) |
| 49 | Insectoglaive | Kinsect: Harvest Extract · 45 · — · 1 | type «  » (dégâts sans valeur de mouvement) | hors périmètre : kinsecte / marqueur (dégâts du kinsecte, sans valeur de mouvement du chasseur) |
| 50 | Insectoglaive | Kinsect: Recall · — · — · 1 | puissance non numérique «  » | hors périmètre : kinsecte / marqueur (dégâts du kinsecte, sans valeur de mouvement du chasseur) |
| 51 | Insectoglaive | (sans nom) · — · — · — | ligne sans nom (suite de la ligne précédente) | hors périmètre : ligne vide (aucune valeur ; seule la colonne « Poise » est remplie) |
| 52 | Insectoglaive | Kinsect: Attack · 80 · — · 1 | type «  » (dégâts sans valeur de mouvement) | hors périmètre : kinsecte / marqueur (dégâts du kinsecte, sans valeur de mouvement du chasseur) |
| 53 | Insectoglaive | (sans nom) · — · — · — | ligne sans nom (suite de la ligne précédente) | hors périmètre : ligne vide (aucune valeur ; seule la colonne « Poise » est remplie) |
| 54 | Insectoglaive | (sans nom) · — · — · — | ligne sans nom (suite de la ligne précédente) | hors périmètre : ligne vide (aucune valeur ; seule la colonne « Poise » est remplie) |

Doublons écartés à la main (grande épée) : « Side Slap » 18 **Cut** (la même ligne existe en **Impact** ; MH4G@wiki « 大剣 » donne 横殴り = 打撃, contondant : la ligne Impact est gardée) et le second « Overhead Slash » 48 (en tête du bloc des charges = charge 0, identique à `great_sword_overhead_slash`).

Total : 54 lignes Step 1 (1 développée, 53 hors périmètre) + 2 doublons.

## Particularités

**Modélisé.**
- **Coups chargés (grande épée, marteau)** : Kiranico donne une valeur par niveau de charge ; chaque niveau est un coup
  distinct (« Attaque chargée NV1 » … « NV3 », « Attaque chargée violente », « Balayage violent », coups chargés du marteau,
  y compris en saut). La surcharge de la grande épée (« After Lv 3 », 77) est un coup à part.
- **Mode démon et archidémon (lames doubles)** : les lignes Kiranico « Demon Mode: … » et « Blade Dance » (Danse des lames)
  sont rangées en « Mode démon », « Demon Flurry » (Fureur du démon, 鬼人連斬 de l'état 鬼人強化) en « Mode archidémon ».
  « Blade Dance » : 11 impacts 29, 4 ×8, 18, 18 (MH4G@wiki), voir « Contradictoire ».
- **Mode épée / mode hache (morpho-hache, volto-hache)** : préfixes « Sword: » / « Axe: » de Kiranico ; « Morph to Sword » et
  « Morph to Axe » rangés dans le mode de départ (le coup part de ce mode).
- **Épée et bouclier, lance, volto-hache** : `type` lu par impact. Coups de bouclier contondants (« Shield Attack » 8,
  « Shield Bash » 16, 1er impact de « Sword/Shield Combo » 10 et de « Charged Slash » 20, coup de bouclier de la lance 14),
  conformes à MH4G@wiki (盾攻撃・バックナックル 打撃 ; 剣盾コンボ 打撃10/斬撃20 ; 溜め斬り 打撃20/斬撃34 ; ランス 盾攻撃
  打撃). L'« Estocade bouclier » de la volto-hache (8, 12) est tranchante pour Kiranico (MH4G@wiki ne donne pas le type).
- **Insectoglaive, extrait rouge** : les lignes « (Attack up) » de Kiranico sont des coups du mode « Extrait rouge ».
- **Élément de la charge éclair (lance)** : `element_mult: 0.5` (MH4G@wiki « ランス » : « 連続ヒットする攻撃で属性値は半減 »).
- **Coups à impacts répétés** (charge éclair et charge éclair sautée de la lance, attaque élémentaire continue de la
  morpho-hache) : valeur d'**un** impact (Kiranico : « Inf », « 1- » ; MH4G@wiki : (13+13+13)×2) ; le nom le précise
  (« par impact ») pour la morpho-hache.

**Non modélisé (mentionné).**
- **Multiplicateur d'élément des coups chargés de la grande épée** : aucune source MH4U/MH4G trouvée ; `element_mult` reste 1.
  La charge éclair sautée de la lance garde aussi 1 (la règle « élément ×0,5 » de MH4G@wiki vise le 突進 ; non étendue).
- **Fioles de morpho-hache** : fiole de force = valeur de mouvement ×1,2 arrondie à l'entier inférieur, fiole élémentaire =
  élément ×1,25 en mode épée (MH4G@wiki « スラッシュアックス », tableau des fioles). Non porté sur les coups : cela dépend de
  l'arme, pas du coup (piste : option de l'arme, comme les options existantes).
- **Volto-hache, état « Élément + » (属性強化)** : MH4G@wiki donne entre parenthèses des valeurs de hache plus fortes
  (叩きつけ 47(56), 斬り上げ 40(48), 縦斬り 40(48), 横斬り 20(24), 属性解放斬りⅠ 26(31), Ⅱ 18+80(21+96), 高出力 90(108),
  ビン無し 50(60)). Non écrites (aucune autre source, pas de ligne Kiranico correspondante). Explosions de fioles : dégâts de
  fiole, sans valeur de mouvement, hors périmètre.
- **Lames doubles, colonne « 鬼人化状態 » de MH4G@wiki** : valeurs plus fortes en mode démon pour des coups de base
  (斬り払い 8×4, 斬り上げ 20, 車輪斬り 11+13×2, 回転斬り 18+6+9, ジャンプ二段斬り 11+14, 空中回転乱舞 13+17+17+13,
  フィニッシュ 26+26). Kiranico ne les donne pas ; non écrites (à décider : coups « mode démon » supplémentaires sourcés
  MH4G@wiki seulement).
- **Lancecanon** : obus, tir explosif, feu de wyverne = dégâts fixes, déjà dans `combos`/options (« gunlance_shelling ») ;
  hors coups.
- **Coup de pied de la grande épée** (« Kick », 2 fixe), **kinsecte**, **garde**, **chargement des fioles** : hors périmètre.

## Défense de quête

Couverture : **5 couples sur 837**, **5 quêtes sur 492**, **2 monstres** (Fatalis `mh4u:monster:104`, Fatalis rouge `mh4u:monster:105`) ; 5 sourcés, 0 estimé (2e passe : le rapprochement de la quête 443 est confirmé par Kiranico JA). Vie et attaque : aucune source (colonnes vides partout). Quêtes clés et urgentes : seule « Avancé : Aube du dragon » (n° 187, urgente de Caravane ★10) est couverte ; aucune quête clé ni aucune autre urgente.

| Quête (n°, nom FR, lieu ★) | Monstre | Défense | Vie | Attaque | Source | Estimé |
|---|---|---|---|---|---|---|
| 342, Avancé : Fondu en noir, Fort Schrade, Guilde HR ★7 | Fatalis | 0,85 | — | — | MH4G@wiki, « 高難度：伝説の黒龍 » (https://w.atwiki.jp/3dsmh4g/pages/333.html) |  |
| 526, Opération dragon, Fort Schrade, Événement HR ★7 | Fatalis | 0,85 | — | — | MH4G@wiki, « よみがえる黒龍伝説 » (https://w.atwiki.jp/3dsmh4g/pages/333.html) |  |
| 187, Avancé : Aube du dragon, Île d'Ingle, Caravane HR ★10 | Fatalis rouge | 0,95 | — | — | MH4G@wiki, « 高難度：紅龍生誕 » (https://w.atwiki.jp/3dsmh4g/pages/335.html) |  |
| 527, La fureur du dragon, Île d'Ingle, Événement HR ★7 | Fatalis rouge | 0,80 | — | — | MH4G@wiki, « 紅龍来降 » (https://w.atwiki.jp/3dsmh4g/pages/335.html) |  |
| 443, Avancé : Dernier cri, Île d'Ingle, Guilde G ★10 | Fatalis rouge | 0,80 | — | — | MH4G@wiki, « 高難度：来たれ、破滅の開よ » (sic, = 破滅の鬨よ) (https://w.atwiki.jp/3dsmh4g/pages/479.html) |  |

**Sens de la valeur.** 全体防御率 de MH4G@wiki (en %, ici divisé par 100), « クエストごとに定められたモンスターの防御力 »,
s'applique à tous les dégâts (fixes compris), sauf poison et explosion (MH4G 弓@wiki « ダメージ計算 »,
https://w.atwiki.jp/mh4_yumi/pages/77.html ; モンスターハンター大辞典 « システム/全体防御率 »). 0,80 = 80 % des dégâts.

**Rapprochement des noms de quêtes (2e passe).** Kiranico a une version japonaise (MH4G) à l'adresse
`/ja/mh4g/クエスト/…` (lien « 日本語 » de chaque page EN) : la même quête y a le **même identifiant** que la page EN, et cet
identifiant est le numéro GHS (vérifié sur 187, 191, 230, 313, 342, 443, 526, 527 : nom EN de Kiranico = `name_en` de la
base). Le nom japonais de MH4G@wiki est donc comparé directement au nom Kiranico JA du numéro GHS :

| Quête GHS | Kiranico EN (id) | Kiranico JA | MH4G@wiki | Résultat |
|---|---|---|---|---|
| 342 | Advanced: Fade to Black (342) | 高難度：伝説の黒龍 (集会所 7) | 高難度：伝説の黒龍 | identique |
| 526 | Return of the Dragon (526) | よみがえる黒龍伝説 (イベント 7) | よみがえる黒龍伝説 | identique |
| 187 | Advanced: Red Dragon's Dawn (187) | 高難度：紅龍生誕 (旅団 10) | 高難度：紅龍生誕 | identique |
| 527 | Enter the Red Dragon (527) | 紅龍来降 (イベント 7) | 紅龍来降 | identique |
| 443 | Advanced: A Final Battle Cry (443) | 高難度：来たれ、破滅の鬨よ (集会所 10) | 高難度：来たれ、破滅の**開**よ | identique au caractère près : « 開 » est une coquille de « 鬨 » (cri de guerre ; EN « Battle Cry ») → **sûr**, `estimate` retiré |
| — | — (Kiranico n° 717) | 外伝：日輪沈蝕 (イベント 10, Fatalis blanc) | 外伝：日輪沈蝕, 80 | quête absente des 509 quêtes GHS : non écrit |

Contradiction relevée : MH4G@wiki écrit « 破滅の開よ », Kiranico JA « 破滅の鬨よ » ; Kiranico retenu (titre EN cohérent).

Rapprochement de la 1re passe (avant Kiranico JA), conservé pour mémoire. Chaque ligne de MH4G@wiki (lieu 集会所/旅団/大老殿 = Guilde rang haut/Caravane/Guilde rang G ; イベント =
Événement ; rang, étoiles) a été comparée aux couples de `quetes_monstres.json` pour le même monstre :

| Ligne MH4G@wiki | Quête GHS retenue | Méthode | Certitude |
|---|---|---|---|
| ミラボレアス, 集会所 上位 ★7 « 高難度：伝説の黒龍 », 85 | 342 Avancé : Fondu en noir | seule quête Guilde rang haut avec Fatalis des deux côtés | sûr |
| ミラボレアス, 集会所 イベント上位 ★7 « よみがえる黒龍伝説 », 85 | 526 Opération dragon (EN Return of the Dragon) | seule quête d'événement rang haut avec Fatalis des deux côtés ; titre de même sens | sûr |
| ミラボレアス, 大老殿 イベントG級 G★3 « 運命の黒龍 », 80 | — | aucune quête rang G avec Fatalis dans GHS | non écrit |
| ミラボレアス【紅龍】, 旅団 上位 ★10 « 高難度：紅龍生誕 », 95 | 187 Avancé : Aube du dragon (EN Red Dragon's Dawn) | seule quête de Caravane avec Fatalis rouge ; titre de même sens | sûr |
| ミラボレアス【紅龍】, 集会所 イベント上位 ★7 « 紅龍来降 », 80 | 527 La fureur du dragon (EN Enter the Red Dragon) | seule quête d'événement rang haut avec Fatalis rouge ; titre de même sens | sûr |
| ミラボレアス【紅焔龍】, 大老殿 G級 G★3 « 高難度：来たれ、破滅の開よ », 80 | 443 Avancé : Dernier cri (EN A Final Battle Cry) | élimination : seule quête Guilde rang G avec Fatalis rouge ; GHS ne distingue pas 紅焔龍 du Fatalis rouge | 1re passe : incertain ; **2e passe : sûr** (Kiranico JA n° 443) |
| ミラボレアス【紅焔龍】, イベントG級 G★3 « 終焉に至る宴 », « 紅の終焉 », 80 | — | aucune quête d'événement rang G avec Fatalis rouge dans GHS | non écrit |
| ミラボレアス【祖龍】, イベントG級 G★3 « 外伝：日輪沈蝕 », 80 | — | aucun couple Fatalis blanc dans `quest_monsters` (Kiranico n° 717, quête absente de GHS) | non écrit |

Autre valeur vue mais non écrite : MH4G@wiki « 怒り喰らうイビルジョー », 探索 G級 « G級探索へ行こう » : vie 8520,
attaque 8.2, **défense vide** (expédition, hors quêtes GHS).

## Exemples communautaires

Aucun exemple retenu : `app/tests/fixtures/melee-community.json` vaut `[]`.

Recherché : un calcul complet publié (attaque, valeur de mouvement, tranchant, partie, défense → dégâts) pour un coup de
corps à corps MH4U/MH4G. Trouvé seulement : un calcul de **tir** (fusarbalète lourd, MH4G ボウガン@wiki « 考察・ネタなど »,
https://w.atwiki.jp/heavygunner/pages/94.html : 通常弾2 sur la tête d'une Zwalopos, défense ×0,8 → 77), hors du périmètre
de ce fichier (corps à corps) ; des formules sans exemple (MH4G@wiki « ダメージ計算 », wizeweb, kuroyonhon) ; des
calculateurs génériques en ligne aux exemples incohérents (non retenus). Le fil GameFAQs qui aurait pu en contenir est
inaccessible (403). Aucun calcul n'a donc été refait ; aucun écart à signaler.

## Trouvé / non trouvé / contradictoire

**Trouvé**
- 197 coups pour les 11 types (au moins 9 par type), tous sourcés Kiranico, « Blade Dance » développé via MH4G@wiki,
  `element_mult` 0,5 sourcé pour la charge éclair de la lance ; 0 valeur estimée.
- 108 noms français lus dans le manuel web officiel FR (pages d'armes) ; 89 traduits, marqués « à confirmer ».
- Sort des 54 lignes écartées : 1 développée (« Blade Dance »), 53 hors périmètre.
- Types tranchant/contondant de chaque impact (Kiranico), confirmés par MH4G@wiki pour l'épée et bouclier, la lance, la
  lancecanon et le coup sur le côté de la grande épée.
- Défense de quête : 5 couples (Fatalis : quêtes 342, 526 ; Fatalis rouge : 187, 527, 443), tous sourcés (2e passe).
- Table JP ↔ GHS des quêtes : Kiranico JA (`/ja/mh4g/クエスト`), mêmes identifiants que les numéros GHS.

**Non trouvé**
- Défense de quête des 832 autres couples (aucune source publique : tableaux MH4G@wiki vides, rien sur Kiranico, GHS,
  kuroyonhon, MH4@wiki, モンスターハンター大辞典, recherches EN/JP/ZH). Couverture : 5 / 837 couples, 5 / 492 quêtes ;
  aucune quête clé, une urgente (187).
- Vie et attaque par quête : aucune valeur pour un couple GHS.
- Noms français de 89 coups (le manuel ne cite que les coups de base et des combos ; pas de Kiranico FR).
- Multiplicateur d'élément des coups chargés de la grande épée.
- Exemple communautaire complet de dégâts d'un coup de corps à corps.
- Défense, vie, attaque par quête dans Kiranico (EN, FR, JA) : absentes des pages et de `js_vars` (2e passe).
- Datamine des quêtes MH4U/MH4G : seul le format est publié (indices de tables, mhff) ; ni les tables ni les fichiers.

**Contradictoire**
- **Lames doubles, Kiranico ↔ MH4G@wiki « 双剣 »** (Kiranico gardé, car c'est la source de la combinaison de référence ;
  si MH4G@wiki a raison, `dual_blades_basic` est faux aussi) : « Double Slash » 10+13 ↔ 二段斬り 8+12 ; « Double Slash
  Return Stroke » 10+12 ↔ 斬り返し 7+10 ; « Circle Slash » 12+14+14 ↔ 車輪斬り 10+12×2 ; « Demon Mode: Basic Combo »
  6+8+6+8+14+14 ↔ 六連斬り 4+8+4+8+11×2 (鬼人化 4+9+4+9+12×2). Les noms Kiranico « Jumping Slash (Right/Left) »
  portent les valeurs de 回転斬り et 左二連斬り (coups au sol) : noms douteux, valeurs concordantes.
- **« Blade Dance » (Danse des lames)** : Kiranico « 29, 4*(4+4), 6, 18+18 » = 12 valeurs pour « 11 » impacts ;
  MH4G@wiki 29+4×4+4×4+18×2, 11 impacts. Retenu : MH4G@wiki (cohérent avec le nombre d'impacts des deux sources).
  MH4G@wiki écrit aussi « 鬼人連斬 … =72 » alors que sa propre somme fait 84 (= Kiranico « Demon Flurry ») : faute de calcul.
- **Épée et bouclier** : « Charged Slash » 20+**37** (Kiranico) ↔ 溜め斬り 20+**34** (MH4G@wiki) ; « Chop » 13 et
  « Side Slash » 14 (Kiranico) ↔ 斬り下ろし 14 et 横斬り 13 (MH4G@wiki, dans l'ordre du manuel : brise-casque puis
  attaque horizontale). Kiranico gardé (référence `sword_and_shield_basic`).
- **Volto-hache** : « Super Amped Element Discharge (Phials Empty) » 20+90 (Kiranico) ↔ 超高出力(ビン無し) 17+90
  (MH4G@wiki). Kiranico gardé.
- **Grande épée** : « Side Slap » 18 présent deux fois (Cut puis Impact) chez Kiranico ; MH4G@wiki : 横殴り 打撃 → Impact gardé.
- **Fatalis, quête d'événement G « 運命の黒龍 »** : MH4G@wiki 80 ; モンスターハンター大辞典 (« クエスト/伝説の黒龍 ») :
  « 全体防御率の引き下げが行われていない » (pas de baisse). Sans effet ici : quête absente de GHS.
- **Nom de la quête 443** : MH4G@wiki « 高難度：来たれ、破滅の開よ » ↔ Kiranico JA « 高難度：来たれ、破滅の鬨よ » (même
  identifiant que la quête GHS 443). Kiranico retenu (« 鬨 » = cri de guerre, EN « A Final Battle Cry ») : coquille de
  MH4G@wiki, sans effet sur la valeur (80).
- **Tranchant violet** (hors périmètre, relevé en passant) : MH4G@wiki « ダメージ計算 » 1,44 ↔ Kiranico et `mh4u.yaml` 1,45.
- **Manuel FR de la volto-hache** : « Méga attaque élémentaire » sert à la fois pour « Amped » et « Super Amped Element
  Discharge » (le manuel EN les distingue) ; les deux coups « Élément + » sont donc à confirmer.
- **Fatalis rouge (`mh4u:monster:105`)** : ses hitzones sont toutes nulles dans la base de jeu (lacune antérieure au
  sous-projet 9, à reprendre côté pipeline) ; le comparateur affiche donc 0 dégât pour ce monstre, quels que soient le
  coup et la défense de quête.
