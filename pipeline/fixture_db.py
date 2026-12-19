"""Petite base de jeu de test (schéma réel) pour les tests de l'appli : python -m pipeline build-fixture <chemin>."""
import sqlite3
from pathlib import Path

from pipeline.build import write_atomic, write_meta
from pipeline.canteen import import_canteen, load_canteen
from pipeline.importers.mh4u.drops import compute_drop_ranks, load_kiranico_drops
from pipeline.importers.mh4u.ghs import load_ghs
from pipeline.importers.mh4u.jewel_recipes import load_jewel_recipes
from pipeline.importers.mh4u.mappings import Mh4uMappings
from pipeline.importers.mh4u.rewards import load_quest_rewards
from pipeline.quest_mods import import_quest_mods, load_quest_mods
from pipeline.report import Report
from pipeline.rules import load_rules, validate_rules, write_rules
from pipeline.schema import create_schema
from pipeline.unlocks import import_unlocks, load_unlocks
from pipeline.tests.fixture_data import (make_fr_names, make_kiranico_jewels, make_kiranico_monsters,
                                         make_kiranico_quests)

PIPELINE_DIR = Path(__file__).resolve().parent


# Cas utiles aux tests de l'appli (sous-projet 1), ajoutés après l'import pour ne pas modifier les
# données partagées avec les tests du pipeline.
_DROP = ("INSERT INTO monster_drops (id, monster_id, rank, condition, condition_fr, condition_en, condition_kind, "
         "item_id, percentage, quantity) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
APP_DROPS = [
    ("mh4u:drop:72:G:3:1:1:doublon", "mh4u:monster:72", "G", "body_carve", "Dépecer", "Carve", "carve", "mh4u:item:1", 5, 1),
    ("mh4u:drop:72:G:36:1:1", "mh4u:monster:72", "G", "capture", "Capturer", "Capture", "capture", "mh4u:item:1", 10, 1),
    ("mh4u:drop:72:HR:3:2:1", "mh4u:monster:72", "HR", "body_carve", "Dépecer", "Carve", "carve", "mh4u:item:2", 30, 1),
    ("mh4u:drop:900:G:3:1:1", "mh4u:monster:900", "G", "body_carve", "Dépecer", "Carve", "carve", "mh4u:item:1", 4, 1),
    ("mh4u:drop:1:LR:3:3:1", "mh4u:monster:1", "LR", "body_carve", "Dépecer", "Carve", "carve", "mh4u:item:3", 30, 1),
    ("mh4u:drop:72:HR:3:2:2", "mh4u:monster:72", "HR", "body_carve", "Dépecer", "Carve", "carve", "mh4u:item:2", 10, 2),
]
APP_STATEMENTS = [
    "INSERT INTO monsters (id, name_fr, name_en, size, body_carves) VALUES "
    "('mh4u:monster:900', 'Fatalis', 'Fatalis', 'large', 4)",
    "INSERT INTO monster_weakness (id, monster_id, state, state_fr, state_en, fire, water, thunder, ice, dragon, poison, "
    "paralysis, sleep, pitfall_trap, shock_trap, flash_bomb, sonic_bomb, dung_bomb, meat) VALUES "
    "('mh4u:weakness:900', 'mh4u:monster:72', 'enraged', 'Enragé', 'Enraged', 0, 3, 3, 1, 3, 2, 2, 2, 1, 1, 1, 0, 1, 1)",
    "INSERT INTO quests (id, name_fr, name_en, hub, category, rank, stars, location_id, goal_fr, goal_en, "
    "sub_goal_en, time_limit, fee, reward_z, hrp, sub_reward_z, sub_hrp, extra, not_in_fr) VALUES "
    "('mh4u:quest:5', 'Le dragon noir', 'Black Dragon', 'caravan', 'normal', 'HR', 10, 'mh4u:location:1', "
    "'Chasser un Fatalis', 'Hunt a Fatalis', NULL, 50, 0, 0, 0, NULL, NULL, '{}', 0)",
    "INSERT INTO quest_monsters (quest_id, monster_id, quantity, unstable, drop_rank) VALUES "
    "('mh4u:quest:5', 'mh4u:monster:900', 1, 0, 'G'), ('mh4u:quest:5', 'mh4u:monster:72', 1, 1, 'G'), "
    "('mh4u:quest:1', 'mh4u:monster:1', 1, 0, 'LR')",
    "INSERT INTO quest_rewards (id, quest_id, slot, item_id, percentage, quantity) VALUES "
    "('mh4u:qreward:1:sub:1:1:100:appli', 'mh4u:quest:1', 'sub', 'mh4u:item:1', 100, 1)",
    "INSERT INTO gathering_points (id, location_id, area_fr, area_en, kind, kind_fr, kind_en, rank, item_id, percentage, "
    "quantity) VALUES ('mh4u:gathering:900', 'mh4u:location:1', 'Zone 3', 'Area 3', 'mine', 'Minage', 'Mine', 'HR', "
    "'mh4u:item:1', 10, 1)",
    "INSERT INTO weapons (id, name_fr, name_en, weapon_type, attack, affinity, elements, sharpness, extra) VALUES "
    "('mh4u:weapon:9000', 'Lames jumelles test', 'Twin test', 'dual_blades', 280, -10, "
    "'[{\"type\": \"fire\", \"value\": 200, \"awaken\": false}, {\"type\": \"ice\", \"value\": 200, \"awaken\": false}]', "
    "'{\"base\": [5, 5, 5, 5, 5, 0, 0], \"plus1\": [5, 5, 5, 5, 5, 5, 0]}', '{}'), "
    "('mh4u:weapon:9001', 'Volto test', 'Blade test', 'charge_blade', 720, 10, "
    "'[{\"type\": \"ice\", \"value\": 300, \"awaken\": true}]', "
    "'{\"base\": [5, 5, 5, 5, 5, 0, 0], \"plus1\": [5, 5, 5, 5, 5, 5, 0]}', '{\"phial\": \"Element\"}')",
    "INSERT INTO gathering_points (id, location_id, area_fr, area_en, kind, kind_fr, kind_en, rank, item_id, percentage, "
    "quantity) VALUES "
    "('mh4u:gathering:902', 'mh4u:location:1', 'Zone 5', 'Area 5', 'mine', 'Minage', 'Mine', 'LR', 'mh4u:item:3', 60, 1), "
    "('mh4u:gathering:903', 'mh4u:location:1', 'Zone 5', 'Area 5', 'mine', 'Minage', 'Mine', 'LR', 'mh4u:item:3', 70, 1), "
    "('mh4u:gathering:904', 'mh4u:location:2', 'Zone 1', 'Area 1', 'mine', 'Minage', 'Mine', 'G', 'mh4u:item:2', 0, 1)",
    "UPDATE weapons SET creation_cost = 1000 WHERE id = 'mh4u:weapon:6634'",
    "UPDATE weapons SET upgrade_cost = 2000 WHERE id = 'mh4u:weapon:6635'",
    "INSERT INTO weapons (id, name_fr, name_en, weapon_type, parent_id, rarity, attack, creation_cost, upgrade_cost) VALUES "
    "('mh4u:weapon:9002', 'Lame test feu', 'Fire test blade', 'charge_blade', 'mh4u:weapon:6634', 2, 300, NULL, 3000), "
    "('mh4u:weapon:9003', 'Lame test feu +', 'Fire test blade+', 'charge_blade', 'mh4u:weapon:9002', 3, 350, 20000, 5000)",
    "INSERT INTO recipes (entity_id, kind, item_id, quantity) VALUES "
    "('mh4u:weapon:9002', 'upgrade', 'mh4u:item:2', 3), "
    "('mh4u:weapon:9003', 'upgrade', 'mh4u:item:1', 1), ('mh4u:weapon:9003', 'upgrade', 'mh4u:item:2', 1), "
    "('mh4u:weapon:9003', 'create', 'mh4u:item:3', 10), "
    "('mh4u:armor:9100', 'create', 'mh4u:item:2', 2)",
    # Armes à distance (sous-projet 8) : la munition Dragon est libellée « Blast » par GHS (avant Tranq).
    "INSERT INTO weapons (id, name_fr, name_en, weapon_type, attack, affinity, elements, sharpness, extra) VALUES "
    "('mh4u:weapon:9004', 'Fusarbalète test', 'Bowgun test', 'light_bowgun', 260, 0, '[]', NULL, "
    "'{\"ammo\": \"Normal2 4|Pierce3 3*|Pellet1 5|Flaming 3|Blast 1|Tranq 2|Slicing 2|Blast 2*|\", \"rapid_fire\": \"4\"}'), "
    "('mh4u:weapon:9005', 'Arc test', 'Bow test', 'bow', 240, 10, "
    "'[{\"type\": \"fire\", \"value\": 200, \"awaken\": false}]', NULL, "
    "'{\"charges\": \"Rapid L2|Rapid L3|Spread L3|Pierce L4*\", \"coatings\": \"Power|Poison|-|-|C. Range|Paint|-|-\"}'), "
    "('mh4u:weapon:9006', 'Fusarbalète lourde test', 'Heavy bowgun test', 'heavy_bowgun', 300, 0, '[]', NULL, "
    "'{\"ammo\": \"Normal2 4|Pierce3 3|Pellet1 2|Tranq 1|\"}')",
    "INSERT INTO armor_sets (id, name_fr, name_en, rank, hunter_type, rarity) VALUES "
    "('mh4u:armor_set:1', 'Test', 'Test', 'HR', 'Blade', 5), ('mh4u:armor_set:2', 'Test', 'Test', 'HR', 'Gunner', 5)",
]
# Joyau composite sans recette connue (cas « recette inconnue » des filtres de fabrication).
APP_STATEMENTS.append(
    "INSERT INTO decorations (id, name_fr, name_en, rarity, slots, jp_only) VALUES "
    "('mh4u:decoration:9200', 'Joyau test sans recette', 'Test jewel without recipe', 5, 1, 0)")
# Camelot wyvérien : matériau qui ne s'obtient que par échange (mh4u:trade:1, lui, reçoit un objet aussi récolté).
APP_STATEMENTS.append(
    "INSERT INTO items (id, name_fr, name_en, type, rarity) VALUES "
    "('mh4u:item:9300', 'Carapace test échange', 'Test trade shell', 'Flesh', 5)")
APP_STATEMENTS.append("INSERT INTO trades VALUES ('mh4u:trade:900', 'mh4u:item:9300', 'mh4u:item:1', 'mh4u:quest:2')")
SLOTS = ("Head", "Body", "Arms", "Waist", "Legs")
APP_STATEMENTS.append(
    "INSERT INTO armor (id, name_fr, name_en, slot, rarity, gender, hunter_type, slots, jp_only, set_id, creation_cost) VALUES "
    + ", ".join(
        f"('mh4u:armor:{9100 + i}', 'Pièce test {i}', 'Test piece {i}', '{SLOTS[i % 5]}', 5, "
        f"'{'Female' if i == 9 else 'Both'}', '{'Blade' if i < 5 else 'Gunner'}', 0, 0, "
        f"'mh4u:armor_set:{1 if i < 5 else 2}', {4000 if i == 0 else 1000})"
        for i in range(10)))


def add_app_cases(conn: sqlite3.Connection) -> None:
    for statement in APP_STATEMENTS:
        conn.execute(statement)
    conn.executemany(_DROP, APP_DROPS)
    conn.commit()


def build_fixture_db(out: Path) -> None:
    ghs = sqlite3.connect(":memory:")
    ghs.executescript((PIPELINE_DIR / "tests" / "fixtures" / "ghs_mini.sql").read_text(encoding="utf-8"))
    maps = Mh4uMappings.load(PIPELINE_DIR / "mappings" / "mh4u.yaml")
    conn = sqlite3.connect(":memory:")
    create_schema(conn)
    report = Report()
    load_ghs(ghs, conn, make_fr_names(), maps, report)
    load_jewel_recipes(conn, ghs, make_kiranico_jewels(), report)
    load_quest_rewards(conn, make_kiranico_quests(), ghs, maps, report)
    load_kiranico_drops(conn, make_kiranico_monsters(), maps, report)
    compute_drop_ranks(conn, report)
    add_app_cases(conn)
    rules = load_rules(PIPELINE_DIR / "tests" / "fixtures" / "rules_mini.yaml")
    validate_rules(rules, conn, report)
    write_rules(conn, rules, "mh4u")
    import_unlocks(conn, load_unlocks(PIPELINE_DIR / "tests" / "fixtures" / "unlocks_mini.yaml"), "mh4u", report)
    import_canteen(conn, load_canteen(PIPELINE_DIR / "tests" / "fixtures" / "canteen_mini.yaml"), "mh4u", report)
    import_quest_mods(conn, load_quest_mods(PIPELINE_DIR / "tests" / "fixtures" / "quest_mods_mini.yaml"), "mh4u", report)
    if report.errors:
        raise ValueError(f"Base de test invalide : {report.errors}")
    write_meta(conn, "mh4u", {"fixture": "ghs_mini"})
    write_atomic(conn, Path(out))
