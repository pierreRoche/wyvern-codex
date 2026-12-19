-- Schéma commun des bases <jeu>.game.db — version 12.
-- Tous les identifiants sont des textes stables « <jeu>:<type>:<id source> ».

CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);

CREATE TABLE locations (
  id TEXT PRIMARY KEY,
  name_fr TEXT NOT NULL,
  name_en TEXT NOT NULL
);

CREATE TABLE items (
  id TEXT PRIMARY KEY,
  name_fr TEXT NOT NULL,
  name_en TEXT NOT NULL,
  type TEXT NOT NULL,
  rarity INTEGER,
  buy INTEGER,
  sell INTEGER,
  description_fr TEXT,
  description_en TEXT,
  jp_only INTEGER NOT NULL DEFAULT 0,
  combinable INTEGER NOT NULL DEFAULT 0,
  extra TEXT NOT NULL DEFAULT '{}'
);

CREATE TABLE monsters (
  id TEXT PRIMARY KEY,
  name_fr TEXT NOT NULL,
  name_en TEXT NOT NULL,
  size TEXT NOT NULL CHECK (size IN ('large', 'small')),
  body_carves INTEGER CHECK (body_carves IS NULL OR body_carves BETWEEN 1 AND 10),
  extra TEXT NOT NULL DEFAULT '{}'
);

CREATE TABLE monster_hitzones (
  id TEXT PRIMARY KEY,
  monster_id TEXT NOT NULL REFERENCES monsters(id),
  part_en TEXT NOT NULL,
  part_fr TEXT,
  state TEXT NOT NULL,
  state_fr TEXT,
  state_en TEXT,
  cut INTEGER, impact INTEGER, shot INTEGER,
  fire INTEGER, water INTEGER, thunder INTEGER, ice INTEGER, dragon INTEGER,
  ko INTEGER
);

CREATE TABLE monster_status (
  id TEXT PRIMARY KEY,
  monster_id TEXT NOT NULL REFERENCES monsters(id),
  status TEXT NOT NULL,
  status_fr TEXT,
  status_en TEXT,
  initial INTEGER, increase INTEGER, max INTEGER, duration INTEGER, damage INTEGER
);

CREATE TABLE monster_weakness (
  id TEXT PRIMARY KEY,
  monster_id TEXT NOT NULL REFERENCES monsters(id),
  state TEXT NOT NULL,
  state_fr TEXT,
  state_en TEXT,
  fire INTEGER, water INTEGER, thunder INTEGER, ice INTEGER, dragon INTEGER,
  poison INTEGER, paralysis INTEGER, sleep INTEGER,
  pitfall_trap INTEGER, shock_trap INTEGER, flash_bomb INTEGER,
  sonic_bomb INTEGER, dung_bomb INTEGER, meat INTEGER
);

CREATE TABLE monster_drops (
  id TEXT PRIMARY KEY,
  monster_id TEXT NOT NULL REFERENCES monsters(id),
  rank TEXT NOT NULL,
  condition TEXT NOT NULL,
  condition_fr TEXT,
  condition_en TEXT,
  condition_kind TEXT,
  item_id TEXT NOT NULL REFERENCES items(id),
  percentage INTEGER,
  quantity INTEGER NOT NULL
);

