# Recherche : cantine MH4U

Date : 2026-11-17. Produit : `pipeline/rules/mh4u-cantine.yaml` (lu par la Task 2 du sous-projet 7).

## Méthode et sources

Sources consultées (toutes le 2026-11-17 ; pages mises en cache localement, au moins 1 s entre deux requêtes, usage personnel) :

1. **GHS** (`pipeline/sources/mh4u/mh4u.db`) : `felyne_skills` (67), `food_combos` (84), `ingredients` (24) ; noms FR des quêtes depuis `data/mh4u.game.db`. Les 19 quêtes de déblocage existent dans la base de jeu.
2. **Kiranico, cache local** (`pipeline/sources/mh4u/kiranico/`) : aucune page sur la cantine dans le cache initial ; les pages FR des quêtes donnent les textes des quêtes de déblocage (« J'augmenterai le niveau d'un de vos ingrédients »…). Téléchargées par le client du pipeline : `/en/mh4u/wiki/kitchen` et `/fr/mh4u/wiki/kitchen` (https://kiranico.com/en/mh4u/wiki/kitchen). **La version « fr » de cette page est en anglais** (traduction automatique annoncée, contenu anglais) : Kiranico ne donne aucun nom français pour la cantine. Elle liste 68 talents avec une description anglaise.
3. **Manuel web officiel Capcom**, page « Cuisine/Cantine » : https://game.capcom.com/manual/MH4U/fr/page-133.html (français) et https://game.capcom.com/manual/MH4U/en/page-133.html (anglais). Source officielle des règles générales (activation, fraîcheur, coupons, niveau des ingrédients).
4. **MGG (millenium.org), « Monster Hunter 4 Ultimate : La cuisine »** (Lloyd, 12/03/2015), seule source française détaillée trouvée :
   - https://www.millenium.org/guide/184579.html (introduction et conseils) ;
   - https://www.millenium.org/guide/184579.html?page=2 (tableau des 84 recettes : ingrédients, cuisson, bonus, talents 1 à 3, nombre de talents du jour) ;
   - https://www.millenium.org/guide/184579.html?page=3 (tableau « Talents journaliers » : 68 talents avec description en français).
5. **Monster Hunter Wiki** (cache du sous-projet 5) : https://monsterhunterwiki.org/wiki/MH4U/Quests/Caravan_Quests et https://monsterhunterwiki.org/wiki/MH4U/Quests/Gathering_Hall_Quests (champ « Special Rewards: Adds … ingredient at the Canteen »).
6. **Guides anglais** : https://primagames.com/tips/monster-hunter-4-cooking-guide (Prima, 16/02/2015) et https://gamerguides.com/monster-hunter-4/guide/the-caravans/things-to-do/eating-at-the-kitchen.

Pages inaccessibles : https://monsterhunter.fandom.com/wiki/MH4U:_Kitchen et https://monsterhunter.fandom.com/wiki/MH4U:_Felyne_Skills (403, sans insister) ; https://monsterhunterwiki.org/wiki/MH4U/Kitchen, …/MH4U/Canteen et …/MH4U/Felyne_Skills (404, pages inexistantes). Aucune page anti-robot rencontrée. Les recherches web n'ont rien donné pour : les noms français des ingrédients, l'effet de « Pompette », la taille du bonus selon le niveau, les probabilités d'activation.

Règle de vérification : `verified: true` quand une source explicite donne l'entrée (ou que deux sources concordent) ; sinon `verified: false` avec la source la plus proche ; nom français non trouvé → `verified: false` sans `name_fr`.

**Contrôle croisé des noms de talents.** Le tableau des recettes de MGG (en français) a été rapproché automatiquement des 84 combinaisons GHS, en traduisant les talents GHS par les noms retenus : **83 combinaisons sur 84 sont identiques** (même bonus, mêmes talents nommés, même cuisson). Chaque talent présent dans une recette est donc identifié par sa place, pas seulement par sa description. Seul écart : Poisson + Laitage, Sauté (voir la dernière section).

**Fiabilité des noms.** MGG est un site de guides, pas le jeu. Ses noms (« Dépeceur +1 », « Superchat », « Paladin +1 »…) ont la forme de noms de jeu et ses descriptions le ton des textes du jeu, mais aucune seconde source française indépendante n'a été trouvée pour les confirmer. Le nom supposé par la spec, « Félyne dépeceur+ », n'apparaît nulle part : le nom trouvé est **« Dépeceur +1 »**.

## Noms français

Talents : 67/67 avec nom et description (MGG). 53 sont identifiés par leur place dans les recettes, 3 sont cités nommément par MGG (Crésus, Dépeceur +1, Ultra chanceux) et 10 sont rapprochés par leur description (talents absents des recettes). « Daily Skill » devient « Talent du jour » (en-tête de colonne MGG). Ingrédients : 0/24 (aucune source). Catégories : 6/6. Cuissons : 4/4. Bonus : 8/9 (le bonus « Daily Skill » n'est pas vérifié). Les entrées non vérifiées sont en tête de chaque tableau.

Remarques :
- MGG écrit pour « Maître-glace » : « Augmente la résistance à la foudre » (coquille, copiée de Maître-foudre). Le YAML porte « Augmente la résistance à la glace. » (correction signalée dans la source).
- La description MGG de « Karatéka » (« Réduit la diminution de stamina pour les actions en consommant ») est maladroite, mais reprise telle quelle.
- Les noms GHS diffèrent parfois de Kiranico : GHS « Felyne Climber (Lo) / (Hi) » = Kiranico « Felyne Gripper / Cliffhanger » = MGG « Agrippeur / Grimpeur » ; GHS « Felyne Searcher » (« Grants two stamps after completing an Everwood quest ») = Kiranico « Felyne Ecologist » = MGG « Écologiste » (place confirmée par les recettes).
- Talent présent chez Kiranico et MGG mais **absent de GHS** : « Felyne Caravaneer » / « Caravanier » (« Augmente le nombre de points caravane obtenus en fin de quête »). Non ajouté (le YAML ne contient que des noms GHS).
- Ingrédients : seule piste, le but de la quête « Langue en sauce » (Kiranico FR : « Livrer 6 langues de Popo ») ; c'est l'objet de quête, pas forcément le nom de l'ingrédient : non retenu.

### Talents (67)

| Anglais (GHS) | Français | Description | Source | Vérifié |
|---|---|---|---|---|
| Daily Skill | Talent du jour | Talent tiré parmi les talents du jour, qui changent après chaque quête. | MGG, colonne « Talents du jour » du tableau des recettes, https://www.millenium.org/guide/184579.html?page=2, et texte de https://www.millenium.org/guide/184579.html (« talents du jour […] varient après chaque quête ») ; https://primagames.com/tips/monster-hunter-4-cooking-guide (« Daily skills change after every quest ») (consultés 2026-11-17) | oui |
| Cool Cat | Repos | Augmente l'attaque après avoir utilisé l'emote "Repos". | MGG recettes (même place que GHS) ; MGG talents journaliers | oui |
| Crazy Lucky Cat | Crésus | Augmente la quantité d'argent à la fin d'une quête. | MGG talents journaliers ; MGG intro (cité) | oui |
| Felyne Acrobat | Agile | Améliore la récupération après avoir été projeté dans les airs. | MGG recettes (même place que GHS) ; MGG talents journaliers | oui |
| Felyne Black Belt | Karatéka | Réduit la diminution de stamina pour les actions en consommant. | MGG recettes (même place que GHS) ; MGG talents journaliers | oui |
| Felyne Blaster | Artificier | Augmente la durée d'effet des bombes felvines et garantit le succès de leur combinaison. | MGG talents journaliers ; par description (Kiranico EN, GHS) | oui |
| Felyne Bombardier | Bombardier | Augmente les dégâts infligés par les munitions canon/baliste/explosives et les fioles de volto-hache. | MGG recettes (même place que GHS) ; MGG talents journaliers | oui |
| Felyne Booster | Booster | Augmente l'attaque et la défense en début de quête pendant une durée limitée. | MGG recettes (même place que GHS) ; MGG talents journaliers | oui |
| Felyne Bulldozer | Bulldozer | Augmente le tranchant en ripostant après que l'attaque ait été détournée. | MGG talents journaliers ; par description (Kiranico EN, GHS) | oui |
| Felyne Carver (Lo) | Dépeceur | Augmente parfois le nombre de dépeçages possibles. | MGG recettes (même place que GHS) ; MGG talents journaliers | oui |
| Felyne Carver (Hi) | Dépeceur +1 | Augmente souvent le nombre de dépeçages possibles. | MGG talents journaliers ; MGG intro (cité) | oui |
| Felyne Charisma | Charmeur | Augmente le nombre de fois où l'on peut parler à l'Ancien au légume. | MGG recettes (même place que GHS) ; MGG talents journaliers | oui |
| Felyne Climber (Lo) | Agrippeur | Permet d'encaisser quelques attaques en escaladant un mur. | MGG talents journaliers ; par description (Kiranico EN, GHS) | oui |
| Felyne Climber (Hi) | Grimpeur | Réduit la diminution de stamina en cas d'évasion sur un mur et permet d'encaisser quelques attaques. | MGG recettes (même place que GHS) ; MGG talents journaliers | oui |
| Felyne Combiner (Lo) | Alchimiste | Augmente de 10% les chances de succès des combinaisons. | MGG recettes (même place que GHS) ; MGG talents journaliers | oui |
| Felyne Combiner (Hi) | Alchimiste +1 | Augmente de 20% les chances de succès des combinaisons. | MGG recettes (même place que GHS) ; MGG talents journaliers | oui |
| Felyne Courage | Courageux | Empêche d'être effrayé en étant repéré par un grand monstre. | MGG recettes (même place que GHS) ; MGG talents journaliers | oui |
| Felyne Defender (Lo) | Paladin | Diminue parfois les dégâts reçus. | MGG recettes (même place que GHS) ; MGG talents journaliers | oui |
| Felyne Defender (Hi) | Paladin +1 | Diminue souvent les dégâts reçus. | MGG recettes (même place que GHS) ; MGG talents journaliers | oui |
| Felyne Deflector | Déflecteur | Conserve le tranchant de l'arme quand l'attaque rebondit. | MGG talents journaliers ; par description (Kiranico EN, GHS) | oui |
| Felyne Dragonslayer | Maître-dragon | Augmente la résistance au dragon. | MGG recettes (même place que GHS) ; MGG talents journaliers | oui |
| Felyne Dungmaster | Bousier | Augmente la durée d'effet des bombes de bouse et garantit le succès de leur combinaison. | MGG recettes (même place que GHS) ; MGG talents journaliers | oui |
| Felyne Escape Artist | Escapologiste | Réduit la diminution de stamina en fuyant un grand monstre. | MGG recettes (même place que GHS) ; MGG talents journaliers | oui |
| Felyne Exchanger | Marchand | Augmente le nombre de points chasseur obtenus à la fin de la quête. | MGG talents journaliers ; par description (Kiranico EN, GHS) | oui |
| Felyne Explorer | Explorateur | Garantit de commencer dans la zone cachée en partant dans une quête au point de départ aléatoire. | MGG recettes (même place que GHS) ; MGG talents journaliers | oui |
| Felyne Feet | Immuable | Empêche d'être perturbé par les attaques des autres chasseurs et par les attaques faibles des monstres. | MGG recettes (même place que GHS) ; MGG talents journaliers | oui |
| Felyne Fighter | Guerrier | Augmente les dégâts infligés par l'emote "Boxeur". | MGG talents journaliers ; par description (Kiranico EN, GHS) | oui |
| Felyne Firestarter | Maître-feu | Augmente la résistance au feu. | MGG recettes (même place que GHS) ; MGG talents journaliers | oui |
| Felyne Fisher | Pêcheur | Augmente la probabilité que les poissons mordent à l'hameçon. | MGG recettes (même place que GHS) ; MGG talents journaliers | oui |
| Felyne Foodie | Gourmet | Permet de conserver les effets de la nourriture même après un évanouissement. | MGG recettes (même place que GHS) ; MGG talents journaliers | oui |
| Felyne Fur Coating | Protecteur | Protège des dégâts liés à l'environnement (exemple : la lave). | MGG recettes (même place que GHS) ; MGG talents journaliers | oui |
| Felyne Gamechanger | Catalyseur | Garantit l'apparition d'un grand monstre quand l'environnement est instable. | MGG recettes (même place que GHS) ; MGG talents journaliers | oui |
| Felyne Gatherer | Collecteur | Augmente parfois le nombre d'objets ramassés aux points de collecte. | MGG recettes (même place que GHS) ; MGG talents journaliers | oui |
| Felyne Groomer | Soigneur | Réduit de moitié la durée de la baisse de défense et de résistance élémentaire, et diminue de moitié la durée des fléaux. | MGG recettes (même place que GHS) ; MGG talents journaliers | oui |
| Felyne Heroics | Héroïque | Augmente grandement l'attaque quand la jauge de vie est au plus bas. | MGG recettes (même place que GHS) ; MGG talents journaliers | oui |
| Felyne Hornblower | Musicien | Diminue la probabilité que les flutes cassent. | MGG talents journaliers ; par description (Kiranico EN, GHS) | oui |
| Felyne Hurler | Lanceur | Augmente les dégâts des projectiles comme les pierre, les couteaux de lancer, ou les boomerangs. | MGG recettes (même place que GHS) ; MGG talents journaliers | oui |
| Felyne Icebreaker | Maître-glace | Augmente la résistance à la glace. | MGG recettes (même place que GHS) ; MGG talents journaliers ; description corrigée | oui |
| Felyne Insomniac | Insomniaque | Empêche de dormir pendant une quêtes, même sur le lit du camp de base. | MGG recettes (même place que GHS) ; MGG talents journaliers | oui |
| Felyne Kickboxer | Kickboxeur | Augmente la puissance des coups de pied. | MGG recettes (même place que GHS) ; MGG talents journaliers | oui |
| Felyne Lander | Acrobate | Empêche de vaciller en sautant d'endroits élevés. | MGG recettes (même place que GHS) ; MGG talents journaliers | oui |
| Felyne Medic | Médecin | Augmente la récupération de vie et garantit le succès de combinaison des antidotes. | MGG recettes (même place que GHS) ; MGG talents journaliers | oui |
| Felyne Moxie | Vaillant | Empêche de s'évanouir une fois quand les dégâts subis excèdent la jauge de vie. | MGG recettes (même place que GHS) ; MGG talents journaliers | oui |
| Felyne Oracle | Oracle | Affiche les grands monstres sur la carte au début de la quête pendant une durée limitée. | MGG recettes (même place que GHS) ; MGG talents journaliers | oui |
| Felyne Polisher | Forgeron | Accélère souvent la durée d'aiguisage. | MGG recettes (même place que GHS) ; MGG talents journaliers | oui |
| Felyne Pyro | Pyro | Augmente la puissance des bombes baril et des attaques explosives. | MGG recettes (même place que GHS) ; MGG talents journaliers | oui |
| Felyne Reporter | Reporter | Augmente fortement les chances d'apparition des Quêtes Guildes lors des expéditions. | MGG talents journaliers ; par description (Kiranico EN, GHS) | oui |
| Felyne Riser (Lo) | Invincible | Allonge la durée d'invincibilité en se relevant après avoir été projeté au sol. | MGG recettes (même place que GHS) ; MGG talents journaliers | oui |
| Felyne Riser (Hi) | Invincible +1 | Allonge grandement la durée d'invincibilité en se relevant après avoir été projeté au sol. | MGG recettes (même place que GHS) ; MGG talents journaliers | oui |
| Felyne Searcher | Écologiste | Augmente le taux de découverte d'expéditions rares en atteignant l'objectif de l'expédition. | MGG recettes (même place que GHS) ; MGG talents journaliers | oui |
| Felyne Sharpshooter | Sniper | Augmente la puissance des munitions normales. | MGG recettes (même place que GHS) ; MGG talents journaliers | oui |
| Felyne Slider | Houdini | Facilite l'évasion en étant immobilisé par un grand monstre. | MGG recettes (même place que GHS) ; MGG talents journaliers | oui |
| Felyne Slugger | Boxeur | Augmente la probabilité d'étourdir les monstres. | MGG recettes (même place que GHS) ; MGG talents journaliers | oui |
| Felyne Specialist | Spécialiste | Augmente l'efficacité des attaques de statut. | MGG recettes (même place que GHS) ; MGG talents journaliers | oui |
| Felyne Strongcat | Hercule | Empêche de se faire renverser pendant le transport d'un objet lourd. | MGG talents journaliers ; par description (Kiranico EN, GHS) | oui |
| Felyne Supercarver | Superdépeceur | Empêche d'être dérangé en dépeçant. | MGG talents journaliers ; par description (Kiranico EN, GHS) | oui |
| Felyne Supercat | Superchat | La stamina diminue moins vite pendant en courant en transportant un objet lourd, et empêche de casser cet objet en tombant de trop haut. | MGG recettes (même place que GHS) ; MGG talents journaliers | oui |
| Felyne Supplier | Fournisseur | Donne immédiatement accès à des fournitures supplémentaires. | MGG recettes (même place que GHS) ; MGG talents journaliers | oui |
| Felyne Temper | Berserker | Augmente les dégâts du fusarbalète mais aussi la déviation des balles. | MGG recettes (même place que GHS) ; MGG talents journaliers | oui |
| Felyne Thundercaller | Maître-foudre | Augmente la résistance à la foudre. | MGG recettes (même place que GHS) ; MGG talents journaliers | oui |
| Felyne Trainer | Entraineur | Accélère la croissance du camarade. | MGG recettes (même place que GHS) ; MGG talents journaliers | oui |
| Felyne Waterbearer | Maître-eau | Augmente la résistance à l'eau. | MGG recettes (même place que GHS) ; MGG talents journaliers | oui |
| Felyne Weakener | Sapeur | Augmente la probabilité que les grands monstres de la quête soient faibles. | MGG recettes (même place que GHS) ; MGG talents journaliers | oui |
| Felyne Woodsman | Menuisier | Diminue la probabilité que les pioches et les filinsectes cassent. | MGG recettes (même place que GHS) ; MGG talents journaliers | oui |
| Lucky Cat | Chanceux | Augmente parfois le nombre de récompenses obtenues à la fin d'une quête. | MGG recettes (même place que GHS) ; MGG talents journaliers | oui |
| Ultra Lucky Cat | Ultra chanceux | Augmente souvent le nombre de récompenses obtenues à la fin d'une quête. | MGG talents journaliers ; MGG intro (cité) | oui |
| Unlucky Cat | Porte-malheur | Peut diminuer grandement la jauge de vie ou de stamina au début d'une quête. | MGG recettes (même place que GHS) ; MGG talents journaliers | oui |

### Ingrédients (24)

| Anglais (GHS) | Français | Source | Vérifié |
|---|---|---|---|
| Thorny Meat | — | aucune source française trouvée (voir docs/research/mh4u-cantine.md) | non |
| Popo Tongue | — | aucune source française trouvée (voir docs/research/mh4u-cantine.md) | non |
| King Turkey | — | aucune source française trouvée (voir docs/research/mh4u-cantine.md) | non |
| Dragon Head | — | aucune source française trouvée (voir docs/research/mh4u-cantine.md) | non |
| Algae Jellyfish | — | aucune source française trouvée (voir docs/research/mh4u-cantine.md) | non |
| Queen Shrimp | — | aucune source française trouvée (voir docs/research/mh4u-cantine.md) | non |
| Hairy Tuna | — | aucune source française trouvée (voir docs/research/mh4u-cantine.md) | non |
| Pink Caviar | — | aucune source française trouvée (voir docs/research/mh4u-cantine.md) | non |
| Crust Bread | — | aucune source française trouvée (voir docs/research/mh4u-cantine.md) | non |
| Jumbo Bread | — | aucune source française trouvée (voir docs/research/mh4u-cantine.md) | non |
| Heaven Bread | — | aucune source française trouvée (voir docs/research/mh4u-cantine.md) | non |
| Megabagel | — | aucune source française trouvée (voir docs/research/mh4u-cantine.md) | non |
| Cudgel Onion | — | aucune source française trouvée (voir docs/research/mh4u-cantine.md) | non |
| Rapscallion | — | aucune source française trouvée (voir docs/research/mh4u-cantine.md) | non |
| Fatty Tomato | — | aucune source française trouvée (voir docs/research/mh4u-cantine.md) | non |
| King Truffle | — | aucune source française trouvée (voir docs/research/mh4u-cantine.md) | non |
| Moss Cheese | — | aucune source française trouvée (voir docs/research/mh4u-cantine.md) | non |
| Buffalo Butter | — | aucune source française trouvée (voir docs/research/mh4u-cantine.md) | non |
| Royal Cheese | — | aucune source française trouvée (voir docs/research/mh4u-cantine.md) | non |
| Kirin Butter | — | aucune source française trouvée (voir docs/research/mh4u-cantine.md) | non |
| Master Cola | — | aucune source française trouvée (voir docs/research/mh4u-cantine.md) | non |
| Panish | — | aucune source française trouvée (voir docs/research/mh4u-cantine.md) | non |
| Blessed Wine | — | aucune source française trouvée (voir docs/research/mh4u-cantine.md) | non |
| Goldenfish Brew | — | aucune source française trouvée (voir docs/research/mh4u-cantine.md) | non |

### Catégories (6)

| Anglais (GHS) | Français | Source | Vérifié |
|---|---|---|---|
| Meat | Viande | MGG, colonne Ingrédients du tableau des recettes, https://www.millenium.org/guide/184579.html?page=2 (au pluriel « Viandes », « Poissons »… dans https://www.millenium.org/guide/184579.html) | oui |
| Fish | Poisson | MGG, colonne Ingrédients du tableau des recettes, https://www.millenium.org/guide/184579.html?page=2 (au pluriel « Viandes », « Poissons »… dans https://www.millenium.org/guide/184579.html) | oui |
| Grain | Céréale | MGG, colonne Ingrédients du tableau des recettes, https://www.millenium.org/guide/184579.html?page=2 (au pluriel « Viandes », « Poissons »… dans https://www.millenium.org/guide/184579.html) | oui |
| Vegetable | Légume | MGG, colonne Ingrédients du tableau des recettes, https://www.millenium.org/guide/184579.html?page=2 (au pluriel « Viandes », « Poissons »… dans https://www.millenium.org/guide/184579.html) | oui |
| Dairy | Laitage | MGG, colonne Ingrédients du tableau des recettes, https://www.millenium.org/guide/184579.html?page=2 (au pluriel « Viandes », « Poissons »… dans https://www.millenium.org/guide/184579.html) | oui |
| Drink | Boisson | MGG, colonne Ingrédients du tableau des recettes, https://www.millenium.org/guide/184579.html?page=2 (au pluriel « Viandes », « Poissons »… dans https://www.millenium.org/guide/184579.html) | oui |

### Cuissons (4)

| Anglais (GHS) | Français | Source | Vérifié |
|---|---|---|---|
| Saute | Sauté | MGG, colonne Cuisson du tableau des recettes, https://www.millenium.org/guide/184579.html?page=2 (talents à la même place que GHS pour chaque cuisson) | oui |
| Stew | Ragoût | MGG, colonne Cuisson du tableau des recettes, https://www.millenium.org/guide/184579.html?page=2 (talents à la même place que GHS pour chaque cuisson) | oui |
| Steam | Vapeur | MGG, colonne Cuisson du tableau des recettes, https://www.millenium.org/guide/184579.html?page=2 (talents à la même place que GHS pour chaque cuisson) | oui |
| Fry | Frit | MGG, colonne Cuisson du tableau des recettes, https://www.millenium.org/guide/184579.html?page=2 (talents à la même place que GHS pour chaque cuisson) | oui |

### Bonus (9)

| Anglais (GHS) | Français | Source | Vérifié |
|---|---|---|---|
| Daily Skill | Talent du jour | déduit : MGG laisse la colonne Bonus vide pour ces repas (https://www.millenium.org/guide/184579.html?page=2) ; nom repris de la colonne « Talents du jour » | non |
| Attack Up | Attaque + | MGG, colonne Bonus du tableau des recettes, https://www.millenium.org/guide/184579.html?page=2 | oui |
| Fire Res Up | Rés. Feu + | MGG, colonne Bonus du tableau des recettes, https://www.millenium.org/guide/184579.html?page=2 | oui |
| Water Res Up | Rés. Eau + | MGG, colonne Bonus du tableau des recettes, https://www.millenium.org/guide/184579.html?page=2 | oui |
| Thunder Res Up | Rés. Foudre + | MGG, colonne Bonus du tableau des recettes, https://www.millenium.org/guide/184579.html?page=2 | oui |
| Ice Res Up | Rés. Glace + | MGG, colonne Bonus du tableau des recettes, https://www.millenium.org/guide/184579.html?page=2 | oui |
| Defense Up | Défense + | MGG, colonne Bonus du tableau des recettes, https://www.millenium.org/guide/184579.html?page=2 | oui |
| Dragon Res Up | Rés. Dragon + | MGG, colonne Bonus du tableau des recettes, https://www.millenium.org/guide/184579.html?page=2 | oui |
| Tipsy | Pompette | MGG, colonne Bonus du tableau des recettes, https://www.millenium.org/guide/184579.html?page=2 | oui |

## Règles

### Chance d'activation (`skill_chance`)

Trouvé, sans chiffres. Manuel officiel FR : les ingrédients frais « augmentent également les chances d'activation des talents » ; « En payant avec un coupon gourmet, tous les talents nourriture seront activés ». Prima : « You won't always activate food skills ». MGG : « rien ne garantit que vous ne repartiez avec les talents annoncés ». L'activation n'est donc **jamais garantie** sans coupon gourmet, et **aucune source ne donne de probabilité** (ni par emplacement, ni par niveau d'ingrédient). Le niveau des ingrédients n'est cité nulle part comme facteur : seule la fraîcheur l'est.

YAML : `skill_chance` = `{basis: none, thresholds: [{min: 0, by_slot: [null, null, null]}]}`, vérifié (« non garanti, chance inconnue ») ; détail dans `note:activation` (frais, coupon, coupon gourmet, multijoueur), vérifiée.

### Taille du bonus (`bonus_size`)

**Non trouvé.** Aucune source MH4U ne parle de bonus « (P)/(M)/(G) » ni d'une taille liée au niveau des ingrédients. Le manuel dit seulement que des ingrédients de plus haut niveau « augmenteront votre vie maximum et activeront de meilleurs effets » ; Prima : « the more potent the effect of the stat boost you'll receive ». Les seuils (S)/(M)/(L) trouvés en ligne concernent Monster Hunter World : écartés. Règle omise ; le constat est dans `note:niveau-ingredients` (vérifiée).

### Niveau et nombre d'ingrédients (`skill_upgrades`, notes)

- **Niveau → talent (Lo) remplacé par (Hi) : non trouvé.** Aucune source ne le dit. MGG et GHS placent les (Lo) et (Hi) dans des recettes différentes (ex. Paladin en Poisson + Céréale Vapeur, Paladin +1 en Poisson + Céréale Frit ; Alchimiste en Viande + Laitage Frit, Alchimiste +1 en Poisson + Boisson Frit) : ce sont des talents distincts, liés à la recette, pas au niveau. Aucune règle `skill_upgrades` écrite.
- **Nombre d'ingrédients** : toujours deux ingrédients et une cuisson (manuel). `note:nombre-ingredients`, vérifiée.
- MGG mentionne des ingrédients « Frais » ou « Extra » (le manuel anglais : « Fresh or Prime ») : c'est un état du jour, pas le niveau ★, et il n'est pas dans GHS.

### Talent du jour (`daily_skill`)

Trouvé. MGG : deux sortes de talents, « les talents prédéterminés et les talents du jour, les premiers étant propres au mélange commandé, tandis que les seconds varient après chaque quête » ; « La cuisson variera selon les talents qu'elle a à offrir » ; certains sont « introuvables dans des recettes normales », par exemple « Chanceux », « Ultra chanceux », « Crésus », « Dépeceur » et « Dépeceur +1 ». Prima : « Daily skills change after every quest and can be somewhat random ». MGG consacre une page « Talents journaliers » qui liste **tous** les talents (y compris ceux des recettes fixes).

YAML : `daily_skill` avec `pool: all`, vérifiée, et `text_fr` résumant ces points. Réserve : `all` vient de la liste MGG, aucune source ne décrit le tirage ; le jeu affiche les talents du jour proposés pour chaque cuisson, l'appli ne peut pas les prédire.

Nombre de talents du jour par repas (colonne MGG) : il correspond au nombre d'emplacements GHS valant « Daily Skill » (n° 1) dans 73 combinaisons sur 84, en comptant aussi le bonus « Daily Skill » (ex. Légume + Légume : MGG 3 = bonus + 2 emplacements). Il ne correspond pas dans 11 cas : Poisson + Légume (4 cuissons, GHS 0, MGG 1), Poisson + Céréale Vapeur (GHS 0, MGG 1), Poisson + Boisson Vapeur et Frit (GHS 1, MGG 2), Laitage + Laitage (4 cuissons, GHS 2 ou 3, MGG 1). MGG donne un seul nombre par paire de catégories, ce qui peut expliquer une partie des écarts. Le sens du bonus « Daily Skill » n'est pas établi : son nom FR est non vérifié.

### Pompette (`tipsy`)

**Non trouvé.** Le nom « Pompette » est sûr : c'est le bonus des repas Laitage + Boisson et Boisson + Boisson dans le tableau MGG, à la place de « Tipsy » dans GHS. Son effet n'est décrit nulle part : MGG prévient seulement de « consommer la boisson avec modération », car ces repas contiennent « Porte-malheur ». Aucune règle `tipsy` écrite.

## Talents absents des combinaisons

Les 13 talents absents des 84 combinaisons GHS sont aussi absents du tableau des recettes MGG. Ils ne s'obtiennent donc **que comme talents du jour** (chemin `daily` du plan). MGG le dit explicitement pour trois d'entre eux ; pour les autres, c'est déduit de leur présence dans la liste « Talents journaliers ».

| Talent (GHS) | Nom FR | Moyen de l'obtenir | Source |
|---|---|---|---|
| Felyne Carver (Hi) | Dépeceur +1 | talent du jour, explicitement ; MGG le cite pour les repas avec boisson | MGG p. 1 (« les talents "Dépeceur" et "Dépeceur +1" ») et p. 3 |
| Crazy Lucky Cat | Crésus | talent du jour, explicitement (repas avec boisson) | MGG p. 1 et p. 3 |
| Ultra Lucky Cat | Ultra chanceux | talent du jour, explicitement (repas avec boisson) | MGG p. 1 et p. 3 |
| Felyne Blaster | Artificier | talent du jour (déduit) | MGG p. 3 |
| Felyne Bulldozer | Bulldozer | talent du jour (déduit) | MGG p. 3 |
| Felyne Climber (Lo) | Agrippeur | talent du jour (déduit) | MGG p. 3 |
| Felyne Deflector | Déflecteur | talent du jour (déduit) | MGG p. 3 |
| Felyne Exchanger | Marchand | talent du jour (déduit) | MGG p. 3 |
| Felyne Fighter | Guerrier | talent du jour (déduit) | MGG p. 3 |
| Felyne Hornblower | Musicien | talent du jour (déduit) | MGG p. 3 |
| Felyne Reporter | Reporter | talent du jour (déduit) | MGG p. 3 |
| Felyne Strongcat | Hercule | talent du jour (déduit) | MGG p. 3 |
| Felyne Supercarver | Superdépeceur | talent du jour (déduit) | MGG p. 3 |

**Conclusion pour Felyne Carver (Hi) / « Dépeceur +1 ».** Il ne s'obtient que comme **talent du jour**. Ce n'est pas une amélioration de « Dépeceur » (Felyne Carver (Lo)) par le niveau des ingrédients : aucune source ne décrit un tel mécanisme, et « Dépeceur » est un talent fixe de la recette Laitage + Boisson Ragoût. MGG le cite parmi les talents du jour « très pratiques, pour certains introuvables dans des recettes normales », accessibles avec les repas contenant de la boisson. Avec `daily_skill.pool: all`, le chemin `daily` du plan donne à « Dépeceur +1 » toutes les combinaisons qui ont un emplacement « Talent du jour », ce qui satisfait le test « vraie base ». L'appli devra préciser que la présence de ce talent dépend du jour (le jeu affiche les talents du jour proposés).

## Quêtes de déblocage

Confirmation : champ « Special Rewards: Adds … ingredient at the Canteen » du Monster Hunter Wiki. La quête du wiki est rapprochée de la quête GHS par son texte (client, monstres, lieu), qui correspond au texte FR de Kiranico.

| Ingrédient | Niveau | Quête GHS (n°, nom FR, lieu) | Confirmée par | Écart |
|---|---|---|---|---|
| Popo Tongue | 1 | 214 « Langue en sauce », Guilde ★2 | wiki Gathering_Hall_Quests (« Adds Popo Tongue ingredient ») ; Kiranico FR (« J'augmenterai le niveau d'un de vos ingrédients ») | aucun |
| King Turkey | 2 | 252 « Avancé : Festin », Guilde ★3 | wiki Gathering_Hall_Quests (Tetsucabra et Zamtrios, Mer de glace) | aucun |
| Dragon Head | 3 | 271 « Singes en colère », Guilde ★4 | wiki Gathering_Hall_Quests (Kecha Wacha et Congalala émeraude) | aucun |
| Queen Shrimp | 1 | 40 « Route barrée », Caravane ★3 (clé) | wiki Caravan_Quests (« Road Work », Gendrome) | aucun |
| Hairy Tuna | 2 | 67 « Mission empoisonnée », Caravane ★5 | **non confirmée** : le wiki (« Pick Your Poison », Iodrome) n'indique aucune récompense spéciale ; le texte Kiranico FR ne parle pas d'ingrédient | à vérifier en jeu |
| Pink Caviar | 3 | 245 « Paradis des chasseurs », Guilde ★3 | wiki Gathering_Hall_Quests (« Hunters' Heaven », Tigrex et Zinogre) | aucun |
| Jumbo Bread | 1 | 25 « Le Seltas puant », Caravane ★2 (clé) | wiki Caravan_Quests (« The Stinking Seltas ») | aucun |
| Heaven Bread | 2 | 58 « Chasse au Najarala », Caravane ★4 (clé) | wiki Caravan_Quests (Najarala) | aucun |
| Megabagel | 3 | 77 « Rénovation Rathalos », Caravane ★5 | wiki Caravan_Quests (« Rathalos Renovation ») | aucun |
| Rapscallion | 1 | 25 « Le Seltas puant », Caravane ★2 (clé) | wiki Caravan_Quests (« Adds Jumbo Bread and Rapscallion ») | aucun |
| Fatty Tomato | 2 | 58 « Chasse au Najarala », Caravane ★4 (clé) | wiki Caravan_Quests (« Adds Heaven Bread and Fatty Tomato ») | aucun |
| King Truffle | 3 | 77 « Rénovation Rathalos », Caravane ★5 | wiki Caravan_Quests (« Adds the Megabagel and King Truffle ») | aucun |
| Buffalo Butter | 1 | 37 « Peau étanche », Caravane ★3 (clé) | **non confirmée** : le wiki (« Shipshape Skin », Gypceros) n'indique aucune récompense spéciale ; le texte Kiranico FR ne parle pas d'ingrédient | à vérifier en jeu |
| Royal Cheese | 2 | 56 « Tenir à un fil », Caravane ★4 | wiki Caravan_Quests (2 Nerscylla) ; Kiranico FR (« des laitages de premier choix ») | aucun |
| Kirin Butter | 3 | 85 « Chapard'œuf : Mission finale », Caravane ★6 | wiki Caravan_Quests (« The Egg Syndicate ») | aucun |
| Master Cola | 0 | 247 « Avancé : Marin des sables », Guilde ★3 (urgente) | wiki Gathering_Hall_Quests (Dah'ren Mohran, « Adds Master Cola and Tanzian Ale ingredients ») | aucun (voir ci-dessous) |
| Panish | 1 | 270 « Recherche de cendre », Guilde ★4 | wiki Gathering_Hall_Quests (Sootstone) | aucun |
| Blessed Wine | 2 | 298 « Attention au bûcher », Guilde ★5 | wiki Gathering_Hall_Quests (« dragon flame ») ; Kiranico FR (« Je vous donnerai de l'alcool ») | aucun |
| Goldenfish Brew | 3 | 315 « Avancé : Terre et cieux », Guilde ★6 | wiki Gathering_Hall_Quests ; Kiranico FR (« un ingrédient de boisson légendaire ») | aucun |

Thorny Meat, Algae Jellyfish, Crust Bread, Cudgel Onion et Moss Cheese (niveau 0) sont disponibles d'emblée.

**Master Cola.** Il est bien débloqué par la quête 247 (urgente Guilde ★3, Dah'ren Mohran), malgré son niveau 0. C'est cohérent avec MGG : la catégorie boisson est « à débloquer en avançant dans la hiérarchie de la guilde ». Le Master Cola est l'ingrédient de base de la catégorie Boisson, débloquée par cette quête. Le wiki ajoute un second ingrédient, **« Tanzian Ale »**, **absent de GHS** (24 ingrédients, 4 par catégorie) : écart non résolu, sans effet sur l'appli tant que GHS reste la référence.

Corrections proposées : **aucune**. Les 17 quêtes confirmées correspondent à GHS ; Hairy Tuna (67) et Buffalo Butter (37) ne sont ni confirmées ni contredites.

## Trouvé / non trouvé / contradictoire

**Trouvé**
- Noms FR et descriptions des 67 talents (MGG) ; 83 recettes sur 84 identiques entre MGG et GHS.
- Noms FR des 6 catégories (Viande, Poisson, Céréale, Légume, Laitage, Boisson), des 4 cuissons (Sauté, Ragoût, Vapeur, Frit) et de 8 bonus (Attaque +, Défense +, Rés. Feu +, Rés. Eau +, Rés. Foudre +, Rés. Glace +, Rés. Dragon +, Pompette).
- Activation des talents non garantie ; les ingrédients frais l'augmentent ; le coupon gourmet la garantit (manuel officiel FR et EN, Prima, MGG).
- Talents du jour : changent après chaque quête, propres à chaque repas et cuisson, seule source des talents absents des recettes (MGG, Prima).
- Felyne Carver (Hi) = « Dépeceur +1 » : talent du jour seulement.
- Niveau des ingrédients : augmente la vie maximum (manuel, Kiranico).
- 17 quêtes de déblocage sur 19 confirmées, dont celle du Master Cola (247).

**Non trouvé**
- Noms FR des 24 ingrédients.
- Probabilités d'activation (par emplacement, par fraîcheur, par niveau).
- Taille du bonus selon le niveau des ingrédients, et valeur des tailles.
- Remplacement d'un talent (Lo) par (Hi) selon le niveau : aucune source ; les sources suggèrent plutôt des talents distincts par recette.
- Effet de « Pompette » (Tipsy).
- Sens exact du bonus « Daily Skill » (nom FR non vérifié) et règle précise du tirage des talents du jour.
- Confirmation des quêtes 67 (Hairy Tuna) et 37 (Buffalo Butter).
- Seconde source française indépendante pour les noms de talents.

**Contradictoire**
- Poisson + Laitage, Sauté : GHS = Collecteur, Menuisier (2 talents) ; MGG = Collecteur, Menuisier, Grimpeur (Felyne Climber (Hi)). GHS conservé (référence des combinaisons).
- Nombre de talents du jour : MGG ≠ GHS dans 11 combinaisons sur 84 (Poisson + Légume, Poisson + Céréale Vapeur, Poisson + Boisson Vapeur et Frit, Laitage + Laitage ; détail dans « Talent du jour »).
- Kiranico (68 talents) a « Felyne Caravaneer » (MGG « Caravanier »), absent de GHS (66 talents réels + « Daily Skill »).
- Noms anglais : GHS « Felyne Climber (Lo)/(Hi) », « Felyne Searcher » ↔ Kiranico « Felyne Gripper/Cliffhanger », « Felyne Ecologist » ; descriptions GHS et Kiranico parfois différentes (ex. Felyne Searcher).
- Le wiki ajoute « Tanzian Ale » au déblocage du Master Cola : ingrédient absent de GHS.
- MGG décrit Maître-glace comme « résistance à la foudre » (coquille, corrigée dans le YAML).
- Nom attendu par la spec, « Félyne dépeceur+ », contre « Dépeceur +1 » trouvé (MGG) : la spec et les tests de bout en bout devront chercher « Dépeceur +1 ».
