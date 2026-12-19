CREATE TABLE locations (_id INTEGER PRIMARY KEY, name TEXT, name_fr TEXT);
INSERT INTO locations VALUES (1, 'Ancestral Steppe', 'Steppe ancestrale'), (2, 'Primal Forest', 'Forêt primitive');

CREATE TABLE items (_id INTEGER PRIMARY KEY, name TEXT, name_fr TEXT, type TEXT, rarity INTEGER,
  buy INTEGER, sell INTEGER, description TEXT);
INSERT INTO items VALUES
  (1, 'Rathalos Shard', 'Éclat Rathalos', 'Flesh', 7, 0, 1000, 'A shard.'),
  (2, 'Rathalos Lash', 'Fouet Rathalos', 'Flesh', 7, 0, 2000, 'A lash.'),
  (3, 'Iron Ore', 'Minerai de fer', 'Ore', 1, 0, 10, 'Ore.'),
  (5, 'Nectar: Dragon++', 'Nectar : Dragon++', '', 3, 0, 0, ''),
  (6634, 'Elite Blade', 'Elite Blade', 'Weapon', 1, 0, 0, ''),
  (6635, 'Elite Blade+', 'Elite Blade+', 'Weapon', 2, 0, 0, ''),
  (6699, 'Orphan Blade', 'Orphan Blade', 'Weapon', 1, 0, 0, ''),
  (1914, 'Rathalos Helm', 'Casque Rathalos', 'Armor', 5, 0, 0, ''),
  (1572, 'Attack Jewel 1', 'Joyau attaque 1', 'Decoration', 4, 0, 0, '');

CREATE TABLE monsters (_id INTEGER PRIMARY KEY, class TEXT, name TEXT, name_fr TEXT);
INSERT INTO monsters VALUES (72, 'Boss', 'Rathalos', 'Rathalos'), (1, 'Minion', 'Konchu', 'Konchu');

CREATE TABLE monster_damage (_id INTEGER PRIMARY KEY, monster_id INTEGER, body_part TEXT, cut INTEGER,
  impact INTEGER, shot INTEGER, fire INTEGER, water INTEGER, ice INTEGER, thunder INTEGER,
  dragon INTEGER, ko INTEGER);
INSERT INTO monster_damage VALUES
  (507, 72, 'Head', 65, 65, 55, 0, 10, 10, 15, 20, 100),
  (508, 72, 'Head (Enraged)', 70, 70, 60, 0, 10, 10, 15, 20, 100),
  (511, 72, 'Tail', 45, 40, 25, 0, 5, 5, 10, 20, -1),
  (512, 72, 'Wing', 30, -1, -1, -1, -1, -1, -1, -1, -1);

CREATE TABLE monster_status (_id INTEGER PRIMARY KEY, monster_id INTEGER, status TEXT, initial INTEGER,
  increase INTEGER, max INTEGER, duration INTEGER, damage INTEGER);
INSERT INTO monster_status VALUES (1, 72, 'Para', 150, 100, 750, 10, 0), (2, 72, 'KO', 150, 100, 750, 10, NULL);

CREATE TABLE monster_weakness (_id INTEGER PRIMARY KEY, monster_id INTEGER, state TEXT, fire INTEGER,
  water INTEGER, thunder INTEGER, ice INTEGER, dragon INTEGER, poison INTEGER, paralysis INTEGER,
  sleep INTEGER, pitfall_trap INTEGER, shock_trap INTEGER, flash_bomb INTEGER, sonic_bomb INTEGER,
  dung_bomb INTEGER, meat INTEGER);
INSERT INTO monster_weakness VALUES (1, 72, 'Normal', 0, 2, 2, 1, 3, 2, 2, 2, 1, 1, 1, 0, 1, 1);

CREATE TABLE hunting_rewards (_id INTEGER PRIMARY KEY, item_id INTEGER, condition TEXT, monster_id INTEGER,
  rank TEXT, stack_size INTEGER, percentage INTEGER);
INSERT INTO hunting_rewards VALUES
  (1, 1, 'Body Carve', 72, 'G', 1, 38),
  (2, 2, 'Body Carve', 72, 'G', 1, 62),
  (3, 2, 'Tail Carve', 72, 'G', 1, 48),
  (4, 1, 'Tail Carve', 72, 'G', 1, 52),
  (5, 3, 'Break Head', 72, 'G', 2, 60);