CREATE TABLE quests (
  id TEXT PRIMARY KEY,
  name_fr TEXT NOT NULL,
  name_en TEXT NOT NULL,
  hub TEXT NOT NULL,
  category TEXT NOT NULL,
  rank TEXT NOT NULL,
  stars INTEGER NOT NULL,
  location_id TEXT NOT NULL REFERENCES locations(id),
  goal_fr TEXT,
  goal_en TEXT NOT NULL,
  sub_goal_en TEXT,
  time_limit INTEGER, fee INTEGER, reward_z INTEGER, hrp INTEGER,
  sub_reward_z INTEGER, sub_hrp INTEGER,
  extra TEXT NOT NULL DEFAULT '{}',
  not_in_fr INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE quest_monsters (
  quest_id TEXT NOT NULL REFERENCES quests(id),
  monster_id TEXT NOT NULL REFERENCES monsters(id),
  quantity INTEGER,
  unstable INTEGER NOT NULL DEFAULT 0,
  drop_rank TEXT,
  PRIMARY KEY (quest_id, monster_id)
);

-- Multiplicateurs d'un monstre dans une quête (contenu : pipeline/rules/<jeu>-quest-mods.yaml).
-- defense : facteur des dégâts reçus (brut, élément, fixe) ; hp, attack : facultatifs (NULL = inconnu).
CREATE TABLE quest_monster_mods (
  quest_id TEXT NOT NULL,
  monster_id TEXT NOT NULL,
  defense REAL NOT NULL CHECK (defense > 0),
  hp INTEGER,
  attack REAL,
  estimate INTEGER NOT NULL DEFAULT 0,
  source TEXT NOT NULL,
  source_en TEXT,
  PRIMARY KEY (quest_id, monster_id),
  FOREIGN KEY (quest_id, monster_id) REFERENCES quest_monsters(quest_id, monster_id)
);

CREATE TABLE quest_rewards (
  id TEXT PRIMARY KEY,
  quest_id TEXT NOT NULL REFERENCES quests(id),
  slot TEXT NOT NULL,
  item_id TEXT NOT NULL REFERENCES items(id),
  percentage INTEGER NOT NULL,
  quantity INTEGER NOT NULL
);

CREATE TABLE quest_prereqs (
  quest_id TEXT NOT NULL REFERENCES quests(id),
  prereq_quest_id TEXT NOT NULL REFERENCES quests(id),
  PRIMARY KEY (quest_id, prereq_quest_id)
);

-- Déblocage des quêtes : prérequis GHS + pipeline/rules/<jeu>-unlocks.yaml (voir LIRE_LES_DONNEES.md §9).
CREATE TABLE quest_unlocks (
  quest_id TEXT NOT NULL REFERENCES quests(id),
  kind TEXT NOT NULL CHECK (kind IN ('quest', 'star', 'hunter_rank', 'monster', 'other')),
  value TEXT NOT NULL DEFAULT '',
  label_fr TEXT NOT NULL,
  label_en TEXT,
  source TEXT NOT NULL DEFAULT '',
  source_en TEXT,
  verified INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (quest_id, kind, value, label_fr)
);

-- Le niveau stars+1 du lieu s'ouvre quand toutes les quêtes listées pour (hub, stars) sont faites.
CREATE TABLE star_unlocks (
  hub TEXT NOT NULL,
  stars INTEGER NOT NULL,
  quest_id TEXT NOT NULL REFERENCES quests(id),
  source TEXT NOT NULL DEFAULT '',
  source_en TEXT,
  verified INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (hub, stars, quest_id)
);

-- Cantine : tables GHS (noms anglais) + pipeline/rules/<jeu>-cantine.yaml (voir LIRE_LES_DONNEES.md §10).
CREATE TABLE felyne_skills (
  id TEXT PRIMARY KEY,
  name_fr TEXT NOT NULL,
  name_en TEXT NOT NULL,
  description_fr TEXT,
  description_en TEXT
);

CREATE TABLE food_ingredients (
  id TEXT PRIMARY KEY,
  category TEXT NOT NULL,           -- code anglais GHS (Meat, Fish…) ; libellé dans food_labels
  name_fr TEXT NOT NULL,
  name_en TEXT NOT NULL,
  level INTEGER NOT NULL CHECK (level BETWEEN 0 AND 3),
  unlock_quest_id TEXT REFERENCES quests(id)   -- NULL : disponible d'emblée
);

CREATE TABLE food_combos (
  id TEXT PRIMARY KEY,
  category1 TEXT NOT NULL,
  category2 TEXT NOT NULL,
  cooking TEXT NOT NULL,            -- code anglais GHS (Saute, Stew, Steam, Fry)
  bonus TEXT NOT NULL,              -- code anglais GHS (Attack Up…)
  skill1_id TEXT REFERENCES felyne_skills(id),
  skill2_id TEXT REFERENCES felyne_skills(id),
  skill3_id TEXT REFERENCES felyne_skills(id)
);

CREATE TABLE food_rules (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,              -- JSON
  source TEXT NOT NULL DEFAULT '',
  source_en TEXT,
  verified INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE food_labels (
  kind TEXT NOT NULL CHECK (kind IN ('category', 'cooking', 'bonus')),
  name_en TEXT NOT NULL,
  name_fr TEXT NOT NULL,
  PRIMARY KEY (kind, name_en)
);

CREATE TABLE weapons (
  id TEXT PRIMARY KEY,
  name_fr TEXT NOT NULL,
  name_en TEXT NOT NULL,
  weapon_type TEXT NOT NULL,
  parent_id TEXT REFERENCES weapons(id),
  rarity INTEGER,
  attack INTEGER NOT NULL,
  affinity INTEGER NOT NULL DEFAULT 0,
  elements TEXT NOT NULL DEFAULT '[]',
  sharpness TEXT,
  slots INTEGER NOT NULL DEFAULT 0,
  defense INTEGER,
  creation_cost INTEGER,
  upgrade_cost INTEGER,
  is_final INTEGER NOT NULL DEFAULT 0,
  jp_only INTEGER NOT NULL DEFAULT 0,
  extra TEXT NOT NULL DEFAULT '{}'
);

CREATE TABLE weapon_recipes (
  id TEXT PRIMARY KEY,
  weapon_id TEXT NOT NULL REFERENCES weapons(id),
  kind TEXT NOT NULL CHECK (kind IN ('create', 'create_a', 'create_b', 'upgrade')),
  item_id TEXT NOT NULL REFERENCES items(id),
  quantity INTEGER NOT NULL
);

-- Recettes de forge communes aux armes, aux armures et aux joyaux (les armes restent aussi dans weapon_recipes).
-- Les recettes d'amélioration n'incluent pas l'arme parente.
-- variant : numéro de recette quand un élément en a plusieurs (joyaux : 1, 2…) ; 1 pour les armes et armures.
CREATE TABLE recipes (
  entity_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('create', 'upgrade')),
  variant INTEGER NOT NULL DEFAULT 1,
  item_id TEXT NOT NULL REFERENCES items(id),
  quantity INTEGER NOT NULL,
  PRIMARY KEY (entity_id, kind, variant, item_id)
);

-- Échanges du Camelot wyvérien (Wyporium), à 1 contre 1 : on donne offer_item_id, on reçoit item_id,
-- une fois la quête unlock_quest_id terminée.
CREATE TABLE trades (
  id TEXT PRIMARY KEY,
  item_id TEXT NOT NULL REFERENCES items(id),
  offer_item_id TEXT NOT NULL REFERENCES items(id),
  unlock_quest_id TEXT NOT NULL REFERENCES quests(id),
  UNIQUE (item_id, offer_item_id)
);

CREATE TABLE skill_trees (
  id TEXT PRIMARY KEY,
  name_fr TEXT NOT NULL,
  name_en TEXT NOT NULL
);

CREATE TABLE skills (
  id TEXT PRIMARY KEY,
  skill_tree_id TEXT NOT NULL REFERENCES skill_trees(id),
  points INTEGER NOT NULL,
  name_fr TEXT NOT NULL,
  name_en TEXT NOT NULL,
  description_fr TEXT,
  description_en TEXT
);

CREATE TABLE armor_sets (
  id TEXT PRIMARY KEY,
  name_fr TEXT NOT NULL,
  name_en TEXT NOT NULL,
  rank TEXT NOT NULL,
  hunter_type TEXT NOT NULL,
  rarity INTEGER
);

CREATE TABLE armor (
  id TEXT PRIMARY KEY,
  name_fr TEXT NOT NULL,
  name_en TEXT NOT NULL,
  slot TEXT NOT NULL,
  rarity INTEGER,
  defense INTEGER, max_defense INTEGER,
  fire_res INTEGER, water_res INTEGER, thunder_res INTEGER, ice_res INTEGER, dragon_res INTEGER,
  gender TEXT, hunter_type TEXT,
  slots INTEGER NOT NULL DEFAULT 0,
  jp_only INTEGER NOT NULL DEFAULT 0,
  set_id TEXT REFERENCES armor_sets(id),
  creation_cost INTEGER
);

CREATE TABLE armor_skills (
  armor_id TEXT NOT NULL REFERENCES armor(id),
  skill_tree_id TEXT NOT NULL REFERENCES skill_trees(id),
  points INTEGER NOT NULL,
  PRIMARY KEY (armor_id, skill_tree_id)
);

CREATE TABLE decorations (
  id TEXT PRIMARY KEY,
  name_fr TEXT NOT NULL,
  name_en TEXT NOT NULL,
  rarity INTEGER,
  slots INTEGER NOT NULL,
  jp_only INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE decoration_skills (
  decoration_id TEXT NOT NULL REFERENCES decorations(id),
  skill_tree_id TEXT NOT NULL REFERENCES skill_trees(id),
  points INTEGER NOT NULL,
  PRIMARY KEY (decoration_id, skill_tree_id)
);

CREATE TABLE gathering_points (
  id TEXT PRIMARY KEY,
  location_id TEXT NOT NULL REFERENCES locations(id),
  area_fr TEXT NOT NULL,
  area_en TEXT NOT NULL,
  kind TEXT NOT NULL,
  kind_fr TEXT,
  kind_en TEXT,
  rank TEXT NOT NULL,
  item_id TEXT NOT NULL REFERENCES items(id),
  percentage INTEGER,
  quantity INTEGER
);

-- Règles de calcul des dégâts (contenu : pipeline/rules/<jeu>.yaml).
-- motion_values : combos (kind 'combo', section combos) et coups (kind 'move', section moves).
CREATE TABLE motion_values (
  id TEXT PRIMARY KEY,
  weapon_type TEXT NOT NULL,
  attack_fr TEXT NOT NULL,
  attack_en TEXT NOT NULL,
  "values" TEXT NOT NULL,
  damage_type TEXT NOT NULL,
  element_mult REAL,
  extra TEXT NOT NULL DEFAULT '{}',
  is_reference INTEGER NOT NULL DEFAULT 0,
  kind TEXT NOT NULL DEFAULT 'combo' CHECK (kind IN ('combo', 'move')),
  mode_fr TEXT,
  mode_en TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  name_to_confirm INTEGER NOT NULL DEFAULT 0,
  estimate INTEGER NOT NULL DEFAULT 0,
  ref TEXT NOT NULL DEFAULT ''
);

CREATE TABLE rules_constants (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  estimate INTEGER NOT NULL DEFAULT 0,
  ref TEXT NOT NULL DEFAULT ''
);

CREATE TABLE modifiers (
  id TEXT PRIMARY KEY,
  source_kind TEXT NOT NULL CHECK (source_kind IN ('skill', 'item', 'food', 'felyne', 'other')),
  source_id TEXT,
  name_fr TEXT NOT NULL,
  name_en TEXT,
  effects TEXT NOT NULL,
  stack_group TEXT NOT NULL,
  stack_rank INTEGER NOT NULL DEFAULT 0,
  scope TEXT NOT NULL DEFAULT 'both' CHECK (scope IN ('melee', 'ranged', 'both')),
  estimate INTEGER NOT NULL DEFAULT 0,
  ref TEXT NOT NULL DEFAULT ''
);

-- Mécaniques d'armes (fioles, extraits, jauge, obus) proposées comme option d'une configuration.
CREATE TABLE weapon_options (
  id TEXT PRIMARY KEY,
  name_fr TEXT NOT NULL,
  name_en TEXT,
  weapon_types TEXT NOT NULL,
  condition TEXT NOT NULL DEFAULT '{}',
  effects TEXT NOT NULL,
  estimate INTEGER NOT NULL DEFAULT 0,
  ref TEXT NOT NULL DEFAULT ''
);

-- Tirs des arcs et fusarbalètes (contenu : sections ranged_shots et ranged_coatings de pipeline/rules/<jeu>.yaml).
CREATE TABLE ranged_shots (
  id TEXT PRIMARY KEY,
  weapon_class TEXT NOT NULL CHECK (weapon_class IN ('bow', 'bowgun')),
  ghs TEXT NOT NULL,
  name_fr TEXT NOT NULL,
  name_en TEXT,
  shot_group TEXT NOT NULL,
  hits TEXT NOT NULL,
  critical_distance TEXT NOT NULL DEFAULT 'true',
  estimate INTEGER NOT NULL DEFAULT 0,
  ref TEXT NOT NULL DEFAULT '',
  UNIQUE (weapon_class, ghs)
);

CREATE TABLE ranged_coatings (
  id TEXT PRIMARY KEY,
  ghs TEXT NOT NULL UNIQUE,
  name_fr TEXT NOT NULL,
  name_en TEXT,
  effects TEXT NOT NULL DEFAULT '{}',
  estimate INTEGER NOT NULL DEFAULT 0,
  ref TEXT NOT NULL DEFAULT ''
);

-- Munitions (fusarbalètes) et niveaux de charge (arcs) de chaque arme, lus par le pipeline dans weapons.extra.
CREATE TABLE weapon_shots (
  weapon_id TEXT NOT NULL REFERENCES weapons(id),
  position INTEGER NOT NULL,
  shot_id TEXT NOT NULL REFERENCES ranged_shots(id),
  capacity INTEGER,
  starred INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (weapon_id, position)
);

CREATE TABLE weapon_coatings (
  weapon_id TEXT NOT NULL REFERENCES weapons(id),
  position INTEGER NOT NULL,
  coating_id TEXT NOT NULL REFERENCES ranged_coatings(id),
  PRIMARY KEY (weapon_id, coating_id)
);

-- Provenance des données qui ne viennent pas de la source par défaut (GHS).
CREATE TABLE sources (
  table_name TEXT NOT NULL,
  row_id TEXT NOT NULL,
  source TEXT NOT NULL CHECK (source IN ('ghs', 'kiranico', 'manual', 'fallback_en', 'unverified')),
  ref TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (table_name, row_id, source, ref)
);

CREATE INDEX idx_drops_item ON monster_drops(item_id);
CREATE INDEX idx_drops_monster ON monster_drops(monster_id, rank);
CREATE INDEX idx_rewards_item ON quest_rewards(item_id);
CREATE INDEX idx_rewards_quest ON quest_rewards(quest_id);
CREATE INDEX idx_quest_monsters_monster ON quest_monsters(monster_id);
CREATE INDEX idx_weapons_parent ON weapons(parent_id);
CREATE INDEX idx_weapons_type ON weapons(weapon_type);
CREATE INDEX idx_hitzones_monster ON monster_hitzones(monster_id);
CREATE INDEX idx_recipes_weapon ON weapon_recipes(weapon_id);
CREATE INDEX idx_trades_offer ON trades(offer_item_id);
CREATE INDEX idx_gathering_item ON gathering_points(item_id);
CREATE INDEX idx_quest_unlocks_value ON quest_unlocks(value);
CREATE INDEX idx_weapon_shots_shot ON weapon_shots(shot_id);
CREATE INDEX idx_quest_monster_mods_monster ON quest_monster_mods(monster_id);
