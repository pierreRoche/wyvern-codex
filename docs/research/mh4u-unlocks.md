# Recherche : déblocage des quêtes MH4U

Date : 2026-11-12. Produit : `pipeline/rules/mh4u-unlocks.yaml` (lu par la Task 2 du sous-projet 5).

## Méthode et sources

Sources consultées (toutes le 2026-11-12, pages mises en cache localement, 1 s minimum entre deux requêtes, usage personnel) :

1. **Kiranico FR, cache local** (`pipeline/sources/mh4u/kiranico/`, aucune requête réseau) : `questprerequisites`, `questunlocks`, `hrp_required`, `questpriority` des 509 quêtes.
2. **GHS** (`pipeline/sources/mh4u/mh4u.db`, table `quest_prereqs`, 319 liens) et la base de jeu `data/mh4u.game.db` (schéma 5).
3. **Monster Hunter Wiki** (monsterhunterwiki.org), listes complètes avec, pour chaque quête, « Requirements » et « Special Rewards » :
   - https://monsterhunterwiki.org/wiki/MH4U/Quests/Caravan_Quests (Caravane rang inférieur, ★1 à ★6, plus « Skiff Scuttler » ★7)
   - https://monsterhunterwiki.org/wiki/MH4U/Quests/High_Rank_Caravan_Quests (Caravane ★7 à ★10)
   - https://monsterhunterwiki.org/wiki/MH4U/Quests/Gathering_Hall_Quests (Guilde ★1 à ★7)
   - https://monsterhunterwiki.org/wiki/MH4U/Quests/G-Rank_Gathering_Hall_Quests (Guilde G★1 à G★3 = ★8 à ★10)
   - https://monsterhunterwiki.org/wiki/Category:MH4U_Key_Quests, https://monsterhunterwiki.org/wiki/MH4U/Quests, https://monsterhunterwiki.org/wiki/Hit_List:_Plum_Daimyo_Hermitaur_(MH4U_Quest)
4. **Gamer Guides** : https://www.gamerguides.com/monster-hunter-4/guide/questing-101 (mécanisme général : après les quêtes clés apparaît une urgente « une étoile au-dessus » ; la réussir ouvre le niveau suivant, puis elle rejoint la liste de ce niveau) ; https://gamerguides.com/monster-hunter-4/guide/the-online-campaign/g-rank/g1-quests (ordre des quêtes G★1).

Les 451 quêtes de Caravane et de Guilde de la base ont été rapprochées des 452 blocs du wiki par (lieu, étoiles, nom anglais) : toutes retrouvées (« Sinister Astronomy » est écrite « Sinister Astronomyl » sur le wiki ; « Skiff Scuttler » figure sur deux pages).

Pages inaccessibles : aucune (aucun refus 403/429 ni page anti-robot rencontré). Fandom et GameFAQs n'ont pas été consultés.

Règle de vérification : `verified: true` quand une source explicite donne l'entrée (champ « Requirements » ou « Special Rewards » du wiki, champ Kiranico) ou que deux sources concordent ; `verified: false` quand les sources se contredisent.

Correspondance `hrp_required` → rang de chasseur : Kiranico `hrp_required` vaut exactement le rang de chasseur indiqué par le wiki (« (HR7+) » pour « Advanced: Deep Trouble » ↔ `hrp_required` = 7 ; « Reach HR50 » pour « Busted Hell Hunters » ↔ 50, etc., concordance sur les 20 quêtes). Ce sont donc des rangs, pas des points : convertis en `hunter_rank`, vérifiés.

**Point clé pour la Task 2.** Dans GHS et Kiranico, la quête urgente qui ouvre le niveau N+1 porte les étoiles N+1 (ex. « Observation de toiles », Guilde ★2, « Unlocks ★2 Rank Quests »). Elle se joue pourtant quand le niveau N est le niveau actuel (Gamer Guides : « one star above the quest tier you are currently at »). Les règles `star_rules` du niveau N listent donc des quêtes rangées en N+1 (16 lignes « attention » du contrôle : 15 urgentes rangées en N+1, et la quête 47, rangée en ★3 mais classée normale dans la base). Si la logique verrouille une quête dont le niveau n'est pas ouvert, ces quêtes seraient bloquées pour toujours : la Task 2 doit considérer une quête listée dans la règle du niveau N comme accessible dès que le niveau N est ouvert.

## Règles d'ouverture