CREATE TABLE quests (_id INTEGER PRIMARY KEY, name TEXT, goal TEXT, hub TEXT, type TEXT, stars INTEGER,
  location_id INTEGER, time_limit INTEGER, fee INTEGER, reward INTEGER, hrp INTEGER, sub_goal TEXT,
  sub_reward INTEGER, sub_hrp INTEGER);
INSERT INTO quests VALUES
  (1, 'Steak Your Ground', 'Deliver 1 Well-done Steak', 'Caravan', 'Key', 1, 1, 50, 0, 60, 30, NULL, NULL, NULL),
  (2, 'Sky Lord', 'Hunt a Rathalos', 'Guild', 'Normal', 8, 2, 50, 1200, 15000, 700, 'Break the head', 1500, 100),
  (3, 'Bonus: Something', 'Hunt a Rathalos', 'Event', 'Normal', 10, 2, 50, 1200, 15000, 700, NULL, NULL, NULL);

CREATE TABLE monster_to_quest (_id INTEGER PRIMARY KEY, monster_id INTEGER, quest_id INTEGER, unstable TEXT);
INSERT INTO monster_to_quest VALUES (1, 72, 2, 'no'), (2, 72, 3, 'yes'), (3, 72, 3, 'no');

CREATE TABLE quest_rewards (_id INTEGER PRIMARY KEY, quest_id INTEGER, item_id INTEGER, reward_slot TEXT,
  percentage INTEGER, stack_size INTEGER);
INSERT INTO quest_rewards VALUES (1, 2, 1, 'A', 100, 1), (2, 2, 2, 'A', 20, 1), (3, 2, 3, 'Sub', 80, 2);

CREATE TABLE quest_prereqs (_id INTEGER PRIMARY KEY, quest_id INTEGER, prereq_id INTEGER);
INSERT INTO quest_prereqs VALUES (1, 2, 1);

CREATE TABLE weapons (_id INTEGER PRIMARY KEY, parent_id INTEGER, wtype TEXT, creation_cost INTEGER,
  upgrade_cost INTEGER, attack INTEGER, max_attack INTEGER, element TEXT, element_attack INTEGER,
  element_2 TEXT, element_2_attack INTEGER, awaken TEXT, awaken_attack INTEGER, defense INTEGER,
  sharpness TEXT, affinity TEXT, horn_notes TEXT, shelling_type TEXT, phial TEXT, charges TEXT,
  coatings TEXT, recoil TEXT, reload_speed TEXT, rapid_fire TEXT, deviation TEXT, ammo TEXT,
  special_ammo TEXT, num_slots INTEGER, final INTEGER);
INSERT INTO weapons VALUES
  (6634, 0, 'Charge Blade', 1000, NULL, 252, NULL, '', NULL, '', NULL, '', NULL, 0,
   '7.6.17.0.0.0.0 7.6.17.8.0.0.0', '', '', '', 'Impact', '', '', '', '', '', '', '', '', 0, 0),
  (6635, 6634, 'Charge Blade', NULL, 2000, 324, NULL, 'Fire', 250, '', NULL, '', NULL, 0,
   '5.7.13.5.0.0.0 5.7.13.13.0.0.0', '-10/15', '', '', 'Impact', '', '', '', '', '', '', '', '', 1, 1);

CREATE TABLE components (_id INTEGER PRIMARY KEY, created_item_id INTEGER, component_item_id INTEGER,
  quantity INTEGER, type TEXT);
INSERT INTO components VALUES
  (1, 6634, 3, 5, 'Create'),
  (2, 6635, 6634, 1, 'Improve'),
  (3, 6635, 1, 2, 'Improve'),
  (4, 1914, 1, 3, 'Create');

CREATE TABLE combining (_id INTEGER PRIMARY KEY, created_item_id INTEGER, item_1_id INTEGER, item_2_id INTEGER,
  amount_made_min INTEGER, amount_made_max INTEGER, percentage INTEGER);
INSERT INTO combining VALUES (1, 2, 1, 3, 1, 1, 95), (2, 2, 3, 1, 1, 2, 80);

CREATE TABLE skill_trees (_id INTEGER PRIMARY KEY, name TEXT, name_fr TEXT);
INSERT INTO skill_trees VALUES (1, 'Attack', 'Attaque');

CREATE TABLE skills (_id INTEGER PRIMARY KEY, skill_tree_id INTEGER, required_skill_tree_points INTEGER,
  name TEXT, name_fr TEXT, description TEXT, description_fr TEXT);
INSERT INTO skills VALUES (1, 1, 10, 'Attack Up (S)', 'Attaque + (P)', 'Attack +10', 'Attaque +10');

CREATE TABLE armor (_id INTEGER PRIMARY KEY, slot TEXT, defense INTEGER, max_defense INTEGER,
  fire_res INTEGER, thunder_res INTEGER, dragon_res INTEGER, water_res INTEGER, ice_res INTEGER,
  gender TEXT, hunter_type TEXT, num_slots INTEGER);
INSERT INTO armor VALUES (1914, 'Head', 40, 80, 3, 0, -2, 1, 0, 'Both', 'Both', 1);

CREATE TABLE decorations (_id INTEGER PRIMARY KEY, num_slots INTEGER);
INSERT INTO decorations VALUES (1572, 1);

CREATE TABLE item_to_skill_tree (_id INTEGER PRIMARY KEY, item_id INTEGER, skill_tree_id INTEGER,
  point_value INTEGER);
INSERT INTO item_to_skill_tree VALUES (1, 1914, 1, 2), (2, 1572, 1, 1), (3, 3, 1, 9);

INSERT INTO items VALUES (7000, 'ホウマノツルギ', 'ホウマノツルギ', 'Weapon', 3, 0, 0, '');
INSERT INTO weapons VALUES
  (7000, 0, 'Charge Blade', 1000, NULL, 200, NULL, '', NULL, '', NULL, '', NULL, 0,
   '', '', '', '', 'Impact', '', '', '', '', '', '', '', '', 0, 0);
INSERT INTO quests VALUES (4, '', '', 'Event', 'Normal', 10, 2, 50, 0, 0, 0, NULL, NULL, NULL);
CREATE TABLE gathering (_id INTEGER PRIMARY KEY, item_id INTEGER, location_id INTEGER, area TEXT, site TEXT,
  rank TEXT, quantity INTEGER, percentage INTEGER);
INSERT INTO gathering VALUES (1, 3, 1, 'Area 3', 'Mine', 'LR', 1, 36), (2, 5, 1, 'Camp', 'Gather', 'HR', 2, '');

CREATE TABLE felyne_skills (_id INTEGER PRIMARY KEY, skill_name TEXT, description TEXT);
INSERT INTO felyne_skills VALUES
  (1, 'Daily Skill', 'Random Pick'),
  (10, 'Felyne Carver (Lo)', 'Grants a 25% chance to increase the number of times you can carve.'),
  (11, 'Felyne Carver (Hi)', 'Grants a 50% chance to increase the number of times you can carve.'),
  (45, 'Felyne Polisher', 'Often speeds up sharpening time.');
CREATE TABLE ingredients (_id INTEGER PRIMARY KEY, ingredient TEXT, name TEXT, level INTEGER, quest_id INTEGER);
INSERT INTO ingredients VALUES
  (1, 'Meat', 'Thorny Meat', 0, 0),
  (2, 'Meat', 'Popo Tongue', 1, 2),
  (5, 'Fish', 'Algae Jellyfish', 0, 0),
  (6, 'Fish', 'Queen Shrimp', 1, 1);
CREATE TABLE food_combos (_id INTEGER PRIMARY KEY, ingredient1 TEXT, ingredient2 TEXT, cooked TEXT, bonus TEXT,
  skill1_id INTEGER, skill2_id INTEGER, skill3_id INTEGER);
INSERT INTO food_combos VALUES
  (1, 'Meat', 'Meat', 'Saute', 'Attack Up', 1, 1, 0),
  (5, 'Meat', 'Fish', 'Saute', 'Attack Up', 45, 1, 0),
  (8, 'Meat', 'Fish', 'Fry', 'Attack Up', 10, 11, 0),
  (25, 'Fish', 'Fish', 'Saute', 'Fire Res Up', 11, 0, 0);

CREATE TABLE wyporium (_id INTEGER PRIMARY KEY, item_in_id INTEGER, item_out_id INTEGER, unlock_quest_id INTEGER);
INSERT INTO wyporium VALUES (1, 5, 2, 1);