| Lieu | Niveau | Quêtes requises (n° et nom FR) | Source | Vérifiée |
|---|---|---|---|---|
| Caravane | ★1 → ★2 | 1 « Quête du steak », 2 « Une combinaison gagnante » | Kiranico FR, kiranico /caravane/1/une-combinaison-gagnante (questunlocks : ★2 Course aux champignons, Mères poules, Panacée Kelbi) ; wiki Caravan_Quests (toutes les quêtes ★2 ont « Complete A Winning Combination » en amont de leur chaîne) | oui |
| Caravane | ★2 → ★3 | 32 « Primate primaire » | wiki Caravan_Quests (« Swing into Action », Special Rewards: Unlocks ★3 Rank Quests) ; Kiranico FR, kiranico /caravane/2/recherche-yian-kut-ku (questunlocks : Primate primaire ★3) | oui |
| Caravane | ★3 → ★4 | 46 « Thriller Nerscylla », 47 « ??? » | wiki Caravan_Quests (« Nerscylla Thrilla », Special Rewards: Unlocks ★4 Rank Quests) ; wiki Caravan_Quests (« ??? », Special Rewards: Unlocks ★4 Rank Quests) ; Kiranico FR, kiranico /caravane/3/null (questunlocks de « ??? » : Camarades en panique ★4) | oui |
| Caravane | ★4 → ★5 | 66 « Terrible mue » | wiki Caravan_Quests (« Tipping the Scales », Special Rewards: Unlocks ★5 Rank Quests) | oui |
| Caravane | ★5 → ★6 | 94 « Avancé : Roue du Destin » | wiki Caravan_Quests (« Advanced: Heaven's Wheel », Special Rewards: Unlocks ★6 Rank Quests) ; Kiranico FR, kiranico /caravane/6/avance-roue-du-destin (questunlocks : quêtes ★6) | oui |
| Caravane | ★6 → ★7 | 117 « Sabordage » | wiki High_Rank_Caravan_Quests (« Skiff Scuttler », Special Rewards: Unlocks ★7 Rank Quests) ; Kiranico FR, kiranico /caravane/7/sabordage (questunlocks : 8 quêtes ★7) | oui |
| Caravane | ★7 → ★8 | 134 « Compétition de skiff » | wiki High_Rank_Caravan_Quests (« Skiff Competition », Special Rewards: Unlocks ★8 Rank Quests) ; Kiranico FR, kiranico /caravane/8/competition-de-skiff (questunlocks : 6 quêtes ★8) | oui |
| Caravane | ★8 → ★9 | 153 « Danse des mille lames » | wiki High_Rank_Caravan_Quests (« Dance of a Thousand Blades », Special Rewards: Unlocks ★9 Rank Quests) ; Kiranico FR, kiranico /caravane/9/danse-des-mille-lames (questunlocks : quêtes ★9) | oui |
| Caravane | ★9 → ★10 | 186 « Affrontement Kushala » | wiki High_Rank_Caravan_Quests (« Kushala Kushowdown », Special Rewards: Unlocks ★10 Rank Quests) ; Kiranico FR, kiranico /caravane/10/affrontement-kushala (questunlocks : quêtes ★10) | oui |
| Guilde | ★1 → ★2 | 212 « Observation de toiles » | wiki Gathering_Hall_Quests (« Web Sighting », Special Rewards: Unlocks ★2 Rank Quests (HR2)) ; https://www.gamerguides.com/monster-hunter-4/guide/questing-101 (urgente = une étoile au-dessus, ouvre le niveau suivant) | oui |
| Guilde | ★2 → ★3 | 231 « Ailes sombres » | wiki Gathering_Hall_Quests (« Dark Wings, Dark Work », Special Rewards: Unlocks ★3 Rank Quests (HR3)) ; https://www.gamerguides.com/monster-hunter-4/guide/questing-101 (urgente = une étoile au-dessus, ouvre le niveau suivant) | oui |
| Guilde | ★3 → ★4 | 247 « Avancé : Marin des sables » | wiki Gathering_Hall_Quests (« Advanced: Sand Sailor », Special Rewards: Unlocks ★4 Rank Quests (HR4)) ; https://www.gamerguides.com/monster-hunter-4/guide/questing-101 (urgente = une étoile au-dessus, ouvre le niveau suivant) | oui |
| Guilde | ★4 → ★5 | 279 « Fureur de la Rathian » | wiki Gathering_Hall_Quests (« Rathian's Wrath », Special Rewards: Unlocks ★5 Rank Quests (HR5)) ; https://www.gamerguides.com/monster-hunter-4/guide/questing-101 (urgente = une étoile au-dessus, ouvre le niveau suivant) | oui |
| Guilde | ★5 → ★6 | 307 « Minerai vivant » | wiki Gathering_Hall_Quests (« Ore D'oeuvre », Special Rewards: Unlocks ★6 Rank Quests (HR6)) ; https://www.gamerguides.com/monster-hunter-4/guide/questing-101 (urgente = une étoile au-dessus, ouvre le niveau suivant) | oui |
| Guilde | ★6 → ★7 | 330 « Avancé : Stoppez la roue » | wiki Gathering_Hall_Quests (« Advanced: Stop the Wheel », Special Rewards: Unlocks ★7 Rank Quests (HR7)) ; https://www.gamerguides.com/monster-hunter-4/guide/questing-101 (urgente = une étoile au-dessus, ouvre le niveau suivant) | oui |
| Guilde | ★7 → ★8 | 348 « Avancé : Pilon glacial » | wiki Gathering_Hall_Quests (« Advanced: Glacial Grinder », Special Rewards: Unlocks G1★ Rank Quests) ; Kiranico FR, kiranico /guilde/7/avance-pilon-glacial (questunlocks : quêtes G★1) | oui |
| Guilde | ★8 → ★9 | 388 « Augure des épées » | wiki G-Rank_Gathering_Hall_Quests (« Seer of Swords », Special Rewards: Unlocks G2★ Rank Quests) ; https://www.gamerguides.com/monster-hunter-4/guide/questing-101 (urgente = une étoile au-dessus, ouvre le niveau suivant) | oui |
| Guilde | ★9 → ★10 | 418 « Avancé : Fléau annoncé » | wiki G-Rank_Gathering_Hall_Quests (« Advanced: A Plague Awoken », Special Rewards: Unlocks G3★ Rank Quests) ; https://www.gamerguides.com/monster-hunter-4/guide/questing-101 (urgente = une étoile au-dessus, ouvre le niveau suivant) | oui |

## Conditions spéciales

142 conditions (en plus des 319 prérequis GHS repris par le pipeline).

| Quête | Type | Valeur | Libellé | Source | Vérifiée |
|---|---|---|---|---|---|
| 48 « Camarades en panique » | other |  | Avoir un Palico chef (Ace Palico) dans l'équipe | wiki Caravan_Quests (« Wild Palico Panic », Requirements: Must have Ace Palico deployed) | oui |
| 52 « Débandade de chasseurs » | other |  | Avoir un Palico chef (Ace Palico) dans l'équipe | wiki Caravan_Quests (« Meownster Hunter Havoc », Requirements: Complete Wild Palico Panic, Must have Ace Palico deployed) | oui |
| 81 « Avancé : Terreur Tigrex » | other |  | Terminer 2 quêtes parmi « Zone Zinogre », « Garde royale » et « Roi des cieux » | wiki Caravan_Quests (« Advanced: Tigrex Terror », Requirements: Complete 2 Quests out of Zinogre Zone, The Royal Guard and King of the Skies) | oui |
| 87 « Complètement marteau » | hunter_rank | 4 | Rang de chasseur 4 ou plus | wiki Caravan_Quests (« Hammer It Out », Requirements: … (HR4+)) ; Kiranico FR hrp_required = 4 | oui |
| 88 « Arachnophobie » | hunter_rank | 4 | Rang de chasseur 4 ou plus | wiki Caravan_Quests (« Arachnophobia », Requirements: … (HR4+)) ; Kiranico FR hrp_required = 4 | oui |
| 89 « Prise et relâche » | hunter_rank | 4 | Rang de chasseur 4 ou plus | wiki Caravan_Quests (« Catch and Release », Requirements: … (HR4+)) ; Kiranico FR hrp_required = 4 | oui |
| 90 « Si j'avais un marteau » | hunter_rank | 5 | Rang de chasseur 5 ou plus | wiki Caravan_Quests (« Hammer It Home », Requirements: … (HR5+)) ; Kiranico FR hrp_required = 5 | oui |
| 91 « Sueur froide » | hunter_rank | 5 | Rang de chasseur 5 ou plus | wiki Caravan_Quests (« Fear Factor », Requirements: … (HR5+)) ; Kiranico FR hrp_required = 5 | oui |
| 92 « Coup de foudre » | hunter_rank | 5 | Rang de chasseur 5 ou plus | wiki Caravan_Quests (« See the Lightning », Requirements: … (HR5+)) ; Kiranico FR hrp_required = 5 | oui |
| 93 « Amour aveugle » | hunter_rank | 5 | Rang de chasseur 5 ou plus | wiki Caravan_Quests (« Crazy Stupid Love », Requirements: … (HR5+)) ; Kiranico FR hrp_required = 5 | oui |
| 104 « Avancé : Défi Tigrex » | hunter_rank | 6 | Rang de chasseur 6 ou plus | wiki Caravan_Quests (« Advanced: Tigrex Challenge », Requirements: … (HR6+)) ; Kiranico FR hrp_required = 6 | oui |
| 108 « Avancé : Gros ennuis » | hunter_rank | 7 | Rang de chasseur 7 ou plus | wiki Caravan_Quests (« Advanced: Deep Trouble », Requirements: … (HR7+)) ; Kiranico FR hrp_required = 7 | oui |
| 109 « Avancé : Audace » | hunter_rank | 7 | Rang de chasseur 7 ou plus | wiki Caravan_Quests (« Advanced: Stand Tall », Requirements: … (HR7+)) ; Kiranico FR hrp_required = 7 | oui |
| 110 « Avancé : Ailes diaboliques » | hunter_rank | 7 | Rang de chasseur 7 ou plus | wiki Caravan_Quests (« Advanced: Wicked Wings », Requirements: … (HR7+)) ; Kiranico FR hrp_required = 7 | oui |
| 111 « Avancé : Amour risqué » | hunter_rank | 7 | Rang de chasseur 7 ou plus | wiki Caravan_Quests (« Advanced: Tough Love », Requirements: … (HR7+)) ; Kiranico FR hrp_required = 7 | oui |
| 112 « Défi du Caravanier » | other |  | Terminer toutes les quêtes de Caravane de rang inférieur (★1 à ★6) | wiki Caravan_Quests (« The Caravaneer's Challenge », Requirements: Complete all Low Rank Caravan Quests) | oui |
| 117 « Sabordage » | quest | 97 « Avancé : Chasseurs de l'Enfer » | Terminer « Avancé : Chasseurs de l'Enfer » | wiki High_Rank_Caravan_Quests (« Skiff Scuttler », Requirements: Complete Advanced: Hell Hunters) | oui |
| 134 « Compétition de skiff » | quest | 126 « Installations à installer » | Terminer « Installations à installer » | wiki High_Rank_Caravan_Quests (« Skiff Competition », Requirements: Complete Facility Facilitation and Hunt-a-thon: Nerscylla) | oui |
| 134 « Compétition de skiff » | quest | 129 « Chassathon : Nerscylla » | Terminer « Chassathon : Nerscylla » | wiki High_Rank_Caravan_Quests (« Skiff Competition », Requirements: Complete Facility Facilitation and Hunt-a-thon: Nerscylla) | oui |
| 153 « Danse des mille lames » | quest | 147 « Commission nocturne » | Terminer « Commission nocturne » | wiki High_Rank_Caravan_Quests (« Dance of a Thousand Blades », Requirements: Complete Nocturnal Commission) | oui |
| 170 « Guerrier du chaos » | star | guild:8 | Guilde G★1 (★8) ouverte | wiki High_Rank_Caravan_Quests (« Wasteland Warrior », Requirements: Reach G1★) | oui |
| 171 « Décoiffant : Iodrome » | star | guild:8 | Guilde G★1 (★8) ouverte | wiki High_Rank_Caravan_Quests (« Bad Hair Day: Iodrome », Requirements: Complete Bad Hair Day: Brachydios and Reach G1★) | oui |
| 172 « Oiseau toxique infernal » | star | guild:8 | Guilde G★1 (★8) ouverte | wiki High_Rank_Caravan_Quests (« Haughty Hell Hunters », Requirements: Reach G1★) | oui |
| 173 « Ombre glacée » | star | guild:8 | Guilde G★1 (★8) ouverte | wiki High_Rank_Caravan_Quests (« Icy Shadow », Requirements: Reach G1★) | oui |
| 174 « Poisson-globe » | star | guild:8 | Guilde G★1 (★8) ouverte | wiki High_Rank_Caravan_Quests (« Puffer Fish », Requirements: Reach G-Rank) | oui |
| 175 « Mille épées miroitantes » | star | guild:9 | Guilde G★2 (★9) ouverte | wiki High_Rank_Caravan_Quests (« 1000 Shimmering Swords », Requirements: Complete Wasteland Warrior and reach G2★) | oui |
| 176 « Aura mystérieuse » | star | guild:9 | Guilde G★2 (★9) ouverte | wiki High_Rank_Caravan_Quests (« Shrouded in Mystery », Requirements: Complete Icy Shadow and reach G2★) | oui |
| 177 « Décoiffant : Monoblos » | star | guild:9 | Guilde G★2 (★9) ouverte | wiki High_Rank_Caravan_Quests (« Bad Hair Day: Monoblos », Requirements: Complete Bad Hair Day: Iodrome and reach G2★) | oui |
| 178 « Lance argentée » | star | guild:9 | Guilde G★2 (★9) ouverte | wiki High_Rank_Caravan_Quests (« The Silvery Spear », Requirements: Complete Advanced: Beyond the Pale and reach G2★) | oui |
| 179 « Corne noire infernale » | star | guild:9 | Guilde G★2 (★9) ouverte | wiki High_Rank_Caravan_Quests (« Harebrained Hell Hunters », Requirements: Reach G2★) | oui |
| 180 « Duel avec le diable » | star | guild:9 | Guilde G★2 (★9) ouverte | wiki High_Rank_Caravan_Quests (« Duel With the Devil », Requirements: Complete Harebrained Hell Hunters and reach G2★) | oui |
| 183 « Avancé : Pâleur mortelle » | star | guild:8 | Guilde G★1 (★8) ouverte | wiki High_Rank_Caravan_Quests (« Advanced: Beyond the Pale », Requirements: Complete Striking Gold and reach G-Rank) | oui |
| 184 « Avancé : Cerbère infernal » | star | guild:10 | Guilde G★3 (★10) ouverte | wiki High_Rank_Caravan_Quests (« Advanced: Hell Hunter Hoax », Requirements: Complete Harebrained Hell Hunters and reach G3★) | oui |
| 188 « Avancé : Montagne mouvante » | star | guild:10 | Guilde G★3 (★10) ouverte | wiki High_Rank_Caravan_Quests (« Advanced: Moving Mountains », Requirements: Complete 1000 Shimmering Swords and reach G3★) | oui |
| 189 « Dans la brume » | star | guild:10 | Guilde G★3 (★10) ouverte | wiki High_Rank_Caravan_Quests (« Into the Mist », Requirements: Complete Shrouded in Mystery and reach G3★) | oui |
| 190 « Avancé : Dragon de la brume » | star | guild:10 | Guilde G★3 (★10) ouverte | wiki High_Rank_Caravan_Quests (« Advanced: Elder Dragon of Mist », Requirements: Complete Into the Mist and reach G3★) | oui |
| 191 « Avancé : Rajang décoiffé » | star | guild:10 | Guilde G★3 (★10) ouverte | wiki High_Rank_Caravan_Quests (« Advanced: Bad Hair Rajang », Requirements: Complete Bad Hair Day: Monoblos and reach G3★) | oui |
| 192 « Avancé : Tout à sa place » | star | guild:10 | Guilde G★3 (★10) ouverte | wiki High_Rank_Caravan_Quests (« Advanced: All in Its Place », Requirements: Complete The Silvery Spear and reach G3★) | oui |
| 193 « Avancé : Épreuve du Maître » | other |  | Terminer toutes les quêtes de Caravane de rang supérieur (★7 à ★10) | wiki High_Rank_Caravan_Quests (« Advanced: The Master's Test », Requirements: Complete all HR Caravan Quests and reach G3★) | oui |
| 193 « Avancé : Épreuve du Maître » | star | guild:10 | Guilde G★3 (★10) ouverte | wiki High_Rank_Caravan_Quests (« Advanced: The Master's Test », Requirements: Complete all HR Caravan Quests and reach G3★) | oui |
| 212 « Observation de toiles » | quest | 203 « Burger insecte » | Terminer « Burger insecte » | wiki Gathering_Hall_Quests (« Web Sighting », Requirements: ★1 Key Quests completed) ; quêtes clés du niveau selon GHS, Kiranico et le wiki | oui |
| 212 « Observation de toiles » | quest | 205 « Katastrophe Kecha » | Terminer « Katastrophe Kecha » | wiki Gathering_Hall_Quests (« Web Sighting », Requirements: ★1 Key Quests completed) ; quêtes clés du niveau selon GHS, Kiranico et le wiki | oui |
| 212 « Observation de toiles » | quest | 206 « Tetsucabra coriace » | Terminer « Tetsucabra coriace » | wiki Gathering_Hall_Quests (« Web Sighting », Requirements: ★1 Key Quests completed) ; quêtes clés du niveau selon GHS, Kiranico et le wiki | oui |
| 212 « Observation de toiles » | quest | 207 « Projet Gypceros » | Terminer « Projet Gypceros » | wiki Gathering_Hall_Quests (« Web Sighting », Requirements: ★1 Key Quests completed) ; quêtes clés du niveau selon GHS, Kiranico et le wiki | oui |
| 231 « Ailes sombres » | quest | 219 « Régicide » | Terminer « Régicide » | wiki Gathering_Hall_Quests (« Dark Wings, Dark Work », Requirements: ★2 Key Quests completed) ; quêtes clés du niveau selon GHS, Kiranico et le wiki | oui |
| 231 « Ailes sombres » | quest | 221 « Un cadeau terrifiant » | Terminer « Un cadeau terrifiant » | wiki Gathering_Hall_Quests (« Dark Wings, Dark Work », Requirements: ★2 Key Quests completed) ; quêtes clés du niveau selon GHS, Kiranico et le wiki | oui |
| 231 « Ailes sombres » | quest | 222 « Zamtrios des profondeurs » | Terminer « Zamtrios des profondeurs » | wiki Gathering_Hall_Quests (« Dark Wings, Dark Work », Requirements: ★2 Key Quests completed) ; quêtes clés du niveau selon GHS, Kiranico et le wiki | oui |
| 231 « Ailes sombres » | quest | 224 « Élimination du Najarala » | Terminer « Élimination du Najarala » | wiki Gathering_Hall_Quests (« Dark Wings, Dark Work », Requirements: ★2 Key Quests completed) ; quêtes clés du niveau selon GHS, Kiranico et le wiki | oui |
| 247 « Avancé : Marin des sables » | quest | 232 « Course au Tigrex » | Terminer « Course au Tigrex » | wiki Gathering_Hall_Quests (« Advanced: Sand Sailor », Requirements: ★3 Key Quests completed) ; quêtes clés du niveau selon GHS, Kiranico et le wiki | oui |
| 247 « Avancé : Marin des sables » | quest | 237 « Rage brûlante » | Terminer « Rage brûlante » | wiki Gathering_Hall_Quests (« Advanced: Sand Sailor », Requirements: ★3 Key Quests completed) ; quêtes clés du niveau selon GHS, Kiranico et le wiki | oui |
| 247 « Avancé : Marin des sables » | quest | 239 « Audience royale » | Terminer « Audience royale » | wiki Gathering_Hall_Quests (« Advanced: Sand Sailor », Requirements: ★3 Key Quests completed) ; quêtes clés du niveau selon GHS, Kiranico et le wiki | oui |
| 247 « Avancé : Marin des sables » | quest | 241 « Terre sauvage » | Terminer « Terre sauvage » | wiki Gathering_Hall_Quests (« Advanced: Sand Sailor », Requirements: ★3 Key Quests completed) ; quêtes clés du niveau selon GHS, Kiranico et le wiki | oui |
| 247 « Avancé : Marin des sables » | quest | 242 « Garde royale » | Terminer « Garde royale » | wiki Gathering_Hall_Quests (« Advanced: Sand Sailor », Requirements: ★3 Key Quests completed) ; quêtes clés du niveau selon GHS, Kiranico et le wiki | oui |
| 279 « Fureur de la Rathian » | quest | 261 « Tête à tête à tête » | Terminer « Tête à tête à tête » | wiki Gathering_Hall_Quests (« Rathian's Wrath », Requirements: ★4 Key Quests completed) ; quêtes clés du niveau selon GHS, Kiranico et le wiki | oui |
| 279 « Fureur de la Rathian » | quest | 263 « Mangeur d'homme violet » | Terminer « Mangeur d'homme violet » | wiki Gathering_Hall_Quests (« Rathian's Wrath », Requirements: ★4 Key Quests completed) ; quêtes clés du niveau selon GHS, Kiranico et le wiki | oui |
| 279 « Fureur de la Rathian » | quest | 266 « Babouin bouffon » | Terminer « Babouin bouffon » | wiki Gathering_Hall_Quests (« Rathian's Wrath », Requirements: ★4 Key Quests completed) ; quêtes clés du niveau selon GHS, Kiranico et le wiki | oui |
| 279 « Fureur de la Rathian » | quest | 268 « Duo de mécréants » | Terminer « Duo de mécréants » | wiki Gathering_Hall_Quests (« Rathian's Wrath », Requirements: ★4 Key Quests completed) ; quêtes clés du niveau selon GHS, Kiranico et le wiki | oui |
| 307 « Minerai vivant » | quest | 288 « Peur de la page blanche » | Terminer « Peur de la page blanche » | wiki Gathering_Hall_Quests (« Ore D'oeuvre », Requirements: ★5 Key Quests completed) ; quêtes clés du niveau selon GHS, Kiranico et le wiki | oui |
| 307 « Minerai vivant » | quest | 289 « La menace rouge » | Terminer « La menace rouge » | wiki Gathering_Hall_Quests (« Ore D'oeuvre », Requirements: ★5 Key Quests completed) ; quêtes clés du niveau selon GHS, Kiranico et le wiki | oui |
| 307 « Minerai vivant » | quest | 294 « Terreur sombre » | Terminer « Terreur sombre » | wiki Gathering_Hall_Quests (« Ore D'oeuvre », Requirements: ★5 Key Quests completed) ; quêtes clés du niveau selon GHS, Kiranico et le wiki | oui |
| 307 « Minerai vivant » | quest | 303 « Avancé : Ennemi enragé » | Terminer « Avancé : Ennemi enragé » | wiki Gathering_Hall_Quests (« Ore D'oeuvre », Requirements: ★5 Key Quests completed) ; quêtes clés du niveau selon GHS, Kiranico et le wiki | oui |
| 329 « Chasseurs de l'Enfer chassés » | hunter_rank | 50 | Rang de chasseur 50 ou plus | wiki Gathering_Hall_Quests (« Busted Hell Hunters », Requirements: Reach HR50) ; Kiranico FR hrp_required = 50 | oui |
| 330 « Avancé : Stoppez la roue » | quest | 308 « Le Roi des cieux » | Terminer « Le Roi des cieux » | wiki Gathering_Hall_Quests (« Advanced: Stop the Wheel », Requirements: ★6 Key Quests completed) ; quêtes clés du niveau selon GHS, Kiranico et le wiki | oui |
| 330 « Avancé : Stoppez la roue » | quest | 309 « Seigneur infernal » | Terminer « Seigneur infernal » | wiki Gathering_Hall_Quests (« Advanced: Stop the Wheel », Requirements: ★6 Key Quests completed) ; quêtes clés du niveau selon GHS, Kiranico et le wiki | oui |
| 330 « Avancé : Stoppez la roue » | quest | 310 « Tympan percé » | Terminer « Tympan percé » | wiki Gathering_Hall_Quests (« Advanced: Stop the Wheel », Requirements: ★6 Key Quests completed) ; quêtes clés du niveau selon GHS, Kiranico et le wiki | oui |
| 330 « Avancé : Stoppez la roue » | quest | 311 « Soufre et Brachydios » | Terminer « Soufre et Brachydios » | wiki Gathering_Hall_Quests (« Advanced: Stop the Wheel », Requirements: ★6 Key Quests completed) ; quêtes clés du niveau selon GHS, Kiranico et le wiki | oui |
| 337 « Avancé : Dragon en vue » | quest | 331 « Avancé : Mauvais présage » | Terminer « Avancé : Mauvais présage » | wiki Gathering_Hall_Quests (« Advanced: Speartip Menace », Requirements: ★7 Key Quests completed) ; quêtes clés du niveau selon GHS, Kiranico et le wiki | oui |
| 337 « Avancé : Dragon en vue » | quest | 332 « Avancé : Teostra gênant » | Terminer « Avancé : Teostra gênant » | wiki Gathering_Hall_Quests (« Advanced: Speartip Menace », Requirements: ★7 Key Quests completed) ; quêtes clés du niveau selon GHS, Kiranico et le wiki | oui |
| 337 « Avancé : Dragon en vue » | quest | 333 « Avancé : Tempête glacée » | Terminer « Avancé : Tempête glacée » | wiki Gathering_Hall_Quests (« Advanced: Speartip Menace », Requirements: ★7 Key Quests completed) ; quêtes clés du niveau selon GHS, Kiranico et le wiki | oui |
| 337 « Avancé : Dragon en vue » | quest | 335 « Avancé : Chasse en flotte » | Terminer « Avancé : Chasse en flotte » | wiki Gathering_Hall_Quests (« Advanced: Speartip Menace », Requirements: ★7 Key Quests completed) ; quêtes clés du niveau selon GHS, Kiranico et le wiki | oui |
| 338 « Avancé : Nuit de tempête » | hunter_rank | 20 | Rang de chasseur 20 ou plus | wiki Gathering_Hall_Quests (« Advanced: Stormy Knight », Requirements: Reach HR20) ; Kiranico FR hrp_required = 20 | oui |
| 339 « Avancé : Manque de peau » | hunter_rank | 30 | Rang de chasseur 30 ou plus | wiki Gathering_Hall_Quests (« Advanced: Seek the Hide », Requirements: Reach HR30) ; Kiranico FR hrp_required = 30 | oui |
| 340 « Avancé : Plus de Mohran » | hunter_rank | 40 | Rang de chasseur 40 ou plus | wiki Gathering_Hall_Quests (« Advanced: More Mohran », Requirements: Reach HR40) ; Kiranico FR hrp_required = 40 | oui |
| 341 « Avancé : Prise du trône » | hunter_rank | 60 | Rang de chasseur 60 ou plus | wiki Gathering_Hall_Quests (« Advanced: Akantor Coup », Requirements: Reach HR60) ; Kiranico FR hrp_required = 60 | oui |
| 342 « Avancé : Fondu en noir » | hunter_rank | 70 | Rang de chasseur 70 ou plus | wiki Gathering_Hall_Quests (« Advanced: Fade to Black », Requirements: Reach HR70) ; Kiranico FR hrp_required = 70 | oui |
| 345 « Avancé : Rajang enragé » | hunter_rank | 80 | Rang de chasseur 80 ou plus | wiki Gathering_Hall_Quests (« Advanced: Enraged Rajang », Requirements: Reach HR80) ; Kiranico : hrp_required vide | oui |
| 346 « Avancé : Nu et effrayé » | hunter_rank | 90 | Rang de chasseur 90 ou plus | wiki Gathering_Hall_Quests (« Advanced: Naked and Afraid », Requirements: Reach HR90) ; Kiranico FR hrp_required = 90 | oui |
| 347 « Avancé : Pour l'éternité » | hunter_rank | 100 | Rang de chasseur 100 ou plus | wiki Gathering_Hall_Quests (« Advanced: Here to Eternity », Requirements: Reach HR100) ; Kiranico FR hrp_required = 100 | oui |
| 348 « Avancé : Pilon glacial » | quest | 337 « Avancé : Dragon en vue » | Terminer « Avancé : Dragon en vue » | wiki Gathering_Hall_Quests (« Advanced: Glacial Grinder », Requirements: Complete Advanced: Speartip Menace) | oui |
| 367 « Liste : Hermitaur D prune » | quest | 357 « Seltas sculptural » | Terminer « Seltas sculptural » | wiki G-Rank_Gathering_Hall_Quests (« Hit List: Plum Daimyo Hermitaur », Requirements: Complete Sculptural Seltas, Seeing Spots, Berserker Rage, Line in the Sand and Fashion Victim) | oui |
| 367 « Liste : Hermitaur D prune » | quest | 359 « Taches en vogue » | Terminer « Taches en vogue » | wiki G-Rank_Gathering_Hall_Quests (« Hit List: Plum Daimyo Hermitaur », Requirements: Complete Sculptural Seltas, Seeing Spots, Berserker Rage, Line in the Sand and Fashion Victim) | oui |
| 367 « Liste : Hermitaur D prune » | quest | 361 « Rage féroce » | Terminer « Rage féroce » | wiki G-Rank_Gathering_Hall_Quests (« Hit List: Plum Daimyo Hermitaur », Requirements: Complete Sculptural Seltas, Seeing Spots, Berserker Rage, Line in the Sand and Fashion Victim) | oui |
| 367 « Liste : Hermitaur D prune » | quest | 363 « Sport désertique » | Terminer « Sport désertique » | wiki G-Rank_Gathering_Hall_Quests (« Hit List: Plum Daimyo Hermitaur », Requirements: Complete Sculptural Seltas, Seeing Spots, Berserker Rage, Line in the Sand and Fashion Victim) | oui |
| 367 « Liste : Hermitaur D prune » | quest | 366 « Victime de la mode » | Terminer « Victime de la mode » | wiki G-Rank_Gathering_Hall_Quests (« Hit List: Plum Daimyo Hermitaur », Requirements: Complete Sculptural Seltas, Seeing Spots, Berserker Rage, Line in the Sand and Fashion Victim) | oui |
| 370 « Affrontement final » | quest | 357 « Seltas sculptural » | Terminer « Seltas sculptural » | wiki G-Rank_Gathering_Hall_Quests (« Grand Finals Confrontation », Requirements: Complete Sculptural Seltas, Seeing Spots, Berserker Rage, Line in the Sand and Fashion Victim) | oui |
| 370 « Affrontement final » | quest | 359 « Taches en vogue » | Terminer « Taches en vogue » | wiki G-Rank_Gathering_Hall_Quests (« Grand Finals Confrontation », Requirements: Complete Sculptural Seltas, Seeing Spots, Berserker Rage, Line in the Sand and Fashion Victim) | oui |
| 370 « Affrontement final » | quest | 361 « Rage féroce » | Terminer « Rage féroce » | wiki G-Rank_Gathering_Hall_Quests (« Grand Finals Confrontation », Requirements: Complete Sculptural Seltas, Seeing Spots, Berserker Rage, Line in the Sand and Fashion Victim) | oui |
| 370 « Affrontement final » | quest | 363 « Sport désertique » | Terminer « Sport désertique » | wiki G-Rank_Gathering_Hall_Quests (« Grand Finals Confrontation », Requirements: Complete Sculptural Seltas, Seeing Spots, Berserker Rage, Line in the Sand and Fashion Victim) | oui |
| 370 « Affrontement final » | quest | 366 « Victime de la mode » | Terminer « Victime de la mode » | wiki G-Rank_Gathering_Hall_Quests (« Grand Finals Confrontation », Requirements: Complete Sculptural Seltas, Seeing Spots, Berserker Rage, Line in the Sand and Fashion Victim) | oui |
| 372 « Sérénade reptilienne » | quest | 357 « Seltas sculptural » | Terminer « Seltas sculptural » | wiki G-Rank_Gathering_Hall_Quests (« Serpent Serenade », Requirements: Complete Sculptural Seltas, Seeing Spots, Berserker Rage, Line in the Sand and Fashion Victim) | oui |
| 372 « Sérénade reptilienne » | quest | 359 « Taches en vogue » | Terminer « Taches en vogue » | wiki G-Rank_Gathering_Hall_Quests (« Serpent Serenade », Requirements: Complete Sculptural Seltas, Seeing Spots, Berserker Rage, Line in the Sand and Fashion Victim) | oui |
| 372 « Sérénade reptilienne » | quest | 361 « Rage féroce » | Terminer « Rage féroce » | wiki G-Rank_Gathering_Hall_Quests (« Serpent Serenade », Requirements: Complete Sculptural Seltas, Seeing Spots, Berserker Rage, Line in the Sand and Fashion Victim) | oui |
| 372 « Sérénade reptilienne » | quest | 363 « Sport désertique » | Terminer « Sport désertique » | wiki G-Rank_Gathering_Hall_Quests (« Serpent Serenade », Requirements: Complete Sculptural Seltas, Seeing Spots, Berserker Rage, Line in the Sand and Fashion Victim) | oui |
| 372 « Sérénade reptilienne » | quest | 366 « Victime de la mode » | Terminer « Victime de la mode » | wiki G-Rank_Gathering_Hall_Quests (« Serpent Serenade », Requirements: Complete Sculptural Seltas, Seeing Spots, Berserker Rage, Line in the Sand and Fashion Victim) | oui |
| 373 « Chasseur en rouge et vert » | quest | 357 « Seltas sculptural » | Terminer « Seltas sculptural » | wiki G-Rank_Gathering_Hall_Quests (« Hunter In Green and Red », Requirements: Complete Sculptural Seltas, Seeing Spots, Berserker Rage, Line in the Sand and Fashion Victim) | oui |
| 373 « Chasseur en rouge et vert » | quest | 359 « Taches en vogue » | Terminer « Taches en vogue » | wiki G-Rank_Gathering_Hall_Quests (« Hunter In Green and Red », Requirements: Complete Sculptural Seltas, Seeing Spots, Berserker Rage, Line in the Sand and Fashion Victim) | oui |
| 373 « Chasseur en rouge et vert » | quest | 361 « Rage féroce » | Terminer « Rage féroce » | wiki G-Rank_Gathering_Hall_Quests (« Hunter In Green and Red », Requirements: Complete Sculptural Seltas, Seeing Spots, Berserker Rage, Line in the Sand and Fashion Victim) | oui |
| 373 « Chasseur en rouge et vert » | quest | 363 « Sport désertique » | Terminer « Sport désertique » | wiki G-Rank_Gathering_Hall_Quests (« Hunter In Green and Red », Requirements: Complete Sculptural Seltas, Seeing Spots, Berserker Rage, Line in the Sand and Fashion Victim) | oui |
| 373 « Chasseur en rouge et vert » | quest | 366 « Victime de la mode » | Terminer « Victime de la mode » | wiki G-Rank_Gathering_Hall_Quests (« Hunter In Green and Red », Requirements: Complete Sculptural Seltas, Seeing Spots, Berserker Rage, Line in the Sand and Fashion Victim) | oui |
| 388 « Augure des épées » | quest | 357 « Seltas sculptural » | Terminer « Seltas sculptural » | wiki G-Rank_Gathering_Hall_Quests (« Seer of Swords », Requirements: G1★ Key Quests completed) ; quêtes clés du niveau selon GHS, Kiranico et le wiki | oui |
| 388 « Augure des épées » | quest | 359 « Taches en vogue » | Terminer « Taches en vogue » | wiki G-Rank_Gathering_Hall_Quests (« Seer of Swords », Requirements: G1★ Key Quests completed) ; quêtes clés du niveau selon GHS, Kiranico et le wiki | oui |
| 388 « Augure des épées » | quest | 361 « Rage féroce » | Terminer « Rage féroce » | wiki G-Rank_Gathering_Hall_Quests (« Seer of Swords », Requirements: G1★ Key Quests completed) ; quêtes clés du niveau selon GHS, Kiranico et le wiki | oui |
| 388 « Augure des épées » | quest | 363 « Sport désertique » | Terminer « Sport désertique » | wiki G-Rank_Gathering_Hall_Quests (« Seer of Swords », Requirements: G1★ Key Quests completed) ; quêtes clés du niveau selon GHS, Kiranico et le wiki | oui |
| 388 « Augure des épées » | quest | 366 « Victime de la mode » | Terminer « Victime de la mode » | wiki G-Rank_Gathering_Hall_Quests (« Seer of Swords », Requirements: G1★ Key Quests completed) ; quêtes clés du niveau selon GHS, Kiranico et le wiki | oui |
| 388 « Augure des épées » | quest | 367 « Liste : Hermitaur D prune » | Terminer « Liste : Hermitaur D prune » | wiki G-Rank_Gathering_Hall_Quests (« Seer of Swords », Requirements: G1★ Key Quests completed) ; quêtes clés du niveau selon GHS, Kiranico et le wiki | oui |
| 388 « Augure des épées » | quest | 370 « Affrontement final » | Terminer « Affrontement final » | wiki G-Rank_Gathering_Hall_Quests (« Seer of Swords », Requirements: G1★ Key Quests completed) ; quêtes clés du niveau selon GHS, Kiranico et le wiki | oui |
| 388 « Augure des épées » | quest | 372 « Sérénade reptilienne » | Terminer « Sérénade reptilienne » | wiki G-Rank_Gathering_Hall_Quests (« Seer of Swords », Requirements: G1★ Key Quests completed) ; « Serpent Serenade » y est « Normal Quest » mais clé pour Kiranico et GHS : contradictoire | non |
| 388 « Augure des épées » | quest | 373 « Chasseur en rouge et vert » | Terminer « Chasseur en rouge et vert » | wiki G-Rank_Gathering_Hall_Quests (« Seer of Swords », Requirements: G1★ Key Quests completed) ; quêtes clés du niveau selon GHS, Kiranico et le wiki | oui |
| 417 « Le ciel s'effondre » | other |  | Avoir déchiffré le 1er texte ancien (Aged Text) | wiki G-Rank_Gathering_Hall_Quests (« The Sky Is Falling », Requirements: Decipher the first Aged Text) | oui |
| 418 « Avancé : Fléau annoncé » | quest | 391 « Piste fermée » | Terminer « Piste fermée » | wiki G-Rank_Gathering_Hall_Quests (« Advanced: A Plague Awoken », Requirements: G2★ Key Quests completed) ; quêtes clés du niveau selon GHS, Kiranico et le wiki | oui |
| 418 « Avancé : Fléau annoncé » | quest | 394 « Le roi azur et le tyran » | Terminer « Le roi azur et le tyran » | wiki G-Rank_Gathering_Hall_Quests (« Advanced: A Plague Awoken », Requirements: G2★ Key Quests completed) ; quêtes clés du niveau selon GHS, Kiranico et le wiki | oui |
| 418 « Avancé : Fléau annoncé » | quest | 397 « Force brute » | Terminer « Force brute » | wiki G-Rank_Gathering_Hall_Quests (« Advanced: A Plague Awoken », Requirements: G2★ Key Quests completed) ; quêtes clés du niveau selon GHS, Kiranico et le wiki | oui |
| 418 « Avancé : Fléau annoncé » | quest | 399 « Nuisible nuisible » | Terminer « Nuisible nuisible » | wiki G-Rank_Gathering_Hall_Quests (« Advanced: A Plague Awoken », Requirements: G2★ Key Quests completed) ; quêtes clés du niveau selon GHS, Kiranico et le wiki | oui |
| 418 « Avancé : Fléau annoncé » | quest | 400 « Rage brûlante » | Terminer « Rage brûlante » | wiki G-Rank_Gathering_Hall_Quests (« Advanced: A Plague Awoken », Requirements: G2★ Key Quests completed) ; quêtes clés du niveau selon GHS, Kiranico et le wiki | oui |
| 418 « Avancé : Fléau annoncé » | quest | 401 « Promesse volcanique » | Terminer « Promesse volcanique » | wiki G-Rank_Gathering_Hall_Quests (« Advanced: A Plague Awoken », Requirements: G2★ Key Quests completed) ; quêtes clés du niveau selon GHS, Kiranico et le wiki | oui |
| 418 « Avancé : Fléau annoncé » | quest | 402 « Comment zapper un Zinogre » | Terminer « Comment zapper un Zinogre » | wiki G-Rank_Gathering_Hall_Quests (« Advanced: A Plague Awoken », Requirements: G2★ Key Quests completed) ; quêtes clés du niveau selon GHS, Kiranico et le wiki | oui |
| 418 « Avancé : Fléau annoncé » | quest | 404 « Exercice anti-incendie » | Terminer « Exercice anti-incendie » | wiki G-Rank_Gathering_Hall_Quests (« Advanced: A Plague Awoken », Requirements: G2★ Key Quests completed) ; quêtes clés du niveau selon GHS, Kiranico et le wiki | oui |
| 418 « Avancé : Fléau annoncé » | quest | 406 « Affrontement à midi » | Terminer « Affrontement à midi » | wiki G-Rank_Gathering_Hall_Quests (« Advanced: A Plague Awoken », Requirements: G2★ Key Quests completed) ; quêtes clés du niveau selon GHS, Kiranico et le wiki | oui |
| 418 « Avancé : Fléau annoncé » | quest | 407 « Affrontement à minuit » | Terminer « Affrontement à minuit » | wiki G-Rank_Gathering_Hall_Quests (« Advanced: A Plague Awoken », Requirements: G2★ Key Quests completed) ; quêtes clés du niveau selon GHS, Kiranico et le wiki | oui |
| 424 « Avancé : Fan de fourrure » | other |  | Avoir chassé au moins 80 bêtes à crocs (cumulés) | wiki G-Rank_Gathering_Hall_Quests (« Advanced: Fur Fixation », Requirements: Hunt 80+ Fanged Beasts) | oui |
| 427 « Avancé : Combat de boue » | quest | 419 « Avancé : Ennemi changeant » | Terminer « Avancé : Ennemi changeant » | wiki G-Rank_Gathering_Hall_Quests (« Advanced: Quagmire Quarrel », Requirements: G3★ Key Quests completed) ; quêtes clés du niveau selon GHS, Kiranico et le wiki | oui |
| 427 « Avancé : Combat de boue » | quest | 421 « Avancé : Tempête d'acier » | Terminer « Avancé : Tempête d'acier » | wiki G-Rank_Gathering_Hall_Quests (« Advanced: Quagmire Quarrel », Requirements: G3★ Key Quests completed) ; quêtes clés du niveau selon GHS, Kiranico et le wiki | oui |
| 427 « Avancé : Combat de boue » | quest | 422 « Avancé : Roi des braises » | Terminer « Avancé : Roi des braises » | wiki G-Rank_Gathering_Hall_Quests (« Advanced: Quagmire Quarrel », Requirements: G3★ Key Quests completed) ; quêtes clés du niveau selon GHS, Kiranico et le wiki | oui |
| 430 « Avancé : Rhapsodie polaire » | other |  | Avoir chassé au moins 25 Najarala et Najarala du déluge (cumulés) | wiki G-Rank_Gathering_Hall_Quests (« Advanced: Rhapsody in Rime », Requirements: Hunt 25+ Najarala/Tidal Najarala combined) | oui |
| 431 « Avancé : Problème Tigrex » | other |  | Avoir chassé au moins 40 Tigrex, Tigrex berserk et Tigrex magma (cumulés) | wiki G-Rank_Gathering_Hall_Quests (« Advanced: Tigrex In Effect », Requirements: Hunt 40+ Tigrex/Brute Tigrex/Molten Tigrex combined) | oui |
| 432 « Avancé : Furie sur le Mont » | other |  | Avoir chassé au moins 40 Zinogre et Zinogre stygien (cumulés) | wiki G-Rank_Gathering_Hall_Quests (« Advanced: Fury on the Mount », Requirements: Hunt 40+ Zinogre/Stygian Zinogre combined) | oui |
| 433 « Avancé : Souci de Gravios » | other |  | Avoir chassé au moins 35 Gravios et Gravios onyx (cumulés) | wiki G-Rank_Gathering_Hall_Quests (« Advanced: Gravios Situation », Requirements: Hunt 35+ Gravios/Black Gravios combined) | oui |
| 434 « Avancé : Diable hurleur » | other |  | Avoir chassé au moins 15 Diablos et Diablos noire (cumulés) | wiki G-Rank_Gathering_Hall_Quests (« Advanced: The Wailing Devil », Requirements: Hunt 15+ Diablos/Black Diablos combined) | oui |
| 435 « Avancé : Domination sombre » | other |  | Avoir déchiffré le 2e texte ancien (Aged Text) | wiki G-Rank_Gathering_Hall_Quests (« Advanced: Dark Domination », Requirements: Decipher the second Aged Text) | oui |
| 436 « Avancé : 1 001 éclats » | other |  | Avoir déchiffré le 3e texte ancien (Aged Text) | wiki G-Rank_Gathering_Hall_Quests (« Advanced: 1,001 Shards », Requirements: Decipher the third Aged Text) | oui |
| 437 « Avancé : Ailes du malheur » | other |  | Avoir déchiffré le 4e texte ancien (Aged Text) | wiki G-Rank_Gathering_Hall_Quests (« Advanced: Wings of Woe », Requirements: Decipher the fourth Aged Text) | oui |
| 438 « Avancé : Empereur éternel » | other |  | Avoir déchiffré le 5e texte ancien (Aged Text) | wiki G-Rank_Gathering_Hall_Quests (« Advanced: Eternal Emperor », Requirements: Decipher the fifth Aged Text) | oui |
| 439 « Avancé : Plus que brutal » | other |  | Avoir déchiffré le 6e texte ancien (Aged Text) | wiki G-Rank_Gathering_Hall_Quests (« Advanced: Beyond Brawn », Requirements: Decipher the sixth Aged Text) | oui |
| 440 « Avancé : Cœur blessé » | other |  | Avoir déchiffré le 7e texte ancien (Aged Text) | wiki G-Rank_Gathering_Hall_Quests (« Advanced: Achy Brachy Heart », Requirements: Decipher the seventh Aged Text) | oui |
| 441 « Avancé : Cataclysme argent » | other |  | Avoir déchiffré le 8e texte ancien (Aged Text) | wiki G-Rank_Gathering_Hall_Quests (« Advanced: Silver Cataclysm », Requirements: Decipher the eighth Aged Text) | oui |
| 442 « Avancé : Dieu destructeur » | other |  | Avoir déchiffré le 9e texte ancien (Aged Text) | wiki G-Rank_Gathering_Hall_Quests (« Advanced: Act of Gog », Requirements: Decipher the ninth Aged Text) | oui |
| 443 « Avancé : Dernier cri » | other |  | Avoir déchiffré le 10e texte ancien (Aged Text) | wiki G-Rank_Gathering_Hall_Quests (« Advanced: A Final Battle Cry », Requirements: Decipher the tenth Aged Text) | oui |
| 444 « Avancé : Monster Hunter » | other |  | Avoir déchiffré le 11e texte ancien (Aged Text) | wiki G-Rank_Gathering_Hall_Quests (« Advanced: Monster Hunter! », Requirements: Decipher the eleventh Aged Text) | oui |
| 448 « Opération Dressage Tigrex » | quest | 427 « Avancé : Combat de boue » | Terminer « Avancé : Combat de boue » | wiki G-Rank_Gathering_Hall_Quests (« Operation Tigrex Tamer », Requirements: Complete Advanced: Fury on the Mount and Advanced: Quagmire Quarrel) | oui |
| 449 « Opération Anti-rouille » | quest | 427 « Avancé : Combat de boue » | Terminer « Avancé : Combat de boue » | wiki G-Rank_Gathering_Hall_Quests (« Operation Rust Remover », Requirements: Complete Advanced: Winds of Discord and Advanced: Quagmire Quarrel) | oui |
| 450 « Opération Brise-épée » | quest | 427 « Avancé : Combat de boue » | Terminer « Avancé : Combat de boue » | wiki G-Rank_Gathering_Hall_Quests (« Operation Swordbreaker », Requirements: Complete Advanced: 1,001 Shards and Advanced: Quagmire Quarrel) | oui |
| 451 « Opération Cœur de lion » | quest | 427 « Avancé : Combat de boue » | Terminer « Avancé : Combat de boue » | wiki G-Rank_Gathering_Hall_Quests (« Operation Lionheart », Requirements: Complete Advanced: Beyond Brawn and Advanced: Quagmire Quarrel) | oui |

## Trouvé / non trouvé / contradictoire

### Trouvé

- Les 18 règles d'ouverture (Caravane ★1 à ★9, Guilde ★1 à ★9), dont les niveaux sans quête urgente à leur propre niveau (Caravane ★1, ★2 ; Guilde ★1, ★4, ★8) : leur urgente est rangée au niveau supérieur (voir « Point clé »). Caravane ★1 n'a pas d'urgente du tout : règle = ses deux quêtes clés (1, 2), toutes les quêtes ★2 en dépendant (Kiranico `questunlocks`, wiki).
- Urgentes de Guilde qui apparaissent après les quêtes clés du niveau (« ★N Key Quests completed ») : 212, 231, 247, 279, 307, 330, 337, 388, 418, 427 → une condition `quest` par quête clé.
- Liens « Complete X » absents de GHS : 117 ← 97 ; 134 ← 126, 129 ; 153 ← 147 ; 348 ← 337 ; 367, 370, 372, 373 ← 357, 359, 361, 363, 366 ; 448 à 451 ← 427.
- Rang de chasseur : 21 quêtes (Caravane ★6 : RC 4 à 7 ; Guilde ★7 : RC 20 à 100).
- Niveau de Guilde exigé par des quêtes de Caravane ★10 (« Reach G1★/G2★/G3★ », « Reach G-Rank ») : 19 conditions `star`.
- Conditions libres (`other`) : Palico chef déployé (48, 52), « 2 quêtes sur 3 » (81), toutes les quêtes de Caravane de rang inférieur (112) ou supérieur (193), nombre de chasses (424, 430 à 434), textes anciens à déchiffrer (417, 435 à 444).
- Aucune condition de type `monster` (« avoir chassé ou capturé ce monstre ») trouvée : les seules exigences de chasse sont des nombres (« Hunt 40+ Zinogre… »), notées en `other`.

### Non trouvé

- Aucun niveau sans règle.
- Aucune source n'énonce explicitement « ouvre ★2 » pour la Caravane ★1 : la règle (1, 2) est déduite de deux sources concordantes (Kiranico `questunlocks` de la quête 2 = les trois clés ★2 ; wiki : toute la chaîne ★2 part de « A Winning Combination »).
- Les quêtes normales qui deviennent visibles avec un niveau sans condition propre ne sont pas détaillées ici (le niveau suffit).

### Contradictoire

- Catégorie : 47 « ??? » (Caravane ★3), 105 « Recherche : Kirin » et 193 « Avancé : Épreuve du Maître » sont `normal` dans la base (GHS) mais urgentes pour Kiranico (« Urg. ») et le wiki. 47 est quand même dans la règle Caravane ★3 (le wiki dit qu'elle ouvre ★4, comme 46).
- Catégorie : 129 « Chassathon : Nerscylla », 166 « Chapard'œuf : Calcul » et 372 « Sérénade reptilienne » sont clés pour GHS et Kiranico, normales pour le wiki. Conséquence : la condition 388 ← 372 est `verified: false` (le wiki n'exige que les quêtes clés de G★1). La condition 134 ← 129 reste vérifiée (le wiki nomme la quête dans « Requirements »).
- Caravane ★3 → ★4 : le wiki attribue « Unlocks ★4 Rank Quests » à la fois à 46 « Thriller Nerscylla » (★4) et à 47 « ??? » (★3, qui exige 46) ; les deux sont dans la règle.
- 66 « Terrible mue » : wiki « Complete Najarala Hunt » (58) ; GHS et Kiranico : 59 « Problème de Gore Magala » (qui exige 58). GHS est conservé (plus strict).
- « either » du wiki contre « toutes » de GHS : 20 « Éliminer le barrage » (une des quêtes 17, 18, 19 selon le wiki, les trois selon GHS), 214 (« Complete a ★2 Key Quest » contre les quatre clés ★2), 138, 142, 143, 149 (Caravane ★8). GHS impose plus que le jeu : le YAML ne peut pas retirer un lien GHS ; à arbitrer par le joueur.
- Liens GHS que le wiki ne cite pas (« Requirements: None » ou autre quête) : 2 ← 1, 33 ← 32, 70 ← 66, 84 ← 94, 118 ← 117, 129 ← 118, 135/136 ← 134, 357 à 366 ← 348, 137 ← 134, 277 ← 280. Pour la plupart, c'est l'urgente qui ouvre le niveau : le wiki ne le répète pas. Sans effet sur le YAML.
- 282 « Zamite Fight » : le wiki indique « Complete Zamite Fight » (elle-même, erreur du wiki) ; GHS : 216. GHS conservé.
- 81 « Avancé : Terreur Tigrex » : le wiki exige 2 quêtes sur 3 (72, 73, 74), ce qu'une condition `quest` ne sait pas dire : condition `other`.
- 345 « Avancé : Rajang enragé » : RC 80 selon le wiki, `hrp_required` vide chez Kiranico (une seule source, explicite : vérifiée).

## Écarts Kiranico / GHS

Step 1 (`extract_kiranico.py`, cache seul) : 509 quêtes ; 0 écarts de prérequis Kiranico/GHS ; 20 avec `hrp_required` ; toutes les pages en cache.

Les prérequis Kiranico (`questprerequisites`) et GHS (`quest_prereqs`) sont identiques pour les 509 quêtes : Kiranico n'apporte aucun lien de plus. Ses apports sont `hrp_required` (20 quêtes, rang de chasseur, voir Méthode), `questunlocks` (vue inverse des mêmes liens, utile pour voir qu'une urgente ouvre les quêtes du niveau suivant) et `questpriority`, qui diffère de la catégorie de la base pour 47, 105 et 193 (urgentes chez Kiranico, normales dans la base).

## Quêtes clés sans prérequis GHS

Les 60 quêtes clés ou urgentes de Caravane et de Guilde sans prérequis GHS (Step 2), avec leur résolution.

| Quête | Lieu | ★ | Catégorie | Résolution |
|---|---|---|---|---|
| 1 « Quête du steak » | Caravane | 1 | key | ouvre Caravane ★2 (règle ★1) |
| 81 « Avancé : Terreur Tigrex » | Caravane | 5 | key | other : Terminer 2 quêtes parmi « Zone Zinogre », « Garde royale » et « Roi des cieux » |
| 112 « Défi du Caravanier » | Caravane | 6 | urgent | other : Terminer toutes les quêtes de Caravane de rang inférieur (★1 à ★6) |
| 117 « Sabordage » | Caravane | 7 | urgent | ouvre Caravane ★7 (règle ★6) ; conditions : 97 |
| 134 « Compétition de skiff » | Caravane | 8 | urgent | ouvre Caravane ★8 (règle ★7) ; conditions : 126, 129 |
| 153 « Danse des mille lames » | Caravane | 9 | urgent | ouvre Caravane ★9 (règle ★8) ; conditions : 147 |
| 203 « Burger insecte » | Guilde | 1 | key | disponible dès l'ouverture de ★1 (wiki « Requirements: None ») |
| 205 « Katastrophe Kecha » | Guilde | 1 | key | disponible dès l'ouverture de ★1 (wiki « Requirements: None ») |
| 206 « Tetsucabra coriace » | Guilde | 1 | key | disponible dès l'ouverture de ★1 (wiki « Requirements: None ») |
| 207 « Projet Gypceros » | Guilde | 1 | key | disponible dès l'ouverture de ★1 (wiki « Requirements: None ») |
| 212 « Observation de toiles » | Guilde | 2 | urgent | ouvre Guilde ★2 (règle ★1) ; conditions : 203, 205, 206, 207 |
| 219 « Régicide » | Guilde | 2 | key | disponible dès l'ouverture de ★2 (wiki « Requirements: None ») |
| 221 « Un cadeau terrifiant » | Guilde | 2 | key | disponible dès l'ouverture de ★2 (wiki « Requirements: None ») |
| 222 « Zamtrios des profondeurs » | Guilde | 2 | key | disponible dès l'ouverture de ★2 (wiki « Requirements: None ») |
| 224 « Élimination du Najarala » | Guilde | 2 | key | disponible dès l'ouverture de ★2 (wiki « Requirements: None ») |
| 231 « Ailes sombres » | Guilde | 3 | urgent | ouvre Guilde ★3 (règle ★2) ; conditions : 219, 221, 222, 224 |
| 232 « Course au Tigrex » | Guilde | 3 | key | disponible dès l'ouverture de ★3 (wiki « Requirements: vide ») |
| 237 « Rage brûlante » | Guilde | 3 | key | disponible dès l'ouverture de ★3 (wiki « Requirements: None ») |
| 239 « Audience royale » | Guilde | 3 | key | disponible dès l'ouverture de ★3 (wiki « Requirements: None ») |
| 241 « Terre sauvage » | Guilde | 3 | key | disponible dès l'ouverture de ★3 (wiki « Requirements: None ») |
| 242 « Garde royale » | Guilde | 3 | key | disponible dès l'ouverture de ★3 (wiki « Requirements: None ») |
| 247 « Avancé : Marin des sables » | Guilde | 3 | urgent | ouvre Guilde ★4 (règle ★3) ; conditions : 232, 237, 239, 241, 242 |
| 261 « Tête à tête à tête » | Guilde | 4 | key | disponible dès l'ouverture de ★4 (wiki « Requirements: None ») |
| 263 « Mangeur d'homme violet » | Guilde | 4 | key | disponible dès l'ouverture de ★4 (wiki « Requirements: None ») |
| 266 « Babouin bouffon » | Guilde | 4 | key | disponible dès l'ouverture de ★4 (wiki « Requirements: None ») |
| 268 « Duo de mécréants » | Guilde | 4 | key | disponible dès l'ouverture de ★4 (wiki « Requirements: None ») |
| 279 « Fureur de la Rathian » | Guilde | 5 | urgent | ouvre Guilde ★5 (règle ★4) ; conditions : 261, 263, 266, 268 |
| 288 « Peur de la page blanche » | Guilde | 5 | key | disponible dès l'ouverture de ★5 (wiki « Requirements: None ») |
| 289 « La menace rouge » | Guilde | 5 | key | disponible dès l'ouverture de ★5 (wiki « Requirements: None ») |
| 307 « Minerai vivant » | Guilde | 6 | urgent | ouvre Guilde ★6 (règle ★5) ; conditions : 288, 289, 294, 303 |
| 308 « Le Roi des cieux » | Guilde | 6 | key | disponible dès l'ouverture de ★6 (wiki « Requirements: None ») |
| 309 « Seigneur infernal » | Guilde | 6 | key | disponible dès l'ouverture de ★6 (wiki « Requirements: None ») |
| 310 « Tympan percé » | Guilde | 6 | key | disponible dès l'ouverture de ★6 (wiki « Requirements: None ») |
| 311 « Soufre et Brachydios » | Guilde | 6 | key | disponible dès l'ouverture de ★6 (wiki « Requirements: None ») |
| 330 « Avancé : Stoppez la roue » | Guilde | 7 | urgent | ouvre Guilde ★7 (règle ★6) ; conditions : 308, 309, 310, 311 |
| 331 « Avancé : Mauvais présage » | Guilde | 7 | key | disponible dès l'ouverture de ★7 (wiki « Requirements: None ») |
| 332 « Avancé : Teostra gênant » | Guilde | 7 | key | disponible dès l'ouverture de ★7 (wiki « Requirements: None ») |
| 333 « Avancé : Tempête glacée » | Guilde | 7 | key | disponible dès l'ouverture de ★7 (wiki « Requirements: None ») |
| 335 « Avancé : Chasse en flotte » | Guilde | 7 | key | disponible dès l'ouverture de ★7 (wiki « Requirements: None ») |
| 337 « Avancé : Dragon en vue » | Guilde | 7 | urgent | conditions : 331, 332, 333, 335 |
| 348 « Avancé : Pilon glacial » | Guilde | 7 | urgent | ouvre Guilde ★8 (règle ★7) ; conditions : 337 |
| 367 « Liste : Hermitaur D prune » | Guilde | 8 | key | conditions : 357, 359, 361, 363, 366 |
| 370 « Affrontement final » | Guilde | 8 | key | conditions : 357, 359, 361, 363, 366 |
| 372 « Sérénade reptilienne » | Guilde | 8 | key | conditions : 357, 359, 361, 363, 366 |
| 373 « Chasseur en rouge et vert » | Guilde | 8 | key | conditions : 357, 359, 361, 363, 366 |
| 388 « Augure des épées » | Guilde | 9 | urgent | ouvre Guilde ★9 (règle ★8) ; conditions : 357, 359, 361, 363, 366, 367, 370, 372 (non vérifiée), 373 |
| 391 « Piste fermée » | Guilde | 9 | key | disponible dès l'ouverture de ★9 (wiki « Requirements: None ») |
| 394 « Le roi azur et le tyran » | Guilde | 9 | key | disponible dès l'ouverture de ★9 (wiki « Requirements: None ») |
| 397 « Force brute » | Guilde | 9 | key | disponible dès l'ouverture de ★9 (wiki « Requirements: None ») |
| 399 « Nuisible nuisible » | Guilde | 9 | key | disponible dès l'ouverture de ★9 (wiki « Requirements: None ») |
| 400 « Rage brûlante » | Guilde | 9 | key | disponible dès l'ouverture de ★9 (wiki « Requirements: None ») |
| 401 « Promesse volcanique » | Guilde | 9 | key | disponible dès l'ouverture de ★9 (wiki « Requirements: None ») |
| 402 « Comment zapper un Zinogre » | Guilde | 9 | key | disponible dès l'ouverture de ★9 (wiki « Requirements: None ») |
| 404 « Exercice anti-incendie » | Guilde | 9 | key | disponible dès l'ouverture de ★9 (wiki « Requirements: None ») |
| 406 « Affrontement à midi » | Guilde | 9 | key | disponible dès l'ouverture de ★9 (wiki « Requirements: None ») |
| 418 « Avancé : Fléau annoncé » | Guilde | 10 | urgent | ouvre Guilde ★10 (règle ★9) ; conditions : 391, 394, 397, 399, 400, 401, 402, 404, 406, 407 |
| 419 « Avancé : Ennemi changeant » | Guilde | 10 | key | disponible dès l'ouverture de ★10 (wiki « Requirements: None ») |
| 421 « Avancé : Tempête d'acier » | Guilde | 10 | key | disponible dès l'ouverture de ★10 (wiki « Requirements: None ») |
| 422 « Avancé : Roi des braises » | Guilde | 10 | key | disponible dès l'ouverture de ★10 (wiki « Requirements: None ») |
| 423 « Avancé : Enquête glaciale » | Guilde | 10 | key | disponible dès l'ouverture de ★10 (wiki « Requirements: None ») |

## Décisions du joueur (2026-11-12)

1. **Noms français officiels.** Les libellés « Tigrex brutal », « Tigrex magmatique », « Najarala des mers », « Gravios noir » et « Diablos noir » (traductions de la recherche) sont remplacés par les noms de la base de jeu (`monsters.name_fr`) : « Tigrex berserk », « Tigrex magma », « Najarala du déluge », « Gravios onyx », « Diablos noire » (conditions 430 à 434). « bêtes à crocs » (424) est confirmé par les objets « Bêtes à crocs 1 à 4 ». Restent non confirmés, faute de nom officiel dans la base ou dans le cache Kiranico : « Palico chef (Ace Palico) » (48, 52) et « texte ancien (Aged Text) » (417, 435 à 444).
2. **Corrections de catégorie.** Nouvelle section `category_overrides` du YAML : 47 « ??? », 105 « Recherche : Kirin » et 193 « Avancé : Épreuve du Maître » passent de `normal` à `urgent` (Kiranico `questpriority` et wiki « Urgent Quest »).
3. **« L'une ou l'autre ».** Pour 20, 138, 142, 143, 149 et 214, GHS garde « toutes » les quêtes prérequises ; une condition `other` vérifiée « Selon le wiki, une seule des quêtes prérequises suffit » est ajoutée à chacune (source : la page du wiki citée plus haut).
4. **Règle d'accessibilité.** Une quête listée dans la règle d'ouverture du niveau N est accessible dès que N est ouvert, même si ses étoiles sont N+1 (voir le point clé de la Task 2).

## Corrections faites à l'import (Task 2, 2026-11-12)

- **Règle Caravane ★9 : `quests: [186]` devient `[185, 186]`.** Le premier build réel signalait un cycle « 186 → 185 → 186 ». « Mort par mille coupures » (185) est une urgente ★10 qui est prérequis GHS de 186 « Affrontement Kushala », donc à faire avant 186, qui ouvre ★10. Ne figurant dans aucune règle, 185 était comptée comme dépendant de tout le niveau ★9 (dont 186). La lister dans la règle ★9 en fait une quête d'ouverture (niveau effectif ★9), ce que les faits imposent déjà (186 ne se fait pas sans 185). Source ajoutée : le prérequis GHS.
- **Contrôles (code, pas YAML).** Le contrôle de cycle et l'avertissement « pas une quête de ce niveau » appliquent la règle d'accessibilité ci-dessus (décision 4) : une urgente listée dans la règle du niveau N et rangée en N+1 a pour niveau effectif N. Sans cela, les 17 quêtes d'ouverture produisaient des cycles sur elles-mêmes. Une quête non urgente rangée au mauvais niveau reste signalée et garde son propre niveau.
